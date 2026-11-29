/**
 * Rummy and Gin Rummy as a pure MatchEngine: plain-JSON state, JSON moves, viewFor hides hidden cards.
 * Rules as implemented are documented in RULES.md.
 */
import type { MatchEngine } from '@/core/match';
import { mulberry32 } from '@/core/rng';
import { makeDeck, shuffled, deal } from '@/cards/deck';
import type { Card } from '@/cards/types';
import {
  bestArrangement, bestWithLayoffs, candidateMeldMasks, canLayOff, handValue, meldKind, orderMeld,
  type Arrangement, type MeldKind,
} from './melds';

export type Mode = 'rummy' | 'gin';

export interface Opts {
  mode: Mode;
  /** 2..4 for Rummy; Gin is always 2 */
  players: number;
  /** Rummy only: Ace may also be high (Q-K-A). Gin: always low. */
  aceHigh: boolean;
  /** Rummy only: going out in one turn having melded nothing before doubles the hand */
  rummyBonus: boolean;
  /** Rummy only: 'penalty' = each loser scores their own cards, lowest total wins; 'collect' = winner scores everyone's cards */
  scoring: 'penalty' | 'collect';
  /** number of hands to play; 0 = play until someone reaches `target` */
  hands: number;
  target: number;
  /** Gin bonuses: 'classic' = gin 25, undercut 25, box 25 (Hoyle / Bicycle); 'pagat' = gin 20, undercut 10, box 20 */
  ginScheme: 'classic' | 'pagat';
  /** Gin: add the game bonus (100, or 200 for a shutout) and box (line) bonuses at the end */
  ginBonuses: boolean;
}

export const DEFAULT_OPTS: Opts = {
  mode: 'rummy', players: 2, aceHigh: false, rummyBonus: false, scoring: 'penalty', hands: 0, target: 100,
  ginScheme: 'classic', ginBonuses: true,
};

export interface TableMeld {
  id: number;
  kind: MeldKind;
  cards: Card[];
  owner: number;
}

export type Move =
  | { t: 'draw'; from: 'stock' | 'discard' }
  | { t: 'pass' }
  | { t: 'meld'; ids: string[] }
  | { t: 'layoff'; id: string; meld: number }
  | { t: 'discard'; id: string }
  | { t: 'knock'; id: string }
  | { t: 'next' };

export type Phase = 'offer' | 'draw' | 'play' | 'handEnd';

/** Public events of the current hand (what any player at the table could have seen). */
export interface LogEntry {
  seat: number;
  t: 'stock' | 'take' | 'pass' | 'discard' | 'meld' | 'layoff' | 'knock' | 'flip';
  card?: Card;
  cards?: Card[];
}

export interface HandResult {
  kind: 'out' | 'knock' | 'gin' | 'void';
  /** seat that won the hand, -1 for a void hand */
  winner: number;
  /** every hand revealed (Rummy: cards left; Gin: the full 10 after the knock discard) */
  hands: Card[][];
  /** points added to each seat's running score this hand */
  points: number[];
  /** Rummy: value of the cards left in each hand */
  left?: number[];
  rummy?: boolean;
  reason?: string;
  // Gin details
  knocker?: number;
  knockMelds?: Card[][];
  knockDeadwood?: Card[];
  defMelds?: Card[][];
  defDeadwood?: Card[];
  layoffs?: Card[];
  undercut?: boolean;
}

export interface Final {
  totals: number[];
  winners: number[];
  /** Gin bonuses added at the end, per seat */
  bonus?: { game: number; box: number }[];
}

export interface State {
  v: 1;
  opts: Opts;
  seed: number;
  /** number of hands dealt so far (1 during the first hand) */
  handNo: number;
  dealer: number;
  turn: number;
  phase: Phase;
  hands: Card[][];
  /** face-down stock; the top card is the LAST element */
  stock: Card[];
  /** face-up discard pile; the top card is the LAST element */
  discard: Card[];
  melds: TableMeld[];
  nextMeldId: number;
  /** id of the card taken from the discard pile this turn (it may not be discarded this turn) */
  taken: string | null;
  /** Gin: after both players refuse the first upcard, the non-dealer must draw from the stock */
  stockOnly: boolean;
  offerPasses: number;
  /** Rummy bonus bookkeeping: has the seat melded or laid off in an earlier turn of this hand */
  playedBefore: boolean[];
  playedThisTurn: boolean;
  /** how often the discard pile has been turned over to make a new stock this hand */
  flips: number;
  scores: number[];
  handsWon: number[];
  handsPlayed: number;
  gins: number[];
  /** turns completed this hand */
  turns: number;
  log: LogEntry[];
  last?: HandResult;
  final?: Final;
}

/** Rummy: the stock may be rebuilt from the discard pile this many times per hand; after that the hand ends. */
export const MAX_FLIPS = 1;
export const KNOCK_LIMIT = 10;

export const handSize = (o: Opts) => (o.mode === 'gin' || o.players === 2 ? 10 : 7);
export const aceHighFor = (o: Opts) => o.mode === 'rummy' && o.aceHigh;
export const ginNumbers = (o: Opts) => (o.ginScheme === 'pagat' ? { gin: 20, undercut: 10, box: 20 } : { gin: 25, undercut: 25, box: 25 });

const clone = <T>(x: T): T => JSON.parse(JSON.stringify(x));
const top = <T>(a: T[]) => a[a.length - 1];

export function normaliseOpts(o: Partial<Opts>): Opts {
  const opts = { ...DEFAULT_OPTS, ...o };
  if (opts.mode === 'gin') {
    opts.players = 2;
    opts.aceHigh = false;
  }
  opts.players = Math.max(2, Math.min(4, Math.round(opts.players)));
  return opts;
}

function dealHand(s: State, deck?: Card[]) {
  const n = s.opts.players;
  const rng = mulberry32((s.seed + s.handNo * 7919) >>> 0);
  const cards = deck ?? shuffled(makeDeck(), rng);
  // deal starts at the dealer's left
  const { hands, rest } = deal(cards, n, handSize(s.opts));
  const byseat: Card[][] = Array.from({ length: n }, () => []);
  hands.forEach((h, k) => (byseat[(s.dealer + 1 + k) % n] = h));
  s.hands = byseat;
  s.discard = [rest[0]];
  s.stock = rest.slice(1).reverse();
  s.melds = [];
  s.taken = null;
  s.stockOnly = false;
  s.offerPasses = 0;
  s.playedBefore = Array(n).fill(false);
  s.playedThisTurn = false;
  s.flips = 0;
  s.turns = 0;
  s.log = [];
  s.last = undefined;
  s.turn = (s.dealer + 1) % n;
  s.phase = s.opts.mode === 'gin' ? 'offer' : 'draw';
}

/**
 * Create a game. `deck` (optional) fixes the first deal for tutorials and tests: it is dealt one card at a
 * time starting left of the dealer, the next card is the upcard, and the remainder is the stock with
 * deck[n*size+1] on top.
 */
export function init(o: Partial<Opts>, seed: number, deck?: Card[], dealer?: number): State {
  const opts = normaliseOpts(o);
  const n = opts.players;
  const s: State = {
    v: 1, opts, seed: seed >>> 0, handNo: 1, dealer: dealer ?? Math.floor(mulberry32(seed ^ 0x5bd1e995)() * n), turn: 0, phase: 'draw',
    hands: [], stock: [], discard: [], melds: [], nextMeldId: 1, taken: null, stockOnly: false, offerPasses: 0,
    playedBefore: [], playedThisTurn: false, flips: 0, scores: Array(n).fill(0), handsWon: Array(n).fill(0), handsPlayed: 0,
    gins: Array(n).fill(0), turns: 0, log: [],
  };
  dealHand(s, deck);
  return s;
}

export function toMove(s: State): number {
  if (s.final || s.phase === 'handEnd') return -1;
  return s.turn;
}

export const isOver = (s: State) => !!s.final;

/** Would this meld/layoff leave only the just-taken discard in hand (which could then never be discarded)? */
function strands(s: State, hand: Card[], removing: string[]) {
  if (!s.taken) return false;
  const rest = hand.filter((c) => !removing.includes(c.id));
  return rest.length === 1 && rest[0].id === s.taken;
}

/** All valid melds a hand could put down. */
export function meldOptions(hand: Card[], aceHigh: boolean): Card[][] {
  return candidateMeldMasks(hand, aceHigh).map((m) => hand.filter((_, i) => m & (1 << i)));
}

export function ginDeadwoodAfter(hand: Card[], discardId: string): Arrangement {
  return bestArrangement(hand.filter((c) => c.id !== discardId), false);
}

/** Returns an error message if the move is illegal for the seat to move, else null. */
export function check(s: State, m: Move): string | null {
  if (s.final) return 'The game is over.';
  if (m.t === 'next') return s.phase === 'handEnd' ? null : 'The hand is still going.';
  if (s.phase === 'handEnd') return 'The hand is over.';
  const hand = s.hands[s.turn];
  const has = (id: string) => hand.some((c) => c.id === id);
  const ah = aceHighFor(s.opts);
  switch (s.phase) {
    case 'offer':
      if (m.t === 'pass') return null;
      if (m.t === 'draw' && m.from === 'discard') return null;
      return 'Take the upcard or pass.';
    case 'draw':
      if (m.t !== 'draw') return 'Draw a card first.';
      if (m.from === 'discard') {
        if (s.stockOnly) return 'You must draw from the stock this time.';
        if (!s.discard.length) return 'The discard pile is empty.';
      }
      return null;
    case 'play': {
      if (m.t === 'discard' || m.t === 'knock') {
        if (!has(m.id)) return 'That card is not in your hand.';
        if (m.id === s.taken) return 'You cannot throw back the card you just took from the pile.';
        if (m.t === 'knock') {
          if (s.opts.mode !== 'gin') return 'Knocking is for Gin Rummy.';
          if (ginDeadwoodAfter(hand, m.id).value > KNOCK_LIMIT) return 'You may only knock with 10 or fewer deadwood points.';
        }
        return null;
      }
      if (s.opts.mode === 'gin') return 'Discard a card, or knock.';
      if (m.t === 'meld') {
        if (new Set(m.ids).size !== m.ids.length || !m.ids.every(has)) return 'Those cards are not all in your hand.';
        const cards = m.ids.map((id) => hand.find((c) => c.id === id)!);
        if (!meldKind(cards, ah)) return 'That is not a set or a run.';
        if (strands(s, hand, m.ids)) return 'You would be left holding only the card you took, which you cannot discard.';
        return null;
      }
      if (m.t === 'layoff') {
        if (!has(m.id)) return 'That card is not in your hand.';
        const meld = s.melds.find((x) => x.id === m.meld);
        if (!meld) return 'No such meld.';
        if (!canLayOff(hand.find((c) => c.id === m.id)!, meld.cards, ah)) return 'That card does not fit that meld.';
        if (strands(s, hand, [m.id])) return 'You would be left holding only the card you took, which you cannot discard.';
        return null;
      }
      return 'Meld, lay off, or discard.';
    }
  }
  return 'Not now.';
}

export function legalMoves(s: State): Move[] {
  if (s.final) return [];
  if (s.phase === 'handEnd') return [{ t: 'next' }];
  const hand = s.hands[s.turn];
  const out: Move[] = [];
  if (s.phase === 'offer') return [{ t: 'draw', from: 'discard' }, { t: 'pass' }];
  if (s.phase === 'draw') {
    out.push({ t: 'draw', from: 'stock' });
    if (s.discard.length && !s.stockOnly) out.push({ t: 'draw', from: 'discard' });
    return out;
  }
  const ah = aceHighFor(s.opts);
  if (s.opts.mode === 'rummy') {
    for (const meld of meldOptions(hand, ah)) {
      const ids = meld.map((c) => c.id);
      if (!strands(s, hand, ids)) out.push({ t: 'meld', ids });
    }
    for (const c of hand) for (const m of s.melds) if (canLayOff(c, m.cards, ah) && !strands(s, hand, [c.id])) out.push({ t: 'layoff', id: c.id, meld: m.id });
  }
  for (const c of hand) {
    if (c.id === s.taken) continue;
    out.push({ t: 'discard', id: c.id });
    if (s.opts.mode === 'gin' && ginDeadwoodAfter(hand, c.id).value <= KNOCK_LIMIT) out.push({ t: 'knock', id: c.id });
  }
  return out;
}

function nextTurn(s: State) {
  if (s.playedThisTurn) s.playedBefore[s.turn] = true;
  s.playedThisTurn = false;
  s.taken = null;
  s.turns++;
  s.turn = (s.turn + 1) % s.opts.players;
  s.phase = 'draw';
}

export function apply(state: State, m: Move): State {
  const err = check(state, m);
  if (err) throw new Error(`Illegal move ${JSON.stringify(m)}: ${err}`);
  const s = clone(state);
  const seat = s.turn;
  const n = s.opts.players;
  if (m.t === 'next') {
    startNextHand(s);
    return s;
  }
  const hand = s.hands[seat];
  const ah = aceHighFor(s.opts);
  switch (m.t) {
    case 'pass': {
      s.log.push({ seat, t: 'pass', card: top(s.discard) });
      s.offerPasses++;
      if (s.offerPasses === 1) s.turn = s.dealer;
      else {
        s.turn = (s.dealer + 1) % n;
        s.phase = 'draw';
        s.stockOnly = true;
      }
      return s;
    }
    case 'draw': {
      if (m.from === 'discard') {
        const c = s.discard.pop()!;
        hand.push(c);
        s.taken = c.id;
        s.log.push({ seat, t: 'take', card: c });
      } else {
        if (!s.stock.length) {
          if (s.opts.mode === 'rummy' && s.flips < MAX_FLIPS && s.discard.length) {
            // pagat: the discard pile is turned over, without shuffling, to form a new stock
            s.stock = s.discard.slice().reverse();
            s.discard = [];
            s.flips++;
            s.log.push({ seat, t: 'flip' });
          } else {
            endVoid(s, 'The stock ran out. Nobody went out, so the hand is abandoned without score.');
            return s;
          }
        }
        hand.push(s.stock.pop()!);
        s.log.push({ seat, t: 'stock' });
      }
      s.stockOnly = false;
      s.phase = 'play';
      return s;
    }
    case 'meld': {
      const cards = m.ids.map((id) => hand.find((c) => c.id === id)!);
      s.hands[seat] = hand.filter((c) => !m.ids.includes(c.id));
      s.melds.push({ id: s.nextMeldId++, kind: meldKind(cards, ah)!, cards: orderMeld(cards, ah), owner: seat });
      s.playedThisTurn = true;
      s.log.push({ seat, t: 'meld', cards });
      if (!s.hands[seat].length) endOut(s, seat);
      return s;
    }
    case 'layoff': {
      const card = hand.find((c) => c.id === m.id)!;
      const meld = s.melds.find((x) => x.id === m.meld)!;
      meld.cards = orderMeld([...meld.cards, card], ah);
      s.hands[seat] = hand.filter((c) => c.id !== m.id);
      s.playedThisTurn = true;
      s.log.push({ seat, t: 'layoff', card });
      if (!s.hands[seat].length) endOut(s, seat);
      return s;
    }
    case 'discard': {
      const card = hand.find((c) => c.id === m.id)!;
      s.hands[seat] = hand.filter((c) => c.id !== m.id);
      s.discard.push(card);
      s.log.push({ seat, t: 'discard', card });
      if (s.opts.mode === 'rummy' && !s.hands[seat].length) {
        endOut(s, seat);
        return s;
      }
      if (s.opts.mode === 'gin' && s.stock.length <= 2) {
        // pagat: play ends when the player who took the third-last stock card discards without knocking
        endVoid(s, 'Only two cards are left in the stock, so the hand is a draw. Same dealer deals again.');
        return s;
      }
      nextTurn(s);
      return s;
    }
    case 'knock': {
      const card = hand.find((c) => c.id === m.id)!;
      s.hands[seat] = hand.filter((c) => c.id !== m.id);
      s.discard.push(card); // knock discard goes face down in real play; here it ends the hand anyway
      s.log.push({ seat, t: 'knock', card });
      endKnock(s, seat);
      return s;
    }
  }
  return s;
}

function endVoid(s: State, reason: string) {
  s.handsPlayed++;
  s.last = { kind: 'void', winner: -1, hands: clone(s.hands), points: Array(s.opts.players).fill(0), reason };
  s.phase = 'handEnd';
  checkGameEnd(s);
}

function endOut(s: State, seat: number) {
  const n = s.opts.players;
  const left = s.hands.map((h) => handValue(h));
  const rummy = s.opts.rummyBonus && !s.playedBefore[seat];
  const mult = rummy ? 2 : 1;
  const points = Array(n).fill(0);
  if (s.opts.scoring === 'penalty') for (let i = 0; i < n; i++) points[i] = i === seat ? 0 : left[i] * mult;
  else points[seat] = left.reduce((a, b) => a + b, 0) * mult;
  points.forEach((p, i) => (s.scores[i] += p));
  s.handsWon[seat]++;
  s.handsPlayed++;
  s.last = { kind: 'out', winner: seat, hands: clone(s.hands), points, left, rummy };
  s.phase = 'handEnd';
  checkGameEnd(s);
}

/** Gin: score a knock. The defender lays off optimally on the knocker's melds (not allowed after gin). */
export function scoreKnock(knockHand: Card[], defHand: Card[], opts: Opts) {
  const k = bestArrangement(knockHand, false);
  const gin = k.value === 0;
  const nums = ginNumbers(opts);
  let defMelds: Card[][];
  let defDeadwood: Card[];
  let layoffs: Card[] = [];
  if (gin) {
    const d = bestArrangement(defHand, false);
    defMelds = d.melds;
    defDeadwood = d.deadwood;
  } else {
    const plan = bestWithLayoffs(defHand, k.melds.map((cards, i) => ({ id: i, cards })), false);
    defMelds = plan.melds;
    defDeadwood = plan.deadwood;
    layoffs = plan.layoffs.map((l) => l.card);
  }
  const dd = handValue(defDeadwood);
  let knockerPts = 0;
  let defPts = 0;
  let undercut = false;
  if (gin) knockerPts = nums.gin + dd;
  else if (k.value < dd) knockerPts = dd - k.value;
  else {
    undercut = true;
    defPts = k.value - dd + nums.undercut;
  }
  return { gin, undercut, knockMelds: k.melds, knockDeadwood: k.deadwood, defMelds, defDeadwood, layoffs, knockerPts, defPts, kdw: k.value, ddw: dd };
}

function endKnock(s: State, seat: number) {
  const def = 1 - seat;
  const r = scoreKnock(s.hands[seat], s.hands[def], s.opts);
  const points = [0, 0];
  points[seat] = r.knockerPts;
  points[def] = r.defPts;
  const winner = r.undercut ? def : seat;
  s.scores[0] += points[0];
  s.scores[1] += points[1];
  s.handsWon[winner]++;
  if (r.gin) s.gins[seat]++;
  s.handsPlayed++;
  s.last = {
    kind: r.gin ? 'gin' : 'knock', winner, hands: clone(s.hands), points, knocker: seat,
    knockMelds: r.knockMelds, knockDeadwood: r.knockDeadwood, defMelds: r.defMelds, defDeadwood: r.defDeadwood,
    layoffs: r.layoffs, undercut: r.undercut,
  };
  s.phase = 'handEnd';
  checkGameEnd(s);
}

function checkGameEnd(s: State) {
  const o = s.opts;
  const n = o.players;
  const reached = s.scores.some((x) => x >= o.target);
  const done = o.mode === 'gin' ? reached : o.hands > 0 ? s.handsPlayed >= o.hands : reached;
  if (!done) return;
  if (o.mode === 'gin') {
    const nums = ginNumbers(o);
    const w = s.scores[0] >= s.scores[1] ? 0 : 1;
    const bonus = [0, 1].map((i) => ({
      game: o.ginBonuses && i === w ? (s.scores[1 - w] === 0 ? 200 : 100) : 0,
      box: o.ginBonuses ? s.handsWon[i] * nums.box : 0,
    }));
    const totals = s.scores.map((x, i) => x + bonus[i].game + bonus[i].box);
    s.final = { totals, winners: s.scores[0] === s.scores[1] ? [0, 1] : [w], bonus };
    return;
  }
  const totals = s.scores.slice();
  const best = o.scoring === 'penalty' ? Math.min(...totals) : Math.max(...totals);
  s.final = { totals, winners: totals.map((t, i) => (t === best ? i : -1)).filter((i) => i >= 0) };
  void n;
}

function startNextHand(s: State) {
  const last = s.last!;
  if (s.opts.mode === 'gin') {
    // pagat: the winner of a hand deals the next; after a void hand the same dealer deals again
    if (last.winner >= 0) s.dealer = last.winner;
  } else s.dealer = (s.dealer + 1) % s.opts.players;
  s.handNo++;
  dealHand(s);
}

export function result(s: State): number[] {
  if (!s.final) return s.scores.map(() => 0);
  const w = s.final.winners;
  return s.scores.map((_, i) => (w.includes(i) ? (w.length > 1 ? 0.5 : 1) : 0));
}

const HIDDEN = (k: string): Card => ({ rank: 0, suit: 'X', id: k });

/** What `seat` may see: other hands and the stock become face-down placeholders (same counts). */
export function viewFor(s: State, seat: number): State {
  const v = clone(s);
  v.hands = v.hands.map((h, i) => (i === seat ? h : h.map((_, k) => HIDDEN(`hidden-${i}-${k}`))));
  v.stock = v.stock.map((_, k) => HIDDEN(`stock-${k}`));
  return v;
}

export const engine: MatchEngine<State, Move, Partial<Opts>> = {
  id: 'rummy',
  init: (o, seed) => init(o, seed),
  toMove,
  legalMoves,
  apply,
  isOver,
  result,
  viewFor,
};

/** Cards visible to everyone this hand: the discard pile, table melds and cards seen taken. */
export function knownCards(s: State): Set<string> {
  const k = new Set<string>();
  s.discard.forEach((c) => k.add(c.id));
  s.melds.forEach((m) => m.cards.forEach((c) => k.add(c.id)));
  s.log.forEach((e) => { if (e.card) k.add(e.card.id); e.cards?.forEach((c) => k.add(c.id)); });
  return k;
}

/**
 * Cards that each opponent is known to hold: taken from the discard pile and not yet discarded or melded.
 * Returns a map seat -> cards.
 */
export function knownHeld(s: State): Map<number, Card[]> {
  const held = new Map<number, Card[]>();
  for (const e of s.log) {
    const h = held.get(e.seat) ?? [];
    if (e.t === 'take' && e.card) h.push(e.card);
    if ((e.t === 'discard' || e.t === 'layoff' || e.t === 'knock') && e.card) {
      const i = h.findIndex((c) => c.id === e.card!.id);
      if (i >= 0) h.splice(i, 1);
    }
    if (e.t === 'meld' && e.cards) for (const c of e.cards) { const i = h.findIndex((x) => x.id === c.id); if (i >= 0) h.splice(i, 1); }
    held.set(e.seat, h);
  }
  return held;
}
