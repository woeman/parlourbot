/**
 * No-limit Texas Hold'em engine: pure state + JSON moves (MatchEngine).
 *
 * Rules as implemented (see RULES.md): button, small and big blind; heads-up the button posts the small blind and
 * acts first before the flop, last after it; a raise must be at least the largest previous full bet or raise of the
 * round; an all-in for less than a full raise does not reopen the betting to players who already acted; side pots;
 * the last aggressor on the river shows first; split pots with odd chips going to the first winner left of the button.
 */
import { makeDeck } from '@/cards/deck';
import type { Card } from '@/cards/types';
import { mulberry32, shuffle } from '@/core/rng';
import type { MatchEngine } from '@/core/match';
import { code, describe, evaluate } from './eval';

export type Street = 'preflop' | 'flop' | 'turn' | 'river' | 'showdown';
export type Mode = 'tourney' | 'cash';

export interface PSeat {
  name: string;
  kind: 'human' | 'bot';
  /** bot level id */
  level?: string;
  stack: number;
  /** null when hidden from this view, [] when not dealt in */
  hole: Card[] | null;
  /** chips put in during this betting round */
  bet: number;
  /** chips put in during this whole hand */
  total: number;
  folded: boolean;
  allIn: boolean;
  /** busted out of the tournament (or sitting out) */
  out: boolean;
  /** has acted since the betting was last opened to them */
  acted: boolean;
  /** the bet level this seat last acted at (for the "does a short all-in reopen?" rule) */
  actedAt: number;
  lastAction: string;
  rebuys: number;
}

export interface LogEntry {
  seat: number;
  street: Street;
  text: string;
}

export interface PotResult {
  amount: number;
  winners: number[];
  /** what each winner got (odd chips included) */
  shares: number[];
  /** true when only one player was eligible: an uncalled bet coming back */
  returned: boolean;
  hand?: string;
}

export interface HandSummary {
  handNo: number;
  board: Card[];
  /** hole cards that were shown (null = not shown) */
  shown: (Card[] | null)[];
  net: number[];
  pots: PotResult[];
  log: LogEntry[];
  blinds: [number, number];
  button: number;
  wentToShowdown: boolean;
  /** best-hand descriptions for shown hands */
  hands: (string | null)[];
}

/** public betting stats per seat, for opponent modelling (everyone can see these) */
export interface SeatStats {
  hands: number;
  vpip: number;
  pfr: number;
  bets: number;
  calls: number;
  folds: number;
  /** times this seat folded to a bet or raise after the flop */
  foldsToBet: number;
  facedBet: number;
  /** before the flop: times facing a raise, and times folding to one */
  pfFacedRaise: number;
  pfFoldToRaise: number;
  showdowns: number;
}

export interface PState {
  v: 1;
  mode: Mode;
  seats: PSeat[];
  button: number;
  sb: number;
  bb: number;
  handNo: number;
  level: number;
  blinds: [number, number];
  handsPerLevel: number;
  startStack: number;
  street: Street;
  board: Card[];
  /** the rest of the deck, in dealing order (hidden in views) */
  deck: Card[];
  seed: number;
  toAct: number;
  currentBet: number;
  /** size of the last full bet or raise this round (the minimum raise increment) */
  lastRaise: number;
  lastAggressor: number;
  /** last aggressor on the final betting round reached */
  riverAggressor: number;
  log: LogEntry[];
  /** set when the hand is finished, until the next one starts */
  result: HandSummary | null;
  /** seats whose hole cards are face up for everyone */
  shownSeats: boolean[];
  history: HandSummary[];
  stats: SeatStats[];
  /** tournament: seat indexes in the order they busted (first out first) */
  bustOrder: number[];
  over: boolean;
  /** rigged decks for the first hands (tutorial, tests) */
  rigged?: Card[][];
  /** seats that put chips in voluntarily this hand (for stats) */
  vpipThisHand: boolean[];
  pfrThisHand: boolean[];
}

export type PMove =
  | { type: 'fold' }
  | { type: 'check' }
  | { type: 'call' }
  | { type: 'bet'; to: number }
  | { type: 'raise'; to: number }
  | { type: 'next' }
  | { type: 'rebuy'; seat: number };

export interface SeatInit {
  name: string;
  kind: 'human' | 'bot';
  level?: string;
}
export interface PInit {
  seats: SeatInit[];
  mode: Mode;
  startStack?: number;
  /** tournament: hands per blind level */
  handsPerLevel?: number;
  /** the first button seat */
  button?: number;
  rigged?: Card[][];
  /** cash game blinds */
  cashBlinds?: [number, number];
  /** starting stacks per seat (tests, tutorial); default startStack for all */
  stacks?: number[];
}

/** Sit-and-go blind schedule (small, big). Rises slowly: one level every handsPerLevel hands. */
export const BLIND_LEVELS: [number, number][] = [
  [10, 20], [15, 30], [20, 40], [30, 60], [40, 80], [50, 100], [75, 150], [100, 200], [150, 300], [200, 400],
  [300, 600], [400, 800], [500, 1000], [700, 1400], [1000, 2000], [1500, 3000], [2000, 4000], [3000, 6000],
];
export const CASH_BLINDS: [number, number] = [5, 10];

export class IllegalMove extends Error {}

/**
 * Copy-on-write clone: everything apply() mutates is copied; history entries are never mutated, so they are shared.
 * (A full structuredClone per move made long simulations slow.)
 */
function clone(x: PState): PState {
  return {
    ...x,
    seats: x.seats.map((p) => ({ ...p, hole: p.hole ? p.hole.slice() : p.hole })),
    board: x.board.slice(),
    deck: x.deck.slice(),
    log: x.log.slice(),
    shownSeats: x.shownSeats.slice(),
    history: x.history.slice(),
    stats: x.stats.map((t) => ({ ...t })),
    bustOrder: x.bustOrder.slice(),
    vpipThisHand: x.vpipThisHand.slice(),
    pfrThisHand: x.pfrThisHand.slice(),
  };
}
const emptyStats = (): SeatStats => ({ hands: 0, vpip: 0, pfr: 0, bets: 0, calls: 0, folds: 0, foldsToBet: 0, facedBet: 0, showdowns: 0, pfFacedRaise: 0, pfFoldToRaise: 0 });

export function init(opts: PInit, seed: number): PState {
  const startStack = opts.startStack ?? (opts.mode === 'cash' ? 1000 : 1500);
  const seats: PSeat[] = opts.seats.map((s, i) => ({
    name: s.name, kind: s.kind, level: s.level, stack: opts.stacks?.[i] ?? startStack, hole: [], bet: 0, total: 0, folded: false, allIn: false,
    out: false, acted: false, actedAt: 0, lastAction: '', rebuys: 0,
  }));
  const n = seats.length;
  const s: PState = {
    v: 1, mode: opts.mode, seats, button: ((opts.button ?? 0) - 1 + n) % n, sb: -1, bb: -1, handNo: 0, level: 0,
    blinds: opts.mode === 'cash' ? opts.cashBlinds ?? CASH_BLINDS : BLIND_LEVELS[0], handsPerLevel: opts.handsPerLevel ?? 10,
    startStack, street: 'preflop', board: [], deck: [], seed: seed >>> 0, toAct: -1, currentBet: 0, lastRaise: 0,
    lastAggressor: -1, riverAggressor: -1, log: [], result: null, shownSeats: seats.map(() => false), history: [],
    stats: seats.map(emptyStats), bustOrder: [], over: false, rigged: opts.rigged, vpipThisHand: [], pfrThisHand: [],
  };
  return startHand(s);
}

// ---------- seat helpers ----------
const live = (s: PState, i: number) => !s.seats[i].out;
/** next seat after i (clockwise) satisfying pred */
function nextSeat(s: PState, i: number, pred: (j: number) => boolean): number {
  const n = s.seats.length;
  for (let k = 1; k <= n; k++) {
    const j = (i + k) % n;
    if (pred(j)) return j;
  }
  return -1;
}
const inHand = (s: PState, i: number) => !s.seats[i].out && !s.seats[i].folded;
const canAct = (s: PState, i: number) => inHand(s, i) && !s.seats[i].allIn;
export const playersInHand = (s: PState) => s.seats.map((_, i) => i).filter((i) => inHand(s, i));

function put(s: PState, i: number, amount: number) {
  const p = s.seats[i];
  const a = Math.min(amount, p.stack);
  p.stack -= a;
  p.bet += a;
  p.total += a;
  if (p.stack === 0) p.allIn = true;
  return a;
}

function log(s: PState, seat: number, text: string) {
  s.log.push({ seat, street: s.street, text });
}

// ---------- starting a hand ----------
function startHand(s: PState): PState {
  const n = s.seats.length;
  s.handNo++;
  if (s.mode === 'tourney') s.level = Math.min(BLIND_LEVELS.length - 1, Math.floor((s.handNo - 1) / s.handsPerLevel));
  if (s.mode === 'tourney') s.blinds = BLIND_LEVELS[s.level];
  for (const p of s.seats) {
    p.hole = [];
    p.bet = 0;
    p.total = 0;
    p.folded = p.out;
    p.allIn = false;
    p.acted = false;
    p.actedAt = 0;
    p.lastAction = '';
  }
  s.board = [];
  s.log = [];
  s.result = null;
  s.shownSeats = s.seats.map(() => false);
  s.street = 'preflop';
  s.lastAggressor = -1;
  s.riverAggressor = -1;
  s.vpipThisHand = s.seats.map(() => false);
  s.pfrThisHand = s.seats.map(() => false);
  // the button moves one live seat to the left (simplified "moving button")
  s.button = nextSeat(s, s.button, (j) => live(s, j));
  const liveCount = s.seats.filter((p) => !p.out).length;
  if (liveCount === 2) {
    // heads-up: the button is the small blind
    s.sb = s.button;
    s.bb = nextSeat(s, s.button, (j) => live(s, j));
  } else {
    s.sb = nextSeat(s, s.button, (j) => live(s, j));
    s.bb = nextSeat(s, s.sb, (j) => live(s, j));
  }
  // shuffle
  const rig = s.rigged?.[s.handNo - 1];
  const deck = rig ? riggedDeck(rig, s.seed + s.handNo) : shuffle(makeDeck(), mulberry32((s.seed + Math.imul(s.handNo, 0x9e3779b1)) >>> 0));
  // deal two each, one at a time, starting left of the button
  let k = 0;
  for (let round = 0; round < 2; round++) {
    let j = s.sb;
    for (let c = 0; c < liveCount; c++) {
      s.seats[j].hole!.push(deck[k++]);
      j = nextSeat(s, j, (x) => live(s, x));
    }
  }
  s.deck = deck.slice(k);
  for (let i = 0; i < n; i++) if (live(s, i)) s.stats[i].hands++;
  // blinds
  const [sbAmt, bbAmt] = s.blinds;
  put(s, s.sb, sbAmt);
  s.seats[s.sb].lastAction = `Small blind ${s.seats[s.sb].bet}`;
  log(s, s.sb, `posts the small blind, ${s.seats[s.sb].bet}`);
  put(s, s.bb, bbAmt);
  s.seats[s.bb].lastAction = `Big blind ${s.seats[s.bb].bet}`;
  log(s, s.bb, `posts the big blind, ${s.seats[s.bb].bet}`);
  // the bet to call is the full big blind even if the big blind is short
  s.currentBet = bbAmt;
  s.lastRaise = bbAmt;
  // first to act: heads-up the button (small blind); otherwise left of the big blind
  const first = liveCount === 2 ? s.sb : nextSeat(s, s.bb, (j) => live(s, j));
  s.toAct = first;
  if (!canAct(s, first) || needsNoAction(s)) s.toAct = findNext(s, first, true);
  if (s.toAct < 0) return endRound(s);
  return s;
}

function riggedDeck(top: Card[], seed: number): Card[] {
  const rest = shuffle(makeDeck(), mulberry32(seed)).filter((c) => !top.some((t) => t.rank === c.rank && t.suit === c.suit));
  return [...top.map((t) => makeDeckCard(t)), ...rest];
}
const makeDeckCard = (t: Card): Card => ({ rank: t.rank, suit: t.suit, id: t.id.split('#')[0] });

/** true if nobody needs to act any more this round */
function needsNoAction(s: PState): boolean {
  const actors = s.seats.map((_, i) => i).filter((i) => canAct(s, i));
  const pending = actors.filter((i) => !s.seats[i].acted || s.seats[i].bet < s.currentBet);
  if (pending.length === 0) return true;
  // a lone player who can act, facing nothing to call, with everyone else all-in: no betting possible
  if (actors.length === 1 && playersInHand(s).length > 1 && s.seats[actors[0]].bet >= s.currentBet) return true;
  return false;
}

/** next seat (from `from`, inclusive if `incl`) that must act this round, or -1 if the round is over */
function findNext(s: PState, from: number, incl = false): number {
  if (playersInHand(s).length <= 1) return -1;
  if (needsNoAction(s)) return -1;
  const n = s.seats.length;
  for (let k = incl ? 0 : 1; k <= n; k++) {
    const j = (from + k) % n;
    if (canAct(s, j) && (!s.seats[j].acted || s.seats[j].bet < s.currentBet)) return j;
  }
  return -1;
}

// ---------- legal moves ----------
export interface BetLimits {
  toCall: number;
  canCheck: boolean;
  /** may bet or raise at all */
  canRaise: boolean;
  /** smallest legal "raise to" (or bet) total for this round; equals maxTo if only an all-in is possible */
  minTo: number;
  /** all-in total */
  maxTo: number;
  isBet: boolean;
}

export function limits(s: PState, seat = s.toAct): BetLimits {
  const p = s.seats[seat];
  const toCall = Math.max(0, Math.min(s.currentBet - p.bet, p.stack));
  const maxTo = p.bet + p.stack;
  const isBet = s.currentBet === 0;
  // the betting is open to this seat if it has not acted, or a full raise (in total) happened since it did
  const reopened = !p.acted || s.currentBet - p.actedAt >= s.lastRaise;
  const othersCanRespond = s.seats.some((q, i) => i !== seat && canAct(s, i));
  const canRaise = reopened && othersCanRespond && maxTo > s.currentBet;
  const minFull = isBet ? Math.max(s.blinds[1], 1) : s.currentBet + s.lastRaise;
  return { toCall, canCheck: s.currentBet <= p.bet, canRaise, minTo: Math.min(minFull, maxTo), maxTo, isBet };
}

export function toMove(s: PState): number {
  return s.over || s.result ? -1 : s.toAct;
}

export function legalMoves(s: PState): PMove[] {
  if (s.over) return [];
  if (s.result) {
    const out: PMove[] = [{ type: 'next' }];
    return out;
  }
  if (s.toAct < 0) return [];
  const L = limits(s);
  const out: PMove[] = [];
  if (L.canCheck) out.push({ type: 'check' });
  else {
    out.push({ type: 'fold' });
    out.push({ type: 'call' });
  }
  if (L.canRaise) {
    out.push(L.isBet ? { type: 'bet', to: L.minTo } : { type: 'raise', to: L.minTo });
    if (L.maxTo > L.minTo) out.push(L.isBet ? { type: 'bet', to: L.maxTo } : { type: 'raise', to: L.maxTo });
  }
  return out;
}

/** Is this move legal for the seat to act? (bets may be any amount between min and all-in) */
export function isLegal(s: PState, m: PMove): boolean {
  if (s.over) return false;
  if (m.type === 'next') return !!s.result;
  if (m.type === 'rebuy') return s.mode === 'cash' && !!s.result && !!s.seats[m.seat] && s.seats[m.seat].stack < s.startStack;
  if (s.result || s.toAct < 0) return false;
  const L = limits(s);
  switch (m.type) {
    case 'fold': return true;
    case 'check': return L.canCheck;
    case 'call': return !L.canCheck;
    case 'bet':
    case 'raise':
      if (!L.canRaise || (m.type === 'bet') !== L.isBet) return false;
      if (!Number.isInteger(m.to)) return false;
      return (m.to >= L.minTo && m.to <= L.maxTo) || m.to === L.maxTo;
  }
}

// ---------- applying moves ----------
export function apply(prev: PState, m: PMove): PState {
  if (!isLegal(prev, m)) throw new IllegalMove(`Illegal move ${JSON.stringify(m)}`);
  const s = clone(prev);
  if (m.type === 'next') return nextHand(s);
  if (m.type === 'rebuy') return rebuy(s, m.seat);
  const i = s.toAct;
  const p = s.seats[i];
  const st = s.stats[i];
  const facing = s.currentBet > p.bet;
  if (facing && s.street !== 'preflop') st.facedBet++;
  const facingRaise = facing && s.street === 'preflop' && s.currentBet > s.blinds[1];
  if (facingRaise) st.pfFacedRaise++;
  switch (m.type) {
    case 'fold':
      p.folded = true;
      p.lastAction = 'Fold';
      st.folds++;
      if (facing && s.street !== 'preflop') st.foldsToBet++;
      if (facingRaise) st.pfFoldToRaise++;
      log(s, i, 'folds');
      break;
    case 'check':
      p.lastAction = 'Check';
      log(s, i, 'checks');
      break;
    case 'call': {
      const a = put(s, i, s.currentBet - p.bet);
      p.lastAction = p.allIn ? `All in ${p.bet}` : `Call ${a}`;
      st.calls++;
      if (s.street === 'preflop') s.vpipThisHand[i] = true;
      log(s, i, p.allIn ? `calls ${a} and is all in` : `calls ${a}`);
      break;
    }
    case 'bet':
    case 'raise': {
      const raiseBy = m.to - s.currentBet;
      put(s, i, m.to - p.bet);
      // only a full raise changes the minimum raise; a short all-in does not
      if (raiseBy >= s.lastRaise) s.lastRaise = raiseBy;
      s.currentBet = Math.max(s.currentBet, p.bet);
      s.lastAggressor = i;
      st.bets++;
      if (s.street === 'preflop') { s.vpipThisHand[i] = true; s.pfrThisHand[i] = true; }
      const word = m.type === 'bet' ? 'Bet' : 'Raise to';
      p.lastAction = p.allIn ? `All in ${p.bet}` : `${word} ${p.bet}`;
      log(s, i, `${m.type === 'bet' ? 'bets' : 'raises to'} ${p.bet}${p.allIn ? ' and is all in' : ''}`);
      break;
    }
  }
  p.acted = true;
  p.actedAt = s.currentBet;
  const nxt = findNext(s, i);
  if (nxt < 0) return endRound(s);
  s.toAct = nxt;
  return s;
}

/** close the betting round: either deal the next street, or go to showdown, or award an uncontested pot */
function endRound(s: PState): PState {
  if (s.street === 'river') s.riverAggressor = s.lastAggressor;
  if (playersInHand(s).length <= 1) return finishHand(s, false);
  for (const p of s.seats) {
    p.bet = 0;
    p.acted = false;
    p.actedAt = 0;
  }
  s.currentBet = 0;
  s.lastRaise = s.blinds[1];
  s.lastAggressor = -1;
  if (s.street === 'river') return finishHand(s, true);
  // deal (burn one card first, as at a real table)
  const nextStreet: Street = s.street === 'preflop' ? 'flop' : s.street === 'flop' ? 'turn' : 'river';
  s.deck.shift();
  const count = nextStreet === 'flop' ? 3 : 1;
  s.board.push(...s.deck.splice(0, count));
  s.street = nextStreet;
  for (const p of s.seats) if (!p.folded && !p.out && !p.allIn) p.lastAction = '';
  // after the flop, the first player still in, left of the button, acts first
  const first = nextSeat(s, s.button, (j) => canAct(s, j));
  const nx = first < 0 ? -1 : findNext(s, first, true);
  if (nx < 0) {
    // nobody can bet (all in): turn the hands face up and run the board out
    for (const i of playersInHand(s)) s.shownSeats[i] = true;
    return endRound(s);
  }
  s.toAct = nx;
  return s;
}

// ---------- pots ----------
export interface Pot {
  amount: number;
  eligible: number[];
}
/** Main pot and side pots, from each seat's total contribution. Folded chips stay in, but folded seats can't win. */
export function buildPots(totals: number[], folded: boolean[]): Pot[] {
  const levels = [...new Set(totals.filter((t, i) => t > 0 && !folded[i]))].sort((a, b) => a - b);
  const pots: Pot[] = [];
  let prev = 0;
  for (let li = 0; li < levels.length; li++) {
    // the top level also sweeps up any folded chips above it
    const lv = li === levels.length - 1 ? Infinity : levels[li];
    let amount = 0;
    totals.forEach((t) => { amount += Math.max(0, Math.min(t, lv) - prev); });
    const eligible = totals.map((t, i) => i).filter((i) => !folded[i] && totals[i] >= Math.min(lv, levels[li]));
    if (amount > 0) {
      const last = pots[pots.length - 1];
      if (last && last.eligible.length === eligible.length && last.eligible.every((x, k) => x === eligible[k])) last.amount += amount;
      else pots.push({ amount, eligible });
    }
    prev = lv;
  }
  return pots;
}

export function potTotal(s: PState): number {
  return s.seats.reduce((a, p) => a + p.total, 0);
}

export function handValueOf(s: PState, seat: number): number {
  const h = s.seats[seat].hole;
  if (!h || h.length < 2 || s.board.length < 3) return -1;
  return evaluate([...h, ...s.board].map(code));
}

/** clockwise order starting left of the button: used for odd chips */
function fromButton(s: PState, seats: number[]): number[] {
  const n = s.seats.length;
  return seats.slice().sort((a, b) => ((a - s.button - 1 + n) % n) - ((b - s.button - 1 + n) % n));
}

function finishHand(s: PState, showdown: boolean): PState {
  s.street = showdown ? 'showdown' : s.street;
  s.toAct = -1;
  const before = s.seats.map((p) => p.stack + p.total);
  const totals = s.seats.map((p) => p.total);
  const folded = s.seats.map((p) => p.folded || p.out);
  const pots = buildPots(totals, folded);
  const results: PotResult[] = [];
  const handDesc: (string | null)[] = s.seats.map(() => null);
  const values = s.seats.map((_, i) => (showdown && inHand(s, i) ? handValueOf(s, i) : -1));
  if (showdown) {
    // showdown order: the river's last aggressor first, otherwise the first player left of the button
    const contenders = playersInHand(s);
    const start = s.riverAggressor >= 0 && inHand(s, s.riverAggressor) ? s.riverAggressor : nextSeat(s, s.button, (j) => inHand(s, j));
    const order = fromButton(s, contenders);
    const k = order.indexOf(start);
    const showOrder = [...order.slice(k), ...order.slice(0, k)];
    for (const i of showOrder) {
      s.shownSeats[i] = true;
      handDesc[i] = describe(values[i]);
      log(s, i, `shows ${describe(values[i])}`);
    }
  }
  for (const pot of pots) {
    let winners: number[];
    if (pot.eligible.length === 1) winners = pot.eligible;
    else {
      const best = Math.max(...pot.eligible.map((i) => values[i]));
      winners = fromButton(s, pot.eligible.filter((i) => values[i] === best));
    }
    const share = Math.floor(pot.amount / winners.length);
    let odd = pot.amount - share * winners.length;
    const shares = winners.map(() => share);
    for (let w = 0; odd > 0; w++, odd--) shares[w]++;
    winners.forEach((w, k) => (s.seats[w].stack += shares[k]));
    // a side pot only one player can win, made only of their own unmatched chips, is an uncalled bet coming back
    let returned = false;
    if (showdown && pot.eligible.length === 1) {
      const w = pot.eligible[0];
      const second = Math.max(0, ...totals.filter((_, i) => i !== w));
      returned = pot.amount === totals[w] - second;
    }
    results.push({ amount: pot.amount, winners, shares, returned, hand: winners.length && values[winners[0]] >= 0 ? describe(values[winners[0]]) : undefined });
    const who = winners.map((w) => s.seats[w].name).join(' and ');
    if (returned) log(s, winners[0], `gets ${pot.amount} back (uncalled)`);
    else log(s, winners[0], `${winners.length > 1 ? `${who} split` : 'wins'} ${pot.amount}${values[winners[0]] >= 0 ? ` with ${describe(values[winners[0]])}` : ''}`);
  }
  for (const p of s.seats) {
    p.bet = 0;
    p.total = 0;
  }
  const net = s.seats.map((p, i) => p.stack - before[i]);
  // stats
  s.seats.forEach((_, i) => {
    if (s.vpipThisHand[i]) s.stats[i].vpip++;
    if (s.pfrThisHand[i]) s.stats[i].pfr++;
    if (showdown && inHand(s, i)) s.stats[i].showdowns++;
  });
  const summary: HandSummary = {
    handNo: s.handNo, board: s.board.slice(), shown: s.seats.map((p, i) => (s.shownSeats[i] ? p.hole : null)), net, pots: results,
    log: s.log.slice(), blinds: s.blinds, button: s.button, wentToShowdown: showdown, hands: handDesc,
  };
  s.result = summary;
  s.history = [...s.history, summary].slice(-8);
  // busts
  const busted = s.seats.map((p, i) => i).filter((i) => !s.seats[i].out && s.seats[i].stack === 0);
  if (s.mode === 'tourney') {
    // players busting in the same hand: the one who started with more chips finishes higher
    busted.sort((a, b) => before[a] - before[b]);
    for (const i of busted) {
      s.seats[i].out = true;
      s.bustOrder.push(i);
    }
    if (s.seats.filter((p) => !p.out).length <= 1) s.over = true;
  } else {
    // cash: bots buy back in automatically; the human chooses to (a 'rebuy' move)
    for (const i of busted) if (s.seats[i].kind === 'bot') { s.seats[i].stack = s.startStack; s.seats[i].rebuys++; }
  }
  return s;
}

function nextHand(s: PState): PState {
  if (s.over) return s;
  if (s.mode === 'cash') {
    for (let i = 0; i < s.seats.length; i++) if (s.seats[i].stack === 0 && s.seats[i].kind === 'bot') { s.seats[i].stack = s.startStack; s.seats[i].rebuys++; }
    // a busted human sits out until they rebuy
    for (const p of s.seats) p.out = p.stack === 0;
    if (s.seats.filter((p) => !p.out).length < 2) return s;
  }
  return startHand(s);
}

function rebuy(s: PState, seat: number): PState {
  const p = s.seats[seat];
  if (p.stack >= s.startStack) return s;
  p.stack = s.startStack;
  p.out = false;
  p.rebuys++;
  return s;
}

/** Final place for each seat in a tournament (1 = winner). */
export function places(s: PState): number[] {
  const n = s.seats.length;
  const out = s.seats.map(() => 0);
  s.bustOrder.forEach((seat, k) => (out[seat] = n - k));
  const alive = s.seats.map((p, i) => i).filter((i) => !s.seats[i].out);
  // anyone still in shares the best remaining places by chip count
  alive.sort((a, b) => s.seats[b].stack - s.seats[a].stack).forEach((seat, k) => (out[seat] = k + 1));
  return out;
}

/** What one seat may see: other players' hole cards stay hidden unless shown, and the deck and seed are secret. */
export function viewFor(s: PState, seat: number): PState {
  const v = clone(s);
  v.deck = [];
  v.seed = 0;
  v.rigged = undefined;
  v.seats.forEach((p, i) => {
    if (i !== seat && !s.shownSeats[i]) p.hole = p.hole && p.hole.length ? null : p.hole;
  });
  return v;
}

export const holdemEngine: MatchEngine<PState, PMove, PInit> = {
  id: 'holdem',
  init,
  toMove,
  legalMoves,
  apply,
  isOver: (s) => s.over,
  result: (s) => (s.mode === 'tourney' ? places(s).map((p) => (p === 1 ? 1 : 0)) : s.seats.map((p) => p.stack)),
  viewFor,
};
