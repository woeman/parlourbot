import { useEffect, useMemo, useRef, useState } from 'preact/hooks';
import type { GameContext } from '@/core/context';
import { Segmented } from '@/ui/Segmented';
import { useTimer } from '@/ui/useTimer';
import { fmtTime } from '@/ui/format';
import { IconUndo, IconRefresh } from '@/ui/icons';
import { randomSeed, todayKey } from '@/core/rng';
import { dailyDifficulty, dailyPuzzleSeed } from '@/core/daily';
import { withDailySlot, todaysDaily, dailyDoneBody } from './dailySlot';
import {
  type DifficultyId, type Puzzle, type PlayState, type Drag, type Mark,
  PALETTE, TUTORIAL_PUZZLE, generate, emptyPlay, startDrag, dragTo, dragView, stepsBetween,
  isComplete, isSolved, coverage, hint as findHint, applyRibbon,
} from './engine';
import './style.css';

const DIFFS: { id: DifficultyId; label: string }[] = [
  { id: 'easy', label: 'Easy' },
  { id: 'medium', label: 'Medium' },
  { id: 'hard', label: 'Hard' },
  { id: 'expert', label: 'Expert' },
];

interface Saved {
  v: 1;
  difficulty: DifficultyId;
  puzzle: Puzzle;
  paths: number[][];
  history: number[][][];
  moves: number;
  hints: number;
  ms: number;
  solved: boolean;
}

const PAD = 0.08;
const QUIPS = [
  'Nothing crossed. If only life were so tidy.',
  'Every square filled. Nature abhors a vacuum. So do I.',
  'Neatly done. I shall tie a black bow on it.',
  'Splendid. The ribbons serve no purpose. Splendid all the same.',
  'Done. I would offer cake. There is no cake.',
]
let worker: Worker | null = null;
let reqId = 0;
function makePuzzle(difficulty: DifficultyId, seed: number): Promise<Puzzle> {
  try {
    if (!worker && typeof Worker !== 'undefined') worker = new Worker(new URL('./worker.ts', import.meta.url), { type: 'module' });
  } catch {
    worker = null;
  }
  if (!worker) return Promise.resolve(generate(difficulty, seed));
  const id = ++reqId;
  const w = worker;
  return new Promise((resolve) => {
    const onMsg = (e: MessageEvent<{ id: number; puzzle: Puzzle }>) => {
      if (e.data.id !== id) return;
      w.removeEventListener('message', onMsg);
      resolve(e.data.puzzle);
    };
    w.addEventListener('message', onMsg);
    w.addEventListener('error', () => resolve(generate(difficulty, seed)), { once: true });
    w.postMessage({ id, difficulty, seed });
  });
}

export default function Game({ ctx: shell }: { ctx: GameContext }) {
  // the daily puzzle has its own save slot, so an everyday save never stands in for it
  const ctx = useMemo(() => withDailySlot(shell), [shell]);
  const daily = ctx.daily;
  const doneToday = useMemo(() => todaysDaily(ctx), []);
  const dailyDiff = (dailyDifficulty(DIFFS.map((d) => d.id)) ?? 'medium') as DifficultyId;
  const saved = useMemo(() => (ctx.inTutorial || doneToday ? undefined : ctx.restore<Saved>()), []);
  const valid = saved && saved.v === 1 && saved.puzzle?.dots;
  const [difficulty, setDifficulty] = useState<DifficultyId>(daily ? dailyDiff : valid ? saved!.difficulty : 'easy');
  const [puzzle, setPuzzle] = useState<Puzzle | null>(ctx.inTutorial ? TUTORIAL_PUZZLE : valid ? saved!.puzzle : null);
  const [play, setPlay] = useState<PlayState>(() =>
    ctx.inTutorial ? emptyPlay(TUTORIAL_PUZZLE) : valid ? { paths: saved!.paths } : { paths: [] });
  const [history, setHistory] = useState<number[][][]>(valid ? saved!.history ?? [] : []);
  const [moves, setMoves] = useState(valid ? saved!.moves : 0);
  const [hints, setHints] = useState(valid ? saved!.hints ?? 0 : 0);
  const [solved, setSolved] = useState(valid ? !!saved!.solved : false);
  const [drag, setDrag] = useState<Drag | null>(null);
  const [flash, setFlash] = useState<number | null>(null);
  const [cursor, setCursor] = useState<number | null>(null);
  const timer = useTimer(!!puzzle && !solved && !ctx.inTutorial, valid ? saved!.ms : 0);
  const svgRef = useRef<SVGSVGElement>(null);
  const dragRef = useRef<Drag | null>(null);
  const lastCell = useRef<number | null>(null);

  const newGame = (d: DifficultyId = difficulty) => {
    setPuzzle(null);
    setDrag(null);
    dragRef.current = null;
    if (daily) d = dailyDiff;
    makePuzzle(d, daily ? dailyPuzzleSeed(ctx.game.id) : randomSeed()).then((p) => {
      const finished = daily && !!doneToday;
      setPuzzle(p);
      setPlay(finished ? { paths: p.solution.map((x) => x.slice()) } : emptyPlay(p));
      setHistory([]);
      setMoves(0);
      setHints(0);
      setSolved(finished);
      timer.reset(finished ? doneToday!.timeMs ?? 0 : 0);
      if (finished) {
        // today's daily is already done: show the tied ribbons, not a fresh puzzle
        ctx.showResult({ title: 'Today’s paper is done', body: dailyDoneBody(doneToday!), pose: 'bow', actions: [
          { label: 'Admire it', onClick: () => {} },
          { label: 'Everyday puzzles', primary: true, onClick: () => { location.hash = `#/play/${ctx.game.id}`; } },
        ] });
      }
    });
  };

  useEffect(() => {
    if (!puzzle) newGame(difficulty);
  }, []);

  // ----- saving -----
  const saveNow = () => {
    if (ctx.inTutorial || !puzzle) return;
    if (solved) return;
    ctx.save({ v: 1, difficulty, puzzle, paths: play.paths, history: history.slice(-60), moves, hints, ms: timer.ms, solved } satisfies Saved);
  };
  useEffect(saveNow, [play, puzzle]);
  const tick = Math.floor(timer.ms / 5000);
  useEffect(saveNow, [tick]);

  // ----- committing a change -----
  const commit = (next: PlayState, opts: { hint?: boolean } = {}) => {
    if (!puzzle) return;
    const before = play;
    const changed = JSON.stringify(before.paths) !== JSON.stringify(next.paths);
    if (!changed) return;
    setHistory((h) => [...h, before.paths]);
    setPlay(next);
    const m2 = moves + (opts.hint ? 0 : 1);
    const h2 = hints + (opts.hint ? 1 : 0);
    setMoves(m2);
    setHints(h2);
    next.paths.forEach((path, k) => {
      if (isComplete(puzzle, path, k) && !isComplete(puzzle, before.paths[k], k)) ctx.emit(`connected-${k}`);
      if (path.length < before.paths[k].length && !opts.hint && dragRef.current && dragRef.current.colour !== k) ctx.emit('cut');
    });
    if (isSolved(puzzle, next)) win(m2, h2);
  };

  const win = (moves: number, hints: number) => {
    setSolved(true);
    ctx.emit('solved');
    if (ctx.inTutorial) return;
    const timeMs = timer.ms;
    const summary = ctx.record({ outcome: 'win', difficulty, timeMs, daily: daily ? todayKey() : undefined, counters: { hints, moves } });
    ctx.save(undefined);
    setTimeout(() => {
      ctx.showResult({
        title: 'Every ribbon tied.',
        body: `A ${puzzle!.size} by ${puzzle!.size} puzzle in ${fmtTime(timeMs)}, with ${moves} move${moves === 1 ? '' : 's'}${hints ? ` and ${hints} hint${hints > 1 ? 's' : ''}` : ''}. ${QUIPS[Math.floor(Math.random() * QUIPS.length)]}`,
        summary,
        pose: 'cheer',
        actions: [
          { label: 'Admire it', onClick: () => {} },
          daily
            ? { label: 'Everyday puzzles', primary: true, onClick: () => { location.hash = `#/play/${ctx.game.id}`; } }
            : { label: 'Another puzzle', primary: true, onClick: () => newGame() },
        ],
      });
    }, 700);
  };

  const undo = () => {
    if (!history.length || solved) return;
    const prev = history[history.length - 1];
    setHistory((h) => h.slice(0, -1));
    setPlay({ paths: prev });
    setMoves((m) => m + 1);
    ctx.emit('undo');
  };
  const reset = () => {
    if (!puzzle || solved) return;
    if (play.paths.every((p) => !p.length)) return;
    setHistory((h) => [...h, play.paths]);
    setPlay(emptyPlay(puzzle));
    setMoves((m) => m + 1);
    ctx.emit('reset');
  };

  // ----- hint -----
  useEffect(() => {
    ctx.setHint(() => {
      if (!puzzle) return 'One moment. Still drawing the puzzle. Slowly, as is my way.';
      if (solved) return 'It is finished. Enjoy it. These moments pass.';
      const h = findHint(puzzle, play);
      if (!h) return 'Every ribbon is right. Make sure each reaches its partner. They hate being apart.';
      commit(applyRibbon(puzzle, play, h.colour), { hint: true });
      setFlash(h.colour);
      setTimeout(() => setFlash(null), 1600);
      return h.text;
    });
    return () => ctx.setHint(null);
  }, [puzzle, play, solved, moves, hints]);

  // ----- toolbar -----
  useEffect(() => {
    if (ctx.inTutorial) {
      ctx.setToolbar(null);
      return;
    }
    if (daily) {
      ctx.setToolbar(
        <>
          <span class="muted small">Daily paper · {DIFFS.find((x) => x.id === dailyDiff)!.label} · the same for the whole house</span>
          <a class="btn btn--small" href={`#/play/${ctx.game.id}`}>Everyday puzzles</a>
        </>,
      );
      return;
    }
    ctx.setToolbar(
      <>
        <Segmented label="Difficulty" options={DIFFS} value={difficulty} onChange={(d) => { setDifficulty(d); newGame(d); }} />
        <button class="btn btn--small" onClick={() => newGame()}>New puzzle</button>
      </>,
    );
  }, [difficulty, puzzle]);

  // ----- pointer input -----
  const cellAt = (ev: PointerEvent): number | null => {
    const svg = svgRef.current;
    if (!svg || !puzzle) return null;
    const r = svg.getBoundingClientRect();
    // the viewBox has a PAD margin round the grid
    const span = puzzle.size + 2 * PAD;
    const x = ((ev.clientX - r.left) / r.width) * span - PAD;
    const y = ((ev.clientY - r.top) / r.height) * span - PAD;
    if (x < 0 || y < 0 || x >= puzzle.size || y >= puzzle.size) return null;
    return Math.floor(y) * puzzle.size + Math.floor(x);
  };
  const extend = (d: Drag, cell: number): Drag => {
    if (!puzzle) return d;
    if (d.path.includes(cell)) return dragTo(puzzle, d, cell);
    let cur = d;
    for (const step of stepsBetween(puzzle.size, cur.path[cur.path.length - 1], cell)) {
      const nx = dragTo(puzzle, cur, step);
      if (nx === cur) break;
      cur = nx;
    }
    return cur;
  };
  const onDown = (ev: PointerEvent) => {
    if (!puzzle || solved) return;
    const cell = cellAt(ev);
    if (cell == null) return;
    const d = startDrag(puzzle, play, cell);
    if (!d) return;
    ev.preventDefault();
    (ev.currentTarget as Element).setPointerCapture?.(ev.pointerId);
    dragRef.current = d;
    lastCell.current = cell;
    setDrag(d);
  };
  const onMove = (ev: PointerEvent) => {
    const d = dragRef.current;
    if (!d) return;
    const cell = cellAt(ev);
    if (cell == null || cell === lastCell.current) return;
    lastCell.current = cell;
    const nx = extend(d, cell);
    if (nx !== d) {
      dragRef.current = nx;
      setDrag(nx);
    }
  };
  const onUp = () => {
    const d = dragRef.current;
    if (!d || !puzzle) return;
    commit({ paths: dragView(puzzle, d) });
    dragRef.current = null;
    setDrag(null);
  };

  // ----- keyboard: arrows move a cursor; Enter/Space picks up and puts down -----
  const onKey = (ev: KeyboardEvent) => {
    if (!puzzle || solved) return;
    const n = puzzle.size;
    const cur = cursor ?? puzzle.dots[0][0];
    const dirs: Record<string, number> = { ArrowUp: -n, ArrowDown: n, ArrowLeft: -1, ArrowRight: 1 };
    if (ev.key in dirs) {
      ev.preventDefault();
      const r = Math.floor(cur / n), c = cur % n;
      const nr = r + (ev.key === 'ArrowUp' ? -1 : ev.key === 'ArrowDown' ? 1 : 0);
      const nc = c + (ev.key === 'ArrowLeft' ? -1 : ev.key === 'ArrowRight' ? 1 : 0);
      if (nr < 0 || nc < 0 || nr >= n || nc >= n) return;
      const to = nr * n + nc;
      setCursor(to);
      if (dragRef.current) {
        const nx = extend(dragRef.current, to);
        dragRef.current = nx;
        setDrag(nx);
        if (isComplete(puzzle, nx.path, nx.colour)) onUp();
      }
    } else if (ev.key === 'Enter' || ev.key === ' ') {
      ev.preventDefault();
      if (dragRef.current) onUp();
      else {
        const d = startDrag(puzzle, play, cur);
        if (d) {
          dragRef.current = d;
          setDrag(d);
        }
      }
      setCursor(cur);
    } else if (ev.key === 'Escape' && dragRef.current) {
      dragRef.current = null;
      setDrag(null);
    } else if ((ev.key === 'z' || ev.key === 'Z') && (ev.ctrlKey || ev.metaKey)) {
      ev.preventDefault();
      undo();
    }
  };

  if (!puzzle) {
    return (
      <div class="ribbons ribbons--loading">
        <div class="ribbons-loading">
          <div class="ribbons-loading__spool" aria-hidden="true" />
          <p>Podrick is drawing up a fresh puzzle… against his better judgement.</p>
        </div>
      </div>
    );
  }

  const view = drag ? dragView(puzzle, drag) : play.paths;
  const n = puzzle.size;
  const cov = coverage(puzzle, { paths: view });
  const done = view.filter((p, k) => isComplete(puzzle, p, k)).length;

  return (
    <div class={`ribbons ${solved ? 'ribbons--solved' : ''}`}>
      <div class="ribbons-side">
      <div class="ribbons-stats" data-tut="stats">
        <Stat label="Ribbons" value={`${done}/${puzzle.dots.length}`} />
        <Stat label="Filled" value={`${Math.round(cov * 100)}%`} />
        <Stat label="Moves" value={String(moves)} />
        {!ctx.inTutorial && <Stat label="Time" value={fmtTime(timer.ms)} />}
        <div class="ribbons-meter" aria-hidden="true">
          <div class="ribbons-meter__fill" style={{ width: `${(cov * 100).toFixed(1)}%` }} />
        </div>
      </div>
      <div class="ribbons-controls" data-tut="controls">
        <button class="btn btn--small" onClick={undo} disabled={!history.length || solved} aria-label="Undo">
          <IconUndo /> Undo
        </button>
        <button class="btn btn--small" onClick={reset} disabled={solved || play.paths.every((p) => !p.length)} aria-label="Reset">
          <IconRefresh /> Reset
        </button>
      </div>
      </div>
      <div class="ribbons-boardwrap">
        <svg
          ref={svgRef}
          class="ribbons-board"
          data-tut="board"
          viewBox={`${-PAD} ${-PAD} ${n + 2 * PAD} ${n + 2 * PAD}`}
          role="application"
          aria-label={`Ribbons puzzle, ${n} by ${n}. ${done} of ${puzzle.dots.length} ribbons joined, ${Math.round(cov * 100)} percent filled.`}
          tabIndex={0}
          onPointerDown={onDown}
          onPointerMove={onMove}
          onPointerUp={onUp}
          onPointerCancel={onUp}
          onKeyDown={onKey}
          onBlur={() => setCursor(null)}
        >
          <rect x={0} y={0} width={n} height={n} rx={0.12} class="ribbons-paper" />
          {/* tinted cells */}
          {view.map((path, k) =>
            path.length >= 2
              ? path.map((c) => (
                  <rect x={c % n + 0.03} y={Math.floor(c / n) + 0.03} width={0.94} height={0.94} rx={0.1}
                    fill={PALETTE[k].colour} class="ribbons-tint" />
                ))
              : null,
          )}
          {/* grid */}
          <g class="ribbons-grid">
            {Array.from({ length: n - 1 }, (_, i) => (
              <>
                <line x1={i + 1} y1={0} x2={i + 1} y2={n} />
                <line x1={0} y1={i + 1} x2={n} y2={i + 1} />
              </>
            ))}
          </g>
          <rect x={0} y={0} width={n} height={n} rx={0.12} class="ribbons-frame" />
          {/* ribbons */}
          {view.map((path, k) => {
            if (path.length < 2) return null;
            const d = path.map((c, i) => `${i ? 'L' : 'M'}${(c % n) + 0.5} ${Math.floor(c / n) + 0.5}`).join(' ');
            const pal = PALETTE[k];
            const complete = isComplete(puzzle, path, k);
            return (
              <g class={`ribbons-ribbon ${complete ? 'is-complete' : ''} ${flash === k ? 'is-flash' : ''}`}>
                <path d={d} stroke={pal.ink} class="ribbons-ribbon__ink" />
                <path d={d} stroke={pal.colour} class="ribbons-ribbon__body" />
                <path d={d} class="ribbons-ribbon__shine" />
              </g>
            );
          })}
          {/* drag head */}
          {drag && drag.path.length > 0 && (() => {
            const h = drag.path[drag.path.length - 1];
            return <circle cx={(h % n) + 0.5} cy={Math.floor(h / n) + 0.5} r={0.46} fill={PALETTE[drag.colour].colour} class="ribbons-head" />;
          })()}
          {/* dots */}
          {puzzle.dots.map(([a, b], k) =>
            [a, b].map((c, j) => (
              <Dot cx={(c % n) + 0.5} cy={Math.floor(c / n) + 0.5} k={k}
                complete={isComplete(puzzle, view[k] ?? [], k)} tut={j === 0 ? `dot-${k}` : undefined} />
            )),
          )}
          {cursor != null && <rect x={cursor % n + 0.04} y={Math.floor(cursor / n) + 0.04} width={0.92} height={0.92} rx={0.12} class="ribbons-cursor" />}
        </svg>
      </div>
    </div>
  );
}

function Stat({ label, value }: { label: string; value: string }) {
  return (
    <div class="ribbons-stat">
      <span class="ribbons-stat__label">{label}</span>
      <span class="ribbons-stat__value">{value}</span>
    </div>
  );
}

function Dot({ cx, cy, k, complete, tut }: { cx: number; cy: number; k: number; complete: boolean; tut?: string }) {
  const pal = PALETTE[k];
  return (
    <g class={`ribbons-dot ${complete ? 'is-complete' : ''}`} data-tut={tut} transform={`translate(${cx} ${cy})`}>
      <circle r={0.37} fill={pal.colour} stroke={pal.ink} stroke-width={0.055} />
      <MarkShape mark={pal.mark} />
    </g>
  );
}

function MarkShape({ mark }: { mark: Mark }) {
  const f = { style: { fill: 'var(--surface)', stroke: 'none' } };
  switch (mark) {
    case 'circle':
      return <circle r={0.11} {...f} />;
    case 'square':
      return <rect x={-0.11} y={-0.11} width={0.22} height={0.22} {...f} />;
    case 'triangle':
      return <path d="M0 -0.15 L0.14 0.1 L-0.14 0.1 Z" {...f} />;
    case 'diamond':
      return <path d="M0 -0.15 L0.14 0 L0 0.15 L-0.14 0 Z" {...f} />;
    case 'plus':
      return <path d="M-0.04 -0.15h0.08v0.11h0.11v0.08h-0.11v0.11h-0.08v-0.11h-0.11v-0.08h0.11z" {...f} />;
    case 'bar':
      return <rect x={-0.15} y={-0.045} width={0.3} height={0.09} rx={0.03} {...f} />;
    case 'ring':
      return <circle r={0.11} style={{ fill: 'none', stroke: 'var(--surface)' }} stroke-width={0.06} />;
  }
}
