import { useEffect, useMemo, useRef, useState } from 'preact/hooks';
import type { GameContext } from '@/core/context';
import { dailyPuzzleSeed } from '@/core/daily';
import { randomSeed, todayKey } from '@/core/rng';
import { prefersReducedMotion } from '@/core/settings';
import { Segmented } from '@/ui/Segmented';
import { playSound } from '@/ui/sound';
import {
  CELLS, EMPTY, LEVELS, SIZE, bestMove, cellName, colOf, colourName, empties, levelById, move, newGame, reachable, rowOf,
  type LevelId, type MoveResult, type State,
} from './engine';
import { Marble } from './Marble';
import { TUTORIAL_STATE } from './tutorialBoard';
import './style.css';

type Mode = 'daily' | LevelId;

interface Play {
  mode: Mode;
  date?: string;
  s: State;
  hints: number;
  timeMs: number;
}
interface Saved {
  v: 1;
  mode: LevelId;
  games: Partial<Record<Mode, Play>>;
  lastDaily?: Play;
  best: Record<string, number>;
}

const DAILY_LEVEL: LevelId = 'classic';
const STEP_MS = 34;

const CLEAR_LINES = [
  'Gone. Marbles, like friends, vanish in fives.',
  'Removed. The board breathes. Briefly.',
  'A line. Swept away, as all things are.',
  'Five fewer. The board was getting ideas.',
  'Cleared. I shall not get attached to the next lot either.',
];
const BIG_LINES = [
  'More than five at once. Greed, rewarded. Rarely happens.',
  'A long line. I almost felt something.',
];
const LUCK_LINES = ['The new arrivals made a line on their own. Luck. Do not rely on it. I never have.'];
const FULL_WARN = 'Fewer than ten squares left. The walls close in. Choose carefully.';

function newPlay(mode: Mode): Play {
  if (mode === 'daily') {
    const date = todayKey();
    return { mode, date, s: newGame(DAILY_LEVEL, dailyPuzzleSeed('marbles', date)), hints: 0, timeMs: 0 };
  }
  return { mode, s: newGame(mode, randomSeed()), hints: 0, timeMs: 0 };
}

export default function Game({ ctx }: { ctx: GameContext }) {
  const tut = ctx.inTutorial;
  const saved = useMemo<Saved>(() => {
    const s = tut ? undefined : ctx.restore<Saved>();
    return s?.v === 1 ? s : { v: 1, mode: 'classic', games: {}, best: {} };
  }, []);
  const store = useRef<Saved>(saved);

  const [play, setPlay] = useState<Play>(() => {
    if (tut) return { mode: 'classic', s: TUTORIAL_STATE, hints: 0, timeMs: 0 };
    return openMode(ctx.daily ? 'daily' : saved.mode);
  });
  const playRef = useRef(play);
  playRef.current = play;
  const update = (p: Play) => {
    playRef.current = p;
    setPlay(p);
  };

  const [sel, setSel] = useState<number | null>(null);
  const [cursor, setCursor] = useState(40);
  /** show the keyboard cursor only once the arrow keys are used */
  const [kbd, setKbd] = useState(false);
  const [busy, setBusy] = useState(false);
  const busyRef = useRef(false);
  /** the marble in flight: its colour, where it is now, and where it left */
  const [fly, setFly] = useState<{ colour: number; at: number; from: number } | null>(null);
  const [vanish, setVanish] = useState<Set<number>>(new Set());
  const [fresh, setFresh] = useState<Set<number>>(new Set());
  const [hinted, setHinted] = useState<{ from: number; to: number } | null>(null);
  const [nope, setNope] = useState<number | null>(null);
  const [flash, setFlash] = useState<string | null>(null);
  const warned = useRef(false);
  const startRef = useRef(performance.now());
  const timers = useRef<number[]>([]);
  const later = (fn: () => void, ms: number) => {
    timers.current.push(window.setTimeout(fn, ms));
  };
  useEffect(() => () => timers.current.forEach(clearTimeout), []);

  function openMode(mode: Mode): Play {
    const s = store.current;
    if (mode === 'daily') {
      const today = todayKey();
      const g = s.games.daily;
      if (g && g.date === today && !g.s.over) return g;
      if (ctx.getDaily().history[today]) {
        if (s.lastDaily?.date === today) return s.lastDaily;
        const p = newPlay('daily');
        return { ...p, s: { ...p.s, over: true, score: ctx.getDaily().history[today].score ?? 0 } };
      }
      return newPlay('daily');
    }
    const g = s.games[mode];
    return g && !g.s.over ? g : newPlay(mode);
  }

  const elapsed = () => Math.round(performance.now() - startRef.current);
  const persist = (p: Play, extra: Partial<Saved> = {}) => {
    if (tut) return;
    const games = { ...store.current.games, [p.mode]: p.s.over ? undefined : { ...p, timeMs: p.timeMs + elapsed() } };
    store.current = { ...store.current, ...extra, games };
    ctx.save(store.current);
  };
  useEffect(() => {
    const save = () => !playRef.current.s.over && persist(playRef.current);
    window.addEventListener('pagehide', save);
    return () => {
      window.removeEventListener('pagehide', save);
      save();
    };
  }, []);

  const reset = () => {
    setSel(null);
    setHinted(null);
    setFly(null);
    setVanish(new Set());
    setFresh(new Set());
    warned.current = false;
  };

  const switchMode = (m: Mode) => {
    if (tut || busyRef.current) return;
    const cur = playRef.current;
    if (!cur.s.over && cur.s.moves) persist(cur);
    const p = openMode(m);
    startRef.current = performance.now();
    update(p);
    reset();
    if (m !== 'daily') store.current = { ...store.current, mode: m };
    persist(p);
    if (m === 'daily' && p.s.over) ctx.say("Today's board is already lost. Tomorrow brings another. It always does.", 'idle');
    else ctx.say(m === 'daily' ? "Today's board. Same marbles for everyone. Misery loves company." : levelById(m).blurb, 'idle');
  };

  const newBoard = () => {
    if (tut || busyRef.current) return;
    const m: Mode = playRef.current.mode === 'daily' ? store.current.mode : playRef.current.mode;
    const p = newPlay(m);
    startRef.current = performance.now();
    update(p);
    reset();
    store.current = { ...store.current, mode: m as LevelId };
    persist(p);
  };

  // ---- moving ----
  const reach = useMemo(() => (sel != null ? reachable(play.s.grid, sel) : new Set<number>()), [sel, play.s]);

  const say = (lines: string[], n: number) => lines[n % lines.length];

  const land = (p: Play, r: MoveResult) => {
    const s = r.state;
    const next: Play = { ...p, s };
    const rm = prefersReducedMotion();
    if (r.cleared.length) {
      playSound('ui-success');
      setVanish(new Set(r.cleared));
      setFlash(`+${r.gained}`);
      if (tut) ctx.emit('cleared');
      else if (r.cleared.length > 5) ctx.say(say(BIG_LINES, s.lines), 'cheer');
      else if (s.lines === 1 || s.lines % 4 === 0) ctx.say(say(CLEAR_LINES, s.lines), 'cheer');
    } else {
      playSound('piece-marble');
      setFresh(new Set(r.spawned));
      if (r.spawnCleared.length) {
        later(() => {
          playSound('ui-success');
          setVanish(new Set(r.spawnCleared));
          setFlash(`+${r.spawnGained}`);
          if (!tut) ctx.say(LUCK_LINES[0], 'think');
        }, rm ? 0 : 260);
      }
      if (tut) ctx.emit('spawned');
    }
    // show the line before it vanishes, then commit
    const grid = r.cleared.length ? p.s.grid.slice() : null;
    if (grid) {
      grid[r.path[r.path.length - 1]] = p.s.grid[r.path[0]];
      grid[r.path[0]] = EMPTY;
      update({ ...p, s: { ...p.s, grid } });
    } else if (r.spawnCleared.length) {
      // arrivals that make a line: show them on the board first
      const all = p.s.grid.slice();
      all[r.path[r.path.length - 1]] = all[r.path[0]];
      all[r.path[0]] = EMPTY;
      r.spawned.forEach((at, k) => (all[at] = p.s.next[k]));
      update({ ...p, s: { ...s, grid: all } });
    } else update(next);
    const settle = r.cleared.length || r.spawnCleared.length ? (rm ? 0 : r.spawnCleared.length ? 620 : 380) : 0;
    later(() => {
      update(next);
      setVanish(new Set());
      busyRef.current = false;
      setBusy(false);
      later(() => setFlash(null), 600);
      if (tut) return;
      if (s.over) return finish(next);
      persist(next);
      if (!warned.current && empties(s.grid).length < 10) {
        warned.current = true;
        ctx.say(FULL_WARN, 'oops');
      }
    }, settle);
  };

  const tryMove = (from: number, to: number) => {
    const p = playRef.current;
    const r = move(p.s, from, to);
    if (!r) {
      setNope(to);
      later(() => setNope(null), 360);
      playSound('puzzle-error');
      ctx.say('No clear path. Marbles roll across and down through empty squares. They do not jump. They lack ambition.', 'oops');
      return;
    }
    busyRef.current = true;
    setBusy(true);
    setSel(null);
    setHinted(null);
    setFresh(new Set());
    const colour = p.s.grid[from];
    if (prefersReducedMotion() || r.path.length < 2) return land(p, r);
    // roll along the path, one square at a time
    r.path.forEach((at, k) => later(() => setFly({ colour, at, from }), k * STEP_MS));
    later(() => {
      setFly(null);
      land(p, r);
    }, r.path.length * STEP_MS);
  };

  const tapCell = (i: number) => {
    const p = playRef.current;
    if (busyRef.current || p.s.over) return;
    setCursor(i);
    const v = p.s.grid[i];
    if (v !== EMPTY) {
      if (sel === i) {
        setSel(null);
        return;
      }
      setSel(i);
      playSound('click');
      if (tut) ctx.emit(`pick-${rowOf(i)}-${colOf(i)}`);
      return;
    }
    if (sel == null) {
      if (!tut) ctx.say('Tap a marble first, then the empty square it should roll to.', 'point');
      return;
    }
    tryMove(sel, i);
  };

  const finish = (p: Play) => {
    const timeMs = p.timeMs + elapsed();
    const { score, lines, biggest, moves } = p.s;
    const key = p.mode;
    const best = { ...store.current.best };
    const prev = best[key];
    const isBest = prev == null || score > prev;
    if (isBest) best[key] = score;
    const daily = p.mode === 'daily';
    const summary = ctx.record({
      outcome: daily || isBest ? 'win' : 'loss',
      difficulty: daily ? 'daily' : p.s.level,
      score,
      timeMs,
      counters: { gamesPlayed: 1, lines, marbleMoves: moves, hints: p.hints, ...(biggest > 5 ? { longLines: 1 } : {}) },
      ...(daily ? { daily: p.date, dailyDetail: `${score} pts` } : {}),
    });
    const done = { ...p, timeMs };
    persist(done, { best, ...(daily ? { lastDaily: done } : {}) });
    later(() => {
      const body = prev == null
        ? `${score} points from ${lines} ${lines === 1 ? 'line' : 'lines'}. Your first tally. It goes in the drawer.`
        : isBest
          ? `${score} points, beating your old best of ${prev}. I shall have it framed. Cheaply.`
          : `${score} points. Your best is still ${prev}. The board filled anyway. Boards do.`;
      ctx.showResult({
        title: 'The board is full',
        body,
        summary,
        pose: isBest ? 'cheer' : 'oops',
        actions: daily
          ? [{ label: 'Close', onClick: () => {} }, { label: 'Practise', primary: true, onClick: () => switchMode(store.current.mode) }]
          : [{ label: 'Close', onClick: () => {} }, { label: 'New board', primary: true, onClick: () => newBoard() }],
      });
    }, 700);
  };

  // ---- hint ----
  const hintFn = useRef<() => string | null>(() => null);
  hintFn.current = () => {
    const p = playRef.current;
    if (tut) ctx.emit('hint');
    if (p.s.over) return 'The board is full. No advice survives that. Start a new board.';
    const h = bestMove(p.s);
    if (!h) return 'Every marble is boxed in. There is nothing to be done. Familiar feeling.';
    setSel(h.from);
    setHinted({ from: h.from, to: h.to });
    const next = { ...p, hints: p.hints + 1 };
    update(next);
    persist(next);
    return h.text;
  };
  useEffect(() => {
    ctx.setHint(() => hintFn.current());
    return () => ctx.setHint(null);
  }, []);

  // ---- toolbar ----
  useEffect(() => {
    ctx.setToolbar(
      <div class="lm-bar" data-tut="modes">
        <Segmented
          label="Mode"
          options={[{ id: 'daily', label: 'Daily' }, ...LEVELS.map((l) => ({ id: l.id, label: l.label }))]}
          value={play.mode}
          onChange={(v) => switchMode(v as Mode)}
        />
        {play.mode !== 'daily' && <button class="btn btn--small" data-tut="new" onClick={newBoard}>New board</button>}
      </div>,
    );
  }, [play.mode]);

  // ---- keyboard ----
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.target instanceof HTMLInputElement || e.metaKey || e.ctrlKey || e.altKey) return;
      const r = rowOf(cursor), c = colOf(cursor);
      if (e.key === 'ArrowUp') setCursor(Math.max(0, r - 1) * SIZE + c);
      else if (e.key === 'ArrowDown') setCursor(Math.min(SIZE - 1, r + 1) * SIZE + c);
      else if (e.key === 'ArrowLeft') setCursor(r * SIZE + Math.max(0, c - 1));
      else if (e.key === 'ArrowRight') setCursor(r * SIZE + Math.min(SIZE - 1, c + 1));
      else if (e.key === 'Enter' || e.key === ' ') tapCell(cursor);
      else if (e.key === 'Escape') setSel(null);
      else return;
      e.preventDefault();
      setKbd(true);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  });

  // ---- render ----
  const p = play;
  const L = levelById(p.s.level);
  const best = store.current.best[p.mode];
  const free = empties(p.s.grid).length;
  const cells = [];
  for (let i = 0; i < CELLS; i++) {
    let v = p.s.grid[i];
    if (fly) {
      if (i === fly.from) v = EMPTY;
      if (i === fly.at) v = fly.colour;
    }
    const cls = [
      'lm-cell',
      sel === i ? 'is-sel' : '',
      sel != null && reach.has(i) ? 'is-reach' : '',
      hinted && (hinted.from === i || hinted.to === i) ? 'is-hint' : '',
      vanish.has(i) ? 'is-vanish' : '',
      fresh.has(i) ? 'is-fresh' : '',
      nope === i ? 'is-nope' : '',
      kbd && cursor === i ? 'is-cursor' : '',
    ].join(' ');
    const label = v === EMPTY ? `Empty, ${cellName(i)}` : `${colourName(v)} marble, ${cellName(i)}${sel === i ? ', picked up' : ''}`;
    cells.push(
      <button type="button" class={cls} data-i={i} data-tut={`cell-${rowOf(i)}-${colOf(i)}`} aria-label={label} onPointerDown={() => setKbd(false)} onClick={() => tapCell(i)} tabIndex={-1}>
        <span class="lm-hollow" />
        {v !== EMPTY && <Marble colour={v} class={fly && fly.at === i ? 'is-flying' : ''} />}
      </button>,
    );
  }

  return (
    <div class="lm" data-over={p.s.over ? '1' : undefined}>
      <div class="lm-status">
        <span class="lm-chip lm-chip--score" data-tut="score">
          {p.s.score} {p.s.score === 1 ? 'point' : 'points'}
          {best != null && !tut ? <span class="lm-best"> · best {best}</span> : null}
          {flash && <span class="lm-flash" key={flash + p.s.lines}>{flash}</span>}
        </span>
        <span class="lm-chip" data-tut="next" aria-label={`Next to arrive: ${p.s.next.map(colourName).join(', ')}`}>
          <span class="lm-next-label">Next</span>
          {p.s.next.map((c) => <Marble colour={c} class="lm-next" />)}
        </span>
      </div>

      <div class={`lm-board ${busy ? 'is-busy' : ''}`} data-tut="board" role="grid" aria-label={`Lost Marbles board, ${free} empty squares`} style={{ '--lm-n': SIZE } as never}>
        {cells}
      </div>

      <p class="lm-foot muted">
        {p.s.over
          ? (p.mode === 'daily' ? "Today's board is full. Come back tomorrow." : 'The board is full.')
          : `${p.mode === 'daily' ? `Daily ${p.date ?? ''} · ` : ''}${L.colours} colours · ${free} empty ${free === 1 ? 'square' : 'squares'} · ${p.s.lines} ${p.s.lines === 1 ? 'line' : 'lines'}`}
      </p>
      {p.s.over && !tut && (
        <div class="lm-actions">
          {p.mode === 'daily'
            ? <button class="btn btn--primary" onClick={() => switchMode(store.current.mode)}>Practise a board</button>
            : <button class="btn btn--primary" onClick={newBoard}>New board</button>}
        </div>
      )}
    </div>
  );
}
