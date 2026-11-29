import { useEffect, useMemo, useRef, useState } from 'preact/hooks';
import type { GameContext } from '@/core/context';
import { Segmented } from '@/ui/Segmented';
import { useTimer } from '@/ui/useTimer';
import { fmtTime } from '@/ui/format';
import { playSound } from '@/ui/sound';
import { geo, hintFor, isSolved, type DifficultyId, type Puzzle } from './engine';
import { freshPuzzle } from './gen';
import { TUTORIAL_PUZZLE } from './tutorial';
import { WIN_LINES, WIN_TITLES, HINT_ASIDES, MISTAKE_ASIDE, pick } from './voice';
import './style.css';

const DIFFS: { id: DifficultyId; label: string }[] = [
  { id: 'easy', label: 'Easy' },
  { id: 'medium', label: 'Medium' },
  { id: 'hard', label: 'Hard' },
  { id: 'expert', label: 'Expert' },
];
const LABEL: Record<DifficultyId, string> = { easy: 'Easy', medium: 'Medium', hard: 'Hard', expert: 'Expert' };

interface Saved {
  v: 1;
  p: Puzzle;
  edges: number[];
  elapsed: number;
  hints: number;
}
type Stroke = { e: number; prev: number }[];

export default function Game({ ctx }: { ctx: GameContext }) {
  const tut = ctx.inTutorial;
  const saved = useMemo(() => (tut ? undefined : ctx.restore<Saved>()), []);
  const [puzzle, setPuzzle] = useState<Puzzle | null>(tut ? TUTORIAL_PUZZLE : saved?.v === 1 ? saved.p : null);
  const [difficulty, setDifficulty] = useState<DifficultyId>(saved?.p.difficulty ?? 'easy');
  const [edges, setEdges] = useState<number[]>(() => (tut ? new Array(geo(TUTORIAL_PUZZLE.w, TUTORIAL_PUZZLE.h).nE).fill(0) : saved?.edges ?? []));
  const [hint, setHintMark] = useState<{ edges: { edge: number; v: number }[]; cells: number[]; bad?: boolean } | null>(null);
  const [done, setDone] = useState(false);
  const [loading, setLoading] = useState(false);
  const hints = useRef(saved?.hints ?? 0);
  const history = useRef<Stroke[]>([]);
  const timer = useTimer(!!puzzle && !done && !loading && !tut, saved?.elapsed ?? 0);
  const msRef = useRef(0);
  msRef.current = timer.ms;
  const svgRef = useRef<SVGSVGElement>(null);
  const edgesRef = useRef(edges);
  edgesRef.current = edges;
  const stroke = useRef<{ id: number; paint: number; first: number; moved: boolean; changes: Stroke; timer: number; long: boolean } | null>(null);

  const g = useMemo(() => (puzzle ? geo(puzzle.w, puzzle.h) : null), [puzzle]);

  // ----- new game -----
  const newGame = (d: DifficultyId) => {
    setDifficulty(d);
    setLoading(true);
    setDone(false);
    setHintMark(null);
    freshPuzzle(d).then((p) => {
      setPuzzle(p);
      setEdges(new Array(geo(p.w, p.h).nE).fill(0));
      hints.current = 0;
      history.current = [];
      timer.reset(0);
      setLoading(false);
    });
  };
  useEffect(() => {
    if (!puzzle && !tut) newGame(difficulty);
  }, []);

  // ----- persistence -----
  const persist = () => {
    if (tut || !puzzle || done || loading) return;
    ctx.save({ v: 1, p: puzzle, edges: edgesRef.current, elapsed: msRef.current, hints: hints.current } satisfies Saved);
  };
  useEffect(persist, [edges, puzzle]);
  const persistRef = useRef(persist);
  persistRef.current = persist;
  useEffect(() => {
    const id = setInterval(() => persistRef.current(), 5000);
    const vis = () => document.hidden && persistRef.current();
    document.addEventListener('visibilitychange', vis);
    return () => {
      clearInterval(id);
      document.removeEventListener('visibilitychange', vis);
      persistRef.current();
    };
  }, []);

  // ----- toolbar -----
  useEffect(() => {
    if (tut) { ctx.setToolbar(null); return; }
    ctx.setToolbar(
      <>
        <Segmented label="Difficulty" options={DIFFS} value={difficulty} onChange={(d) => newGame(d)} />
        <button class="btn btn--small" onClick={() => newGame(difficulty)}>New puzzle</button>
      </>,
    );
  }, [difficulty, tut]);
  useEffect(() => () => ctx.setToolbar(null), []);

  // ----- edges -----
  const edgeName = (e: number) => {
    if (!g) return '';
    const nH = (g.h + 1) * g.w;
    return e < nH ? `h-${(e / g.w) | 0}-${e % g.w}` : `v-${((e - nH) / (g.w + 1)) | 0}-${(e - nH) % (g.w + 1)}`;
  };
  const put = (e: number, v: number) => {
    const s = stroke.current;
    const cur = edgesRef.current;
    if (cur[e] === v) return;
    const next = cur.slice();
    if (s) s.changes.push({ e, prev: cur[e] });
    else history.current.push([{ e, prev: cur[e] }]);
    next[e] = v;
    edgesRef.current = next;
    setEdges(next);
    setHintMark(null);
    ctx.emit(`edge-${edgeName(e)}-${v === 1 ? 'line' : v === -1 ? 'x' : 'clear'}`);
  };
  const endStroke = () => {
    const s = stroke.current;
    stroke.current = null;
    if (!s) return;
    clearTimeout(s.timer);
    if (s.changes.length) { history.current.push(s.changes); playSound('puzzle-pencil'); }
  };
  const undo = () => {
    const last = history.current.pop();
    if (!last || done) return;
    const next = edgesRef.current.slice();
    for (let i = last.length - 1; i >= 0; i--) next[last[i].e] = last[i].prev;
    setEdges(next);
    setHintMark(null);
    ctx.emit('undo');
  };
  const clearAll = () => {
    if (!g || done || !edges.some(Boolean)) return;
    history.current.push(edges.map((prev, e) => ({ e, prev })).filter((x) => x.prev));
    setEdges(new Array(g.nE).fill(0));
    setHintMark(null);
  };

  // nearest edge to a point (grid units), or -1
  const edgeAt = (ev: PointerEvent | MouseEvent) => {
    if (!g || !svgRef.current) return -1;
    const m = svgRef.current.getScreenCTM();
    if (!m) return -1;
    const p = new DOMPoint(ev.clientX, ev.clientY).matrixTransform(m.inverse());
    const { x, y } = p;
    const nH = (g.h + 1) * g.w;
    const hr = Math.round(y), hc = Math.floor(x);
    const vc = Math.round(x), vr = Math.floor(y);
    const dh = hr >= 0 && hr <= g.h && hc >= 0 && hc < g.w ? Math.abs(y - hr) : 9;
    const dv = vc >= 0 && vc <= g.w && vr >= 0 && vr < g.h ? Math.abs(x - vc) : 9;
    if (Math.min(dh, dv) > 0.42) return -1;
    return dh <= dv ? hr * g.w + hc : nH + vr * (g.w + 1) + vc;
  };

  const onDown = (ev: PointerEvent) => {
    if (!g || done) return;
    if (ev.button === 2) return; // right-click is handled by contextmenu
    const e = edgeAt(ev);
    if (e < 0) return;
    ev.preventDefault();
    (ev.currentTarget as Element).setPointerCapture?.(ev.pointerId);
    const cur = edgesRef.current[e];
    const paint = cur === 0 ? 1 : cur === 1 ? -1 : 0;
    const s = { id: ev.pointerId, paint, first: e, moved: false, changes: [] as Stroke, timer: 0, long: false };
    // long press: a cross instead
    s.timer = window.setTimeout(() => {
      if (stroke.current !== s || s.moved) return;
      s.long = true;
      put(e, edgesRef.current[e] === -1 ? 0 : -1);
      if (navigator.vibrate) navigator.vibrate(15);
    }, 480);
    stroke.current = s;
  };
  const onMove = (ev: PointerEvent) => {
    const s = stroke.current;
    if (!s || ev.pointerId !== s.id || s.long) return;
    const e = edgeAt(ev);
    if (e < 0 || (e === s.first && !s.moved)) return;
    if (!s.moved) {
      s.moved = true;
      clearTimeout(s.timer);
      // dragging draws lines (or rubs out, if the drag began on a line)
      s.paint = edgesRef.current[s.first] === 1 ? 0 : 1;
      put(s.first, s.paint);
    }
    if (s.paint === 1 && edgesRef.current[e] === -1) return;
    put(e, s.paint);
  };
  const onUp = (ev: PointerEvent) => {
    const s = stroke.current;
    if (!s || ev.pointerId !== s.id) return;
    if (!s.moved && !s.long) put(s.first, s.paint);
    endStroke();
  };
  const onContext = (ev: MouseEvent) => {
    ev.preventDefault();
    const e = edgeAt(ev);
    if (e < 0 || done) return;
    stroke.current = null;
    put(e, edgesRef.current[e] === -1 ? 0 : -1);
  };

  // ----- win -----
  useEffect(() => {
    if (!puzzle || !g || done || edges.length !== g.nE) return;
    if (!isSolved(puzzle.w, puzzle.h, puzzle.clues, edges)) return;
    setDone(true);
    ctx.emit('won');
    if (tut) return;
    playSound('win');
    const timeMs = Math.round(msRef.current);
    ctx.save(undefined);
    const summary = ctx.record({ outcome: 'win', difficulty: puzzle.difficulty, timeMs, counters: { hints: hints.current } });
    setTimeout(() => {
      ctx.showResult({
        title: pick(WIN_TITLES, timeMs),
        body: `${pick(WIN_LINES, puzzle.seed)} Slitherlink (${LABEL[puzzle.difficulty]}) in ${fmtTime(timeMs)}${hints.current ? `, with ${hints.current} hint${hints.current === 1 ? '' : 's'}` : ''}.`,
        summary,
        pose: 'cheer',
        actions: [
          { label: 'Admire it', onClick: () => {} },
          { label: 'New puzzle', primary: true, onClick: () => newGame(puzzle.difficulty) },
        ],
      });
    }, 900);
  }, [edges]);

  // ----- hint -----
  const hintRef = useRef<() => string | null>(() => null);
  hintRef.current = () => {
    if (!puzzle) return 'One moment. The dots are still being dotted.';
    if (done) return 'It is finished. One loop, closed for good. Like the shop on the corner.';
    const h = hintFor(puzzle.w, puzzle.h, puzzle.clues, edges, puzzle.solution);
    hints.current++;
    if (h.kind === 'mistake') {
      setHintMark({ edges: h.edges, cells: [], bad: true });
      return `${h.text} ${MISTAKE_ASIDE}`;
    }
    if (h.kind === 'reveal') {
      const { edge, v } = h.edges[0];
      put(edge, v);
      setHintMark({ edges: h.edges, cells: h.cells });
      return h.text;
    }
    setHintMark({ edges: h.edges, cells: h.cells });
    return hints.current % 2 ? `${h.text} ${pick(HINT_ASIDES, hints.current >> 1)}` : h.text;
  };
  useEffect(() => {
    ctx.setHint(() => hintRef.current());
    return () => ctx.setHint(null);
  }, []);

  useEffect(() => {
    const h = (e: KeyboardEvent) => {
      if (document.querySelector('.modal-backdrop')) return;
      if ((e.ctrlKey || e.metaKey) && (e.key === 'z' || e.key === 'Z')) { e.preventDefault(); undo(); }
      else if (e.key === 'u' || e.key === 'U') undo();
    };
    window.addEventListener('keydown', h);
    return () => window.removeEventListener('keydown', h);
  });

  // ----- render -----
  if (!puzzle || !g || loading || edges.length !== g.nE) {
    return (
      <div class="slither">
        <div class="slither-loading">
          <svg viewBox="0 0 64 64" class="slither-loading__pen" aria-hidden="true">
            <path d="M12 44c6-18 14-18 20-6s14 12 20-6" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" />
          </svg>
          <p>Podrick is drawing up a fresh puzzle…</p>
          <p class="slither-loading__sub">One loop. He has been going round in them for years.</p>
        </div>
      </div>
    );
  }

  const { w, h } = puzzle;
  const nH = (h + 1) * w;
  const ends = (e: number): [number, number, number, number] => {
    if (e < nH) { const r = (e / w) | 0, c = e % w; return [c, r, c + 1, r]; }
    const k = e - nH; const r = (k / (w + 1)) | 0, c = k % (w + 1);
    return [c, r, c, r + 1];
  };
  const cellCount = (c: number) => g.cellEdges[c].reduce((n, x) => n + (edges[x] === 1 ? 1 : 0), 0);
  const hintCells = new Set(hint?.cells ?? []);
  // dots: which have a dead end or branch (helpful warnings)
  const deg = new Array(g.nV).fill(0);
  edges.forEach((v, e) => { if (v === 1) { deg[g.edgeVerts[e][0]]++; deg[g.edgeVerts[e][1]]++; } });
  const onLines = edges.filter((v) => v === 1).length;

  return (
    <div class={`slither ${done ? 'slither--done' : ''}`}>
      <div class="slither-main">
        <div class="slither-status">
          <span class="slither-status__level">{tut ? 'Lesson' : `${LABEL[puzzle.difficulty]} · ${w}×${h}`}</span>
          {!tut && <span class="slither-status__no">No. {String(puzzle.seed % 100000).padStart(5, '0')}</span>}
          <span class="slither-status__time" aria-label="Time">{tut ? '' : fmtTime(timer.ms)}</span>
        </div>
        <div class="slither-board" data-tut="board">
          <svg
            ref={svgRef}
            viewBox={`-0.45 -0.45 ${w + 0.9} ${h + 0.9}`}
            class="slither-svg"
            role="img"
            aria-label="Slitherlink puzzle"
            onPointerDown={(ev) => onDown(ev as unknown as PointerEvent)}
            onPointerMove={(ev) => onMove(ev as unknown as PointerEvent)}
            onPointerUp={(ev) => onUp(ev as unknown as PointerEvent)}
            onPointerCancel={() => endStroke()}
            onContextMenu={(ev) => onContext(ev as unknown as MouseEvent)}
          >
            {/* hint cells */}
            {[...hintCells].map((c) => <rect class="slither-hintcell" x={c % w} y={(c / w) | 0} width="1" height="1" />)}
            {/* numbers */}
            {puzzle.clues.map((k, c) => {
              if (k < 0) return null;
              const n = cellCount(c);
              const ok = n === k && (k > 0 || g.cellEdges[c].every((x) => edges[x] === -1));
              const cls = ok ? 'slither-clue slither-clue--ok' : n > k ? 'slither-clue slither-clue--over' : 'slither-clue';
              return <text class={cls} x={(c % w) + 0.5} y={((c / w) | 0) + 0.5} dy="0.17">{k}</text>;
            })}
            {/* tutorial targets */}
            {tut && Array.from({ length: g.nE }, (_, e) => { const [x1, y1, x2, y2] = ends(e); return <rect class="slither-tut" data-tut={`edge-${edgeName(e)}`} x={Math.min(x1, x2) - 0.15} y={Math.min(y1, y2) - 0.15} width={Math.abs(x2 - x1) + 0.3} height={Math.abs(y2 - y1) + 0.3} />; })}
            {/* hint ghosts */}
            {hint?.edges.map(({ edge, v }) => {
              const [x1, y1, x2, y2] = ends(edge);
              if (v === 1 || hint.bad) return <line class={hint.bad ? 'slither-ghost slither-ghost--bad' : 'slither-ghost'} x1={x1} y1={y1} x2={x2} y2={y2} />;
              const mx = (x1 + x2) / 2, my = (y1 + y2) / 2;
              return <path class="slither-ghostx" d={`M${mx - 0.12} ${my - 0.12}l0.24 0.24M${mx + 0.12} ${my - 0.12}l-0.24 0.24`} />;
            })}
            {/* lines and crosses */}
            {edges.map((v, e) => {
              if (!v) return null;
              const [x1, y1, x2, y2] = ends(e);
              if (v === 1) return <line class="slither-line" x1={x1} y1={y1} x2={x2} y2={y2} />;
              const mx = (x1 + x2) / 2, my = (y1 + y2) / 2;
              return <path class="slither-x" d={`M${mx - 0.09} ${my - 0.09}l0.18 0.18M${mx + 0.09} ${my - 0.09}l-0.18 0.18`} />;
            })}
            {/* dots */}
            {Array.from({ length: g.nV }, (_, v) => (
              <circle class={deg[v] > 2 ? 'slither-dot slither-dot--bad' : 'slither-dot'} cx={v % (w + 1)} cy={(v / (w + 1)) | 0} r={deg[v] > 2 ? 0.09 : 0.065} />
            ))}
          </svg>
        </div>
      </div>
      <div class="slither-side">
        <div class="slither-tools">
          <button type="button" class="slither-tool" onClick={undo} data-tut="undo" aria-label="Undo">
            <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M9 7L4 12l5 5M4.5 12H15a5 5 0 010 10h-3" /></svg>
            <span>Undo</span>
          </button>
          <button type="button" class="slither-tool" onClick={clearAll} data-tut="clear" aria-label="Clear the grid">
            <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 7h14M9 7V4.5h6V7M7 7l1 13h8l1-13" /></svg>
            <span>Clear</span>
          </button>
        </div>
        <p class="slither-help">Tap an edge to draw a line, tap again for a cross (no line), a third time to clear. Drag to draw several. Long-press or right-click for a cross.</p>
        <p class="slither-progress">{onLines} line{onLines === 1 ? '' : 's'} drawn · {puzzle.clues.filter((k, c) => k >= 0 && cellCount(c) === k).length} of {puzzle.clues.filter((k) => k >= 0).length} numbers satisfied</p>
      </div>
    </div>
  );
}
