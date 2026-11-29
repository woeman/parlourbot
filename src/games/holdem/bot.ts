/**
 * Hold'em bots. Each sees only viewFor(state, itsSeat): its own two cards, the board and the public betting.
 *
 *  pemberton  loose-passive "calling station": plays almost every hand, calls far too much, rarely raises.
 *  wimble     tight-passive "rock": plays few hands, bets only the nuts-ish, folds to pressure.
 *  ashgrove   tight-aggressive: position-aware preflop ranges, Monte Carlo equity vs estimated ranges, pot odds.
 *  countess   strong: as ashgrove plus opponent modelling (VPIP / PFR / fold-to-bet), mixed bluffs and semi-bluffs,
 *             position, and bet sizes chosen by board texture and opponent type.
 */
import type { Bot } from '@/core/match';
import type { BotLevel } from '@/core/registry';
import { code, evaluate, categoryOf, PAIR, TWO_PAIR, TRIPS } from './eval';
import { equity, preflopPercentile } from './equity';
import { isLegal, limits, playersInHand, potTotal, type PMove, type PState } from './engine';

export type BotId = 'pemberton' | 'wimble' | 'ashgrove' | 'countess';

export const BOTS: (BotLevel & { id: BotId; style: string })[] = [
  { id: 'pemberton', name: 'Mrs Pemberton', rating: 900, style: 'Loose and passive', blurb: 'Calls everything, out of politeness. Easy pickings.' },
  { id: 'wimble', name: 'Mr Wimble', rating: 1150, style: 'Tight and passive', blurb: 'Waits for aces. Folds to a stern look.' },
  { id: 'ashgrove', name: 'Dr Ashgrove', rating: 1450, style: 'Tight and aggressive', blurb: 'Counts the pot odds. Raises without mercy.' },
  { id: 'countess', name: 'The Countess', rating: 1750, style: 'Strong and tricky', blurb: 'Reads you like a will. Bluffs at the worst moments.' },
];

/** Extra names so a six-handed table of one style still has six different people. */
export const SEAT_NAMES: Record<BotId, string[]> = {
  pemberton: ['Mrs Pemberton', 'Uncle Barnaby', 'Aunt Hester', 'The Vicar', 'Cousin Dora'],
  wimble: ['Mr Wimble', 'Miss Thorne', 'Mr Gaunt', 'Sister Agnes', 'The Coroner'],
  ashgrove: ['Dr Ashgrove', 'Canon Fell', 'Mrs Crane', 'Major Blight', 'Mr Sallow'],
  countess: ['The Countess', 'Lord Mordaunt', 'Madame Vane', 'Mr Grimsditch', 'Lady Ashby'],
};

/** One glum line each, said when they sit down. */
export const PERSONALITY: Record<string, string> = {
  'Mrs Pemberton': 'I never fold. It seems so rude.',
  'Uncle Barnaby': 'I call, therefore I am. Poor.',
  'Aunt Hester': 'One must see the flop. One must see everything, dear.',
  'The Vicar': 'I shall call. Faith, you see.',
  'Cousin Dora': 'Is a pair good? I am always told it is.',
  'Mr Wimble': 'I have folded since 1887. It keeps me alive.',
  'Miss Thorne': 'Only aces. And then, only reluctantly.',
  'Mr Gaunt': 'Every bet is a trap. Every chair, a draught.',
  'Sister Agnes': 'Patience is a virtue. Folding is a lifestyle.',
  'The Coroner': 'I wait. I am very good at waiting.',
  'Dr Ashgrove': 'Your odds are poor. I can show you the arithmetic.',
  'Canon Fell': 'I raise in the name of mathematics.',
  'Mrs Crane': 'Position, dear. Everything is position. And damp.',
  'Major Blight': 'Attack. Retreat only from bad pot odds.',
  'Mr Sallow': 'Fold, call, raise. Mostly raise.',
  'The Countess': 'I have buried three husbands and many stacks.',
  'Lord Mordaunt': 'Bluffing is merely lying with better manners.',
  'Madame Vane': 'Your hand is trembling. Or the house is.',
  'Mr Grimsditch': 'I read players. Mostly obituaries.',
  'Lady Ashby': 'Bet big. Smile small. Leave early.',
};

// ---------- shared helpers ----------
interface Ctx {
  v: PState;
  me: number;
  hole: number[];
  board: number[];
  pot: number;
  toCall: number;
  stack: number;
  bb: number;
  opps: number[];
  L: ReturnType<typeof limits>;
  inPosition: boolean;
  rng: () => number;
}

function context(v: PState, me: number, rng: () => number): Ctx {
  const p = v.seats[me];
  const L = limits(v, me);
  const opps = playersInHand(v).filter((i) => i !== me);
  const n = v.seats.length;
  // in position: no opponent still in the hand acts after us after the flop
  const dist = (i: number) => (i - v.button - 1 + n) % n;
  const inPosition = opps.every((o) => dist(o) < dist(me));
  return {
    v, me, hole: (p.hole ?? []).map(code), board: v.board.map(code), pot: potTotal(v), toCall: L.toCall, stack: p.stack,
    bb: v.blinds[1], opps, L, inPosition, rng,
  };
}

const check = (c: Ctx): PMove => (c.L.canCheck ? { type: 'check' } : { type: 'fold' });
const call = (c: Ctx): PMove => (c.L.canCheck ? { type: 'check' } : { type: 'call' });
const foldOrCheck = check;

/** Bet or raise so that `add` more chips go in on top of calling, clamped to the legal range. */
function raise(c: Ctx, totalTo: number): PMove {
  if (!c.L.canRaise) return call(c);
  let to = Math.round(totalTo);
  to = Math.max(c.L.minTo, Math.min(c.L.maxTo, to));
  // if the raise leaves a tiny stack behind, just go all in
  if (c.L.maxTo - to < c.bb * 2 || to > c.L.maxTo * 0.8) to = c.L.maxTo;
  return c.L.isBet ? { type: 'bet', to } : { type: 'raise', to };
}
/** a bet or raise sized as a fraction of the pot (after calling) */
function potRaise(c: Ctx, frac: number): PMove {
  const myBet = c.v.seats[c.me].bet;
  const afterCall = c.pot + c.toCall;
  return raise(c, myBet + c.toCall + afterCall * frac);
}

const potOdds = (c: Ctx) => (c.toCall <= 0 ? 0 : c.toCall / (c.pot + c.toCall));
const madeCategory = (c: Ctx) => (c.board.length >= 3 ? categoryOf(evaluate([...c.hole, ...c.board])) : -1);
/** our best hand uses at least one hole card meaningfully (not just playing the board) */
function madeWithHole(c: Ctx): number {
  if (c.board.length < 3) return -1;
  const mine = evaluate([...c.hole, ...c.board]);
  const boardOnly = c.board.length >= 5 ? evaluate(c.board) : -1;
  if (mine === boardOnly) return -1;
  return categoryOf(mine);
}
/** a flush or open-ended straight draw (rough) */
function hasDraw(c: Ctx): boolean {
  if (c.board.length < 3 || c.board.length >= 5) return false;
  const all = [...c.hole, ...c.board];
  const suits = [0, 0, 0, 0];
  for (const x of all) suits[x & 3]++;
  if (suits.some((k, s) => k === 4 && c.hole.some((h) => (h & 3) === s))) return true;
  let mask = 0;
  for (const x of all) mask |= 1 << (x >> 2);
  const m = (mask << 1) | ((mask >> 12) & 1); // bit 0 = ace played low
  for (let lo = 0; lo <= 10; lo++) if (((m >> lo) & 0xf) === 0xf) return true;
  return false;
}

/** fewer Monte Carlo samples when there are many opponents (each sample costs more, and precision matters less) */
const iters = (base: number, c: Ctx) => Math.max(70, Math.round(base / Math.sqrt(Math.max(1, c.opps.length))));
const pre = (c: Ctx) => preflopPercentile(c.hole[0], c.hole[1]);
/** how many players have voluntarily raised preflop this hand */
const preflopRaises = (v: PState) => v.log.filter((e) => e.street === 'preflop' && /^raises|^bets/.test(e.text)).length;
function lastPreflopRaiser(v: PState): number {
  for (let i = v.log.length - 1; i >= 0; i--) {
    const e = v.log[i];
    if (e.street === 'preflop' && /^raises|^bets/.test(e.text)) return e.seat;
  }
  return -1;
}
const streetBets = (v: PState) => v.log.filter((e) => e.street === v.street && /^raises|^bets/.test(e.text)).length;

/** estimated weakest percentile each opponent still in the hand would hold, from public actions */
function rangesFor(c: Ctx, modelled: boolean): number[] {
  const v = c.v;
  return c.opps.map((o) => {
    const st = v.stats[o];
    const hands = Math.max(8, st.hands);
    const vpipRate = Math.min(0.95, Math.max(0.1, st.vpip / hands));
    const pfrRate = Math.min(0.6, Math.max(0.03, st.pfr / hands));
    let floor: number;
    if (v.pfrThisHand[o]) floor = modelled ? 1 - pfrRate * 1.3 : 0.72;
    else if (v.vpipThisHand[o]) floor = modelled ? 1 - vpipRate : 0.45;
    else floor = 0.1;
    // betting after the flop narrows it a little more, less so for players who bet everything
    const aggr = v.log.filter((e) => e.seat === o && e.street !== 'preflop' && /^raises|^bets/.test(e.text)).length;
    floor += aggr * (modelled ? (st.bets / Math.max(1, st.calls + st.bets) > 0.6 ? 0.03 : 0.08) : 0.07);
    return Math.max(0, Math.min(0.9, floor));
  });
}

// ---------- the players ----------
function pemberton(c: Ctx): PMove {
  const r = c.rng();
  if (c.board.length === 0) {
    const p = pre(c);
    if (p > 0.97 && r < 0.5) return potRaise(c, 0.5); // aces and kings, sometimes
    if (c.toCall > c.stack * 0.35 && p < 0.6) return foldOrCheck(c);
    if (c.toCall > c.bb * 6 && p < 0.2 && r < 0.4) return foldOrCheck(c);
    return call(c);
  }
  const cat = madeWithHole(c);
  if (cat >= TWO_PAIR && r < 0.35) return potRaise(c, 0.35);
  if (c.toCall === 0) return { type: 'check' };
  // any pair, any draw, or just curiosity
  if (cat >= PAIR || hasDraw(c)) return c.toCall > c.stack * 0.6 && cat < TWO_PAIR && r < 0.5 ? { type: 'fold' } : call(c);
  if (c.toCall <= c.pot * 0.75 && r < 0.55) return call(c);
  return { type: 'fold' };
}

function wimble(c: Ctx): PMove {
  const r = c.rng();
  if (c.board.length === 0) {
    const p = pre(c);
    const raised = preflopRaises(c.v) > 0;
    // even a rock loosens up a little when there are fewer players
    const n = c.v.seats.filter((q) => !q.out).length;
    const play = n <= 2 ? 0.55 : n <= 4 ? 0.72 : 0.82;
    if (p > 0.97) return raised && r < 0.5 ? call(c) : potRaise(c, 0.6);
    if (p > Math.max(0.88, play + 0.1)) return c.toCall > c.stack * 0.25 ? foldOrCheck(c) : call(c);
    if (p > play && (!raised || c.toCall <= c.bb * 3)) return call(c);
    return foldOrCheck(c);
  }
  const eq = equity(c.hole, c.board, { ranges: c.opps.map(() => 0.3), iters: iters(120, c), rng: c.rng });
  if (eq > 0.75 && r < 0.6) return potRaise(c, 0.5);
  if (c.toCall === 0) return { type: 'check' };
  if (eq > 0.6) return call(c);
  if (eq > 0.45 && c.toCall < c.pot * 0.4) return call(c);
  return { type: 'fold' };
}

/** preflop for the thinking bots: an opening range that widens with position, 3-bets with the top */
function smartPreflop(c: Ctx, loose: number): PMove {
  const v = c.v;
  const n = v.seats.filter((p) => !p.out).length;
  const p = pre(c);
  const raises = preflopRaises(v);
  const n0 = v.seats.length;
  const dist = (c.me - v.button + n0) % n0; // 0 = button
  const late = dist === 0 || (n > 3 && dist === n0 - 1) || n <= 3;
  const openFloor = (n <= 2 ? 0.35 : late ? 0.6 : n <= 4 ? 0.7 : 0.78) - loose;
  const r = c.rng();
  if (raises === 0) {
    if (p >= openFloor) return raise(c, c.bb * (n <= 2 ? 2.5 : 3) + (c.v.seats.filter((q) => q.bet > 0 && q.bet === c.bb).length - 1) * c.bb);
    if (c.L.canCheck) return { type: 'check' };
    // small blind completing cheaply with a playable hand
    if (c.toCall <= c.bb / 2 && p > openFloor - 0.2) return call(c);
    return { type: 'fold' };
  }
  // facing a raise. The strong bot defends wider against players who raise a lot.
  const priceBB = c.toCall / c.bb;
  let callFloor = 0.86 - loose;
  let threeBet = raises >= 2 ? 0.985 : 0.95 - loose / 2;
  if (loose > 0) {
    const raiser = lastPreflopRaiser(v);
    if (raiser >= 0) {
      const st = v.stats[raiser];
      const pfrRate = st.hands >= 12 ? st.pfr / st.hands : 0.2;
      callFloor = Math.min(0.86, Math.max(0.5, 1 - pfrRate * TUNE.def));
      if (raises < 2) threeBet = Math.min(0.95, Math.max(0.82, 1 - pfrRate * 0.3));
    }
  }
  if (p >= threeBet) return raise(c, v.currentBet * 3);
  // the strong bot re-raises light against players who fold too often to a re-raise
  if (loose > 0 && raises === 1) {
    const raiser = lastPreflopRaiser(v);
    if (raiser >= 0) {
      const st = v.stats[raiser];
      const foldRate = (st.pfFoldToRaise + 1) / (st.pfFacedRaise + 3);
      if (foldRate > 0.55 && p > 0.25 && r < (foldRate - 0.4) * TUNE.steal && c.stack > v.currentBet * 8) return raise(c, v.currentBet * 3);
    }
  }
  if (p >= callFloor && priceBB <= 12) return call(c);
  if (p >= callFloor - 0.08 && priceBB <= 4 && c.toCall < c.stack * 0.1) return call(c);
  if (c.L.canCheck) return { type: 'check' };
  // occasional light 3-bet from late position (the strong bot only)
  if (loose > 0 && late && raises === 1 && r < 0.06 && p > 0.5) return raise(c, v.currentBet * 3);
  return { type: 'fold' };
}

function ashgrove(c: Ctx): PMove {
  if (c.board.length === 0) return smartPreflop(c, 0);
  return ashgroveLike(c, rangesFor(c, false));
}
function ashgroveLike(c: Ctx, ranges: number[]): PMove {
  const eq = equity(c.hole, c.board, { ranges, iters: iters(220, c), rng: c.rng });
  const odds = potOdds(c);
  const r = c.rng();
  const wasAggressor = c.v.pfrThisHand[c.me];
  if (c.toCall === 0) {
    if (eq > 0.62) return potRaise(c, 0.66);
    // continuation bet when we raised before the flop
    if (wasAggressor && c.board.length === 3 && streetBets(c.v) === 0 && c.opps.length <= 2 && r < 0.55) return potRaise(c, 0.5);
    return { type: 'check' };
  }
  if (eq > 0.78 && r < 0.7) return potRaise(c, 0.8);
  if (eq > odds + 0.05) return call(c);
  return { type: 'fold' };
}

/** The Countess's dials, tuned by bot-vs-bot simulation (see the strength test). */
const TUNE = { loose: 0.03, steal: 1.5, def: 0.5, bluff: 1, semi: 0.3, model: 0, agg: 0.0, stationM: 0.08 };
function countess(c: Ctx): PMove {
  if (c.board.length === 0) return smartPreflop(c, TUNE.loose);
  const v = c.v;
  const eq = equity(c.hole, c.board, { ranges: rangesFor(c, TUNE.model === 1), iters: iters(300, c), rng: c.rng });
  const odds = potOdds(c);
  const r = c.rng();
  const hands = (o: number) => Math.max(10, v.stats[o].hands);
  // what kind of opponents are these? (public betting statistics only)
  const station = c.opps.some((o) => v.stats[o].vpip / hands(o) > 0.55);
  const foldRate = Math.min(...c.opps.map((o) => (v.stats[o].foldsToBet + 1) / (v.stats[o].facedBet + 3)));
  const aggressive = c.opps.some((o) => v.stats[o].hands > 15 && v.stats[o].bets > v.stats[o].calls * 1.5);
  const draw = hasDraw(c);
  const wet = draw || boardIsWet(c.board);
  const river = c.board.length === 5;
  const wasAggressor = v.pfrThisHand[c.me];
  if (c.toCall === 0) {
    // value bets: bigger against players who call too much, and on boards with draws about
    if (eq > 0.62) return potRaise(c, station ? 0.9 : wet ? 0.75 : 0.6);
    if (wasAggressor && c.board.length === 3 && streetBets(v) === 0 && c.opps.length <= 2 && r < 0.55) return potRaise(c, 0.5);
    // bluff only against one opponent who folds too often, more in position; never against a calling station
    if (!station && c.opps.length === 1 && foldRate > 0.5 && r < (foldRate - 0.35) * TUNE.bluff * (c.inPosition ? 1.2 : 0.8)) return potRaise(c, river ? 0.65 : 0.5);
    // semi-bluff draws in position
    if (draw && !river && c.inPosition && r < TUNE.semi) return potRaise(c, 0.6);
    return { type: 'check' };
  }
  if (eq > 0.78 && r < 0.7) return potRaise(c, station ? 1 : 0.8);
  const implied = draw && !river && c.stack > c.pot * 2 ? 0.04 : 0;
  const margin = aggressive ? TUNE.agg : station ? TUNE.stationM : 0.05;
  if (eq + implied > odds + margin) return call(c);
  return { type: 'fold' };
}

function boardIsWet(board: number[]): boolean {
  const suits = [0, 0, 0, 0];
  for (const x of board) suits[x & 3]++;
  if (Math.max(...suits) >= 2) return true;
  const rs = board.map((x) => x >> 2).sort((a, b) => a - b);
  for (let i = 1; i < rs.length; i++) if (rs[i] - rs[i - 1] <= 2 && rs[i] !== rs[i - 1]) return true;
  return false;
}

/** decide for `seat`, given only that seat's view */
export function decide(view: PState, seat: number, level: string, rng: () => number): PMove {
  const c = context(view, seat, rng);
  let m: PMove;
  switch (level) {
    case 'pemberton': m = pemberton(c); break;
    case 'wimble': m = wimble(c); break;
    case 'ashgrove': m = ashgrove(c); break;
    case 'countess': m = countess(c); break;
    case 'tutorial': m = call(c); break; // the lesson's opponent just calls or checks
    default: m = call(c);
  }
  // never fold when checking is free
  if (m.type === 'fold' && c.L.canCheck) m = { type: 'check' };
  if (!isLegal(view, m)) m = c.L.canCheck ? { type: 'check' } : { type: 'call' };
  return m;
}

export const holdemBot: Bot<PState, PMove> = {
  chooseMove: (view, seat, level, rng) => decide(view, seat, level, rng),
};
