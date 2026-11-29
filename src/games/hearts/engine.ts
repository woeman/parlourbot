/**
 * Hearts: pure rules engine. Four seats, clockwise: 0 = you (south), 1 = west, 2 = north, 3 = east.
 * State and moves are plain JSON. `viewFor` hides every hand but the viewer's.
 */
import type { MatchEngine } from '@/core/match';
import { makeDeck, shuffled } from '@/cards/deck';
import { hashString, mulberry32 } from '@/core/rng';
import type { Card, Suit } from '@/cards/types';

export const SEATS = 4;
export const HAND_SIZE = 13;
export const TARGET = 100;
export type PassDir = 'left' | 'right' | 'across' | 'none';
export const PASS_ORDER: PassDir[] = ['left', 'right', 'across', 'none'];

/** Placeholder for a card the viewer may not see. */
export const HIDDEN_ID = '?';
export const isHidden = (c: Card) => c.id === HIDDEN_ID;
const hiddenCard = (): Card => ({ rank: 0, suit: 'X', id: HIDDEN_ID });

export interface Play {
  seat: number;
  card: Card;
}
export interface TrickRecord {
  plays: Play[];
  winner: number;
  points: number;
}
export interface HandSummary {
  points: number[]; // raw points taken this hand
  added: number[]; // what went on the score sheet
  moon: number; // seat that shot the moon, or -1
}

export interface HeartsState {
  v: 1;
  seed: number;
  target: number;
  handNo: number;
  phase: 'pass' | 'play' | 'handOver' | 'gameOver';
  hands: Card[][];
  /** cards each seat chose to pass (others' hidden in views) */
  passes: (Card[] | null)[];
  /** cards each seat received (others' hidden in views) */
  received: (Card[] | null)[];
  trick: Play[];
  leader: number;
  trickNo: number;
  heartsBroken: boolean;
  tricks: TrickRecord[];
  handPoints: number[];
  scores: number[];
  history: HandSummary[];
  /** public knowledge: voids[seat][suit] = seat has shown out of that suit this hand */
  voids: Record<Suit, boolean>[];
}

export type HeartsMove = { t: 'pass'; cards: string[] } | { t: 'play'; card: string };

// ---------- card helpers ----------
export const rv = (c: Card) => (c.rank === 1 ? 14 : c.rank);
export const isQS = (c: Card) => c.suit === 'S' && c.rank === 12;
export const pointsOf = (c: Card) => (c.suit === 'H' ? 1 : isQS(c) ? 13 : 0);
export const passDir = (handNo: number): PassDir => PASS_ORDER[handNo % 4];
export function passTarget(seat: number, dir: PassDir): number {
  if (dir === 'left') return (seat + 1) % 4;
  if (dir === 'right') return (seat + 3) % 4;
  if (dir === 'across') return (seat + 2) % 4;
  return seat;
}
const noVoids = (): Record<Suit, boolean> => ({ S: false, H: false, D: false, C: false });

export function dealHands(seed: number, handNo: number): Card[][] {
  const rng = mulberry32(hashString(`hearts:${seed}:${handNo}`));
  const deck = shuffled(makeDeck(), rng);
  const hands: Card[][] = [[], [], [], []];
  deck.forEach((c, i) => hands[i % 4].push(c));
  return hands;
}

function holderOf2C(hands: Card[][]): number {
  return hands.findIndex((h) => h.some((c) => c.id === '2C'));
}

function beginHand(seed: number, handNo: number, scores: number[], history: HandSummary[], target: number, hands?: Card[][]): HeartsState {
  const hs = hands ?? dealHands(seed, handNo);
  const dir = passDir(handNo);
  const s: HeartsState = {
    v: 1, seed, target, handNo,
    phase: dir === 'none' ? 'play' : 'pass',
    hands: hs,
    passes: [null, null, null, null],
    received: [null, null, null, null],
    trick: [],
    leader: holderOf2C(hs),
    trickNo: 0,
    heartsBroken: false,
    tricks: [],
    handPoints: [0, 0, 0, 0],
    scores: scores.slice(),
    history: history.slice(),
    voids: [noVoids(), noVoids(), noVoids(), noVoids()],
  };
  return s;
}

/** Start a new game. `hands` lets the tutorial use a fixed deal. */
export function newGame(seed: number, opts: { target?: number; hands?: Card[][]; handNo?: number } = {}): HeartsState {
  return beginHand(seed, opts.handNo ?? 0, [0, 0, 0, 0], [], opts.target ?? TARGET, opts.hands);
}

export function nextHand(s: HeartsState): HeartsState {
  if (s.phase !== 'handOver') return s;
  return beginHand(s.seed, s.handNo + 1, s.scores, s.history, s.target);
}

export function toMove(s: HeartsState): number {
  if (s.phase === 'pass') return s.passes.findIndex((p) => p === null);
  if (s.phase === 'play') return (s.leader + s.trick.length) % 4;
  return -1;
}

/** Which cards in `hand` may legally be played now (for the seat to move). */
export function legalCards(s: HeartsState, hand: Card[]): Card[] {
  if (s.phase !== 'play') return [];
  if (s.trick.length === 0) {
    if (s.trickNo === 0) {
      const two = hand.filter((c) => c.id === '2C');
      return two.length ? two : hand; // (only in odd hand-made positions)
    }
    if (!s.heartsBroken) {
      const nonHearts = hand.filter((c) => c.suit !== 'H');
      if (nonHearts.length) return nonHearts;
    }
    return hand;
  }
  const led = s.trick[0].card.suit;
  const follow = hand.filter((c) => c.suit === led);
  if (follow.length) return follow;
  if (s.trickNo === 0) {
    const clean = hand.filter((c) => pointsOf(c) === 0);
    if (clean.length) return clean;
  }
  return hand;
}

export function trickWinner(plays: Play[]): number {
  const led = plays[0].card.suit;
  let best = plays[0];
  for (const p of plays) if (p.card.suit === led && rv(p.card) > rv(best.card)) best = p;
  return best.seat;
}

export function legalMoves(s: HeartsState): HeartsMove[] {
  const seat = toMove(s);
  if (seat < 0) return [];
  const hand = s.hands[seat];
  if (s.phase === 'pass') {
    const out: HeartsMove[] = [];
    for (let a = 0; a < hand.length; a++)
      for (let b = a + 1; b < hand.length; b++)
        for (let c = b + 1; c < hand.length; c++) out.push({ t: 'pass', cards: [hand[a].id, hand[b].id, hand[c].id] });
    return out;
  }
  return legalCards(s, hand).map((c) => ({ t: 'play', card: c.id }));
}

export function isLegal(s: HeartsState, m: HeartsMove): boolean {
  const seat = toMove(s);
  if (seat < 0) return false;
  const hand = s.hands[seat];
  if (m.t === 'pass') {
    if (s.phase !== 'pass' || m.cards.length !== 3 || new Set(m.cards).size !== 3) return false;
    return m.cards.every((id) => hand.some((c) => c.id === id));
  }
  return s.phase === 'play' && legalCards(s, hand).some((c) => c.id === m.card);
}

function clone(s: HeartsState): HeartsState {
  return JSON.parse(JSON.stringify(s));
}

export function apply(state: HeartsState, m: HeartsMove): HeartsState {
  if (!isLegal(state, m)) throw new Error(`Illegal hearts move ${JSON.stringify(m)}`);
  const s = clone(state);
  const seat = toMove(s);
  if (m.t === 'pass') {
    const picked = m.cards.map((id) => s.hands[seat].find((c) => c.id === id)!);
    s.passes[seat] = picked;
    if (s.passes.every((p) => p)) {
      const dir = passDir(s.handNo);
      for (let p = 0; p < 4; p++) s.hands[p] = s.hands[p].filter((c) => !s.passes[p]!.some((x) => x.id === c.id));
      for (let p = 0; p < 4; p++) {
        const to = passTarget(p, dir);
        s.hands[to].push(...s.passes[p]!);
        s.received[to] = s.passes[p]!.slice();
      }
      s.phase = 'play';
      s.leader = holderOf2C(s.hands);
    }
    return s;
  }
  const hand = s.hands[seat];
  const idx = hand.findIndex((c) => c.id === m.card);
  const card = hand.splice(idx, 1)[0];
  if (s.trick.length && card.suit !== s.trick[0].card.suit) s.voids[seat][s.trick[0].card.suit as Suit] = true;
  if (card.suit === 'H') s.heartsBroken = true;
  s.trick.push({ seat, card });
  if (s.trick.length === 4) {
    const winner = trickWinner(s.trick);
    const points = s.trick.reduce((a, p) => a + pointsOf(p.card), 0);
    s.tricks.push({ plays: s.trick, winner, points });
    s.handPoints[winner] += points;
    s.trick = [];
    s.leader = winner;
    s.trickNo++;
    if (s.trickNo === HAND_SIZE) finishHand(s);
  }
  return s;
}

/** Score a finished hand: shooting the moon adds 26 to everyone else (the standard choice). */
export function scoreHand(points: number[]): HandSummary {
  const moon = points.findIndex((p) => p === 26);
  const added = moon >= 0 ? points.map((_, i) => (i === moon ? 0 : 26)) : points.slice();
  return { points: points.slice(), added, moon };
}

/** The game ends when someone reaches the target and one player is alone in the lead (lowest). */
export function gameWinner(scores: number[], target: number): number {
  if (Math.max(...scores) < target) return -1;
  const lo = Math.min(...scores);
  const lows = scores.filter((x) => x === lo).length;
  return lows === 1 ? scores.indexOf(lo) : -1;
}

function finishHand(s: HeartsState) {
  const sum = scoreHand(s.handPoints);
  s.history.push(sum);
  s.scores = s.scores.map((x, i) => x + sum.added[i]);
  s.phase = gameWinner(s.scores, s.target) >= 0 ? 'gameOver' : 'handOver';
}

export function viewFor(s: HeartsState, seat: number): HeartsState {
  const v = clone(s);
  for (let p = 0; p < 4; p++) {
    if (p === seat) continue;
    v.hands[p] = v.hands[p].map(hiddenCard);
    if (v.passes[p]) v.passes[p] = v.passes[p]!.map(hiddenCard);
    if (v.received[p]) v.received[p] = v.received[p]!.map(hiddenCard);
  }
  // the seed would let a bot re-deal everyone's cards
  v.seed = 0;
  return v;
}

export const heartsEngine: MatchEngine<HeartsState, HeartsMove, { target?: number }> = {
  id: 'hearts',
  init: (opts, seed) => newGame(seed, opts),
  toMove,
  legalMoves,
  apply,
  isOver: (s) => s.phase === 'gameOver',
  result: (s) => {
    const w = gameWinner(s.scores, s.target);
    return s.scores.map((_, i) => (i === w ? 1 : 0));
  },
  viewFor,
};

export const cardsPlayed = (s: HeartsState): Card[] => [...s.tricks.flatMap((t) => t.plays.map((p) => p.card)), ...s.trick.map((p) => p.card)];
