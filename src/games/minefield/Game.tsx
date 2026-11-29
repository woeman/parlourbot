import { useEffect, useMemo, useRef, useState } from 'preact/hooks';
import type { GameContext } from '@/core/context';
import { getStats } from '@/core/profiles';
import { mulberry32, randomSeed, todayKey } from '@/core/rng';
import { dailyDifficulty, dailyPuzzleSeed } from '@/core/daily';
import { withDailySlot, todaysDaily, dailyDoneBody } from './dailySlot';
import { Segmented } from '@/ui/Segmented';
import { Modal } from '@/ui/Modal';
import { useTimer } from '@/ui/useTimer';
import { fmtTime } from '@/ui/format';
import {
  LEVELS, MAX_DENSITY, COVERED, OPEN, FLAG, chordTargets, clampCustom, findHint, floodOpen, generate, geometry,
  isWon, makeBoard, type Board,
} from './engine';
import { TUTORIAL_BOARD } from './tutorialBoard';
import './style.css';

type LevelId = 'beginner' | 'intermediate' | 'expert' | 'custom';
type Status = 'ready' | 'playing' | 'won' | 'lost';

interface Game {
  level: LevelId;
  w: number;
  h: number;
  count: number;
  mines: number[] | null; // null until the first tap
  state: number[]; // COVERED / OPEN / FLAG per cell
  status: Status;
  timeMs: number;
  exploded: number;
}
interface Saved {
  v: 1;
  level: LevelId;
  custom: { w: number; h: number; mines: number };
  game?: Game;
}

const LONG_PRESS_MS = 380;
const MOVE_TOL = 10;

function isPhonePortrait() {
  return typeof window !== 'undefined' && window.innerWidth < 700 && window.innerHeight > window.innerWidth;
}

function newGame(level: LevelId, custom: Saved['custom']): Game {
  let w: number, h: number, count: number;
  if (level === 'custom') ({ w, h, mines: count } = clampCustom(custom.w, custom.h, custom.mines));
  else ({ w, h, mines: count } = LEVELS.find((l) => l.id === level)!);
  // tall phones: lay wide boards on their side
  if (w > h && isPhonePortrait() && w > 16) [w, h] = [h, w];
  return { level, w, h, count, mines: null, state: Array(w * h).fill(COVERED), status: 'ready', timeMs: 0, exploded: -1 };
}

/**
 * Today's daily field: the same mines for the whole house. Mines are laid in the standard
 * orientation from the daily seed with the centre square guaranteed safe and already opened
 * (so nobody's first tap decides the board), then turned on its side for tall phones.
 */
const DAILY_LEVELS: LevelId[] = ['beginner', 'intermediate', 'expert'];
function dailyGame(level: LevelId, seed: number, finished?: { outcome?: string }): Game {
  let { w, h, mines: count } = LEVELS.find((l) => l.id === level)!;
  const first = Math.floor(h / 2) * w + Math.floor(w / 2);
  let mines = generate(w, h, count, first, mulberry32(seed)).mines;
  let start = first;
  if (w > h && isPhonePortrait() && w > 16) {
    const tr = (i: number) => (i % w) * h + Math.floor(i / w);
    mines = mines.map(tr).sort((a, b) => a - b);
    start = tr(first);
    [w, h] = [h, w];
  }
  const b = makeBoard(w, h, mines);
  const st = new Uint8Array(w * h).fill(COVERED);
  floodOpen(b, st, start);
  const g: Game = { level, w, h, count, mines, state: [...st], status: 'ready', timeMs: 0, exploded: -1 };
  if (finished) {
    // already done today: show how it ended
    if (finished.outcome === 'win') return { ...g, status: 'won', state: g.state.map((_, i) => (b.mines[i] ? FLAG : OPEN)) };
    return { ...g, status: 'lost' };
  }
  return g;
}

export default function Game({ ctx: shell }: { ctx: GameContext }) {
  // the daily field has its own save slot, so an everyday save never stands in for it
  const ctx = useMemo(() => withDailySlot(shell), [shell]);
  const tut = ctx.inTutorial;
  const daily = ctx.daily;
  const doneToday = useMemo(() => todaysDaily(ctx), []);
  const dailyLevel = (dailyDifficulty(DAILY_LEVELS) ?? 'beginner') as LevelId;
  const saved = useMemo(() => (tut || doneToday ? undefined : ctx.restore<Saved>()), []);
  const [level, setLevel] = useState<LevelId>(daily ? dailyLevel : saved?.level ?? 'beginner');
  const [custom, setCustom] = useState(saved?.custom ?? { w: 20, h: 12, mines: 40 });
  const [game, setGame] = useState<Game>(() => {
    if (tut) {
      const T = TUTORIAL_BOARD;
      return { level: 'beginner', w: T.w, h: T.h, count: T.mines.length, mines: T.mines, state: Array(T.w * T.h).fill(COVERED), status: 'ready', timeMs: 0, exploded: -1 };
    }
    if (saved?.game && saved.game.status !== 'won' && saved.game.status !== 'lost') return saved.game;
    if (daily) return { ...dailyGame(dailyLevel, dailyPuzzleSeed(ctx.game.id), doneToday), timeMs: doneToday?.timeMs ?? 0 };
    return newGame(saved?.level ?? 'beginner', saved?.custom ?? { w: 20, h: 12, mines: 40 });
  });
  const [mode, setMode] = useState<'dig' | 'flag'>('dig');
  const [fresh, setFresh] = useState<Map<number, number>>(new Map());
  const [hint, setHintCells] = useState<{ cell?: number; sources: number[] } | null>(null);
  const [cursor, setCursor] = useState(-1);
  const [showCustom, setShowCustom] = useState(false);
  const [note, setNote] = useState<string | null>(null);
  const [cellPx, setCellPx] = useState(32);
  const [fitPx, setFitPx] = useState(32);
  const wrapRef = useRef<HTMLDivElement>(null);
  const timer = useTimer(game.status === 'playing' && !tut, game.timeMs);
  const hintsUsed = useRef(0);
  const gameRef = useRef(game);
  gameRef.current = game;
  const timeRef = useRef(timer.ms);
  timeRef.current = timer.ms;

  const board: Board | null = useMemo(() => (game.mines ? makeBoard(game.w, game.h, game.mines) : null), [game.mines, game.w, game.h]);
  const flags = game.state.filter((v) => v === FLAG).length;

  // ---- sizing: fit the width, allow zooming in ----
  useEffect(() => {
    const measure = () => {
      const el = wrapRef.current;
      if (!el) return;
      const avail = el.parentElement!.clientWidth - 16;
      // fit the width, and on roomy screens the height too (but never below 24px for that)
      const fitH = Math.floor((window.innerHeight - 250) / game.h);
      const fit = Math.max(14, Math.min(40, Math.floor(avail / game.w), Math.max(24, fitH)));
      setFitPx(fit);
      setCellPx(fit);
    };
    measure();
    window.addEventListener('resize', measure);
    return () => window.removeEventListener('resize', measure);
  }, [game.w, game.h]);
  const zoomMax = Math.max(fitPx, 44);
  // keep the middle of the view steady while zooming
  const prevPx = useRef(cellPx);
  useEffect(() => {
    const el = wrapRef.current;
    const before = prevPx.current;
    prevPx.current = cellPx;
    if (!el || before === cellPx) return;
    const r = cellPx / before;
    const cx = el.scrollLeft + el.clientWidth / 2;
    const cy = el.scrollTop + el.clientHeight / 2;
    requestAnimationFrame(() => {
      el.scrollLeft = cx * r - el.clientWidth / 2;
      el.scrollTop = cy * r - el.clientHeight / 2;
    });
  }, [cellPx]);
  const canZoom = fitPx < 34;

  // ---- persistence ----
  const persist = (g: Game, lv = level, cu = custom) => {
    if (tut) return;
    const done = g.status === 'won' || g.status === 'lost';
    ctx.save({ v: 1, level: lv, custom: cu, game: done ? undefined : { ...g, timeMs: Math.round(timeRef.current) } } satisfies Saved);
  };
  useEffect(() => {
    const save = () => persist(gameRef.current);
    window.addEventListener('pagehide', save);
    const id = setInterval(() => gameRef.current.status === 'playing' && save(), 5000);
    return () => {
      window.removeEventListener('pagehide', save);
      clearInterval(id);
      save();
    };
  }, [level, custom]);

  const start = (lv: LevelId = level, cu = custom) => {
    if (daily) { location.hash = `#/play/${ctx.game.id}`; return; } // one daily field a day
    const g = newGame(lv, cu);
    setGame(g);
    setFresh(new Map());
    setHintCells(null);
    hintsUsed.current = 0;
    timer.reset(0);
    persist(g, lv, cu);
  };

  // ---- moves ----
  const finish = (g: Game, won: boolean) => {
    const timeMs = Math.round(timeRef.current);
    if (tut) {
      if (won) ctx.emit('won');
      return;
    }
    const summary = ctx.record({
      outcome: won ? 'win' : 'loss',
      difficulty: g.level,
      timeMs,
      daily: daily ? todayKey() : undefined,
      counters: { hints: hintsUsed.current, ...(won && hintsUsed.current === 0 ? { cleanWins: 1 } : {}) },
    });
    hintsUsed.current = 0;
    const label = g.level === 'custom' ? `Custom ${g.w}×${g.h}` : LEVELS.find((l) => l.id === g.level)!.label;
    setTimeout(() => {
      if (won) {
        const best = getStats('minefield').bestTimes[g.level];
        ctx.showResult({
          title: 'Field cleared',
          body: `${label} in ${fmtTime(timeMs)}. Not one explosion. Most unlike this house.${best != null && !summary.newBestTime ? ` Your best is ${fmtTime(best)}.` : ''}`,
          summary,
          pose: 'cheer',
          actions: [{ label: 'Close', onClick: () => {} }, { label: daily ? 'Everyday fields' : 'Another field', primary: true, onClick: () => start(g.level) }],
        });
      } else {
        ctx.showResult({
          title: 'Kaboom.',
          body: 'The mine has gone off. I did mention it might. There was always a safe way through; the lightbulb can show you next time.',
          summary,
          pose: 'oops',
          actions: [{ label: 'Survey the damage', onClick: () => {} }, { label: daily ? 'Everyday fields' : 'Try again', primary: true, onClick: () => start(g.level) }],
        });
      }
    }, won ? 700 : 900);
  };

  const openCells = (g: Game, b: Board, cells: number[], from: number) => {
    if (tut && cells.some((c) => b.mines[c] && g.state[c] === COVERED)) {
      setNote('Careful! That is a mine. I caught you this once. Life will not. Try the lightbulb.');
      return g;
    }
    setNote(null);
    const st = Uint8Array.from(g.state);
    const fr = new Map<number, number>();
    let boom = -1;
    for (const c of cells) {
      if (st[c] !== COVERED) continue;
      if (b.mines[c]) {
        boom = c;
        st[c] = OPEN;
        continue;
      }
      for (const { cell, d } of floodOpen(b, st, c)) fr.set(cell, d + (c === from ? 0 : 1));
    }
    let status: Status = g.status === 'ready' ? 'playing' : g.status;
    if (boom >= 0) status = 'lost';
    else if (isWon(b, st)) status = 'won';
    const next: Game = { ...g, state: [...st], status, exploded: boom, timeMs: Math.round(timeRef.current) };
    if (status === 'won') {
      // flag the remaining mines for a tidy finish
      next.state = next.state.map((v, i) => (b.mines[i] ? FLAG : v));
    }
    setFresh(fr);
    setTimeout(() => setFresh((f) => (f === fr ? new Map() : f)), 1200);
    setGame(next);
    setHintCells(null);
    persist(next);
    if (status === 'won' || status === 'lost') finish(next, status === 'won');
    return next;
  };

  const reveal = (c: number) => {
    const g = gameRef.current;
    if (g.status === 'won' || g.status === 'lost') return;
    if (g.state[c] === FLAG) return;
    let mines = g.mines;
    let gg = g;
    if (!mines) {
      const r = generate(g.w, g.h, g.count, c, mulberry32(randomSeed()), { maxMs: 4000 });
      mines = r.mines;
      gg = { ...g, mines };
    }
    const b = makeBoard(gg.w, gg.h, mines);
    if (gg.state[c] === OPEN) {
      const t = chordTargets(b, Uint8Array.from(gg.state), c);
      if (!t) return;
      openCells(gg, b, t, c);
      if (tut) ctx.emit(`chord-${c}`);
      return;
    }
    if (tut && gg.status === 'ready' && c !== TUTORIAL_BOARD.first) return; // lesson starts on the glowing square
    openCells(gg, b, [c], c);
    if (tut) ctx.emit(`open-${c}`);
  };

  const toggleFlag = (c: number) => {
    const g = gameRef.current;
    if (g.status !== 'playing') return;
    if (g.state[c] === OPEN) return;
    const state = g.state.slice();
    state[c] = state[c] === FLAG ? COVERED : FLAG;
    const next = { ...g, state };
    setGame(next);
    setHintCells(null);
    persist(next);
    if (navigator.vibrate) try { navigator.vibrate(18); } catch { /* ignore */ }
    if (tut && state[c] === FLAG) ctx.emit(`flag-${c}`);
  };

  const primary = (c: number) => {
    const g = gameRef.current;
    if (mode === 'flag' && g.status === 'playing' && g.state[c] !== OPEN) toggleFlag(c);
    else reveal(c);
  };

  // ---- pointer handling: tap, long-press, right-click, middle-click ----
  const press = useRef<{ id: number; cell: number; x: number; y: number; timer: number; long: boolean; type: string } | null>(null);
  const cellFromEvent = (e: Event): number => {
    const el = (e.target as HTMLElement).closest('[data-cell]') as HTMLElement | null;
    return el ? Number(el.dataset.cell) : -1;
  };
  const onPointerDown = (e: PointerEvent) => {
    const c = cellFromEvent(e);
    if (c < 0) return;
    if (e.pointerType === 'mouse' && e.button !== 0 && e.button !== 1) return;
    const p = { id: e.pointerId, cell: c, x: e.clientX, y: e.clientY, timer: 0, long: false, type: e.pointerType };
    if (e.pointerType !== 'mouse') {
      p.timer = window.setTimeout(() => {
        p.long = true;
        const g = gameRef.current;
        if (g.state[c] === OPEN) reveal(c); // long-press on a number chords
        else toggleFlag(c);
      }, LONG_PRESS_MS);
    }
    press.current = p;
    if (e.pointerType === 'mouse' && e.button === 1) e.preventDefault();
  };
  const onPointerMove = (e: PointerEvent) => {
    const p = press.current;
    if (!p || p.id !== e.pointerId) return;
    if (Math.hypot(e.clientX - p.x, e.clientY - p.y) > MOVE_TOL) {
      clearTimeout(p.timer);
      press.current = null;
    }
  };
  const onPointerUp = (e: PointerEvent) => {
    const p = press.current;
    press.current = null;
    if (!p || p.id !== e.pointerId) return;
    clearTimeout(p.timer);
    if (p.long) return;
    const c = cellFromEvent(e);
    if (c !== p.cell) return;
    if (e.pointerType === 'mouse' && e.button === 1) {
      if (gameRef.current.state[c] === OPEN) reveal(c);
      return;
    }
    primary(c);
  };
  const onPointerCancel = () => {
    if (press.current) clearTimeout(press.current.timer);
    press.current = null;
  };
  const onContextMenu = (e: MouseEvent) => {
    e.preventDefault();
    const c = cellFromEvent(e);
    if (c < 0) return;
    // touch long-press is handled by our own timer
    if ((e as PointerEvent).pointerType && (e as PointerEvent).pointerType !== 'mouse') return;
    if (press.current && press.current.type !== 'mouse') return;
    toggleFlag(c);
  };

  // ---- pinch to zoom on touch ----
  useEffect(() => {
    const el = wrapRef.current;
    if (!el) return;
    let startDist = 0;
    let startPx = 0;
    const dist = (t: TouchList) => Math.hypot(t[0].clientX - t[1].clientX, t[0].clientY - t[1].clientY);
    const ts = (e: TouchEvent) => {
      if (e.touches.length === 2) {
        startDist = dist(e.touches);
        startPx = cellRef.current;
        onPointerCancel();
      }
    };
    const tm = (e: TouchEvent) => {
      if (e.touches.length === 2 && startDist) {
        e.preventDefault();
        const px = Math.round(Math.max(fitRef.current, Math.min(zoomRef.current, (startPx * dist(e.touches)) / startDist)));
        setCellPx(px);
      }
    };
    const te = (e: TouchEvent) => {
      if (e.touches.length < 2) startDist = 0;
    };
    el.addEventListener('touchstart', ts, { passive: true });
    el.addEventListener('touchmove', tm, { passive: false });
    el.addEventListener('touchend', te);
    return () => {
      el.removeEventListener('touchstart', ts);
      el.removeEventListener('touchmove', tm);
      el.removeEventListener('touchend', te);
    };
  }, []);
  const cellRef = useRef(cellPx);
  cellRef.current = cellPx;
  const fitRef = useRef(fitPx);
  fitRef.current = fitPx;
  const zoomRef = useRef(zoomMax);
  zoomRef.current = zoomMax;

  // ---- keyboard ----
  const onKeyDown = (e: KeyboardEvent) => {
    const g = gameRef.current;
    let c = cursor < 0 ? Math.floor(g.h / 2) * g.w + Math.floor(g.w / 2) : cursor;
    const x = c % g.w;
    const y = Math.floor(c / g.w);
    const move = (dx: number, dy: number) => {
      const X = Math.max(0, Math.min(g.w - 1, x + dx));
      const Y = Math.max(0, Math.min(g.h - 1, y + dy));
      c = Y * g.w + X;
      setCursor(c);
      const el = wrapRef.current?.querySelector(`[data-cell="${c}"]`) as HTMLElement | null;
      el?.scrollIntoView({ block: 'nearest', inline: 'nearest' });
    };
    switch (e.key) {
      case 'ArrowLeft': move(-1, 0); break;
      case 'ArrowRight': move(1, 0); break;
      case 'ArrowUp': move(0, -1); break;
      case 'ArrowDown': move(0, 1); break;
      case 'Enter':
      case ' ':
        setCursor(c);
        primary(c);
        break;
      case 'f':
      case 'F':
        setCursor(c);
        toggleFlag(c);
        break;
      default:
        return;
    }
    e.preventDefault();
  };

  // ---- hint ----
  const hintFn = useRef<() => string | null>(() => null);
  hintFn.current = () => {
    const g = gameRef.current;
    if (tut) ctx.emit('hint');
    if (g.status === 'won') return 'The field is clear. Nothing left to dread here. Elsewhere, plenty.';
    if (g.status === 'lost') return 'This field is finished, rather loudly. Start a new one and I shall help.';
    if (!g.mines) {
      setHintCells(null);
      return 'Tap any square to begin. The first is always safe. Enjoy it; that feeling rarely returns.';
    }
    const b = makeBoard(g.w, g.h, g.mines);
    const h = findHint(b, Uint8Array.from(g.state));
    setHintCells(h.cell != null ? { cell: h.cell, sources: h.sources } : null);
    if (h.cell != null) {
      const el = wrapRef.current?.querySelector(`[data-cell="${h.cell}"]`) as HTMLElement | null;
      el?.scrollIntoView({ block: 'nearest', inline: 'nearest', behavior: 'smooth' });
    }
    if (h.cell != null) hintsUsed.current++;
    return h.text;
  };
  useEffect(() => {
    ctx.setHint(() => hintFn.current());
    return () => ctx.setHint(null);
  }, []);

  // today's daily is already done: show the finished field, not a fresh one
  useEffect(() => {
    if (!doneToday) return;
    ctx.showResult({ title: 'Today’s field is done', body: dailyDoneBody(doneToday), pose: 'bow', actions: [
      { label: 'Survey it', onClick: () => {} },
      { label: 'Everyday fields', primary: true, onClick: () => { location.hash = `#/play/${ctx.game.id}`; } },
    ] });
  }, []);

  // ---- toolbar ----
  useEffect(() => {
    if (daily) {
      ctx.setToolbar(
        <div class="minefield-bar">
          <span class="muted small">Daily field · {LEVELS.find((l) => l.id === dailyLevel)!.label} · the same for the whole house</span>
          <a class="btn btn--small" href={`#/play/${ctx.game.id}`}>Everyday fields</a>
        </div>,
      );
      return;
    }
    ctx.setToolbar(
      <div class="minefield-bar" data-tut="levels">
        <Segmented
          label="Difficulty"
          options={[
            { id: 'beginner', label: 'Beginner' },
            { id: 'intermediate', label: 'Medium' },
            { id: 'expert', label: 'Expert' },
            { id: 'custom', label: 'Custom' },
          ]}
          value={level}
          onChange={(v) => {
            if (tut) return;
            if (v === 'custom') {
              setShowCustom(true);
              return;
            }
            setLevel(v);
            start(v);
          }}
        />
        <button class="btn btn--small" data-tut="new" onClick={() => !tut && start()}>New field</button>
      </div>,
    );
  }, [level, custom]);

  // ---- render ----
  const g = game;
  const geo = geometry(g.w, g.h);
  const showAll = g.status === 'lost';
  const cells = [];
  for (let i = 0; i < geo.n; i++) {
    const st = g.state[i];
    const isMine = board?.mines[i] === 1;
    const cls = ['minefield-cell'];
    let content: preact.ComponentChildren = null;
    let label = 'covered';
    if (st === OPEN) {
      cls.push('is-open');
      if (isMine) {
        cls.push('is-boom');
        content = <MineIcon />;
        label = 'mine';
      } else if (board && board.counts[i]) {
        cls.push(`n${board.counts[i]}`);
        content = board.counts[i];
        label = String(board.counts[i]);
      } else label = 'empty';
      const d = fresh.get(i);
      if (d !== undefined) cls.push('is-fresh');
      if (d !== undefined) {
        cells.push(
          <div class={cls.join(' ')} data-cell={i} style={{ animationDelay: `${Math.min(d * 26, 700)}ms` }} role="img" aria-label={label} key={i}>{content}</div>,
        );
        continue;
      }
    } else if (st === FLAG) {
      cls.push('is-flag');
      if (showAll && !isMine) {
        cls.push('is-wrong');
        label = 'wrong flag';
      } else label = 'flag';
      content = <FlagIcon />;
    } else if (showAll && isMine) {
      cls.push('is-open', 'is-mine');
      content = <MineIcon />;
      label = 'mine';
    }
    if (hint?.cell === i) cls.push('is-hint');
    if (hint?.sources.includes(i)) cls.push('is-hintsrc');
    if (cursor === i) cls.push('is-cursor');
    if (tut && g.status === 'ready' && i === TUTORIAL_BOARD.first) cls.push('is-hint');
    cells.push(<div class={cls.join(' ')} data-cell={i} data-tut={tutTag(i)} role="img" aria-label={label} key={i}>{content}</div>);
  }

  return (
    <div class="minefield" data-status={g.status}>
      <div class="minefield-status" data-tut="status">
        <div class="minefield-counter" title="Mines left to flag" role="img" aria-label={`${g.count - flags} mines left`}>
          <MineIcon small />
          <span>{String(g.count - flags).padStart(2, '0')}</span>
        </div>
        <button
          class={`minefield-mode ${mode === 'flag' ? 'is-flag' : ''}`}
          data-tut="mode"
          aria-pressed={mode === 'flag'}
          onClick={() => {
            setMode(mode === 'dig' ? 'flag' : 'dig');
            if (tut && mode === 'dig') ctx.emit('mode-flag');
          }}
          title="Switch between digging and planting flags"
        >
          <span class={mode === 'dig' ? 'is-on' : ''}><ShovelIcon /> Dig</span>
          <span class={mode === 'flag' ? 'is-on' : ''}><FlagIcon /> Flag</span>
        </button>
        <div class="minefield-timer" role="timer" aria-label="Time">{tut ? '0:00' : fmtTime(g.status === 'ready' ? 0 : g.status === 'playing' ? timer.ms : g.timeMs)}</div>
      </div>
      <div class="minefield-scroller">
        <div
          ref={wrapRef}
          class="minefield-wrap"
          style={{ maxHeight: canZoom && cellPx > fitPx ? 'calc(100dvh - 300px)' : undefined }}
        >
          <div
            class="minefield-board"
            data-tut="board"
            role="application"
            aria-label={`Minefield ${g.w} by ${g.h}. Arrow keys move, Enter digs, F flags.`}
            tabIndex={0}
            style={{ '--mf-cell': `${cellPx}px`, gridTemplateColumns: `repeat(${g.w}, var(--mf-cell))` } as Record<string, string>}
            onPointerDown={onPointerDown}
            onPointerMove={onPointerMove}
            onPointerUp={onPointerUp}
            onPointerCancel={onPointerCancel}
            onContextMenu={onContextMenu}
            onKeyDown={onKeyDown}
          >
            {cells}
          </div>
        </div>
      </div>
      {canZoom && (
        <label class="minefield-zoom">
          <span aria-hidden="true">−</span>
          <input
            type="range"
            min={fitPx}
            max={zoomMax}
            value={cellPx}
            aria-label="Zoom"
            onInput={(e) => setCellPx(Number((e.target as HTMLInputElement).value))}
          />
          <span aria-hidden="true">+</span>
        </label>
      )}
      <p class={`minefield-help ${note ? 'is-note' : 'muted'}`} aria-live="polite">
        {note ? note : tut ? '' : g.status === 'ready' ? (daily ? 'Today’s field, already opened in the middle. Carry on from there; no guessing needed.' : 'Tap any square to begin. The first one is always safe. Unlike most things.') : 'Long-press or right-click to flag. Tap a finished number to clear around it.'}
      </p>
      {showCustom && (
        <CustomDialog
          value={custom}
          onClose={() => setShowCustom(false)}
          onStart={(c) => {
            setShowCustom(false);
            setCustom(c);
            setLevel('custom');
            start('custom', c);
          }}
        />
      )}
    </div>
  );
}

function tutTag(i: number): string | undefined {
  const T = TUTORIAL_BOARD;
  if (i === T.first) return 'first';
  if (i === T.flag) return 'flag';
  if (i === T.flagFrom) return 'flagfrom';
  if (i === T.chord) return 'chord';
  return undefined;
}

function CustomDialog({ value, onClose, onStart }: { value: { w: number; h: number; mines: number }; onClose: () => void; onStart: (v: { w: number; h: number; mines: number }) => void }) {
  const [v, setV] = useState(value);
  const c = clampCustom(v.w, v.h, v.mines);
  const max = Math.floor(c.w * c.h * MAX_DENSITY);
  const field = (k: 'w' | 'h' | 'mines', label: string, min: number, mx: number) => (
    <label class="minefield-field">
      <span>{label}</span>
      <input type="number" inputMode="numeric" min={min} max={mx} value={v[k]} onInput={(e) => setV({ ...v, [k]: Number((e.target as HTMLInputElement).value) })} />
    </label>
  );
  return (
    <Modal onClose={onClose} label="Custom field">
      <h2>A field of your own</h2>
      <div class="minefield-form">
        {field('w', 'Columns (5 to 30)', 5, 30)}
        {field('h', 'Rows (5 to 30)', 5, 30)}
        {field('mines', `Mines (1 to ${max})`, 1, max)}
      </div>
      <p class="center muted">
        {c.w} × {c.h} with {c.mines} mines. Up to {Math.round(MAX_DENSITY * 100)}% mines, so that every field can still be solved by logic.
      </p>
      <div class="modal__actions">
        <button class="btn btn--ghost" onClick={onClose}>Cancel</button>
        <button class="btn btn--primary" onClick={() => onStart(c)}>Start</button>
      </div>
    </Modal>
  );
}

function MineIcon({ small }: { small?: boolean }) {
  return (
    <svg class="minefield-mine" viewBox="0 0 24 24" width={small ? 18 : undefined} height={small ? 18 : undefined} aria-hidden="true">
      <g stroke="currentColor" stroke-width="2.2" stroke-linecap="round">
        <path d="M12 2.5v4M12 17.5v4M2.5 12h4M17.5 12h4M5.3 5.3l2.8 2.8M15.9 15.9l2.8 2.8M5.3 18.7l2.8-2.8M15.9 8.1l2.8-2.8" />
      </g>
      <circle cx="12" cy="12" r="6.2" fill="currentColor" />
      <circle cx="10" cy="10" r="1.8" fill="#fff" opacity="0.75" />
    </svg>
  );
}
function FlagIcon() {
  return (
    <svg class="minefield-flag" viewBox="0 0 24 24" aria-hidden="true">
      <path d="M7 3v17" stroke="currentColor" stroke-width="2" stroke-linecap="round" />
      <path d="M7.8 3.6l10 4.1-10 4.1z" class="minefield-flag__cloth" />
      <path d="M4 20.5h7" stroke="currentColor" stroke-width="2" stroke-linecap="round" />
    </svg>
  );
}
function ShovelIcon() {
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
      <path d="M14 4l6 6M17 7l-7.5 7.5" />
      <path d="M9.5 14.5l-4 .5-1.5 4 4-1.5.5-4z" fill="currentColor" />
    </svg>
  );
}
