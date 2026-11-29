import { useEffect, useMemo, useRef, useState } from 'preact/hooks';
import type { GameContext } from '@/core/context';
import { randomSeed, mulberry32 } from '@/core/rng';
import { prefersReducedMotion } from '@/core/settings';
import { playSound } from '@/ui/sound';
import { Modal } from '@/ui/Modal';
import { Segmented } from '@/ui/Segmented';
import { BotPicker } from '@/cards/BotPicker';
import { PickPlayers, defaultSeats, seatsRecordable } from '@/ui/PickPlayers';
import { profilesStore } from '@/core/profiles';
import { COLS, ROWS, apply, canPlay, height, idx, newGame, toMove, type FourState } from './engine';
import { chooseMove, suggest, type FourLevel, type Hint } from './bot';
import type { FourWorkerBody, FourWorkerReq } from './worker';
import { TUTORIAL_POSITIONS } from './tutorial';
import def from './def';
import './style.css';

type Mode = 'bot' | 'local';
type Side = 'first' | 'second' | 'random';
/** players: family profile ids in each seat for pass and play (null = guest) */
interface Setup { mode: Mode; level: FourLevel; side: Side; rated: boolean; players?: (string | null)[] }
interface Match { mode: Mode; level: FourLevel; humanSeat: number; rated: boolean; players?: (string | null)[] }
interface Saved { v: 1; setup: Setup; match?: Match; state?: FourState; recorded?: boolean }

const COLOUR = ['Claret', 'Ochre'];
const profileName = (id: string | null | undefined) => (id ? profilesStore.get().find((p) => p.id === id)?.name : undefined);
const DEFAULT_SETUP: Setup = { mode: 'bot', level: 'thimble', side: 'first', rated: true };

// ---- worker plumbing (falls back to the main thread if workers are unavailable) ----
let worker: Worker | null = null;
let reqId = 0;
const pending = new Map<number, (v: { col?: number; hint?: Hint }) => void>();
function ask(req: FourWorkerBody): Promise<{ col?: number; hint?: Hint }> {
  const id = ++reqId;
  return new Promise((resolve) => {
    const local = () => {
      const r = req as FourWorkerReq;
      resolve(r.kind === 'move' ? { col: chooseMove(r.state, r.level, mulberry32(r.seed)) } : { hint: suggest(r.state, 400) });
    };
    try {
      if (!worker) {
        worker = new Worker(new URL('./worker.ts', import.meta.url), { type: 'module' });
        worker.onmessage = (e: MessageEvent<{ id: number; col?: number; hint?: Hint }>) => {
          const f = pending.get(e.data.id);
          pending.delete(e.data.id);
          f?.(e.data);
        };
        worker.onerror = () => { worker = null; for (const f of pending.values()) f({}); pending.clear(); };
      }
      pending.set(id, (v) => (v.col == null && v.hint == null ? local() : resolve(v)));
      worker.postMessage({ ...req, id });
    } catch {
      local();
    }
  });
}

function hintText(h: Hint): string {
  const n = h.col + 1;
  const a = h.avoid != null ? h.avoid + 1 : 0;
  switch (h.reason) {
    case 'win': return `Column ${n}. It makes four. Do try to look surprised.`;
    case 'block': return `Column ${n}: block their three, or they win next turn.`;
    case 'lost': return `They have two threats at once. Block column ${n} and hope. I am hoping too, faintly.`;
    case 'double': return `Column ${n} sets up two threats. They can only block one.`;
    case 'forced-win': return `Column ${n}. By my sums it wins by force, if you keep finding the best moves.${a ? ` Not ${a}: it gives them the square on top.` : ''}`;
    case 'avoid': return `Column ${n}. Not ${a}: that lets them drop on top of you and win.`;
    case 'build': return `Column ${n} builds a line with room to finish it.`;
    case 'centre': return `Column ${n}. Middle columns belong to the most lines of four.`;
    case 'only': return `Column ${n}. It is the only one left. Choice is a luxury.`;
  }
}

export default function Game({ ctx }: { ctx: GameContext }) {
  const tut = ctx.inTutorial;
  const saved = useMemo(() => (tut ? undefined : ctx.restore<Saved>()), []);
  const [setup, setSetup] = useState<Setup>(saved?.setup ?? DEFAULT_SETUP);
  const [match, setMatch] = useState<Match>(() =>
    tut ? { mode: 'bot', level: 'crowe', humanSeat: 0, rated: false } : saved?.match && saved.state ? saved.match : { mode: 'bot', level: (saved?.setup ?? DEFAULT_SETUP).level, humanSeat: 0, rated: true },
  );
  const [state, setState] = useState<FourState>(() => (tut ? TUTORIAL_POSITIONS[0]() : saved?.state ?? newGame()));
  const [tutStage, setTutStage] = useState(0);
  const [hover, setHover] = useState<number | null>(null);
  const [hintCol, setHintCol] = useState<number | null>(null);
  const [thinking, setThinking] = useState(false);
  const [busy, setBusy] = useState(false);
  const [freshMove, setFreshMove] = useState(-1);
  const [showSetup, setShowSetup] = useState(false);
  const recorded = useRef(!!saved?.recorded);
  const stateRef = useRef(state);
  stateRef.current = state;
  const still = prefersReducedMotion();
  const turn = toMove(state);
  const isHumanTurn = turn >= 0 && (match.mode === 'local' || turn === match.humanSeat);
  const over = state.result !== -1;

  // ---- persistence ----
  useEffect(() => {
    if (tut) return;
    ctx.save({ v: 1, setup, match, state, recorded: recorded.current } satisfies Saved);
  }, [state, setup, match]);

  const botLevel = def.bots!.find((b) => b.id === match.level)!;
  const nameOf = (seat: number) => {
    if (match.mode === 'local') return profileName(match.players?.[seat]) ?? COLOUR[seat];
    return seat === match.humanSeat ? 'You' : botLevel.name;
  };

  // ---- moves ----
  const drop = (col: number, by: 'human' | 'bot') => {
    const s = stateRef.current;
    if (!canPlay(s, col)) return false;
    const rows = ROWS - height(s, col);
    const n = apply(s, { col });
    setFreshMove(n.moves.length - 1);
    setHintCol(null);
    setState(n);
    const dur = still ? 0 : 260 + rows * 55;
    setBusy(true);
    setTimeout(() => { playSound('piece-disc'); }, Math.max(0, dur * 0.62));
    setTimeout(() => { setBusy(false); if (n.result !== -1) onOver(n); }, dur + (still ? 0 : 160));
    if (tut && by === 'human') { ctx.emit('drop'); ctx.emit(`drop-${col}`); }
    return true;
  };

  const humanDrop = (col: number) => {
    if (!isHumanTurn || busy || over) return;
    if (!canPlay(state, col)) { playSound('oops'); ctx.say('That column is full. Like my diary: of nothing good.', 'oops'); return; }
    drop(col, 'human');
  };

  // ---- bot ----
  useEffect(() => {
    if (over || busy || match.mode !== 'bot' || turn < 0 || turn === match.humanSeat) return;
    let live = true;
    setThinking(true);
    const t0 = Date.now();
    const snap = state;
    ask({ kind: 'move', state: snap, level: match.level, seed: randomSeed() }).then(({ col }) => {
      const wait = Math.max(0, (still ? 200 : 480) - (Date.now() - t0));
      setTimeout(() => {
        if (!live || stateRef.current !== snap) return;
        setThinking(false);
        if (col != null) drop(col, 'bot');
      }, wait);
    });
    return () => { live = false; setThinking(false); };
  }, [state, busy, match]);

  // ---- ending ----
  /** pass and play between two family members: one head-to-head record per game */
  const recordLocal = (winnerSeat: number | null) => {
    if (recorded.current) return;
    recorded.current = true;
    const seats = match.players ?? [];
    if (seatsRecordable(seats)) ctx.recordHeadToHead({ players: [seats[0], seats[1]], winner: winnerSeat == null ? 'draw' : seats[winnerSeat] });
  };
  const onOver = (n: FourState) => {
    if (tut) {
      ctx.emit(n.result === 0 ? 'won' : 'over');
      if (tutStage === 0 && n.result === 0) setTimeout(() => { setTutStage(1); setFreshMove(-1); setState(TUTORIAL_POSITIONS[1]()); }, 1400);
      else setTimeout(() => { setFreshMove(-1); setState(TUTORIAL_POSITIONS[1]()); }, 1800);
      return;
    }
    const draw = n.result === 2;
    if (match.mode === 'local') {
      recordLocal(draw ? null : n.result);
      playSound(draw ? 'chime' : 'win');
      ctx.showResult({
        title: draw ? 'A draw' : `${nameOf(n.result)} wins`,
        body: draw ? 'The frame is full and nobody won. Very English.' : `Four in a row for ${nameOf(n.result)} (${COLOUR[n.result]}). The other player may now sulk.`,
        pose: draw ? 'idle' : 'cheer',
        actions: [{ label: 'Look at the board', onClick: () => {} }, { label: 'Play again', primary: true, onClick: () => restart() }],
      });
      return;
    }
    const won = n.result === match.humanSeat;
    const outcome = draw ? 'draw' : won ? 'win' : 'loss';
    let summary;
    if (!recorded.current) {
      recorded.current = true;
      summary = ctx.record({
        outcome,
        difficulty: match.level,
        opponent: match.rated ? { rating: botLevel.rating, rd: 60 } : undefined,
        counters: { games: 1, discs: Math.ceil(n.moves.length / 2), ...(won ? { [`beat_${match.level}`]: 1 } : {}) },
      });
    }
    playSound(won ? 'win' : draw ? 'chime' : 'oops');
    ctx.showResult({
      title: draw ? 'A draw' : won ? 'You win' : `${botLevel.name} wins`,
      body: draw ? 'Forty-two discs and no winner. Rather like Parliament.' : won ? 'Four in a row. Even the frame looks faintly pleased.' : 'Four in a row, and not yours. The discs are unrepentant.',
      summary,
      pose: won ? 'cheer' : draw ? 'idle' : 'oops',
      actions: [{ label: 'Look at the board', onClick: () => {} }, { label: 'Play again', primary: true, onClick: () => restart() }],
    });
  };

  const begin = (su: Setup) => {
    const humanSeat = su.side === 'first' ? 0 : su.side === 'second' ? 1 : Math.random() < 0.5 ? 0 : 1;
    recorded.current = false;
    setMatch({ mode: su.mode, level: su.level, humanSeat: su.mode === 'local' ? 0 : humanSeat, rated: su.mode === 'bot' && su.rated, players: su.mode === 'local' ? su.players ?? defaultSeats(2) : undefined });
    setFreshMove(-1);
    setHintCol(null);
    setState(newGame());
    setShowSetup(false);
    if (su.mode === 'local') ctx.say('Pass and play. Claret drops first. Hand the device over nicely.', 'idle');
    else ctx.say(humanSeat === 0 ? 'You are Claret and you go first. Tap a column to drop a disc.' : `${def.bots!.find((b) => b.id === su.level)!.name} goes first. You are Ochre. Courage.`, 'idle');
  };
  const restart = () => begin(setup);

  /** leaving a rated game early counts as a loss */
  const abandonIfRated = () => {
    const s = stateRef.current;
    if (!tut && match.mode === 'bot' && match.rated && s.result === -1 && s.moves.length >= 2 && !recorded.current) {
      recorded.current = true;
      ctx.record({ outcome: 'abandon', difficulty: match.level, opponent: { rating: botLevel.rating, rd: 60 }, counters: { games: 1 } });
    }
  };

  const undo = () => {
    if (busy) return;
    const s = stateRef.current;
    if (!s.moves.length) return;
    // vs a bot, take back to the human's last turn
    let moves = s.moves.slice(0, -1);
    if (match.mode === 'bot') while (moves.length && moves.length % 2 !== match.humanSeat) moves = moves.slice(0, -1);
    let n = newGame();
    for (const c of moves) n = apply(n, { col: c });
    setFreshMove(-1);
    setHintCol(null);
    setState(n);
    playSound('tap');
  };
  const canUndo = !tut && state.moves.length > 0 && (match.mode === 'local' || !match.rated) && !busy && (match.mode === 'local' || state.moves.length > match.humanSeat);

  const resign = () => {
    if (over || tut) return;
    abandonIfRated();
    if (match.mode === 'bot' && !match.rated && !recorded.current) {
      recorded.current = true;
      ctx.record({ outcome: 'loss', difficulty: match.level, counters: { games: 1 } });
    }
    // pass and play: the player to move resigns
    const loser = match.mode === 'local' ? Math.max(0, toMove(stateRef.current)) : match.humanSeat;
    if (match.mode === 'local') recordLocal(1 - loser);
    ctx.showResult({
      title: match.mode === 'local' ? `${nameOf(loser)} resigned` : 'You resigned',
      body: 'A dignified retreat. The discs will be put away with full honours.',
      pose: 'bow',
      actions: [{ label: 'Play again', primary: true, onClick: () => restart() }],
    });
    setState({ ...stateRef.current, result: loser === 0 ? 1 : 0 });
  };

  // ---- hint ----
  const hintRef = useRef<() => string | null>(() => null);
  hintRef.current = () => {
    const s = stateRef.current;
    if (tut) ctx.emit('hint');
    if (s.result !== -1) return 'The game is over. Tap New game, if you can bear another.';
    if (!isHumanTurn || busy) return 'Patience. It is not your turn yet. It so rarely is.';
    if (tut) {
      const h = suggest(s, 120);
      setHintCol(h.col);
      return hintText(h);
    }
    ask({ kind: 'hint', state: s }).then(({ hint }) => {
      if (!hint || stateRef.current !== s) return;
      setHintCol(hint.col);
      ctx.say(hintText(hint), 'point', { important: true });
    });
    ctx.say('Let me think. Thinking is my only hobby.', 'think', { important: true });
    return null;
  };
  useEffect(() => {
    ctx.setHint(() => hintRef.current());
    return () => ctx.setHint(null);
  }, []);

  // ---- keyboard ----
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (showSetup || e.ctrlKey || e.metaKey || e.altKey) return;
      const t = e.target as HTMLElement | null;
      if (t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.tagName === 'SELECT')) return;
      if (/^[1-7]$/.test(e.key)) { e.preventDefault(); humanDrop(Number(e.key) - 1); }
      else if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') {
        e.preventDefault();
        setHover((h) => Math.max(0, Math.min(COLS - 1, (h ?? 3) + (e.key === 'ArrowLeft' ? -1 : 1))));
      } else if ((e.key === 'Enter' || e.key === ' ' || e.key === 'ArrowDown') && hover != null && (e.target as HTMLElement)?.closest?.('.fr-board')) {
        e.preventDefault();
        humanDrop(hover);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  });

  // ---- toolbar ----
  useEffect(() => {
    ctx.setToolbar(
      <>
        <button class="btn btn--small btn--primary" data-tut="new" onClick={() => !tut && setShowSetup(true)}>New game</button>
        {(match.mode === 'local' || !match.rated) && (
          <button class="btn btn--small" data-tut="undo" onClick={undo} disabled={!canUndo}>Undo</button>
        )}
        {match.mode === 'bot' && !over && (
          <button class="btn btn--small" data-tut="resign" onClick={resign} disabled={tut || state.moves.length < 2}>Resign</button>
        )}
      </>,
    );
    return () => ctx.setToolbar(null);
  }, [match, canUndo, over, tut, state.moves.length]);

  // ---- status ----
  const status = (() => {
    if (state.result === 2) return 'A draw. The frame is full.';
    if (state.result >= 0) return match.mode === 'local' ? `${nameOf(state.result)} wins` : state.result === match.humanSeat ? 'You win' : `${botLevel.name} wins`;
    if (thinking) return `${botLevel.name} is thinking…`;
    if (match.mode === 'local') return `${nameOf(turn)} to play`;
    return isHumanTurn ? 'Your turn: tap a column' : `${botLevel.name} to play`;
  })();

  return (
    <div class={`fr ${still ? 'fr--still' : ''}`}>
      <div class="fr-plates" data-tut="players">
        {[0, 1].map((seat) => (
          <div class={`fr-plate ${turn === seat ? 'is-on' : ''} ${state.result === seat ? 'is-win' : ''}`}>
            <svg viewBox="-50 -50 100 100" class="fr-plate__disc" aria-hidden="true"><Disc seat={seat} /></svg>
            <span class="fr-plate__name">{nameOf(seat)}</span>
            {match.mode === 'bot' && seat !== match.humanSeat && <span class="fr-plate__sub">~{botLevel.rating}{match.rated ? '' : ' · unrated'}</span>}
            {match.mode === 'local' && <span class="fr-plate__sub">{seat === 0 ? 'first' : 'second'}</span>}
          </div>
        ))}
      </div>
      <div class="fr-status" role="status" aria-live="polite">{status}</div>
      <Board
        state={state}
        hover={isHumanTurn && !busy && !over ? hover : null}
        hintCol={hintCol}
        freshMove={freshMove}
        still={still}
        turn={turn}
        onHover={setHover}
        onDrop={humanDrop}
        enabled={isHumanTurn && !busy && !over}
      />
      <p class="fr-keys">Keys 1–7 drop a disc. Claret is plain; ochre carries a quatrefoil.</p>

      {showSetup && (
        <Modal onClose={() => setShowSetup(false)} label="New game">
          <h2>New game</h2>
          <SetupForm
            value={setup}
            onChange={setSetup}
            inProgress={!over && state.moves.length >= 2 && match.mode === 'bot' && match.rated}
            onStart={(su) => { abandonIfRated(); begin(su); }}
            onCancel={() => setShowSetup(false)}
          />
        </Modal>
      )}
    </div>
  );
}

function SetupForm({ value, onChange, onStart, onCancel, inProgress }: {
  value: Setup; onChange: (s: Setup) => void; onStart: (s: Setup) => void; onCancel: () => void; inProgress: boolean;
}) {
  const up = (p: Partial<Setup>) => onChange({ ...value, ...p });
  return (
    <div class="fr-setup">
      <Segmented label="Players" options={[{ id: 'bot', label: 'Against the club' }, { id: 'local', label: 'Pass and play' }]} value={value.mode} onChange={(m) => up({ mode: m as Mode })} />
      {value.mode === 'local' && (
        <PickPlayers seats={value.players ?? defaultSeats(2)} onChange={(players) => up({ players })} labels={['Claret (first)', 'Ochre']} />
      )}
      {value.mode === 'bot' && (
        <>
          <BotPicker bots={def.bots!} value={value.level} onChange={(id) => up({ level: id as FourLevel })} />
          <div class="fr-setup__row">
            <span>You play</span>
            <Segmented label="Your colour" options={[{ id: 'first', label: 'Claret (first)' }, { id: 'second', label: 'Ochre' }, { id: 'random', label: 'Either' }]} value={value.side} onChange={(s) => up({ side: s as Side })} />
          </div>
          <label class="fr-setup__check">
            <input type="checkbox" checked={value.rated} onChange={(e) => up({ rated: (e.target as HTMLInputElement).checked })} />
            Rated game (no undo; counts toward your rating)
          </label>
        </>
      )}
      {inProgress && <p class="fr-setup__warn">Leaving this rated game early counts as a loss.</p>}
      <div class="modal__actions">
        <button class="btn" onClick={onCancel}>Cancel</button>
        <button class="btn btn--primary" onClick={() => onStart(value)}>Start</button>
      </div>
    </div>
  );
}

// ---------------- board drawing ----------------

const CELL = 100;
const FRAME = 38;
const TOP = 96; // preview strip above the frame
const W = COLS * CELL + FRAME * 2;
const HGT = TOP + ROWS * CELL + FRAME * 2 + 14;
const HOLE_R = 40;
const cx = (c: number) => FRAME + c * CELL + CELL / 2;
const cy = (r: number) => TOP + FRAME + (ROWS - 1 - r) * CELL + CELL / 2;

const framePath = (() => {
  let d = `M0 ${TOP} H${W} V${TOP + ROWS * CELL + FRAME * 2} H0 Z`;
  for (let c = 0; c < COLS; c++) for (let r = 0; r < ROWS; r++) {
    const x = cx(c), y = cy(r);
    d += ` M${x - HOLE_R} ${y} a${HOLE_R} ${HOLE_R} 0 1 0 ${HOLE_R * 2} 0 a${HOLE_R} ${HOLE_R} 0 1 0 ${-HOLE_R * 2} 0 Z`;
  }
  return d;
})();

/** A turned disc. Claret: plain with lathe rings. Ochre: engraved quatrefoil (a shape cue for colour-blind players). */
function Disc({ seat, dim }: { seat: number; dim?: boolean }) {
  const g = seat === 0 ? 'url(#fr-claret)' : 'url(#fr-ochre)';
  return (
    <g opacity={dim ? 0.55 : 1}>
      <circle r="42" fill="rgba(0,0,0,.35)" cy="3" />
      <circle r="41" fill={g} />
      <circle r="41" fill="none" stroke="rgba(0,0,0,.45)" stroke-width="2" />
      <circle r="31" fill="none" stroke="rgba(0,0,0,.28)" stroke-width="2.5" />
      <circle r="29" fill="none" stroke="rgba(255,240,210,.16)" stroke-width="1.5" />
      {seat === 1 ? (
        <g fill="none" stroke="rgba(60,38,8,.62)" stroke-width="3.2">
          <path d="M0 -17 C9 -17 9 -6 0 0 C-9 -6 -9 -17 0 -17 Z M17 0 C17 9 6 9 0 0 C6 -9 17 -9 17 0 Z M0 17 C-9 17 -9 6 0 0 C9 6 9 17 0 17 Z M-17 0 C-17 -9 -6 -9 0 0 C-6 9 -17 9 -17 0 Z" />
        </g>
      ) : (
        <circle r="13" fill="none" stroke="rgba(0,0,0,.3)" stroke-width="2" />
      )}
      <ellipse cx="-13" cy="-17" rx="15" ry="8" fill="rgba(255,245,225,.16)" transform="rotate(-30 -13 -17)" />
    </g>
  );
}

function Board({ state, hover, hintCol, freshMove, still, turn, onHover, onDrop, enabled }: {
  state: FourState; hover: number | null; hintCol: number | null; freshMove: number; still: boolean; turn: number;
  onHover: (c: number | null) => void; onDrop: (c: number) => void; enabled: boolean;
}) {
  const svgRef = useRef<SVGSVGElement>(null);
  const colFromEvent = (e: PointerEvent) => {
    const svg = svgRef.current;
    if (!svg) return null;
    const r = svg.getBoundingClientRect();
    const x = ((e.clientX - r.left) / r.width) * W;
    const c = Math.floor((x - FRAME) / CELL);
    return c >= 0 && c < COLS ? c : null;
  };
  // order of play, to animate only the newest disc
  const order = useMemo(() => {
    const o: Record<number, number> = {};
    const hts = new Array(COLS).fill(0);
    state.moves.forEach((c, i) => { o[idx(c, hts[c])] = i; hts[c]++; });
    return o;
  }, [state.moves]);
  const winSet = new Set(state.line);
  const land = hover != null && canPlay(state, hover) ? height(state, hover) : -1;

  // the winning line, end to end
  let winLine: [number, number, number, number] | null = null;
  if (state.line.length >= 4) {
    const pts = state.line.map((i) => ({ c: Math.floor(i / ROWS), r: i % ROWS }));
    let best = 0, a = pts[0], b = pts[1];
    for (const p of pts) for (const q of pts) {
      const d = (p.c - q.c) ** 2 + (p.r - q.r) ** 2;
      if (d > best) { best = d; a = p; b = q; }
    }
    winLine = [cx(a.c), cy(a.r), cx(b.c), cy(b.r)];
  }

  return (
    <div class="fr-board" data-tut="board" tabIndex={0} aria-label="Board: press 1 to 7 to drop a disc" onBlur={() => onHover(null)}>
      <svg
        ref={svgRef}
        viewBox={`0 0 ${W} ${HGT}`}
        role="img"
        aria-label="Four in a Row frame"
        onPointerMove={(e) => enabled && e.pointerType === 'mouse' && onHover(colFromEvent(e as unknown as PointerEvent))}
        onPointerLeave={() => onHover(null)}
        onClick={(e) => { const c = colFromEvent(e as unknown as PointerEvent); if (c != null) onDrop(c); }}
      >
        <defs>
          <radialGradient id="fr-claret" cx="40%" cy="35%" r="70%">
            <stop offset="0" stop-color="#a5545a" />
            <stop offset=".55" stop-color="#7d3a40" />
            <stop offset="1" stop-color="#4c2025" />
          </radialGradient>
          <radialGradient id="fr-ochre" cx="40%" cy="35%" r="70%">
            <stop offset="0" stop-color="#d2b06a" />
            <stop offset=".55" stop-color="#a98538" />
            <stop offset="1" stop-color="#6b5221" />
          </radialGradient>
          <linearGradient id="fr-oak" x1="0" y1="0" x2="1" y2=".25">
            <stop offset="0" style={{ stopColor: 'var(--fr-oak-1)' }} />
            <stop offset=".35" style={{ stopColor: 'var(--fr-oak-2)' }} />
            <stop offset=".7" style={{ stopColor: 'var(--fr-oak-3)' }} />
            <stop offset="1" style={{ stopColor: 'var(--fr-oak-4)' }} />
          </linearGradient>
          <pattern id="fr-grain" width="240" height="60" patternUnits="userSpaceOnUse">
            <path d="M0 10 C60 4 120 18 240 9 M0 26 C80 20 150 34 240 24 M0 44 C70 38 160 52 240 42 M0 55 C90 50 150 60 240 53" fill="none" stroke="rgba(30,16,6,.35)" stroke-width="1.4" />
            <path d="M0 17 C70 13 140 23 240 16 M0 36 C60 31 170 41 240 33" fill="none" stroke="rgba(255,220,170,.07)" stroke-width="1" />
          </pattern>
          <radialGradient id="fr-holeShade" cx="50%" cy="40%" r="60%">
            <stop offset=".7" stop-color="rgba(0,0,0,0)" />
            <stop offset="1" stop-color="rgba(0,0,0,.45)" />
          </radialGradient>
          <linearGradient id="fr-brass" x1="0" y1="0" x2="1" y2="1">
            <stop offset="0" stop-color="#d8c07f" />
            <stop offset=".5" stop-color="#9b8248" />
            <stop offset="1" stop-color="#5e4c25" />
          </linearGradient>
        </defs>

        {/* the dark back of the frame, seen through the holes */}
        <rect x={FRAME - 6} y={TOP + FRAME - 6} width={COLS * CELL + 12} height={ROWS * CELL + 12} style={{ fill: 'var(--fr-back)' }} />
        {/* column highlight for hints and hover */}
        {hintCol != null && <rect class="fr-hintcol" x={FRAME + hintCol * CELL} y={TOP + FRAME - 4} width={CELL} height={ROWS * CELL + 8} />}
        {hover != null && <rect x={FRAME + hover * CELL} y={TOP + FRAME} width={CELL} height={ROWS * CELL} fill="rgba(235,210,160,.07)" />}

        {/* discs (behind the frame, visible through the holes) */}
        {state.cells.map((v, i) => {
          if (!v) return null;
          const c = Math.floor(i / ROWS), r = i % ROWS;
          const mv = order[i];
          const fresh = mv === freshMove && !still;
          const dy = -(cy(r) - (TOP / 2));
          return (
            <g key={`d${i}`} transform={`translate(${cx(c)} ${cy(r)})`}>
              <g class={fresh ? 'fr-fall' : ''} style={fresh ? { '--dy': `${dy}px`, animationDuration: `${260 + (ROWS - r) * 55}ms` } as Record<string, string> : undefined}>
                <Disc seat={v - 1} dim={state.line.length > 0 && !winSet.has(i)} />
              </g>
            </g>
          );
        })}
        {/* landing preview */}
        {land >= 0 && hover != null && (
          <circle cx={cx(hover)} cy={cy(land)} r="34" fill="none" stroke="rgba(235,215,170,.5)" stroke-width="3" stroke-dasharray="7 7" />
        )}

        {/* the oak frame with holes */}
        <path d={framePath} fill="url(#fr-oak)" fill-rule="evenodd" />
        <path d={framePath} fill="url(#fr-grain)" fill-rule="evenodd" />
        {state.cells.map((_, i) => {
          const c = Math.floor(i / ROWS), r = i % ROWS;
          return <circle cx={cx(c)} cy={cy(r)} r={HOLE_R} fill="url(#fr-holeShade)" style={{ stroke: 'var(--fr-hole-rim)' }} stroke-width="2.5" pointer-events="none" />;
        })}
        {/* bevels */}
        <rect x="1.5" y={TOP + 1.5} width={W - 3} height={ROWS * CELL + FRAME * 2 - 3} fill="none" stroke="rgba(255,225,180,.16)" stroke-width="3" rx="6" />
        <rect x={FRAME - 8} y={TOP + FRAME - 8} width={COLS * CELL + 16} height={ROWS * CELL + 16} fill="none" stroke="rgba(0,0,0,.4)" stroke-width="3" rx="4" />
        {/* brass corner fittings with screws */}
        {[[0, 0], [1, 0], [0, 1], [1, 1]].map(([fx, fy]) => {
          const x = fx ? W : 0, y = fy ? TOP + ROWS * CELL + FRAME * 2 : TOP;
          const sx = fx ? -1 : 1, sy = fy ? -1 : 1;
          return (
            <g transform={`translate(${x} ${y}) scale(${sx} ${sy})`}>
              <path d="M0 0 H62 L54 10 H12 V54 L0 62 Z" fill="url(#fr-brass)" stroke="#3e3118" stroke-width="1.5" />
              <circle cx="18" cy="18" r="6" fill="#b49a5c" stroke="#3e3118" stroke-width="1.2" />
              <path d="M14 18 H22" stroke="#3e3118" stroke-width="1.6" />
            </g>
          );
        })}
        {/* feet */}
        <rect x="18" y={TOP + ROWS * CELL + FRAME * 2} width="70" height="12" rx="3" fill="#3c2717" />
        <rect x={W - 88} y={TOP + ROWS * CELL + FRAME * 2} width="70" height="12" rx="3" fill="#3c2717" />

        {/* column numbers on brass plates (top strip) and preview disc */}
        {Array.from({ length: COLS }, (_, c) => (
          <g class={`fr-colnum ${hintCol === c ? 'is-hint' : ''}`} data-tut={`col-${c}`}>
            <rect x={cx(c) - 20} y={TOP + 4} width="40" height="29" rx="5" fill="url(#fr-brass)" stroke="#3e3118" stroke-width="1.2" />
            <text x={cx(c)} y={TOP + 26} text-anchor="middle">{c + 1}</text>
          </g>
        ))}
        {hover != null && enabled && turn >= 0 && (
          <g transform={`translate(${cx(hover)} ${TOP / 2})`} class="fr-preview"><Disc seat={turn} /></g>
        )}
        {winLine && (
          <g class="fr-winline" pointer-events="none">
            <line x1={winLine[0]} y1={winLine[1]} x2={winLine[2]} y2={winLine[3]} stroke="rgba(30,20,8,.6)" stroke-width="16" stroke-linecap="round" />
            <line x1={winLine[0]} y1={winLine[1]} x2={winLine[2]} y2={winLine[3]} stroke="#d9c27f" stroke-width="7" stroke-linecap="round" />
            {state.line.map((i) => <circle cx={cx(Math.floor(i / ROWS))} cy={cy(i % ROWS)} r="44" fill="none" stroke="#d9c27f" stroke-width="4" />)}
          </g>
        )}
        {/* invisible tap targets: one per column, full height */}
        {Array.from({ length: COLS }, (_, c) => (
          <rect x={FRAME + c * CELL} y="0" width={CELL} height={HGT} fill="transparent" role="img" aria-label={`Column ${c + 1}`} />
        ))}
      </svg>
    </div>
  );
}

export { Disc };
