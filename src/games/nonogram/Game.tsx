import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'preact/hooks';
import type { GameContext } from '@/core/context';
import { Segmented } from '@/ui/Segmented';
import { useTimer } from '@/ui/useTimer';
import { fmtTime } from '@/ui/format';
import { IconUndo, IconRefresh } from '@/ui/icons';
import { randomSeed, todayKey } from '@/core/rng';
import { dailyDifficulty, dailyPuzzleSeed } from '@/core/daily';
import { withDailySlot, todaysDaily, dailyDoneBody } from './dailySlot';
import {
  type DifficultyId, type Puzzle, type Hint, SIZES, TUTORIAL_PICTURE, fromPicture, picturesFor, generateRandom,
  isSolved, mistakes, lineSatisfied, satisfiedBlocks, findHint,
} from './engine';
import './style.css';

const DIFFS: { id: DifficultyId; label: string }[] = [
  { id: 'easy', label: 'Easy' },
  { id: 'medium', label: 'Medium' },
  { id: 'hard', label: 'Hard' },
  { id: 'expert', label: 'Expert' },
];
type Source = 'pictures' | 'random';
type Tool = 'fill' | 'cross' | 'pan';

interface Current {
  difficulty: DifficultyId;
  puzzle: Puzzle;
  marks: number[];
  history: number[][];
  ms: number;
  hints: number;
}
interface Saved {
  v: 1;
  source: Source;
  difficulty: DifficultyId;
  showMistakes: boolean;
  /** library pictures already solved, so new puzzles show fresh ones */
  seen: string[];
  current: Current | null;
}

const QUIPS = [
  'Pure logic. Most unlike real life.',
  'I would applaud, but wings only manage a sad flap.',
  'Order, briefly restored. It will not last.',
  'Splendid. Do not let it go to your head.',
  'Another picture. The walls are getting crowded.',
]
const pickQuip = () => QUIPS[Math.floor(Math.random() * QUIPS.length)];

function newPuzzle(d: DifficultyId, source: Source, seen: string[]): Puzzle {
  const size = SIZES[d];
  const pics = picturesFor(size);
  if (source === 'pictures' && pics.length) {
    let fresh = pics.filter((p) => !seen.includes(p.id));
    if (!fresh.length) fresh = pics;
    const pic = fresh[Math.floor(Math.random() * fresh.length)];
    return fromPicture(pic, d);
  }
  return generateRandom(size, randomSeed(), d);
}

/** Today's daily: the same picture (or random grid) for the whole house. */
function dailyPuzzle(d: DifficultyId, seed: number): Puzzle {
  const pics = picturesFor(SIZES[d]);
  return pics.length ? fromPicture(pics[seed % pics.length], d) : generateRandom(SIZES[d], seed, d);
}

export default function Game({ ctx: shell }: { ctx: GameContext }) {
  // the daily puzzle has its own save slot, so an everyday save never stands in for it
  const ctx = useMemo(() => withDailySlot(shell), [shell]);
  const daily = ctx.daily;
  const doneToday = useMemo(() => todaysDaily(ctx), []);
  const dailyDiff = (dailyDifficulty(DIFFS.map((d) => d.id)) ?? 'medium') as DifficultyId;
  const saved = useMemo(() => {
    if (ctx.inTutorial || doneToday) return undefined;
    const s = ctx.restore<Saved>();
    return s && s.v === 1 ? s : undefined;
  }, []);
  const [source, setSource] = useState<Source>(saved?.source ?? 'pictures');
  const [difficulty, setDifficulty] = useState<DifficultyId>(daily ? dailyDiff : saved?.current?.difficulty ?? saved?.difficulty ?? 'easy');
  const [seen, setSeen] = useState<string[]>(saved?.seen ?? []);
  const [showMistakes, setShowMistakes] = useState(saved?.showMistakes ?? false);
  const [puzzle, setPuzzle] = useState<Puzzle>(() =>
    ctx.inTutorial ? fromPicture(TUTORIAL_PICTURE, 'tutorial') : saved?.current?.puzzle ?? (daily ? dailyPuzzle(dailyDiff, dailyPuzzleSeed(ctx.game.id)) : null) ?? newPuzzle(saved?.difficulty ?? 'easy', saved?.source ?? 'pictures', saved?.seen ?? []));
  const [marks, setMarks] = useState<number[]>(() =>
    doneToday ? puzzle.cells.map((v) => (v ? 1 : -1))
      : !ctx.inTutorial && saved?.current ? saved.current.marks : new Array(puzzle.w * puzzle.h).fill(-1));
  const [history, setHistory] = useState<number[][]>(!ctx.inTutorial && saved?.current ? saved.current.history ?? [] : []);
  const [hints, setHints] = useState(!ctx.inTutorial && saved?.current ? saved.current.hints ?? 0 : 0);
  const [solved, setSolved] = useState(!!doneToday);
  const [tool, setTool] = useState<Tool>('fill');
  const [hover, setHover] = useState<number | null>(null);
  const [hint, setHint] = useState<Hint | null>(null);
  const [zoom, setZoom] = useState(false);
  const [width, setWidth] = useState(360);
  const timer = useTimer(!solved && !ctx.inTutorial, doneToday ? doneToday.timeMs ?? 0 : !ctx.inTutorial && saved?.current ? saved.current.ms : 0);

  const wrapRef = useRef<HTMLDivElement>(null);
  const boardRef = useRef<SVGSVGElement>(null);
  const gesture = useRef<{ start: number; value: number; base: number[]; axis: 'row' | 'col' | null; only: number; last: number } | null>(null);
  const [live, setLive] = useState<number[] | null>(null);

  const { w, h } = puzzle;
  const view = live ?? marks;

  // ----- size -----
  useLayoutEffect(() => {
    const el = wrapRef.current;
    if (!el) return;
    const measure = () => setWidth(el.clientWidth);
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  const rowClueCols = Math.max(1, ...puzzle.rows.map((r) => r.length || 1));
  const colClueRows = Math.max(1, ...puzzle.cols.map((c) => c.length || 1));
  const wideLayout = width >= 860;
  const availH = typeof window !== 'undefined' ? window.innerHeight - (wideLayout ? 290 : 320) : 600;
  const fitCell = (() => {
    const availW = (wideLayout ? width - 240 : width) - 16;
    const k = 0.62;
    let cell = Math.min(availW / (w + rowClueCols * k), availH / (h + colClueRows * k));
    if (cell * k < 14) cell = Math.min((availW - rowClueCols * 14) / w, (availH - colClueRows * 14) / h);
    return Math.max(11, Math.min(56, Math.floor(cell)));
  })();
  const canZoom = fitCell < 30;
  const cell = zoom && canZoom ? 34 : fitCell;
  const slot = Math.max(14, Math.round(cell * 0.62));
  const clueFont = Math.max(11, Math.min(18, Math.round(cell * 0.46)));
  // two-digit column clues must still fit inside one cell's width
  const wide = puzzle.cols.some((c) => c.some((n) => n >= 10));
  const colFont = wide ? Math.max(9, Math.min(clueFont, Math.floor(cell / 1.25))) : clueFont;

  // ----- new game -----
  const start = (d: DifficultyId = difficulty, src: Source = source) => {
    const p = daily ? dailyPuzzle(dailyDiff, dailyPuzzleSeed(ctx.game.id)) : newPuzzle(d, src, seen);
    setPuzzle(p);
    setMarks(new Array(p.w * p.h).fill(-1));
    setHistory([]);
    setHints(0);
    setSolved(false);
    setHint(null);
    setZoom(false);
    setTool('fill');
    timer.reset(0);
  };

  // ----- save -----
  const persist = (cur: Current | null, extra: Partial<Saved> = {}) => {
    if (ctx.inTutorial) return;
    ctx.save({ v: 1, source, difficulty, showMistakes, seen, current: cur, ...extra } satisfies Saved);
  };
  const tick = Math.floor(timer.ms / 5000);
  useEffect(() => {
    if (solved) return;
    persist({ difficulty, puzzle, marks, history: history.slice(-50), ms: timer.ms, hints });
  }, [marks, puzzle, showMistakes, source, tick]);

  // today's daily is already done: show the finished picture, not a fresh one
  useEffect(() => {
    if (!doneToday) return;
    ctx.showResult({ title: 'Today’s paper is done', body: `${puzzle.title}. ${dailyDoneBody(doneToday)}`, pose: 'bow', actions: [
      { label: 'Admire it', onClick: () => {} },
      { label: 'Everyday puzzles', primary: true, onClick: () => { location.hash = `#/play/${ctx.game.id}`; } },
    ] });
  }, []);

  // ----- toolbar -----
  useEffect(() => {
    if (ctx.inTutorial) return ctx.setToolbar(null);
    if (daily) {
      return ctx.setToolbar(
        <>
          <span class="muted small">Daily paper · {DIFFS.find((x) => x.id === dailyDiff)!.label} · the same for the whole house</span>
          <a class="btn btn--small" href={`#/play/${ctx.game.id}`}>Everyday puzzles</a>
        </>,
      );
    }
    ctx.setToolbar(
      <>
        <Segmented label="Difficulty" options={DIFFS} value={difficulty} onChange={(d) => { setDifficulty(d); start(d); }} />
        {difficulty !== 'expert' && (
          <Segmented label="Puzzle source" options={[{ id: 'pictures', label: 'Pictures' }, { id: 'random', label: 'Random' }]} value={source}
            onChange={(s) => { setSource(s); start(difficulty, s); }} />
        )}
        <button class="btn btn--small" onClick={() => start()}>New puzzle</button>
      </>,
    );
  }, [difficulty, source, seen]);

  // ----- committing -----
  const emitLines = (before: number[], after: number[]) => {
    for (let r = 0; r < h; r++) {
      const a = after.slice(r * w, r * w + w), b = before.slice(r * w, r * w + w);
      if (lineSatisfied(puzzle.rows[r], a) && !lineSatisfied(puzzle.rows[r], b)) ctx.emit(`row-done-${r}`);
    }
    for (let c = 0; c < w; c++) {
      const col = (m: number[]) => Array.from({ length: h }, (_, r) => m[r * w + c]);
      if (lineSatisfied(puzzle.cols[c], col(after)) && !lineSatisfied(puzzle.cols[c], col(before))) ctx.emit(`col-done-${c}`);
    }
    if (after.some((v, i) => v === 0 && before[i] !== 0)) ctx.emit('crossed');
  };
  const commit = (next: number[]) => {
    if (next.every((v, i) => v === marks[i])) return;
    setHistory((hs) => [...hs, marks]);
    setMarks(next);
    setHint(null);
    emitLines(marks, next);
    if (isSolved(puzzle, next)) win(next);
  };

  const win = (final: number[]) => {
    setSolved(true);
    setMarks(final.map((v) => (v === 1 ? 1 : -1)));
    ctx.emit('solved');
    if (ctx.inTutorial) return;
    const timeMs = timer.ms;
    const summary = ctx.record({ outcome: 'win', difficulty, timeMs, daily: daily ? todayKey() : undefined, counters: { hints, pictures: puzzle.id.startsWith('gen:') ? 0 : 1 } });
    const nextSeen = puzzle.id.startsWith('gen:') || seen.includes(puzzle.id) ? seen : [...seen, puzzle.id];
    setSeen(nextSeen);
    persist(null, { seen: nextSeen });
    setTimeout(() => {
      ctx.showResult({
        title: puzzle.title,
        body: `${puzzle.caption} Solved in ${fmtTime(timeMs)}${hints ? `, with ${hints} hint${hints > 1 ? 's' : ''}` : ''}. ${pickQuip()}`,
        summary,
        pose: 'cheer',
        actions: [
          { label: 'Admire it', onClick: () => {} },
          daily
            ? { label: 'Everyday puzzles', primary: true, onClick: () => { location.hash = `#/play/${ctx.game.id}`; } }
            : { label: 'Another puzzle', primary: true, onClick: () => start() },
        ],
      });
    }, 2200);
  };

  const undo = () => {
    if (!history.length || solved) return;
    setMarks(history[history.length - 1]);
    setHistory((hs) => hs.slice(0, -1));
    setHint(null);
    ctx.emit('undo');
  };
  const clearAll = () => {
    if (solved || marks.every((v) => v === -1)) return;
    setHistory((hs) => [...hs, marks]);
    setMarks(new Array(w * h).fill(-1));
    setHint(null);
  };

  // ----- hint -----
  useEffect(() => {
    ctx.setHint(() => {
      if (solved) return 'It is finished. Nothing left to do. Unsettling.';
      const hn = findHint(puzzle, marks);
      if (!hn) return 'No new step. Check the faded clues; you may be done. It happens. Rarely.';
      setHints((n) => n + 1);
      setHint(hn);
      if (hn.kind === 'mistake') setShowMistakes(true);
      return hn.text;
    });
    return () => ctx.setHint(null);
  }, [puzzle, marks, solved]);

  // ----- pointer -----
  const cellAt = (ev: PointerEvent): number | null => {
    const el = boardRef.current;
    if (!el) return null;
    const r = el.getBoundingClientRect();
    const c = Math.floor(((ev.clientX - r.left) / r.width) * w);
    const rr = Math.floor(((ev.clientY - r.top) / r.height) * h);
    if (c < 0 || rr < 0 || c >= w || rr >= h) return null;
    return rr * w + c;
  };
  const applyLine = (g: NonNullable<typeof gesture.current>, to: number) => {
    const sr = Math.floor(g.start / w), sc = g.start % w;
    const tr = Math.floor(to / w), tc = to % w;
    let axis = g.axis;
    if (!axis && to !== g.start) axis = Math.abs(tr - sr) > Math.abs(tc - sc) ? 'col' : 'row';
    g.axis = axis;
    const next = g.base.slice();
    const cells: number[] = [];
    if (!axis) cells.push(g.start);
    else if (axis === 'row') for (let c = Math.min(sc, tc); c <= Math.max(sc, tc); c++) cells.push(sr * w + c);
    else for (let r = Math.min(sr, tr); r <= Math.max(sr, tr); r++) cells.push(r * w + sc);
    for (const i of cells) {
      // only change squares that look like the first one did (never paint over the other mark)
      if (g.base[i] === g.only) next[i] = g.value;
    }
    return next;
  };
  const onDown = (ev: PointerEvent) => {
    if (solved || tool === 'pan') return;
    const i = cellAt(ev);
    if (i == null) return;
    ev.preventDefault();
    (ev.currentTarget as Element).setPointerCapture?.(ev.pointerId);
    const crossing = tool === 'cross' || ev.button === 2;
    const cur = marks[i];
    const mark = crossing ? 0 : 1;
    const value = cur === mark ? -1 : cur === -1 ? mark : mark;
    // when the first square already has the other mark, swap it (and only squares like it)
    const g = { start: i, value, base: marks.slice(), axis: null as 'row' | 'col' | null, only: cur, last: i };
    gesture.current = g;
    setLive(applyLine(g, i));
  };
  const onMove = (ev: PointerEvent) => {
    const i = cellAt(ev);
    if (ev.pointerType === 'mouse') setHover(i);
    const g = gesture.current;
    if (!g || i == null || i === g.last) return;
    g.last = i;
    setLive(applyLine(g, i));
  };
  const onUp = () => {
    const g = gesture.current;
    if (!g) return;
    gesture.current = null;
    const next = live ?? marks;
    setLive(null);
    commit(next);
  };

  // ----- keyboard -----
  const [cursor, setCursor] = useState<number | null>(null);
  const onKey = (ev: KeyboardEvent) => {
    if (solved) return;
    const cur = cursor ?? 0;
    const r = Math.floor(cur / w), c = cur % w;
    const mv: Record<string, [number, number]> = { ArrowUp: [-1, 0], ArrowDown: [1, 0], ArrowLeft: [0, -1], ArrowRight: [0, 1] };
    if (ev.key in mv) {
      ev.preventDefault();
      const [dr, dc] = mv[ev.key];
      const nr = Math.max(0, Math.min(h - 1, r + dr)), nc = Math.max(0, Math.min(w - 1, c + dc));
      setCursor(nr * w + nc);
      setHover(nr * w + nc);
    } else if (ev.key === ' ' || ev.key === 'Enter' || ev.key === 'x' || ev.key === 'X') {
      ev.preventDefault();
      const mark = ev.key === 'x' || ev.key === 'X' || tool === 'cross' ? 0 : 1;
      const next = marks.slice();
      next[cur] = marks[cur] === mark ? -1 : mark;
      setCursor(cur);
      commit(next);
    } else if ((ev.key === 'z' || ev.key === 'Z') && (ev.ctrlKey || ev.metaKey)) {
      ev.preventDefault();
      undo();
    }
  };

  const changeTool = (t: Tool) => {
    setTool(t);
    ctx.emit(`mode-${t}`);
  };

  // ----- derived -----
  const wrong = useMemo(() => new Set(showMistakes ? mistakes(puzzle, view).filter((i) => view[i] === 1) : []), [view, showMistakes, puzzle]);
  const hl = hover != null && !solved ? { r: Math.floor(hover / w), c: hover % w } : null;
  const rowLine = (r: number) => view.slice(r * w, r * w + w);
  const colLine = (c: number) => Array.from({ length: h }, (_, r) => view[r * w + c]);
  const filledCount = view.filter((v) => v === 1).length;
  const total = puzzle.cells.reduce((a, b) => a + b, 0);

  return (
    <div class={`nonogram ${solved ? 'nonogram--solved' : ''}`} ref={wrapRef}>
      <div class="nonogram-side">
      <div class="nonogram-bar">
        <div class="nonogram-tools" data-tut="tools">
          <Segmented label="Tool" value={tool} onChange={changeTool}
            options={[{ id: 'fill', label: 'Fill' }, { id: 'cross', label: 'Mark X' }, ...(zoom && canZoom ? [{ id: 'pan' as Tool, label: 'Move' }] : [])]} />
        </div>
        <div class="nonogram-controls" data-tut="controls">
          <button class="btn btn--small" onClick={undo} disabled={!history.length || solved} aria-label="Undo"><IconUndo /> Undo</button>
          <button class={`btn btn--small ${showMistakes ? 'nonogram-on' : ''}`} aria-pressed={showMistakes} onClick={() => setShowMistakes(!showMistakes)}
            title="Show squares that do not match the picture">
            Check{showMistakes && wrong.size ? ` (${wrong.size})` : ''}
          </button>
          {canZoom && (
            <button class="btn btn--small" aria-pressed={zoom} onClick={() => { setZoom(!zoom); if (zoom && tool === 'pan') setTool('fill'); }}>
              {zoom ? 'Fit' : 'Zoom'}
            </button>
          )}
          <button class="btn btn--small" onClick={clearAll} disabled={solved} aria-label="Clear board" title="Clear the board"><IconRefresh />{wideLayout ? ' Clear' : ''}</button>
        </div>
      </div>
      <div class="nonogram-status">
        {!ctx.inTutorial && <span><span class="nonogram-status__k">Time</span> {fmtTime(timer.ms)}</span>}
        <span><span class="nonogram-status__k">Filled</span> {filledCount}/{total}</span>
        <span class="nonogram-status__k">{w} × {h}</span>
      </div>
      </div>
      <div class="nonogram-main">
      <div class={`nonogram-title ${solved ? 'is-shown' : ''}`} aria-live="polite">
        {solved && (
          <>
            <strong>{puzzle.title}</strong>
            <em>{puzzle.caption}</em>
          </>
        )}
      </div>
      <div class={`nonogram-scroll ${zoom && canZoom ? 'is-zoomed' : ''}`}>
        <div
          class="nonogram-grid"
          style={{
            gridTemplateColumns: `${rowClueCols * slot + 8}px ${w * cell}px`,
            gridTemplateRows: `${colClueRows * slot + 6}px ${h * cell}px`,
            '--cell': `${cell}px`,
            '--slot': `${slot}px`,
            '--clue-font': `${clueFont}px`,
            '--col-font': `${colFont}px`,
          }}
        >
          <div class="nonogram-corner" />
          <div class="nonogram-colclues" data-tut="colclues">
            {puzzle.cols.map((clue, c) => {
              const line = colLine(c);
              const sat = satisfiedBlocks(clue, line);
              const done = lineSatisfied(clue, line);
              return (
                <div class={`nonogram-cc ${hl?.c === c ? 'is-hl' : ''} ${done ? 'is-done' : ''} ${c % 5 === 4 && c < w - 1 ? 'is-major' : ''} ${hint?.axis === 'col' && hint.index === c ? 'is-hint' : ''}`}>
                  {(clue.length ? clue : [0]).map((n, j) => <span class={sat[j] || done ? 'is-sat' : ''}>{n}</span>)}
                </div>
              );
            })}
          </div>
          <div class="nonogram-rowclues" data-tut="rowclues">
            {puzzle.rows.map((clue, r) => {
              const line = rowLine(r);
              const sat = satisfiedBlocks(clue, line);
              const done = lineSatisfied(clue, line);
              return (
                <div class={`nonogram-rc ${hl?.r === r ? 'is-hl' : ''} ${done ? 'is-done' : ''} ${r % 5 === 4 && r < h - 1 ? 'is-major' : ''} ${hint?.axis === 'row' && hint.index === r ? 'is-hint' : ''}`}>
                  {(clue.length ? clue : [0]).map((n, j) => <span class={sat[j] || done ? 'is-sat' : ''}>{n}</span>)}
                </div>
              );
            })}
          </div>
          <svg
            ref={boardRef}
            class={`nonogram-board tool-${tool}`}
            data-tut="board"
            viewBox={`0 0 ${w} ${h}`}
            width={w * cell}
            height={h * cell}
            tabIndex={0}
            role="application"
            aria-label={`Nonogram, ${w} by ${h}. ${filledCount} squares filled.`}
            onPointerDown={onDown}
            onPointerMove={onMove}
            onPointerUp={onUp}
            onPointerCancel={onUp}
            onPointerLeave={() => setHover(null)}
            onContextMenu={(e) => e.preventDefault()}
            onKeyDown={onKey}
            onBlur={() => setCursor(null)}
          >
            <rect width={w} height={h} class="nonogram-paper" />
            {hl && (
              <>
                <rect x={0} y={hl.r} width={w} height={1} class="nonogram-hl" />
                <rect x={hl.c} y={0} width={1} height={h} class="nonogram-hl" />
              </>
            )}
            {hint?.axis === 'row' && <rect x={0} y={hint.index!} width={w} height={1} class="nonogram-hintline" />}
            {hint?.axis === 'col' && <rect x={hint.index!} y={0} width={1} height={h} class="nonogram-hintline" />}
            {view.map((v, i) => {
              const x = i % w, y = Math.floor(i / w);
              if (v === 1)
                return (
                  <rect x={x + (solved ? 0 : 0.04)} y={y + (solved ? 0 : 0.04)} width={solved ? 1.01 : 0.92} height={solved ? 1.01 : 0.92} rx={solved ? 0 : 0.08}
                    class={`nonogram-fill ${wrong.has(i) ? 'is-wrong' : ''}`}
                    style={{ fill: solved ? puzzle.colours[i] : undefined, transitionDelay: solved ? `${(x + y) * 45}ms` : '0ms' }} />
                );
              if (v === 0)
                return <path d={`M${x + 0.3} ${y + 0.3}L${x + 0.7} ${y + 0.7}M${x + 0.7} ${y + 0.3}L${x + 0.3} ${y + 0.7}`} class="nonogram-x" />;
              return null;
            })}
            <g class="nonogram-lines">
              {Array.from({ length: w - 1 }, (_, i) => <line x1={i + 1} y1={0} x2={i + 1} y2={h} class={(i + 1) % 5 === 0 ? 'is-major' : ''} />)}
              {Array.from({ length: h - 1 }, (_, i) => <line x1={0} y1={i + 1} x2={w} y2={i + 1} class={(i + 1) % 5 === 0 ? 'is-major' : ''} />)}
            </g>
            <rect width={w} height={h} class="nonogram-frame" />
            {hint?.cells.map((i) => (
              <rect x={(i % w) + 0.06} y={Math.floor(i / w) + 0.06} width={0.88} height={0.88} rx={0.1}
                class={`nonogram-hintcell ${hint.kind === 'mistake' ? 'is-mistake' : hint.values?.[hint.cells.indexOf(i)] === 0 ? 'is-empty' : ''}`} />
            ))}
            {cursor != null && <rect x={(cursor % w) + 0.05} y={Math.floor(cursor / w) + 0.05} width={0.9} height={0.9} class="nonogram-cursor" />}
          </svg>
        </div>
      </div>
      </div>
    </div>
  );
}
