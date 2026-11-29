import { useEffect, useMemo, useRef, useState } from 'preact/hooks';
import type { GameContext } from '@/core/context';
import { mulberry32, randomSeed } from '@/core/rng';
import { prefersReducedMotion } from '@/core/settings';
import { playSound } from '@/ui/sound';
import { Segmented } from '@/ui/Segmented';
import { PlayingCard } from '@/cards/PlayingCard';
import { BotPicker } from '@/cards/BotPicker';
import { makeCard } from '@/cards/deck';
import type { Card, Rank, Suit } from '@/cards/types';
import { Chip, ChipStack } from '../blackjack/Chip';
import {
  apply, init, isLegal, limits, places, potTotal, viewFor, BLIND_LEVELS,
  type Mode, type PMove, type PState,
} from './engine';
import { BOTS, PERSONALITY, SEAT_NAMES, decide, type BotId } from './bot';
import { adviceText, handText } from './advice';
import { line } from './voice';
import './style.css';

interface Setup {
  mode: Mode;
  opponents: number;
  level: BotId;
}
interface Pending {
  handsPlayed: number;
  handsWon: number;
  chipsWon: number;
  showdownsWon: number;
}
interface Saved {
  v: 1;
  setup: Setup;
  state?: PState;
  pending: Pending;
  helper: boolean;
}
const emptyPending = (): Pending => ({ handsPlayed: 0, handsWon: 0, chipsWon: 0, showdownsWon: 0 });
const HUMAN = 0;
const FLUSH_EVERY = 25;

/** Seat positions round the oval (percent of the table box), clockwise from the player at the bottom. */
const LAYOUT: Record<number, [number, number][]> = {
  2: [[50, 100], [50, 0]],
  3: [[50, 100], [8, 22], [92, 22]],
  4: [[50, 100], [3, 48], [50, 0], [97, 48]],
  5: [[50, 100], [3, 64], [20, 5], [80, 5], [97, 64]],
  6: [[50, 100], [3, 70], [5, 22], [50, 0], [95, 22], [97, 70]],
};

// ---- the lesson: a rigged heads-up hand against a polite opponent ----
const RK: Record<string, Rank> = { A: 1, T: 10, J: 11, Q: 12, K: 13 };
const cardOf = (s: string) => makeCard((RK[s[0]] ?? Number(s[0])) as Rank, s[1] as Suit);
function tutorialDeck(): Card[] {
  // heads-up, the player (seat 0) is the button and gets the first card
  const order = ['8S', 'KS', '8D', '4C', '3H', '8C', 'KH', '2D', '6H', '5S', '7D', '9C'];
  return order.map(cardOf);
}
const TUT_SEQ = ['call', 'bet', 'check', 'bet'];

function newTable(setup: Setup, seed: number, tut: boolean): PState {
  const names = SEAT_NAMES[setup.level];
  const seats = [{ name: 'You', kind: 'human' as const }];
  for (let i = 0; i < setup.opponents; i++) seats.push({ name: names[i % names.length], kind: 'bot' as const, level: tut ? 'tutorial' : setup.level } as never);
  return init({ seats, mode: setup.mode, button: tut ? 0 : Math.floor(mulberry32(seed)() * seats.length), rigged: tut ? [tutorialDeck()] : undefined, handsPerLevel: 10 }, seed);
}

export default function Game({ ctx }: { ctx: GameContext }) {
  const tut = ctx.inTutorial;
  const saved = useMemo(() => (tut ? undefined : ctx.restore<Saved>()), []);
  const [setup, setSetup] = useState<Setup>(tut ? { mode: 'cash', opponents: 1, level: 'pemberton' } : saved?.setup ?? { mode: 'tourney', opponents: 3, level: 'pemberton' });
  const [st, setSt] = useState<PState | null>(() => (tut ? newTable({ mode: 'cash', opponents: 1, level: 'pemberton' }, 11, true) : saved?.state?.v === 1 ? saved.state : null));
  const [helper, setHelper] = useState<boolean>(saved?.helper ?? true);
  const [raiseTo, setRaiseTo] = useState(0);
  const [showHistory, setShowHistory] = useState(false);
  const pending = useRef<Pending>(saved?.pending ?? emptyPending());
  const stRef = useRef(st);
  stRef.current = st;
  const tutStep = useRef(0);
  const tutDone = useRef<{ ev: string; at: number }[]>([]);
  const botRng = useRef(mulberry32(randomSeed()));
  const reduced = prefersReducedMotion();
  const [narrow, setNarrow] = useState(() => typeof window !== 'undefined' && window.innerWidth < 520);
  useEffect(() => {
    const f = () => setNarrow(window.innerWidth < 520);
    window.addEventListener('resize', f);
    return () => window.removeEventListener('resize', f);
  }, []);

  const persist = (s: PState | null, su = setup, h = helper) => {
    if (!tut) ctx.save({ v: 1, setup: su, state: s ?? undefined, pending: pending.current, helper: h } satisfies Saved);
  };

  // ---- recording ----
  const avgRating = (s: PState) => {
    const bots = s.seats.filter((p) => p.kind === 'bot');
    const r = bots.map((p) => BOTS.find((b) => b.id === p.level)?.rating ?? 1200);
    return Math.round(r.reduce((a, b) => a + b, 0) / Math.max(1, r.length));
  };
  const flushCash = () => {
    const p = pending.current;
    if (tut || p.handsPlayed === 0) return;
    ctx.record({ outcome: p.chipsWon > 0 ? 'win' : p.chipsWon < 0 ? 'loss' : 'draw', difficulty: `cash-${setup.level}`, counters: roundCounters(p) });
    pending.current = emptyPending();
  };
  const tallyHand = (s: PState) => {
    const r = s.result;
    if (!r || tut) return;
    const me = s.seats[HUMAN];
    const dealtIn = r.net[HUMAN] !== 0 || (r.log.some((e) => e.seat === HUMAN)) || me.hole?.length === 2;
    if (!dealtIn) return;
    const p = pending.current;
    p.handsPlayed++;
    if (r.net[HUMAN] > 0) p.handsWon++;
    p.chipsWon += r.net[HUMAN] / r.blinds[1];
    if (r.wentToShowdown && r.shown[HUMAN] && r.pots.some((pt) => !pt.returned && pt.winners.includes(HUMAN))) p.showdownsWon++;
  };

  const onHandOver = (s: PState) => {
    const r = s.result!;
    tallyHand(s);
    const won = r.net[HUMAN] > 0;
    if (won) playSound(r.net[HUMAN] > r.blinds[1] * 20 ? 'win' : 'chime');
    if (tut) {
      if (won) ctx.emit('won');
      return;
    }
    if (s.mode === 'tourney') {
      const out = s.seats[HUMAN].out;
      if (out || s.over) {
        const pl = places(s);
        const place = pl[HUMAN];
        const n = s.seats.length;
        const summary = ctx.record({
          outcome: place === 1 ? 'win' : 'loss', difficulty: `sng-${setup.level}`, score: n - place,
          opponent: { rating: avgRating(s), rd: 60 }, counters: roundCounters(pending.current),
        });
        pending.current = emptyPending();
        persist(s);
        setTimeout(() => ctx.showResult({
          title: place === 1 ? 'You won the tournament' : `You finished ${ordinal(place)} of ${n}`,
          body: place === 1 ? line('tourneyWin') : line('tourneyLose'),
          summary, pose: place === 1 ? 'cheer' : 'oops',
          actions: [{ label: 'Close', onClick: () => {} }, { label: 'New tournament', primary: true, onClick: () => startTable() }],
        }), 1200);
        return;
      }
    } else if (pending.current.handsPlayed >= FLUSH_EVERY) flushCash();
    // a word from Podrick, now and then
    if (won && r.wentToShowdown && Math.random() < 0.35) ctx.say(line('win'), 'cheer');
    else if (!won && r.net[HUMAN] < -r.blinds[1] * 15 && Math.random() < 0.4) ctx.say(line('lose'), 'idle');
  };

  // ---- moves ----
  const doMove = (m: PMove) => {
    const s = stRef.current;
    if (!s || !isLegal(s, m)) return;
    const next = apply(s, m);
    if (m.type === 'fold') playSound('card-slide');
    else if (m.type === 'bet' || m.type === 'raise' || m.type === 'call') playSound('card-chip');
    if (next.board.length > s.board.length) setTimeout(() => playSound('card-flip'), 120);
    setSt(next);
    if (next.result && !s.result) onHandOver(next);
    persist(next);
  };

  const humanMove = (m: PMove, tag: string) => {
    if (tut && TUT_SEQ[tutStep.current] !== tag) return;
    doMove(m);
    if (tut) {
      tutStep.current++;
      const n = tutDone.current.filter((d) => d.ev.startsWith(`${tag}-`)).length + 1;
      const ev = `${tag}-${n}`;
      tutDone.current.push({ ev, at: Date.now() });
      ctx.emit(ev);
    }
  };
  // if the player raced ahead of the lesson, repeat what they did so the waiting step catches up
  useEffect(() => {
    if (!tut) return;
    const id = setInterval(() => {
      const now = Date.now();
      for (const d of tutDone.current) if (now - d.at > 1000) ctx.emit(d.ev);
    }, 1200);
    return () => clearInterval(id);
  }, []);

  // bots move by themselves, after a short think, seeing only their own view
  useEffect(() => {
    if (!st || st.result || st.over) return;
    const seat = st.toAct;
    if (seat < 0 || st.seats[seat].kind !== 'bot') return;
    const delay = reduced ? 250 : 650 + Math.floor(botRng.current() * 500);
    const id = setTimeout(() => {
      const s = stRef.current;
      if (!s || s.toAct !== seat || s.result) return;
      const m = decide(viewFor(s, seat), seat, s.seats[seat].level ?? 'pemberton', botRng.current);
      doMove(m);
    }, delay);
    return () => clearTimeout(id);
  }, [st]);

  // keep the raise slider sensible when it becomes our turn
  const myTurn = !!st && !st.result && st.toAct === HUMAN;
  const L = st && myTurn ? limits(st, HUMAN) : null;
  useEffect(() => {
    if (L && L.canRaise) setRaiseTo(L.minTo);
  }, [st?.toAct, st?.street, st?.handNo, st?.currentBet]);

  // ---- starting, leaving ----
  const startTable = (su = setup) => {
    const s0 = stRef.current;
    if (s0 && !tut) {
      if (s0.mode === 'cash') flushCash();
      else if (!s0.over && !s0.seats[HUMAN].out && s0.handNo > 1) {
        // walking out of a tournament counts as a loss
        ctx.record({ outcome: 'abandon', difficulty: `sng-${setup.level}`, opponent: { rating: avgRating(s0), rd: 60 }, counters: roundCounters(pending.current) });
        pending.current = emptyPending();
      }
    }
    const s = newTable(su, randomSeed(), false);
    setSt(s);
    persist(s, su);
    const first = s.seats.find((p) => p.kind === 'bot');
    if (first) ctx.say(`${first.name}: "${PERSONALITY[first.name] ?? 'Good evening.'}"`, 'idle');
  };
  const leave = () => {
    const s = stRef.current;
    if (s && s.mode === 'cash') flushCash();
    else if (s && !s.over && !s.seats[HUMAN].out && s.handNo > 1) {
      ctx.record({ outcome: 'abandon', difficulty: `sng-${setup.level}`, opponent: { rating: avgRating(s), rd: 60 }, counters: roundCounters(pending.current) });
      pending.current = emptyPending();
    }
    setSt(null);
    persist(null);
  };
  // the cash session ends when you leave the room
  useEffect(() => () => {
    const s = stRef.current;
    if (s && s.mode === 'cash') {
      flushCash();
      persist(s);
    }
  }, []);

  const nextHand = () => {
    const s = stRef.current;
    if (!s || !s.result || s.over) return;
    if (s.mode === 'tourney' && s.seats[HUMAN].out) return;
    if (s.mode === 'cash' && s.seats[HUMAN].stack === 0) return;
    doMove({ type: 'next' });
  };
  const rebuy = () => {
    const s = stRef.current;
    if (!s) return;
    doMove({ type: 'rebuy', seat: HUMAN });
    ctx.say(line('rebuy'), 'bow');
  };

  // ---- keyboard ----
  useEffect(() => {
    const k = (e: KeyboardEvent) => {
      if (e.target instanceof HTMLInputElement || e.metaKey || e.ctrlKey || e.altKey) return;
      const s = stRef.current;
      if (!s) return;
      if (s.result && (e.key === 'Enter' || e.key === 'n') && !(e.target instanceof HTMLButtonElement)) { nextHand(); return; }
      if (s.toAct !== HUMAN || s.result) return;
      const Lm = limits(s, HUMAN);
      const key = e.key.toLowerCase();
      if (key === 'f' && !Lm.canCheck) humanMove({ type: 'fold' }, 'fold');
      else if (key === 'c') humanMove(Lm.canCheck ? { type: 'check' } : { type: 'call' }, Lm.canCheck ? 'check' : 'call');
      else if (key === 'r' && Lm.canRaise) confirmRaise();
    };
    window.addEventListener('keydown', k);
    return () => window.removeEventListener('keydown', k);
  });

  // ---- hint ----
  const hintRef = useRef<() => string | null>(() => null);
  hintRef.current = () => {
    const s = stRef.current;
    if (tut) ctx.emit('hint');
    if (!s) return 'Choose a table and sit down. Mrs Pemberton is the gentlest. She is also, I fear, the dullest.';
    if (s.result) return 'The hand is over. Tap Next hand when you are ready. I am never ready. I go anyway.';
    return adviceText(viewFor(s, HUMAN), HUMAN);
  };
  useEffect(() => {
    ctx.setHint(() => hintRef.current());
    return () => ctx.setHint(null);
  }, []);

  // ---- toolbar ----
  useEffect(() => {
    ctx.setToolbar(
      <div class="he-bar">
        <button class={`btn btn--small ${helper ? 'is-on' : ''}`} aria-pressed={helper} data-tut="helper" onClick={() => { const h = !helper; setHelper(h); persist(stRef.current, setup, h); }}>
          Hand helper: {helper ? 'on' : 'off'}
        </button>
        {st && <button class="btn btn--small" data-tut="history-btn" onClick={() => setShowHistory((x) => !x)}>History</button>}
        {st && !tut && <button class="btn btn--small" onClick={leave}>{st.mode === 'cash' ? 'Cash out' : 'Leave table'}</button>}
      </div>,
    );
  }, [helper, !!st, st?.mode, setup]);

  // ---- confirm raise ----
  const confirmRaise = () => {
    const s = stRef.current;
    if (!s) return;
    const Lm = limits(s, HUMAN);
    if (!Lm.canRaise) return;
    const to = Math.max(Lm.minTo, Math.min(Lm.maxTo, Math.round(raiseTo)));
    humanMove(Lm.isBet ? { type: 'bet', to } : { type: 'raise', to }, 'bet');
  };

  if (!st) return <SetupPanel setup={setup} onChange={(su) => { setSetup(su); persist(null, su); }} onStart={() => startTable()} />;

  // ---- render ----
  const n = st.seats.length;
  // on a narrow phone the side seats sit out on the rail, clear of the shared cards
  const pos = narrow ? LAYOUT[n].map(([x, y]): [number, number] => [x < 10 ? -1 : x > 90 ? 101 : x, y]) : LAYOUT[n];
  const pot = potTotal(st);
  const betsOut = st.seats.reduce((a, p) => a + p.bet, 0);
  const view = viewFor(st, HUMAN);
  const me = view.seats[HUMAN];
  const r = st.result;
  const winners = new Set(r ? r.pots.filter((p) => !p.returned).flatMap((p) => p.winners) : []);
  const toActName = st.toAct >= 0 && !r ? st.seats[st.toAct].name : '';
  const levelInfo = st.mode === 'tourney'
    ? `Level ${st.level + 1} · blinds ${st.blinds[0]}/${st.blinds[1]}${st.level + 1 < BLIND_LEVELS.length ? ` · rise in ${st.handsPerLevel - ((st.handNo - 1) % st.handsPerLevel)}` : ''}`
    : `Cash game · blinds ${st.blinds[0]}/${st.blinds[1]}`;
  const bigPot = pot - betsOut;
  const humanBusted = st.mode === 'tourney' ? st.seats[HUMAN].out : st.seats[HUMAN].stack === 0 && !!r;

  return (
    <div class={`he he--n${n}`}>
      <div class="he-status" data-tut="status">
        <span>{levelInfo}</span>
        <span>Hand {st.handNo}</span>
      </div>

      <div class="he-table" data-tut="table">
        <div class="he-felt" />
        <div class="he-centre">
          <div class="he-pot" data-tut="pot" aria-live="polite">
            {pot > 0 && !r && <><ChipStack amount={Math.max(1, bigPot)} size={20} max={4} /> <span>Pot {pot}</span></>}
            {r && <span class="he-result">{resultLine(st)}</span>}
          </div>
          <div class="he-board" data-tut="board">
            {[0, 1, 2, 3, 4].map((i) => {
              const c = st.board[i];
              return c ? (
                <div class={`he-boardcard ${reduced ? '' : 'is-new'}`} key={`${st.handNo}-${c.id}`} style={{ animationDelay: `${i < 3 ? i * 110 : 0}ms` }}>
                  <PlayingCard card={c} index="large" />
                </div>
              ) : (
                <div class="he-boardslot" key={`slot-${i}`} />
              );
            })}
          </div>
        </div>

        {view.seats.map((p, i) => {
          if (i === HUMAN) return null;
          const [x, y] = pos[i];
          const acting = st.toAct === i && !r;
          const shown = r?.shown[i] ?? (view.shownSeats[i] ? p.hole : null);
          const isWinner = winners.has(i);
          return (
            <div class={`he-seat ${acting ? 'is-acting' : ''} ${p.folded ? 'is-folded' : ''} ${p.out ? 'is-out' : ''} ${isWinner ? 'is-winner' : ''}`} style={{ left: `${x}%`, top: `${y}%` }} data-tut={i === 1 ? 'opponent' : undefined} key={i}>
              <div class="he-seat__cards">
                {!p.out && (shown ?? p.hole ?? [null, null]).length > 0 && !(p.folded && !shown) && (
                  (shown ?? [null, null]).map((c, k) => (
                    <div class={`he-mini ${reduced ? '' : 'is-dealt'}`} key={`${st.handNo}-${k}`} style={{ animationDelay: `${(k * n + ((i - st.sb + n) % n)) * 90}ms` }}>
                      <PlayingCard card={c as Card | null} faceUp={!!shown} index="large" />
                    </div>
                  ))
                )}
              </div>
              <div class="he-seat__plate">
                <strong title={PERSONALITY[p.name]}>{p.name}</strong>
                <span class="he-seat__stack">{p.out ? (st.mode === 'tourney' ? 'Out' : 'Sitting out') : p.stack}</span>
              </div>
              <div class="he-seat__act">{acting ? <span class="he-thinking">Thinking<i>.</i><i>.</i><i>.</i></span> : r && shown && r.hands[i] ? r.hands[i] : p.lastAction}</div>
              {st.button === i && <span class="he-dealer" title="Dealer button">D</span>}
              {isWinner && r && <span class="he-won">+{r.net[i] > 0 ? r.net[i] : r.pots.filter((pt) => pt.winners.includes(i)).reduce((a, pt) => a + pt.shares[pt.winners.indexOf(i)], 0)}</span>}
            </div>
          );
        })}

        {view.seats.map((p, i) => (i !== HUMAN && p.bet > 0 && !r ? <Bet amount={p.bet} x={pos[i][0]} y={pos[i][1]} key={`bet${i}`} /> : null))}
        {/* the player's own bet and button, at the bottom of the oval */}
        {me.bet > 0 && !r && <Bet amount={me.bet} x={50} y={100} />}
        {st.button === HUMAN && <span class="he-dealer he-dealer--me" title="Dealer button">D</span>}
      </div>

      <div class={`he-me ${myTurn ? 'is-acting' : ''} ${winners.has(HUMAN) ? 'is-winner' : ''} ${me.folded ? 'is-folded' : ''}`} data-tut="me">
        <div class="he-me__cards" data-tut="hole">
          {(me.hole ?? []).map((c, k) => (
            <div class={`he-holecard ${reduced ? '' : 'is-dealt'}`} key={`${st.handNo}-${c.id}`} style={{ animationDelay: `${(k * n + ((HUMAN - st.sb + n) % n)) * 90}ms` }}>
              <PlayingCard card={c} />
            </div>
          ))}
        </div>
        <div class="he-me__info">
          <div class="he-me__stack"><Chip value={100} size={22} label="" /> <strong>{me.stack}</strong> <small>chips</small></div>
          <div class="he-me__turn" aria-live="polite">
            {r ? (r.net[HUMAN] > 0 ? `You won ${r.net[HUMAN]} chips` : winners.has(HUMAN) ? 'You got your chips back' : me.folded ? 'You folded' : r.net[HUMAN] < 0 ? `You lost ${-r.net[HUMAN]} chips` : '')
              : myTurn ? 'Your turn' : me.folded ? 'You folded' : me.allIn ? 'You are all in' : toActName ? `${toActName} to act` : ''}
            {!r && me.lastAction && !myTurn && <span class="he-me__last"> · {me.lastAction}</span>}
          </div>
          {helper && !me.folded && me.hole && me.hole.length === 2 && <div class="he-helper" data-tut="helpertext">{handText(me.hole, st.board)}</div>}
        </div>
      </div>

      {/* actions */}
      {myTurn && L && (
        <div class="he-actions" data-tut="actions">
          <div class="he-actions__main">
            <button class="btn he-btn" data-tut="fold" disabled={L.canCheck} onClick={() => humanMove({ type: 'fold' }, 'fold')}>Fold</button>
            {L.canCheck
              ? <button class="btn he-btn" data-tut="check" onClick={() => humanMove({ type: 'check' }, 'check')}>Check</button>
              : <button class="btn he-btn" data-tut="call" onClick={() => humanMove({ type: 'call' }, 'call')}>{L.toCall >= me.stack ? `Call all in ${L.toCall}` : `Call ${L.toCall}`}</button>}
            {L.canRaise && (
              <button class="btn btn--primary he-btn" data-tut="raise" onClick={confirmRaise}>
                {raiseTo >= L.maxTo ? `All in ${L.maxTo}` : `${L.isBet ? 'Bet' : 'Raise to'} ${Math.max(L.minTo, raiseTo)}`}
              </button>
            )}
          </div>
          {L.canRaise && L.maxTo > L.minTo && (
            <div class="he-sizer" data-tut="sizer">
              <input
                type="range" min={L.minTo} max={L.maxTo} step={Math.max(1, Math.round(st.blinds[1] / 2))} value={raiseTo}
                aria-label={L.isBet ? 'Bet amount' : 'Raise to'}
                onInput={(e) => setRaiseTo(Number((e.target as HTMLInputElement).value))}
              />
              <div class="he-quick">
                {[['½ pot', 0.5], ['Pot', 1]].map(([lab, f]) => {
                  const to = Math.min(L.maxTo, Math.max(L.minTo, Math.round(me.bet + L.toCall + (pot + L.toCall) * (f as number))));
                  return <button class="btn btn--small" data-tut={f === 1 ? 'q-pot' : 'q-half'} onClick={() => setRaiseTo(to)}>{lab as string}</button>;
                })}
                <button class="btn btn--small" onClick={() => setRaiseTo(L.minTo)}>Min</button>
                <button class="btn btn--small" data-tut="allin" onClick={() => setRaiseTo(L.maxTo)}>All in</button>
              </div>
            </div>
          )}
        </div>
      )}
      {r && (
        <div class="he-after">
          {humanBusted && st.mode === 'cash' && <button class="btn btn--primary" onClick={rebuy}>Buy back in ({st.startStack} chips)</button>}
          {humanBusted && st.mode === 'tourney' && <button class="btn btn--primary" onClick={() => startTable()}>New tournament</button>}
          {!humanBusted && !st.over && <button class="btn btn--primary" data-tut="next" onClick={() => { nextHand(); if (tut) ctx.emit('next'); }}>Next hand</button>}
          {st.over && !humanBusted && <button class="btn btn--primary" onClick={() => startTable()}>New tournament</button>}
        </div>
      )}

      {showHistory && <History st={st} />}
      {!tut && <p class="he-keys muted-on-bg">Keys: F fold · C check or call · R bet or raise · Enter next hand</p>}
    </div>
  );
}

function roundCounters(p: Pending): Record<string, number> {
  return { handsPlayed: p.handsPlayed, handsWon: p.handsWon, chipsWon: Math.round(p.chipsWon * 100) / 100, showdownsWon: p.showdownsWon };
}

function ordinal(n: number) {
  return ['first', 'second', 'third', 'fourth', 'fifth', 'sixth'][n - 1] ?? `${n}th`;
}

function resultLine(s: PState): string {
  const r = s.result!;
  const main = r.pots.filter((p) => !p.returned);
  if (!main.length) return '';
  const p = main[0];
  const who = p.winners.map((w) => (w === HUMAN ? 'You' : s.seats[w].name));
  const verb = who.length > 1 ? `${who.join(' and ')} split the pot of ${p.amount}` : `${who[0]} ${who[0] === 'You' ? 'win' : 'wins'} the pot of ${p.amount}`;
  const side = main.length > 1 ? ` (+${main.length - 1} side pot${main.length > 2 ? 's' : ''})` : '';
  return `${verb}${p.hand && r.wentToShowdown ? ` with ${p.hand}` : ''}${side}`;
}

/** a bet sits between the seat and the middle of the table */
function Bet({ amount, x, y }: { amount: number; x: number; y: number }) {
  const bx = x + (50 - x) * 0.42;
  const by = y + (50 - y) * 0.42;
  return (
    <span class="he-bet" style={{ left: `${bx}%`, top: `${by}%` }}>
      <ChipStack amount={amount} size={18} max={4} />
      <b>{amount}</b>
    </span>
  );
}

function History({ st }: { st: PState }) {
  const hs = st.history.slice(-5).reverse();
  if (!hs.length) return <div class="he-history panel"><p class="muted">No hands finished yet. History is, as ever, still being written.</p></div>;
  return (
    <div class="he-history panel" data-tut="history">
      <h3>Last hands</h3>
      {hs.map((h) => {
        const mine = h.net[HUMAN];
        return (
          <details>
            <summary>
              <span>Hand {h.handNo}</span>
              <span class={mine > 0 ? 'is-up' : mine < 0 ? 'is-down' : ''}>{mine > 0 ? `+${mine}` : mine < 0 ? `−${-mine}` : '0'}</span>
              <span class="he-history__board">{h.board.map((c) => shortCard(c)).join(' ') || 'no flop'}</span>
            </summary>
            <ol>
              {h.log.map((e) => <li><b>{e.seat === HUMAN ? 'You' : st.seats[e.seat]?.name}</b> {e.seat === HUMAN ? e.text.replace(/^(\w+)s\b/, '$1').replace(/^shows/, 'show').replace(/^wins/, 'win').replace(/^gets/, 'get').replace(/^is /, 'are ') : e.text}{e.street !== 'preflop' && e.street !== 'showdown' ? '' : ''}</li>)}
              {h.shown.map((c, i) => c && i !== HUMAN ? <li class="muted">{st.seats[i].name} held {c.map(shortCard).join(' ')}</li> : null)}
            </ol>
          </details>
        );
      })}
    </div>
  );
}
const SUITCH: Record<string, string> = { S: '♠', H: '♥', D: '♦', C: '♣' };
const shortCard = (c: Card) => `${c.rank === 1 ? 'A' : c.rank === 11 ? 'J' : c.rank === 12 ? 'Q' : c.rank === 13 ? 'K' : c.rank}${SUITCH[c.suit] ?? ''}`;

function SetupPanel({ setup, onChange, onStart }: { setup: Setup; onChange: (s: Setup) => void; onStart: () => void }) {
  return (
    <div class="he-setup panel" data-tut="setup">
      <h2>Take a seat</h2>
      <div class="he-setup__row">
        <span>Game</span>
        <Segmented<Mode> label="Game" options={[{ id: 'tourney', label: 'Sit and go' }, { id: 'cash', label: 'Cash game' }]} value={setup.mode} onChange={(mode) => onChange({ ...setup, mode })} />
      </div>
      <p class="muted small">{setup.mode === 'tourney' ? 'Everyone starts with 1,500 chips. Blinds rise every 10 hands. Last one with chips wins. Rated.' : 'Blinds 5/10, 1,000 chips. Buy back in whenever you run dry. Play money only, naturally.'}</p>
      <div class="he-setup__row">
        <span>Opponents</span>
        <Segmented<string> label="Opponents" options={[1, 2, 3, 4, 5].map((k) => ({ id: String(k), label: String(k) }))} value={String(setup.opponents)} onChange={(k) => onChange({ ...setup, opponents: Number(k) })} />
      </div>
      <BotPicker bots={BOTS} value={setup.level} onChange={(id) => onChange({ ...setup, level: id as BotId })} />
      <p class="muted small">Every seat at the table plays in the style you pick.</p>
      <div class="row" style={{ justifyContent: 'center' }}>
        <button class="btn btn--primary" data-tut="start" onClick={onStart}>Deal me in</button>
      </div>
    </div>
  );
}

