/**
 * North American Euchre: four players in partnerships, 24 cards (9 to A), game to 10.
 * Seats clockwise: 0 = you (south), 1 = west, 2 = north (your partner), 3 = east. Teams: 0 = seats 0 and 2, 1 = seats 1 and 3.
 * Pure state + JSON moves. `viewFor` hides the other hands, the kitty and the dealer's discard.
 *
 * Phases: bid1 (order up the turned card, or pass) -> discard (the dealer takes the card and throws one)
 *   -> bid2 (name another suit, or pass; throw in or stick the dealer) -> play (five tricks) -> handOver / gameOver.
 */
import type { MatchEngine } from '@/core/match';
import { makeDeck, shuffled } from '@/cards/deck';
import { hashString, mulberry32 } from '@/core/rng';
import type { Card, Rank, Suit } from '@/cards/types';

export const TARGET = 10;
export const SUITS: Suit[] = ['S', 'H', 'C', 'D'];
export const HIDDEN_ID = '?';
const hidden = (): Card => ({ rank: 0, suit: 'X', id: HIDDEN_ID });
export const isHidden = (c: Card) => c.id === HIDDEN_ID;

export const teamOf = (seat: number) => seat % 2;
export const partnerOf = (seat: number) => (seat + 2) % 4;
export const sameColour = (s: Suit): Suit => (s === 'S' ? 'C' : s === 'C' ? 'S' : s === 'H' ? 'D' : 'H');

export function makeEuchreDeck(): Card[] {
  return makeDeck({ ranks: [9, 10, 11, 12, 13, 1] as Rank[] });
}

// ---------- card power ----------
export const rv = (c: Card) => (c.rank === 1 ? 14 : c.rank);
export const isRight = (c: Card, t: Suit) => c.rank === 11 && c.suit === t;
export const isLeft = (c: Card, t: Suit) => c.rank === 11 && c.suit === sameColour(t);
/** The suit a card belongs to for following suit: the left bower is a trump. */
export function effSuit(c: Card, trump: Suit | null): Suit {
  if (trump && isLeft(c, trump)) return trump;
  return c.suit as Suit;
}
/** Strength within its effective suit: right bower 50, left 49, trumps 30+rank, others rank (9..14). */
export function power(c: Card, trump: Suit | null): number {
  if (trump) {
    if (isRight(c, trump)) return 50;
    if (isLeft(c, trump)) return 49;
    if (c.suit === trump) return 30 + rv(c);
  }
  return rv(c);
}

export interface Play { seat: number; card: Card }
export interface TrickRecord { plays: Play[]; winner: number; led: Suit }
export interface Call { seat: number; round: 1 | 2; call: 'pass' | 'order' | 'name'; suit?: Suit; alone?: boolean }
export interface HandSummary {
  dealer: number;
  maker: number; // -1 if thrown in
  trump: Suit | null;
  alone: boolean;
  tricks: number[]; // per team
  points: number[]; // per team
  euchred: boolean;
  march: boolean;
}

export interface EuchreState {
  v: 1;
  seed: number;
  handNo: number;
  dealer: number;
  phase: 'bid1' | 'discard' | 'bid2' | 'play' | 'handOver' | 'gameOver';
  hands: Card[][];
  upcard: Card;
  kitty: Card[];
  /** the dealer took the upcard into hand */
  upTaken: boolean;
  /** what the dealer threw away (hidden from the others) */
  buried: Card | null;
  turn: number;
  calls: Call[];
  trump: Suit | null;
  maker: number;
  alone: boolean;
  /** seat sitting out (the lone player's partner), or -1 */
  out: number;
  trick: Play[];
  leader: number;
  tricks: TrickRecord[];
  won: number[]; // tricks per seat
  scores: number[]; // per team
  history: HandSummary[];
  /** public knowledge: voids[seat][suit] */
  voids: Record<Suit, boolean>[];
  stick: boolean;
  target: number;
  winner: number; // winning team, or -1
}

export type EuchreMove =
  | { t: 'pass' }
  | { t: 'order'; alone?: boolean }
  | { t: 'discard'; card: string }
  | { t: 'name'; suit: Suit; alone?: boolean }
  | { t: 'play'; card: string };

export interface EuchreOpts {
  stick?: boolean;
  target?: number;
  dealer?: number;
  /** a fixed deal (tutorial): four hands of five, the upcard, and the three-card kitty */
  deal?: { hands: Card[][]; upcard: Card; kitty: Card[] };
}

const noVoids = (): Record<Suit, boolean> => ({ S: false, H: false, D: false, C: false });
export const next = (s: number) => (s + 1) % 4;

export function dealHand(seed: number, handNo: number) {
  const rng = mulberry32(hashString(`euchre:${seed}:${handNo}`));
  const deck = shuffled(makeEuchreDeck(), rng);
  const hands: Card[][] = [[], [], [], []];
  // dealt 3-2 / 2-3 in packets; equivalent to a shuffle, so just split
  for (let i = 0; i < 20; i++) hands[i % 4].push(deck[i]);
  return { hands, upcard: deck[20], kitty: deck.slice(21) };
}

function begin(seed: number, handNo: number, dealer: number, scores: number[], history: HandSummary[], stick: boolean, target: number, deal?: EuchreOpts['deal']): EuchreState {
  const d = deal ?? dealHand(seed, handNo);
  return {
    v: 1, seed, handNo, dealer, phase: 'bid1',
    hands: d.hands.map((h) => h.slice()), upcard: d.upcard, kitty: d.kitty.slice(), upTaken: false, buried: null,
    turn: next(dealer), calls: [], trump: null, maker: -1, alone: false, out: -1,
    trick: [], leader: next(dealer), tricks: [], won: [0, 0, 0, 0],
    scores: scores.slice(), history: history.slice(), voids: [noVoids(), noVoids(), noVoids(), noVoids()],
    stick, target, winner: -1,
  };
}

export function newGame(seed: number, opts: EuchreOpts = {}): EuchreState {
  const dealer = opts.dealer ?? hashString(`euchre-deal:${seed}`) % 4;
  return begin(seed, 0, dealer, [0, 0], [], !!opts.stick, opts.target ?? TARGET, opts.deal);
}

export function nextHand(s: EuchreState): EuchreState {
  if (s.phase !== 'handOver') return s;
  return begin(s.seed, s.handNo + 1, next(s.dealer), s.scores, s.history, s.stick, s.target);
}

export function toMove(s: EuchreState): number {
  if (s.phase === 'bid1' || s.phase === 'bid2') return s.turn;
  if (s.phase === 'discard') return s.dealer;
  if (s.phase === 'play') return s.turn;
  return -1;
}

const passesIn = (s: EuchreState, round: 1 | 2) => s.calls.filter((c) => c.round === round && c.call === 'pass').length;

export function legalCards(s: EuchreState, hand: Card[]): Card[] {
  if (s.phase !== 'play') return [];
  if (!s.trick.length) return hand;
  const led = effSuit(s.trick[0].card, s.trump);
  const f = hand.filter((c) => effSuit(c, s.trump) === led);
  return f.length ? f : hand;
}

/** Suits that may be named in the second round. */
export const nameable = (s: EuchreState) => SUITS.filter((x) => x !== s.upcard.suit);
export const mustName = (s: EuchreState) => s.phase === 'bid2' && s.stick && s.turn === s.dealer;

export function legalMoves(s: EuchreState): EuchreMove[] {
  const seat = toMove(s);
  if (seat < 0) return [];
  const out: EuchreMove[] = [];
  if (s.phase === 'bid1') {
    out.push({ t: 'pass' }, { t: 'order' }, { t: 'order', alone: true });
  } else if (s.phase === 'bid2') {
    if (!mustName(s)) out.push({ t: 'pass' });
    for (const x of nameable(s)) out.push({ t: 'name', suit: x }, { t: 'name', suit: x, alone: true });
  } else if (s.phase === 'discard') {
    for (const c of s.hands[seat]) out.push({ t: 'discard', card: c.id });
  } else if (s.phase === 'play') {
    for (const c of legalCards(s, s.hands[seat])) out.push({ t: 'play', card: c.id });
  }
  return out;
}

export function isLegal(s: EuchreState, m: EuchreMove): boolean {
  const seat = toMove(s);
  if (seat < 0) return false;
  switch (m.t) {
    case 'pass': return (s.phase === 'bid1') || (s.phase === 'bid2' && !mustName(s));
    case 'order': return s.phase === 'bid1';
    case 'name': return s.phase === 'bid2' && nameable(s).includes(m.suit);
    case 'discard': return s.phase === 'discard' && s.hands[seat].some((c) => c.id === m.card);
    case 'play': return s.phase === 'play' && legalCards(s, s.hands[seat]).some((c) => c.id === m.card);
  }
  return false;
}

const clone = (s: EuchreState): EuchreState => JSON.parse(JSON.stringify(s));

/** Next seat to play, skipping the one sitting out. */
export const nextActive = (s: EuchreState, p: number) => { let n = next(p); if (n === s.out) n = next(n); return n; };
export const activeCount = (s: EuchreState) => (s.out >= 0 ? 3 : 4);

function makeTrump(s: EuchreState, seat: number, trump: Suit, alone: boolean) {
  s.trump = trump;
  s.maker = seat;
  s.alone = alone;
  s.out = alone ? partnerOf(seat) : -1;
  s.leader = next(s.dealer);
  if (s.leader === s.out) s.leader = next(s.leader);
}

function startPlay(s: EuchreState) {
  s.phase = 'play';
  s.turn = s.leader;
}

export function apply(state: EuchreState, m: EuchreMove): EuchreState {
  if (!isLegal(state, m)) throw new Error(`Illegal euchre move ${JSON.stringify(m)}`);
  const s = clone(state);
  const seat = toMove(s);
  if (s.phase === 'bid1') {
    if (m.t === 'pass') {
      s.calls.push({ seat, round: 1, call: 'pass' });
      if (passesIn(s, 1) === 4) { s.phase = 'bid2'; s.turn = next(s.dealer); }
      else s.turn = next(seat);
      return s;
    }
    const alone = m.t === 'order' && !!m.alone;
    s.calls.push({ seat, round: 1, call: 'order', suit: s.upcard.suit as Suit, alone });
    makeTrump(s, seat, s.upcard.suit as Suit, alone);
    if (s.out === s.dealer) {
      // the dealer sits out: the turned card is dead
      startPlay(s);
    } else {
      s.hands[s.dealer].push(s.upcard);
      s.upTaken = true;
      s.phase = 'discard';
    }
    return s;
  }
  if (s.phase === 'discard' && m.t === 'discard') {
    const h = s.hands[seat];
    s.buried = h.splice(h.findIndex((c) => c.id === m.card), 1)[0];
    startPlay(s);
    return s;
  }
  if (s.phase === 'bid2') {
    if (m.t === 'pass') {
      s.calls.push({ seat, round: 2, call: 'pass' });
      if (passesIn(s, 2) === 4) {
        // thrown in: nobody scores, the deal passes on
        s.history.push({ dealer: s.dealer, maker: -1, trump: null, alone: false, tricks: [0, 0], points: [0, 0], euchred: false, march: false });
        s.phase = 'handOver';
      } else s.turn = next(seat);
      return s;
    }
    if (m.t !== 'name') return s;
    const mm = m;
    s.calls.push({ seat, round: 2, call: 'name', suit: mm.suit, alone: !!mm.alone });
    makeTrump(s, seat, mm.suit, !!mm.alone);
    startPlay(s);
    return s;
  }
  // play
  if (m.t !== 'play') return s;
  const pm = m;
  const hand = s.hands[seat];
  const card = hand.splice(hand.findIndex((c) => c.id === pm.card), 1)[0];
  if (s.trick.length) {
    const led = effSuit(s.trick[0].card, s.trump);
    if (effSuit(card, s.trump) !== led) s.voids[seat][led] = true;
  }
  s.trick.push({ seat, card });
  if (s.trick.length === activeCount(s)) {
    const winner = trickWinner(s.trick, s.trump!);
    s.tricks.push({ plays: s.trick, winner, led: effSuit(s.trick[0].card, s.trump) });
    s.won[winner]++;
    s.trick = [];
    s.leader = winner;
    s.turn = winner;
    if (s.tricks.length === 5) finishHand(s);
  } else s.turn = nextActive(s, seat);
  return s;
}

export function trickWinner(plays: Play[], trump: Suit): number {
  const led = effSuit(plays[0].card, trump);
  let best = plays[0], bk = -1;
  for (const p of plays) {
    const e = effSuit(p.card, trump);
    const k = e === trump ? 100 + power(p.card, trump) : e === led ? power(p.card, trump) : -1;
    if (k > bk) { bk = k; best = p; }
  }
  return best.seat;
}

/** Points for a finished hand: makers 3-4 tricks 1, march 2 (4 alone); euchred: defenders 2. */
export function scoreHand(makerTeam: number, makerTricks: number, alone: boolean): { points: number[]; euchred: boolean; march: boolean } {
  const points = [0, 0];
  if (makerTricks >= 3) {
    const march = makerTricks === 5;
    points[makerTeam] = march ? (alone ? 4 : 2) : 1;
    return { points, euchred: false, march };
  }
  points[1 - makerTeam] = 2;
  return { points, euchred: true, march: false };
}

function finishHand(s: EuchreState) {
  const mt = teamOf(s.maker);
  const tricks = [s.won[0] + s.won[2], s.won[1] + s.won[3]];
  const r = scoreHand(mt, tricks[mt], s.alone);
  s.history.push({ dealer: s.dealer, maker: s.maker, trump: s.trump, alone: s.alone, tricks, points: r.points, euchred: r.euchred, march: r.march });
  s.scores = [s.scores[0] + r.points[0], s.scores[1] + r.points[1]];
  if (s.scores[0] >= s.target || s.scores[1] >= s.target) {
    s.winner = s.scores[0] >= s.target ? 0 : 1;
    s.phase = 'gameOver';
  } else s.phase = 'handOver';
}

export function viewFor(s: EuchreState, seat: number): EuchreState {
  const v = clone(s);
  for (let p = 0; p < 4; p++) if (p !== seat) v.hands[p] = v.hands[p].map(hidden);
  v.kitty = v.kitty.map(hidden);
  if (seat !== s.dealer && v.buried) v.buried = hidden();
  v.seed = 0;
  return v;
}

export const cardsPlayed = (s: EuchreState): Card[] => [...s.tricks.flatMap((t) => t.plays.map((p) => p.card)), ...s.trick.map((p) => p.card)];

export const euchreEngine: MatchEngine<EuchreState, EuchreMove, EuchreOpts> = {
  id: 'euchre',
  init: (opts, seed) => newGame(seed, opts),
  toMove,
  legalMoves,
  apply,
  isOver: (s) => s.phase === 'gameOver',
  result: (s) => [0, 1, 2, 3].map((p) => (teamOf(p) === s.winner ? 1 : 0)),
  viewFor,
};
