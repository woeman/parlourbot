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
import {
  apply, colOf, countPieces, finish, legalRaw, newGame, rowOf, toMove, FORTY_MOVE_PLIES,
  type CkState, type RawMove,
} from './engine';
import { chooseMove, acceptsDraw, suggest, type CkLevel, type CkHint } from './bot';
import type { CkWorkerBody, CkWorkerRes } from './worker';
import { TUTORIAL_POSITIONS } from './tutorial';
import def from './def';
import './style.css';

type Mode = 'bot' | 'local';
type Side = 'dark' | 'light' | 'random';
/** players: family profile ids in each seat for pass and play (null = guest) */
interface Setup { mode: Mode; level: CkLevel; side: Side; rated: boolean; players?: (string | null)[] }
interface Match { mode: Mode; level: CkLevel; humanSeat: 0 | 1; rated: boolean; players?: (string | null)[] }
interface Saved { v: 1; setup: Setup; match?: Match; state?: CkState; recorded?: boolean }

const SIDE_NAME = ['Dark', 'Light'];
const profileName = (id: string | null | undefined) => (id ? profilesStore.get().find((p) => p.id === id)?.name : undefined);
const DEFAULT_SETUP: Setup = { mode: 'bot', level: 'thimble', side: 'dark', rated: true };

// ---- worker plumbing ----
let worker: Worker | null = null;
let reqId = 0;
const pending = new Map<number, (v: CkWorkerRes | null) => void>();
function runLocal(r: CkWorkerBody): Omit<CkWorkerRes, 'id'> {
  if (r.kind === 'move') return { path: chooseMove(r.state, r.level, mulberry32(r.seed)).path };
  if (r.kind === 'hint') return { hint: suggest(r.state, 400) };
  return { accept: acceptsDraw(r.state, r.botSeat, r.level) };
}
function ask(req: CkWorkerBody): Promise<Omit<CkWorkerRes, 'id'>> {
  const id = ++reqId;
  return new Promise((resolve) => {
    try {
      if (!worker) {
        worker = new Worker(new URL('./worker.ts', import.meta.url), { type: 'module' });
        worker.onmessage = (e: MessageEvent<CkWorkerRes>) => {
          const f = pending.get(e.data.id);
          pending.delete(e.data.id);
          f?.(e.data);
        };
        worker.onerror = () => { worker = null; for (const f of pending.values()) f(null); pending.clear(); };
      }
      pending.set(id, (v) => resolve(v ?? runLocal(req)));
      worker.postMessage({ ...req, id });
    } catch {
      resolve(runLocal(req));
    }
  });
}

const sqName = (i: number) => String(i + 1);
function describe(path: number[], caps: number): string {
  return caps
    ? `Jump with the glowing piece: ${path.map(sqName).join(' x ')}`
    : `Move the glowing piece from ${sqName(path[0])} to ${sqName(path[1])}`;
}
function hintText(h: CkHint, captureChoices: number): string {
  const d = describe(h.path, h.caps);
  switch (h.why) {
    case 'only': return `${d}. It is the only move you have. Choice is overrated.`;
    case 'must-capture': return `${d}. Jumping is compulsory${captureChoices > 1 ? ', but you may choose which jump' : ''}.`;
    case 'multi': return `${d}: ${h.caps} pieces in one go. Greed, rewarded for once.`;
    case 'crown': return `${d}. It reaches the far row and is crowned king.`;
    case 'shot': return `${d}. It looks like a gift, but after their forced jump you take more back.`;
    case 'safe': return `${d}. It keeps your pieces covered; other moves let them jump you.`;
    case 'trade': return `${d}. It offers an even swap: they must jump, then you jump back.`;
    case 'king': return `${d}. Kings do best in the middle, where every square is reachable.`;
    case 'back-rank': return `${d}, and leave your back row alone: it stops them crowning.`;
    case 'centre': return `${d}. Pieces in the centre have more moves and fewer worries.`;
  }
}

export default function Game({ ctx }: { ctx: GameContext }) {
  const tut = ctx.inTutorial;
  const saved = useMemo(() => (tut ? undefined : ctx.restore<Saved>()), []);
  const [setup, setSetup] = useState<Setup>(saved?.setup ?? DEFAULT_SETUP);
  const [match, setMatch] = useState<Match>(() =>
    tut ? { mode: 'bot', level: 'crowe', humanSeat: 0, rated: false }
      : saved?.match && saved.state ? saved.match : { mode: 'bot', level: (saved?.setup ?? DEFAULT_SETUP).level, humanSeat: 0, rated: true },
  );
  const [state, setState] = useState<CkState>(() => (tut ? TUTORIAL_POSITIONS[0]() : saved?.state ?? newGame()));
  const [past, setPast] = useState<CkState[]>([]);
  const [tutStage, setTutStage] = useState(0);
  const [partial, setPartial] = useState<number[]>([]);
  const [anim, setAnim] = useState<{ prev: CkState; raw: RawMove; step: number } | null>(null);
  const [hint, setHint] = useState<number[] | null>(null);
  const [thinking, setThinking] = useState(false);
  const [showSetup, setShowSetup] = useState(false);
  const [drawAsk, setDrawAsk] = useState(false);
  const recorded = useRef(!!saved?.recorded);
  const stateRef = useRef(state);
  stateRef.current = state;
  const still = prefersReducedMotion();
  const turn = toMove(state);
  const isHumanTurn = turn >= 0 && (match.mode === 'local' || turn === match.humanSeat);
  const over = state.result !== -1;
  const flip = match.mode === 'local' ? true : match.humanSeat === 0; // your side at the bottom
  const botLevel = def.bots!.find((b) => b.id === match.level)!;
  const canAct = isHumanTurn && !anim && !over && !thinking;

  useEffect(() => {
    if (tut) return;
    ctx.save({ v: 1, setup, match, state, recorded: recorded.current } satisfies Saved);
  }, [state, setup, match]);

  const legal = useMemo(() => legalRaw(state), [state]);
  const mustJump = legal.length > 0 && legal[0].caps.length > 0;
  const movable = useMemo(() => new Set(legal.map((m) => m.path[0])), [legal]);
  const candidates = useMemo(() => (partial.length ? legal.filter((m) => partial.every((x, i) => m.path[i] === x)) : []), [legal, partial]);
  const targets = useMemo(() => new Set(candidates.map((m) => m.path[partial.length]).filter((x) => x != null)), [candidates, partial]);

  const nameOf = (seat: number) => (match.mode === 'local' ? profileName(match.players?.[seat]) ?? SIDE_NAME[seat] : seat === match.humanSeat ? 'You' : botLevel.name);

  // ---- committing a move (with a step-by-step slide for jumps) ----
  const commit = (raw: RawMove, by: 'human' | 'bot') => {
    const s = stateRef.current;
    const next = apply(s, { path: raw.path });
    setPartial([]);
    setHint(null);
    if (by === 'human' || match.mode === 'local') setPast((p) => [...p.slice(-60), s]);
    const finishMove = () => {
      setAnim(null);
      setState(next);
      if (raw.crown) playSound('chime');
      if (tut && by === 'human') {
        ctx.emit('moved');
        if (raw.caps.length) ctx.emit('captured');
        if (raw.caps.length >= 2) ctx.emit('multi');
        if (raw.crown) ctx.emit('crowned');
        if (tutStage < 2 && ((tutStage === 0 && raw.caps.length) || (tutStage === 1 && raw.caps.length >= 2))) {
          setTimeout(() => { setTutStage(tutStage + 1); setPast([]); setState(TUTORIAL_POSITIONS[tutStage + 1]()); }, 1300);
        }
      }
      if (next.result !== -1) onOver(next);
    };
    if (still) { playSound('piece-place'); finishMove(); return; }
    setAnim({ prev: s, raw, step: 0 });
    let step = 0;
    const tick = () => {
      step++;
      setAnim({ prev: s, raw, step });
      playSound(raw.caps.length ? 'piece-capture' : 'piece-place');
      if (step < raw.path.length - 1) setTimeout(tick, 240);
      else setTimeout(finishMove, 230);
    };
    setTimeout(tick, 30);
  };

  // ---- bot ----
  useEffect(() => {
    if (over || anim || match.mode !== 'bot' || turn < 0 || turn === match.humanSeat) return;
    if (tut && tutStage < 2) return;
    let live = true;
    setThinking(true);
    const t0 = Date.now();
    const snap = state;
    ask({ kind: 'move', state: snap, level: match.level, seed: randomSeed() }).then(({ path }) => {
      const wait = Math.max(0, (still ? 150 : 420) - (Date.now() - t0));
      setTimeout(() => {
        if (!live || stateRef.current !== snap) return;
        setThinking(false);
        const raw = legalRaw(snap).find((m) => m.path.length === path!.length && m.path.every((x, i) => x === path![i]));
        if (raw) commit(raw, 'bot');
      }, wait);
    });
    return () => { live = false; setThinking(false); };
  }, [state, anim, match, tutStage]);

  // ---- endings ----
  const endText = (n: CkState): { title: string; body: string; outcome: 'win' | 'loss' | 'draw' } => {
    const draw = n.result === 2;
    const won = match.mode === 'bot' && n.result === match.humanSeat;
    const winner = draw ? '' : nameOf(n.result);
    const reason =
      n.reason === 'no-pieces' ? 'took every piece' :
      n.reason === 'no-moves' ? 'left the other side without a move' :
      n.reason === 'resign' ? 'won by resignation' : '';
    if (draw) {
      const body = n.reason === 'forty' ? 'Forty moves each with no jump and no man moved. A draw, by sheer attrition.'
        : n.reason === 'repetition' ? 'The same position three times. A draw. History repeats; so does this board.'
        : 'A draw, agreed like gentlefolk. Nobody is happy. Very proper.';
      return { title: 'A draw', body, outcome: 'draw' };
    }
    if (match.mode === 'local') return { title: `${winner} wins`, body: `${winner} (${SIDE_NAME[n.result]}) ${reason}. The other side may now sulk.`, outcome: 'win' };
    return won
      ? { title: 'You win', body: `You ${reason}. ${botLevel.name} is putting the pieces away rather loudly.`, outcome: 'win' }
      : { title: `${winner} wins`, body: `${winner} ${reason}. The board, as ever, is indifferent.`, outcome: 'loss' };
  };

  const onOver = (n: CkState) => {
    if (tut) {
      ctx.emit('over');
      setTimeout(() => { setTutStage(2); setState(TUTORIAL_POSITIONS[2]()); }, 1800);
      return;
    }
    const t = endText(n);
    let summary;
    if (match.mode === 'local' && !recorded.current) {
      recorded.current = true;
      const seats = match.players ?? [];
      if (seatsRecordable(seats)) ctx.recordHeadToHead({ players: [seats[0], seats[1]], winner: n.result === 2 ? 'draw' : seats[n.result as 0 | 1] });
    }
    if (match.mode === 'bot' && !recorded.current) {
      recorded.current = true;
      const c = countPieces(n.board);
      summary = ctx.record({
        outcome: t.outcome,
        difficulty: match.level,
        opponent: match.rated ? { rating: botLevel.rating, rd: 60 } : undefined,
        counters: { games: 1, moves: Math.ceil(n.ply / 2), kingsLeft: match.humanSeat === 0 ? c.dk : c.lk, ...(t.outcome === 'win' ? { [`beat_${match.level}`]: 1 } : {}) },
      });
    }
    playSound(t.outcome === 'win' ? 'win' : t.outcome === 'draw' ? 'chime' : 'oops');
    ctx.showResult({
      title: t.title, body: t.body, summary,
      pose: t.outcome === 'win' ? 'cheer' : t.outcome === 'draw' ? 'bow' : 'oops',
      actions: [{ label: 'Look at the board', onClick: () => {} }, { label: 'Play again', primary: true, onClick: () => restart() }],
    });
  };

  const begin = (su: Setup) => {
    const humanSeat: 0 | 1 = su.side === 'dark' ? 0 : su.side === 'light' ? 1 : Math.random() < 0.5 ? 0 : 1;
    recorded.current = false;
    setMatch({ mode: su.mode, level: su.level, humanSeat: su.mode === 'local' ? 0 : humanSeat, rated: su.mode === 'bot' && su.rated, players: su.mode === 'local' ? su.players ?? defaultSeats(2) : undefined });
    setPast([]);
    setPartial([]);
    setHint(null);
    setState(newGame());
    setShowSetup(false);
    if (su.mode === 'local') ctx.say('Pass and play. Dark moves first. Turn the device round if you like.', 'idle');
    else ctx.say(humanSeat === 0 ? 'You are Dark, so you move first. Tap a piece, then a square.' : `You are Light. ${def.bots!.find((b) => b.id === su.level)!.name} moves first.`, 'idle');
  };
  const restart = () => begin(setup);

  const abandonIfRated = () => {
    const s = stateRef.current;
    if (!tut && match.mode === 'bot' && match.rated && s.result === -1 && s.ply >= 2 && !recorded.current) {
      recorded.current = true;
      ctx.record({ outcome: 'abandon', difficulty: match.level, opponent: { rating: botLevel.rating, rd: 60 }, counters: { games: 1 } });
    }
  };

  // ---- human input ----
  const tap = (sq: number) => {
    if (!canAct) return;
    const v = state.board[sq];
    const mine = v !== 0 && (v > 0 ? 0 : 1) === state.turn;
    if (partial.length) {
      if (targets.has(sq)) {
        const np = [...partial, sq];
        const done = candidates.find((m) => m.path.length === np.length && m.path.every((x, i) => x === np[i]));
        playSound('tap');
        if (done) commit(done, 'human');
        else setPartial(np);
        return;
      }
      // tapping a final landing square directly
      const ends = candidates.filter((m) => m.path[m.path.length - 1] === sq);
      if (ends.length === 1) { commit(ends[0], 'human'); return; }
      if (partial.length > 1) { ctx.say('Finish the jump: tap the next glowing square. Half a jump is no jump.', 'oops'); playSound('oops'); return; }
      if (mine && movable.has(sq)) { setPartial(sq === partial[0] ? [] : [sq]); playSound('tap'); return; }
      setPartial([]);
      if (!mine) return;
    }
    if (!mine) return;
    if (movable.has(sq)) { setPartial([sq]); playSound('tap'); return; }
    playSound('oops');
    if (mustJump) ctx.say('A jump is compulsory. One of the ringed pieces must capture.', 'oops');
    else ctx.say('That piece is boxed in. It has nowhere to go. I know the feeling.', 'oops');
  };

  // keyboard: Escape clears the selection
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape' && partial.length === 1) setPartial([]); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  });

  // ---- undo / draw / resign ----
  const undo = () => {
    if (anim || !past.length) return;
    let p = past.slice();
    let target = p.pop()!;
    if (match.mode === 'bot') while (target.turn !== match.humanSeat && p.length) target = p.pop()!;
    setPast(p);
    setPartial([]);
    setHint(null);
    setState(target);
    playSound('tap');
  };
  const canUndo = !tut && past.length > 0 && (match.mode === 'local' || !match.rated) && !anim;

  const offerDraw = () => {
    if (over || tut) return;
    if (match.mode === 'local') { setDrawAsk(true); return; }
    if (state.ply < 20) { ctx.say('Too early for a draw. Play on a little. Suffer a while longer.', 'idle'); return; }
    ctx.say(`${botLevel.name} considers it…`, 'think');
    const s = stateRef.current;
    ask({ kind: 'draw', state: s, botSeat: (1 - match.humanSeat) as 0 | 1, level: match.level }).then(({ accept }) => {
      if (stateRef.current !== s) return;
      if (accept) { const n = finish(s, 'agreed'); setState(n); onOver(n); }
      else ctx.say(`Declined. ${botLevel.name} thinks they are winning. They may even be right.`, 'oops', { important: true });
    });
  };

  const resign = () => {
    if (over || tut) return;
    const n = finish(stateRef.current, 'resign', match.mode === 'local' ? stateRef.current.turn : match.humanSeat);
    if (match.mode === 'bot' && !recorded.current && state.ply < 2) recorded.current = true; // nothing to rate yet
    setState(n);
    onOver(n);
  };

  // ---- hint ----
  const hintRef = useRef<() => string | null>(() => null);
  hintRef.current = () => {
    const s = stateRef.current;
    if (tut) ctx.emit('hint');
    if (s.result !== -1) return 'The game is over. Tap New game, if you have the stomach for it.';
    if (!isHumanTurn || anim) return 'Patience. It is not your turn. It so rarely is.';
    const choices = legal.filter((m) => m.caps.length).length;
    if (tut) {
      const h = suggest(s, 150);
      setHint(h.path);
      return hintText(h, choices);
    }
    ask({ kind: 'hint', state: s }).then(({ hint: h }) => {
      if (!h || stateRef.current !== s) return;
      setHint(h.path);
      ctx.say(hintText(h, choices), 'point', { important: true });
    });
    ctx.say('A moment. I am looking several moves ahead. It is mostly bleak.', 'think', { important: true });
    return null;
  };
  useEffect(() => {
    ctx.setHint(() => hintRef.current());
    return () => ctx.setHint(null);
  }, []);

  // ---- toolbar ----
  useEffect(() => {
    ctx.setToolbar(
      <>
        <button class="btn btn--small btn--primary" data-tut="new" onClick={() => !tut && setShowSetup(true)}>New game</button>
        {(match.mode === 'local' || !match.rated) && <button class="btn btn--small" onClick={undo} disabled={!canUndo}>Undo</button>}
        {!over && <button class="btn btn--small" onClick={offerDraw} disabled={tut}>Offer draw</button>}
        {!over && <button class="btn btn--small" onClick={resign} disabled={tut}>Resign</button>}
      </>,
    );
    return () => ctx.setToolbar(null);
  }, [match, canUndo, over, tut, past, state]);

  // ---- status ----
  const counts = countPieces((anim?.prev ?? state).board);
  const status = (() => {
    if (over) return endText(state).title;
    if (thinking) return `${botLevel.name} is thinking…`;
    if (anim) return '…';
    const who = match.mode === 'local' ? `${nameOf(turn)} to move` : isHumanTurn ? 'Your move' : `${botLevel.name} to move`;
    if (isHumanTurn && partial.length > 1) return 'Keep jumping: tap the next square';
    if (isHumanTurn && mustJump) return `${who}: you must jump`;
    return who;
  })();

  return (
    <div class={`ck ${still ? 'ck--still' : ''}`}>
      <div class="ck-plates" data-tut="players">
        {[0, 1].map((seat) => {
          const men = seat === 0 ? counts.dm : counts.lm, kings = seat === 0 ? counts.dk : counts.lk;
          return (
            <div class={`ck-plate ${turn === seat ? 'is-on' : ''} ${state.result === seat ? 'is-win' : ''}`}>
              <svg viewBox="-50 -50 100 100" class="ck-plate__piece" aria-hidden="true"><Piece v={seat === 0 ? 1 : -1} /></svg>
              <span class="ck-plate__name">{nameOf(seat)}</span>
              <span class="ck-plate__sub">
                {men} {men === 1 ? 'man' : 'men'}{kings ? `, ${kings} king${kings > 1 ? 's' : ''}` : ''}
                {match.mode === 'bot' && seat !== match.humanSeat ? ` · ~${botLevel.rating}${match.rated ? '' : ' unrated'}` : ''}
              </span>
            </div>
          );
        })}
      </div>
      <div class="ck-status" role="status" aria-live="polite">
        {status}
        {state.quiet >= 40 && !over && <span class="ck-quiet"> · {Math.floor((FORTY_MOVE_PLIES - state.quiet) / 2)} moves to a draw</span>}
      </div>
      <Board
        state={anim ? anim.prev : state}
        anim={anim}
        flip={flip}
        partial={partial}
        targets={canAct ? targets : new Set()}
        paths={canAct ? candidates.map((m) => m.path) : []}
        rings={canAct && mustJump && partial.length === 0 ? movable : new Set()}
        movable={canAct && !mustJump && partial.length === 0 ? movable : new Set()}
        hint={hint}
        onTap={tap}
      />
      <p class="ck-foot">{state.log.length ? `Last: ${state.log[state.log.length - 1]}` : 'Squares are numbered 1–32, as in the old books.'}</p>

      {showSetup && (
        <Modal onClose={() => setShowSetup(false)} label="New game">
          <h2>New game</h2>
          <SetupForm
            value={setup}
            onChange={setSetup}
            inProgress={!over && state.ply >= 2 && match.mode === 'bot' && match.rated}
            onStart={(su) => { abandonIfRated(); begin(su); }}
            onCancel={() => setShowSetup(false)}
          />
        </Modal>
      )}
      {drawAsk && (
        <Modal onClose={() => setDrawAsk(false)} label="Draw offered">
          <h2>Draw offered</h2>
          <p class="center">{SIDE_NAME[state.turn]} offers a draw. {SIDE_NAME[1 - state.turn]}, do you accept?</p>
          <div class="modal__actions">
            <button class="btn" onClick={() => setDrawAsk(false)}>Play on</button>
            <button class="btn btn--primary" onClick={() => { setDrawAsk(false); const n = finish(stateRef.current, 'agreed'); setState(n); onOver(n); }}>Accept draw</button>
          </div>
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
    <div class="ck-setup">
      <Segmented label="Players" options={[{ id: 'bot', label: 'Against the club' }, { id: 'local', label: 'Pass and play' }]} value={value.mode} onChange={(m) => up({ mode: m as Mode })} />
      {value.mode === 'local' && (
        <PickPlayers seats={value.players ?? defaultSeats(2)} onChange={(players) => up({ players })} labels={['Dark (first)', 'Light']} />
      )}
      {value.mode === 'bot' && (
        <>
          <BotPicker bots={def.bots!} value={value.level} onChange={(id) => up({ level: id as CkLevel })} />
          <div class="ck-setup__row">
            <span>You play</span>
            <Segmented label="Your side" options={[{ id: 'dark', label: 'Dark (first)' }, { id: 'light', label: 'Light' }, { id: 'random', label: 'Either' }]} value={value.side} onChange={(s) => up({ side: s as Side })} />
          </div>
          <label class="ck-setup__check">
            <input type="checkbox" checked={value.rated} onChange={(e) => up({ rated: (e.target as HTMLInputElement).checked })} />
            Rated game (no undo; counts toward your rating)
          </label>
        </>
      )}
      {inProgress && <p class="ck-setup__warn">Leaving this rated game early counts as a loss.</p>}
      <div class="modal__actions">
        <button class="btn" onClick={onCancel}>Cancel</button>
        <button class="btn btn--primary" onClick={() => onStart(value)}>Start</button>
      </div>
    </div>
  );
}

// ---------------- drawing ----------------

const SQ = 100;
const BORDER = 44;
const SIZE = SQ * 8 + BORDER * 2;

/** A turned-wood piece drawn at the origin. Kings are two pieces stacked with a brass crown. */
export function Piece({ v, glow }: { v: number; glow?: boolean }) {
  const dark = v > 0;
  const king = v === 2 || v === -2;
  const top = dark ? 'url(#ck-dark)' : 'url(#ck-light)';
  const side = dark ? 'var(--ck-pd-side)' : 'var(--ck-pl-side)';
  const one = (dy: number) => (
    <g transform={`translate(0 ${dy})`}>
      <circle r="38" cy="7" style={{ fill: side }} />
      <circle r="38" fill={top} />
      <circle r="38" fill="none" stroke={dark ? 'rgba(0,0,0,.6)' : 'rgba(70,50,20,.55)'} stroke-width="1.6" />
      <circle r="38" fill="none" class="ck-rim" />
      <circle r="30" fill="none" stroke={dark ? 'rgba(255,200,170,.12)' : 'rgba(80,58,24,.35)'} stroke-width="2.2" />
      <circle r="27.5" fill="none" stroke={dark ? 'rgba(0,0,0,.45)' : 'rgba(255,250,230,.35)'} stroke-width="1.2" />
      <circle r="17" fill="none" stroke={dark ? 'rgba(0,0,0,.35)' : 'rgba(80,58,24,.28)'} stroke-width="1.6" />
      <circle r="4" fill={dark ? 'rgba(0,0,0,.4)' : 'rgba(80,58,24,.3)'} />
      <ellipse cx="-12" cy="-16" rx="16" ry="8" transform="rotate(-28 -12 -16)" fill={dark ? 'rgba(255,220,200,.11)' : 'rgba(255,255,245,.35)'} />
    </g>
  );
  return (
    <g>
      <ellipse cx="3" cy={king ? 12 : 11} rx="40" ry="33" fill="rgba(0,0,0,.45)" />
      {glow && <circle r="46" fill="none" stroke="#e4cf8c" stroke-width="5" opacity=".85" />}
      {one(0)}
      {king && one(-10)}
      {king && (
        <g transform="translate(0 -12)" class="ck-crown">
          <path d="M-17 7 L-19 -9 L-9 -1 L0 -13 L9 -1 L19 -9 L17 7 Z" fill="url(#ck-brass)" stroke="#3b2d12" stroke-width="1.6" stroke-linejoin="round" />
          <rect x="-17" y="5" width="34" height="5" rx="1.5" fill="url(#ck-brass)" stroke="#3b2d12" stroke-width="1.2" />
          <circle cx="0" cy="-13" r="2.6" fill="#e6d08e" stroke="#3b2d12" stroke-width="1" />
        </g>
      )}
    </g>
  );
}

function Board({ state, anim, flip, partial, targets, paths, rings, movable, hint, onTap }: {
  state: CkState; anim: { prev: CkState; raw: RawMove; step: number } | null; flip: boolean;
  partial: number[]; targets: Set<number>; paths: number[][]; rings: Set<number>; movable: Set<number>;
  hint: number[] | null; onTap: (sq: number) => void;
}) {
  const pos = (i: number) => {
    const r = flip ? 7 - rowOf(i) : rowOf(i), c = flip ? 7 - colOf(i) : colOf(i);
    return { x: BORDER + c * SQ + SQ / 2, y: BORDER + r * SQ + SQ / 2 };
  };
  const line = (p: number[]) => p.map((i, k) => `${k ? 'L' : 'M'}${pos(i).x} ${pos(i).y}`).join(' ');
  const last = !anim && state.last ? state.last.path : null;
  const moving = anim ? anim.raw.path[0] : -1;
  const goneCaps = anim ? new Set(anim.raw.caps.slice(0, anim.step)) : new Set<number>();

  const squares = [];
  for (let r = 0; r < 8; r++) for (let c = 0; c < 8; c++) {
    const darkSq = (r + c) % 2 === 1;
    squares.push(<rect x={BORDER + c * SQ} y={BORDER + r * SQ} width={SQ} height={SQ} fill={darkSq ? 'url(#ck-walnut)' : 'url(#ck-maple)'} />);
  }

  return (
    <div class="ck-board" data-tut="board">
      <svg viewBox={`0 0 ${SIZE} ${SIZE}`} role="img" aria-label="Checkers board">
        <defs>
          <radialGradient id="ck-dark" cx="38%" cy="32%" r="75%">
            <stop offset="0" style={{ stopColor: 'var(--ck-pd-hi)' }} />
            <stop offset=".5" style={{ stopColor: 'var(--ck-pd)' }} />
            <stop offset="1" style={{ stopColor: 'var(--ck-pd-lo)' }} />
          </radialGradient>
          <radialGradient id="ck-light" cx="38%" cy="32%" r="75%">
            <stop offset="0" style={{ stopColor: 'var(--ck-pl-hi)' }} />
            <stop offset=".55" style={{ stopColor: 'var(--ck-pl)' }} />
            <stop offset="1" style={{ stopColor: 'var(--ck-pl-lo)' }} />
          </radialGradient>
          <linearGradient id="ck-brass" x1="0" y1="0" x2="1" y2="1">
            <stop offset="0" stop-color="#e2cb87" />
            <stop offset=".5" stop-color="#a68a4a" />
            <stop offset="1" stop-color="#6a5427" />
          </linearGradient>
          <pattern id="ck-walnut" width="200" height="100" patternUnits="userSpaceOnUse">
            <rect width="200" height="100" style={{ fill: 'var(--ck-sq-dark)' }} />
            <path d="M0 14 C50 8 120 22 200 12 M0 38 C70 32 130 46 200 36 M0 63 C60 57 140 71 200 61 M0 86 C80 80 120 94 200 84" fill="none" stroke="rgba(20,10,4,.4)" stroke-width="2" />
            <path d="M0 25 C60 21 130 31 200 24 M0 74 C50 70 150 80 200 72" fill="none" stroke="rgba(255,210,160,.06)" stroke-width="1.4" />
          </pattern>
          <pattern id="ck-maple" width="200" height="100" patternUnits="userSpaceOnUse">
            <rect width="200" height="100" style={{ fill: 'var(--ck-sq-light)' }} />
            <path d="M0 18 C60 12 120 26 200 16 M0 47 C70 41 130 55 200 45 M0 78 C60 72 140 86 200 76" fill="none" stroke="rgba(110,80,40,.22)" stroke-width="1.6" />
            <path d="M0 32 C50 28 150 38 200 30 M0 62 C70 58 130 68 200 60" fill="none" stroke="rgba(255,250,230,.18)" stroke-width="1.2" />
          </pattern>
          <linearGradient id="ck-frame" x1="0" y1="0" x2="1" y2="1">
            <stop offset="0" style={{ stopColor: 'var(--ck-frame-hi)' }} />
            <stop offset=".5" style={{ stopColor: 'var(--ck-frame)' }} />
            <stop offset="1" style={{ stopColor: 'var(--ck-frame-lo)' }} />
          </linearGradient>
        </defs>

        {/* frame with mitred corners and brass stringing */}
        <rect width={SIZE} height={SIZE} rx="10" fill="url(#ck-frame)" />
        <rect width={SIZE} height={SIZE} rx="10" fill="url(#ck-walnut)" opacity=".35" />
        <path d={`M0 0 L${BORDER} ${BORDER} M${SIZE} 0 L${SIZE - BORDER} ${BORDER} M0 ${SIZE} L${BORDER} ${SIZE - BORDER} M${SIZE} ${SIZE} L${SIZE - BORDER} ${SIZE - BORDER}`} stroke="rgba(0,0,0,.45)" stroke-width="2" />
        <rect x="3" y="3" width={SIZE - 6} height={SIZE - 6} rx="8" fill="none" stroke="rgba(255,220,170,.12)" stroke-width="2" />
        {squares}
        <rect x={BORDER - 7} y={BORDER - 7} width={SQ * 8 + 14} height={SQ * 8 + 14} fill="none" stroke="url(#ck-brass)" stroke-width="4" />
        <rect x={BORDER - 1.5} y={BORDER - 1.5} width={SQ * 8 + 3} height={SQ * 8 + 3} fill="none" stroke="rgba(0,0,0,.55)" stroke-width="3" />

        {/* square numbers */}
        {Array.from({ length: 32 }, (_, i) => {
          const p = pos(i);
          return <text class="ck-num" x={p.x - SQ / 2 + 7} y={p.y - SQ / 2 + 19}>{i + 1}</text>;
        })}

        {/* last move */}
        {last && last.map((i) => { const p = pos(i); return <rect x={p.x - SQ / 2} y={p.y - SQ / 2} width={SQ} height={SQ} fill="rgba(214,186,110,.2)" />; })}
        {/* hint */}
        {hint && (
          <g class="ck-hint">
            {hint.map((i) => { const p = pos(i); return <rect x={p.x - SQ / 2 + 3} y={p.y - SQ / 2 + 3} width={SQ - 6} height={SQ - 6} fill="rgba(170,205,150,.18)" stroke="#bcd7a2" stroke-width="4" />; })}
            <path d={line(hint)} fill="none" stroke="#bcd7a2" stroke-width="6" stroke-linecap="round" stroke-linejoin="round" stroke-dasharray="2 12" />
          </g>
        )}
        {/* candidate jump paths and the path so far */}
        {paths.filter((p) => p.length > 2).map((p) => <path d={line(p)} fill="none" stroke="rgba(226,203,135,.45)" stroke-width="5" stroke-dasharray="10 10" stroke-linecap="round" />)}
        {partial.length > 1 && <path d={line(partial)} fill="none" stroke="#e2cb87" stroke-width="8" stroke-linecap="round" stroke-linejoin="round" />}
        {partial[0] != null && (() => { const p = pos(partial[0]); return <rect x={p.x - SQ / 2 + 2} y={p.y - SQ / 2 + 2} width={SQ - 4} height={SQ - 4} fill="none" stroke="#e2cb87" stroke-width="4" />; })()}

        {/* pieces */}
        {state.board.map((v, i) => {
          if (!v || i === moving) return null;
          const p = pos(i);
          const gone = goneCaps.has(i);
          return (
            <g key={`p${i}`} transform={`translate(${p.x} ${p.y})`} class={`ck-piece ${gone ? 'is-gone' : ''} ${movable.has(i) ? 'is-movable' : ''}`}>
              {rings.has(i) && <circle r="47" class="ck-ring" />}
              {movable.has(i) && <circle r="45" class="ck-can" />}
              <Piece v={v} />
            </g>
          );
        })}
        {anim && (() => {
          const p = pos(anim.raw.path[anim.step]);
          const v = state.board[moving];
          const crowned = anim.raw.crown && anim.step === anim.raw.path.length - 1 ? 2 * Math.sign(v) : v;
          return (
            <g key="mover" class="ck-mover" style={{ transform: `translate(${p.x}px, ${p.y}px)` }}>
              <Piece v={crowned} />
            </g>
          );
        })()}
        {/* where the selected piece can go */}
        {[...targets].map((i) => { const p = pos(i); return <circle cx={p.x} cy={p.y} r="15" class="ck-dot" />; })}

        {/* tap targets on every dark square */}
        {Array.from({ length: 32 }, (_, i) => {
          const p = pos(i);
          return <rect x={p.x - SQ / 2} y={p.y - SQ / 2} width={SQ} height={SQ} fill="transparent" class="ck-hit" data-sq={i + 1} onClick={() => onTap(i)} />;
        })}
      </svg>
    </div>
  );
}
