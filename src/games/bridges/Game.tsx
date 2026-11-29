import { useEffect, useMemo, useRef, useState } from 'preact/hooks';
import type { GameContext } from '@/core/context';
import { Segmented } from '@/ui/Segmented';
import { useTimer } from '@/ui/useTimer';
import { fmtTime } from '@/ui/format';
import { playSound } from '@/ui/sound';
import { buildGraph, hintFor, isSolved, islandCounts, groupsOf, type DifficultyId, type Puzzle } from './engine';
import { freshPuzzle } from './gen';
import { TUTORIAL_PUZZLE } from './tutorial';
import { WIN_LINES, WIN_TITLES, HINT_ASIDES, MISTAKE_ASIDE, CROSS_LINES, pick } from './voice';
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
  bridges: number[];
  elapsed: number;
  hints: number;
  memo: number[] | null;
}

export default function Game({ ctx }: { ctx: GameContext }) {
  const tut = ctx.inTutorial;
  const saved = useMemo(() => (tut ? undefined : ctx.restore<Saved>()), []);
  const [puzzle, setPuzzle] = useState<Puzzle | null>(tut ? TUTORIAL_PUZZLE : saved?.v === 1 ? saved.p : null);
  const [difficulty, setDifficulty] = useState<DifficultyId>(saved?.p.difficulty ?? 'easy');
  const [bridges, setBridges] = useState<number[]>(() => saved?.bridges ?? []);
  const [sel, setSel] = useState(-1);
  const [drag, setDrag] = useState<{ from: number; to: number } | null>(null);
  const [hint, setHintMark] = useState<{ islands: number[]; edges: number[]; bad?: boolean } | null>(null);
  const [showGroups, setShowGroups] = useState(false);
  const [shake, setShake] = useState<{ e: number; k: number } | null>(null);
  const [done, setDone] = useState(false);
  const [loading, setLoading] = useState(false);
  const hints = useRef(saved?.hints ?? 0);
  const memo = useRef<number[] | null>(saved?.memo ?? null);
  const history = useRef<{ e: number; prev: number }[]>([]);
  const timer = useTimer(!!puzzle && !done && !loading && !tut, saved?.elapsed ?? 0);
  const msRef = useRef(0);
  msRef.current = timer.ms;
  const svgRef = useRef<SVGSVGElement>(null);
  const down = useRef<{ i: number; x: number; y: number; moved: boolean; id: number } | null>(null);

  const g = useMemo(() => (puzzle ? buildGraph(puzzle.w, puzzle.h, puzzle.islands) : null), [puzzle]);
  useEffect(() => {
    if (tut && g && bridges.length !== g.edges.length) setBridges(new Array(g.edges.length).fill(0));
  }, [g]);

  // ----- new game -----
  const newGame = (d: DifficultyId) => {
    setDifficulty(d);
    setLoading(true);
    setDone(false);
    setHintMark(null);
    setShowGroups(false);
    freshPuzzle(d).then((p) => {
      const gg = buildGraph(p.w, p.h, p.islands);
      setPuzzle(p);
      setBridges(new Array(gg.edges.length).fill(0));
      setSel(-1);
      hints.current = 0;
      memo.current = null;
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
    ctx.save({ v: 1, p: puzzle, bridges, elapsed: msRef.current, hints: hints.current, memo: memo.current } satisfies Saved);
  };
  useEffect(persist, [bridges, puzzle]);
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

  // ----- moves -----
  const emitEdge = (e: number, n: number) => {
    if (!g) return;
    const E = g.edges[e];
    const a = g.islands[E.a], b = g.islands[E.b];
    ctx.emit(`bridge-${a.r}-${a.c}-${b.r}-${b.c}-${n}`);
  };
  const setEdge = (e: number, n: number, record = true) => {
    if (!g || done) return;
    const next = bridges.slice();
    if (record) history.current.push({ e, prev: next[e] });
    next[e] = n;
    setBridges(next);
    setHintMark(null);
    emitEdge(e, n);
    playSound('puzzle-pencil');
  };
  const cycle = (e: number) => {
    if (!g || done) return;
    const cur = bridges[e];
    const n = (cur + 1) % 3;
    if (n > 0 && cur === 0) {
      const blocking = g.crosses[e].find((x) => bridges[x] > 0);
      if (blocking != null) {
        setShake({ e: blocking, k: Date.now() });
        playSound('puzzle-error');
        ctx.say(pick(CROSS_LINES, Date.now() >> 8), 'oops', { timeoutMs: 3000 });
        return;
      }
    }
    setEdge(e, n);
  };
  const undo = () => {
    const last = history.current.pop();
    if (!last || done) return;
    const next = bridges.slice();
    next[last.e] = last.prev;
    setBridges(next);
    setHintMark(null);
    ctx.emit('undo');
  };
  const clearAll = () => {
    if (!g || done || !bridges.some(Boolean)) return;
    // one undo step per bridge would be tedious; keep the whole board as a series
    bridges.forEach((n, e) => { if (n) history.current.push({ e, prev: n }); });
    setBridges(new Array(g.edges.length).fill(0));
    setHintMark(null);
  };
  const edgeBetween = (a: number, b: number) => g?.at[a].find((e) => g.edges[e].a === b || g.edges[e].b === b) ?? -1;

  // ----- pointer: tap an island then a neighbour, drag from an island, or tap the gap -----
  const toGrid = (ev: PointerEvent) => {
    const svg = svgRef.current!;
    const m = svg.getScreenCTM();
    if (!m) return { x: 0, y: 0 };
    const pt = new DOMPoint(ev.clientX, ev.clientY).matrixTransform(m.inverse());
    return { x: pt.x, y: pt.y };
  };
  const neighbourToward = (i: number, dx: number, dy: number) => {
    if (!g) return -1;
    const p = g.islands[i];
    const horiz = Math.abs(dx) > Math.abs(dy);
    for (const e of g.at[i]) {
      const E = g.edges[e];
      if (E.horiz !== horiz) continue;
      const j = E.a === i ? E.b : E.a;
      const q = g.islands[j];
      if (horiz ? Math.sign(q.c - p.c) === Math.sign(dx) : Math.sign(q.r - p.r) === Math.sign(dy)) return j;
    }
    return -1;
  };
  const onIslandDown = (i: number, ev: PointerEvent) => {
    ev.preventDefault();
    const { x, y } = toGrid(ev);
    down.current = { i, x, y, moved: false, id: ev.pointerId };
    (ev.currentTarget as Element).setPointerCapture?.(ev.pointerId);
  };
  const onIslandMove = (ev: PointerEvent) => {
    const d = down.current;
    if (!d || ev.pointerId !== d.id) return;
    const { x, y } = toGrid(ev);
    const dx = x - d.x, dy = y - d.y;
    if (Math.hypot(dx, dy) < 0.45) { if (drag) setDrag(null); return; }
    d.moved = true;
    const j = neighbourToward(d.i, dx, dy);
    if (!drag || drag.to !== j) setDrag(j >= 0 ? { from: d.i, to: j } : null);
  };
  const onIslandUp = (i: number, ev: PointerEvent) => {
    const d = down.current;
    down.current = null;
    if (!d || ev.pointerId !== d.id) return;
    if (d.moved) {
      if (drag && drag.from === i) {
        const e = edgeBetween(drag.from, drag.to);
        if (e >= 0) cycle(e);
      }
      setDrag(null);
      setSel(-1);
      return;
    }
    // a tap
    if (sel >= 0 && sel !== i) {
      const e = edgeBetween(sel, i);
      if (e >= 0) { cycle(e); setSel(-1); return; }
    }
    setSel(sel === i ? -1 : i);
    if (g) ctx.emit(`select-${g.islands[i].r}-${g.islands[i].c}`);
  };

  // ----- win -----
  useEffect(() => {
    if (!g || !puzzle || done || bridges.length !== g.edges.length) return;
    if (!isSolved(g, bridges)) return;
    setDone(true);
    setSel(-1);
    ctx.emit('won');
    if (tut) return;
    playSound('win');
    const timeMs = Math.round(msRef.current);
    ctx.save(undefined);
    const summary = ctx.record({ outcome: 'win', difficulty: puzzle.difficulty, timeMs, counters: { hints: hints.current } });
    setTimeout(() => {
      ctx.showResult({
        title: pick(WIN_TITLES, timeMs),
        body: `${pick(WIN_LINES, puzzle.seed)} Bridges (${LABEL[puzzle.difficulty]}) in ${fmtTime(timeMs)}${hints.current ? `, with ${hints.current} hint${hints.current === 1 ? '' : 's'}` : ''}.`,
        summary,
        pose: 'cheer',
        actions: [
          { label: 'Admire it', onClick: () => {} },
          { label: 'New puzzle', primary: true, onClick: () => newGame(puzzle.difficulty) },
        ],
      });
    }, 900);
  }, [bridges]);

  // ----- hint -----
  const hintRef = useRef<() => string | null>(() => null);
  hintRef.current = () => {
    if (!puzzle || !g) return 'One moment. The islands are still being dredged up.';
    if (done) return 'It is finished. Every island accounted for. Unlike my pension.';
    const h = hintFor(g, bridges, puzzle.solution, memo.current);
    hints.current++;
    if (h.kind === 'mistake') {
      setHintMark({ islands: h.islands, edges: h.edges, bad: true });
      return `${h.text} ${MISTAKE_ASIDE}`;
    }
    if (h.kind === 'reveal' && h.step) {
      const c = h.step.changes[0];
      setEdge(c.edge, c.lo!);
      setHintMark({ islands: h.islands, edges: h.edges });
      return h.text;
    }
    // remember "no more bridges here" facts so the next hint moves on
    if (h.step) {
      for (const c of h.step.changes) if (c.hi != null) {
        if (!memo.current) memo.current = new Array(g.edges.length).fill(2);
        memo.current[c.edge] = Math.min(memo.current[c.edge], c.hi);
      }
    }
    setHintMark({ islands: h.islands, edges: h.edges });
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
      else if (e.key === 'Escape') setSel(-1);
    };
    window.addEventListener('keydown', h);
    return () => window.removeEventListener('keydown', h);
  });

  // ----- render -----
  const counts = useMemo(() => (g && bridges.length === g.edges.length ? islandCounts(g, bridges) : []), [g, bridges]);
  const groups = useMemo(() => (g && bridges.length === g.edges.length ? groupsOf(g, bridges) : []), [g, bridges]);
  const nGroups = groups.length ? Math.max(...groups) + 1 : 0;

  if (!puzzle || !g || loading || bridges.length !== g.edges.length) {
    return (
      <div class="bridges">
        <div class="bridges-loading">
          <svg viewBox="0 0 64 64" class="bridges-loading__pen" aria-hidden="true">
            <path d="M8 40c8-14 40-14 48 0M8 40h48M16 40v-6M32 40v-9M48 40v-6" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" />
          </svg>
          <p>Podrick is charting a fresh archipelago…</p>
          <p class="bridges-loading__sub">Each island lonelier than the last.</p>
        </div>
      </div>
    );
  }

  const { w, h } = puzzle;
  const hintIs = new Set(hint?.islands ?? []);
  const hintEs = new Set(hint?.edges ?? []);
  const R = 0.4;
  const GROUP_TINTS = ['#7b3940', '#34584a', '#3a4a6b', '#8a6a2e', '#5a4865', '#4a5e34', '#6a4a32', '#4a5258'];

  const edgeLines = (e: number, n: number, cls: string) => {
    const E = g.edges[e];
    const a = g.islands[E.a], b = g.islands[E.b];
    const x1 = a.c + 0.5, y1 = a.r + 0.5, x2 = b.c + 0.5, y2 = b.r + 0.5;
    const off = n === 2 ? [-0.11, 0.11] : [0];
    return off.map((o) => (
      <line class={cls} x1={E.horiz ? x1 + R : x1 + o} y1={E.horiz ? y1 + o : y1 + R} x2={E.horiz ? x2 - R : x2 + o} y2={E.horiz ? y2 + o : y2 - R} />
    ));
  };

  return (
    <div class={`bridges ${done ? 'bridges--done' : ''}`}>
      <div class="bridges-main">
        <div class="bridges-status">
          <span class="bridges-status__level">{tut ? 'Lesson' : `${LABEL[puzzle.difficulty]} · ${w}×${h}`}</span>
          {!tut && <span class="bridges-status__no">No. {String(puzzle.seed % 100000).padStart(5, '0')}</span>}
          <span class="bridges-status__time" aria-label="Time">{tut ? '' : fmtTime(timer.ms)}</span>
        </div>
        <div class="bridges-board" data-tut="board">
          <svg ref={svgRef} viewBox={`-0.1 -0.1 ${w + 0.2} ${h + 0.2}`} class="bridges-svg" role="img" aria-label="Bridges puzzle">
            <defs>
              <pattern id="bridges-waves" width="1" height="0.5" patternUnits="userSpaceOnUse">
                <path d="M0 0.32q0.25 -0.08 0.5 0t0.5 0" fill="none" stroke="currentColor" stroke-width="0.018" opacity="0.13" />
              </pattern>
            </defs>
            <rect x="-0.1" y="-0.1" width={w + 0.2} height={h + 0.2} class="bridges-sea" />
            <rect x="-0.1" y="-0.1" width={w + 0.2} height={h + 0.2} fill="url(#bridges-waves)" class="bridges-wavefill" />
            {Array.from({ length: w * h }, (_, i) => <circle cx={(i % w) + 0.5} cy={((i / w) | 0) + 0.5} r="0.03" class="bridges-dot" />)}
            {/* tap targets for the gaps between neighbouring islands */}
            {g.edges.map((E, e) => {
              const a = g.islands[E.a], b = g.islands[E.b];
              const x = E.horiz ? a.c + 0.5 + R : a.c + 0.2, y = E.horiz ? a.r + 0.2 : a.r + 0.5 + R;
              const wd = E.horiz ? b.c - a.c - 2 * R : 0.6, ht = E.horiz ? 0.6 : b.r - a.r - 2 * R;
              return <rect class="bridges-gap" x={x} y={y} width={wd} height={ht} data-tut={`gap-${a.r}-${a.c}-${b.r}-${b.c}`} onClick={() => { setSel(-1); cycle(e); }} />;
            })}
            {hint && g.edges.map((_, e) => hintEs.has(e) && edgeLines(e, Math.max(1, bridges[e]), hint.bad ? 'bridges-hintline bridges-hintline--bad' : 'bridges-hintline'))}
            {bridges.map((n, e) => n > 0 && (
              <g key={shake?.e === e ? `s${shake.k}` : e} class={shake?.e === e ? 'bridges-bridge bridges-bridge--shake' : 'bridges-bridge'}>
                {edgeLines(e, n, 'bridges-line')}
              </g>
            ))}
            {drag && (() => { const e = edgeBetween(drag.from, drag.to); return e >= 0 ? edgeLines(e, (bridges[e] + 1) % 3 || 1, 'bridges-preview') : null; })()}
            {g.islands.map((p, i) => {
              const cnt = counts[i];
              const state = cnt === p.n ? 'full' : cnt > p.n ? 'over' : '';
              const tint = showGroups && nGroups > 1 ? GROUP_TINTS[groups[i] % GROUP_TINTS.length] : null;
              return (
                <g
                  class={`bridges-island ${state ? `bridges-island--${state}` : ''} ${sel === i ? 'bridges-island--sel' : ''} ${hintIs.has(i) ? (hint?.bad ? 'bridges-island--bad' : 'bridges-island--hint') : ''}`}
                  data-tut={`island-${p.r}-${p.c}`}
                  onPointerDown={(ev) => onIslandDown(i, ev as unknown as PointerEvent)}
                  onPointerMove={(ev) => onIslandMove(ev as unknown as PointerEvent)}
                  onPointerUp={(ev) => onIslandUp(i, ev as unknown as PointerEvent)}
                  onPointerCancel={() => { down.current = null; setDrag(null); }}
                  role="button"
                  aria-label={`Island ${p.n} at row ${p.r + 1}, column ${p.c + 1}: ${cnt} bridge${cnt === 1 ? '' : 's'} so far`}
                >
                  <circle cx={p.c + 0.5} cy={p.r + 0.5} r="0.5" class="bridges-island__hit" />
                  <circle cx={p.c + 0.5} cy={p.r + 0.5} r={R} class="bridges-island__disc" style={tint ? { stroke: tint, strokeWidth: '0.09' } : undefined} />
                  <text x={p.c + 0.5} y={p.r + 0.5} class="bridges-island__n" dy="0.155">{p.n}</text>
                </g>
              );
            })}
          </svg>
        </div>
      </div>
      <div class="bridges-side">
        <div class="bridges-tools">
          <button type="button" class="bridges-tool" onClick={undo} data-tut="undo" aria-label="Undo">
            <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M9 7L4 12l5 5M4.5 12H15a5 5 0 010 10h-3" /></svg>
            <span>Undo</span>
          </button>
          <button type="button" class={`bridges-tool ${showGroups ? 'bridges-tool--on' : ''}`} aria-pressed={showGroups} data-tut="groups" aria-label="Show connected groups"
            onClick={() => {
              const on = !showGroups;
              setShowGroups(on);
              ctx.emit(on ? 'groups-on' : 'groups-off');
              if (on) ctx.say(nGroups <= 1 ? 'All one group. Connected. How rare.' : `${nGroups} separate groups so far. They must all join up in the end.`, 'think', { timeoutMs: 3500 });
            }}>
            <svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="6" cy="7" r="3" /><circle cx="18" cy="7" r="3" /><circle cx="12" cy="18" r="3" /><path d="M9 7h6M7.5 9.6l3 5.8M16.5 9.6l-3 5.8" /></svg>
            <span>Groups</span>
          </button>
          <button type="button" class="bridges-tool" onClick={clearAll} data-tut="clear" aria-label="Clear all bridges">
            <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 7h14M9 7V4.5h6V7M7 7l1 13h8l1-13" /></svg>
            <span>Clear</span>
          </button>
        </div>
        <p class="bridges-help">Tap the water between two islands to add a bridge; tap again for two, a third time to remove. Or drag from one island toward another.</p>
        <p class="bridges-progress">{counts.filter((n, i) => n === g.islands[i].n).length} of {g.islands.length} islands complete{nGroups > 1 ? ` · ${nGroups} groups` : ''}</p>
      </div>
    </div>
  );
}
