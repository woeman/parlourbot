/**
 * Two-handed six-card cribbage to 121. Seat 0 = you (bottom), seat 1 = the opponent (top).
 * Pure state + JSON moves. `viewFor` hides the opponent's cards, the crib and the undealt pack.
 *
 * Phases: discard (both throw two to the crib) -> cut (the non-dealer cuts, the dealer turns the starter)
 *   -> play (pegging to 31) -> show (non-dealer's hand, dealer's hand, the crib) -> handOver / gameOver.
 * "Go" is automatic: a player who cannot play without passing 31 says go, and the other plays on.
 */
import type { MatchEngine } from '@/core/match';
import { makeDeck, shuffled } from '@/cards/deck';
import { hashString, mulberry32 } from '@/core/rng';
import type { Card } from '@/cards/types';
import { pegItems, pip, scoreShow, type ScoreItem } from './score';

export const TARGET = 121;
export const SKUNK = 91; // loser below 91: skunked (a double game)
export const DOUBLE_SKUNK = 61; // loser below 61: double skunk
export const HIDDEN_ID = '?';
const hidden = (): Card => ({ rank: 0, suit: 'X', id: HIDDEN_ID });
export const isHidden = (c: Card) => c.id === HIDDEN_ID;

export type Phase = 'discard' | 'cut' | 'play' | 'show' | 'handOver' | 'gameOver';

export interface ScoreEvent {
  seat: number;
  pts: number;
  phase: 'cut' | 'play' | 'show';
  items: ScoreItem[];
  /** which show: 'hand' or 'crib' (show only) */
  what?: 'hand' | 'crib';
  /** muggins: points taken from the other player's undercount */
  muggins?: boolean;
  /** the count after the card (play only) */
  count?: number;
}

export interface Played {
  seat: number;
  card: Card;
  /** this card ended a count (31, or last card after a go) */
  reset?: boolean;
}

export interface HandRecord {
  dealer: number;
  pegged: number[];
  hands: number[];
  crib: number;
}

export interface CribState {
  v: 1;
  seed: number;
  handNo: number;
  dealer: number;
  phase: Phase;
  /** cards in each seat's hand (during play: the cards not yet played) */
  hands: Card[][];
  /** the four cards each seat kept, for the show (filled after the discard) */
  kept: Card[][];
  discards: (Card[] | null)[];
  crib: Card[];
  /** the undealt pack (the cut comes from here) */
  pack: Card[];
  starter: Card | null;
  /** every card played this hand, in order */
  plays: Played[];
  /** the cards of the current count, since the last reset */
  seq: Card[];
  count: number;
  turn: number;
  /** seats that have said go in this count */
  go: boolean[];
  /** show progress: 0 = non-dealer's hand, 1 = dealer's hand, 2 = crib */
  showStep: number;
  scores: number[];
  /** the back peg: each seat's score before their last scoring */
  backPeg: number[];
  events: ScoreEvent[];
  history: HandRecord[];
  muggins: boolean;
  winner: number;
}

export type CribMove =
  | { t: 'discard'; cards: string[] }
  | { t: 'cut'; at: number }
  | { t: 'play'; card: string }
  | { t: 'count'; claim: number };

export interface CribOpts {
  muggins?: boolean;
  dealer?: number;
  /** fixed deal for the tutorial: hands (6 each) then the pack in order */
  deal?: { hands: Card[][]; pack: Card[] };
}

export const other = (s: number) => 1 - s;
export const pone = (st: CribState) => other(st.dealer);

export function dealCards(seed: number, handNo: number): { hands: Card[][]; pack: Card[] } {
  const rng = mulberry32(hashString(`cribbage:${seed}:${handNo}`));
  const deck = shuffled(makeDeck(), rng);
  return { hands: [deck.slice(0, 12).filter((_, i) => i % 2 === 0), deck.slice(0, 12).filter((_, i) => i % 2 === 1)], pack: deck.slice(12) };
}

function begin(seed: number, handNo: number, dealer: number, scores: number[], backPeg: number[], history: HandRecord[], muggins: boolean, deal?: { hands: Card[][]; pack: Card[] }): CribState {
  const d = deal ?? dealCards(seed, handNo);
  return {
    v: 1, seed, handNo, dealer, phase: 'discard',
    hands: d.hands.map((h) => h.slice()), kept: [[], []], discards: [null, null], crib: [], pack: d.pack.slice(),
    starter: null, plays: [], seq: [], count: 0, turn: other(dealer), go: [false, false], showStep: 0,
    scores: scores.slice(), backPeg: backPeg.slice(), events: [], history: history.slice(), muggins, winner: -1,
  };
}

export function newGame(seed: number, opts: CribOpts = {}): CribState {
  const dealer = opts.dealer ?? (hashString(`cribbage-cut:${seed}`) % 2);
  return begin(seed, 0, dealer, [0, 0], [-1, -1], [], !!opts.muggins, opts.deal);
}

export function nextHand(s: CribState): CribState {
  if (s.phase !== 'handOver') return s;
  return begin(s.seed, s.handNo + 1, other(s.dealer), s.scores, s.backPeg, s.history, s.muggins);
}

export function toMove(s: CribState): number {
  switch (s.phase) {
    case 'discard': return s.discards[0] ? (s.discards[1] ? -1 : 1) : 0;
    case 'cut': return pone(s);
    case 'play': return s.turn;
    case 'show': return showOwner(s);
    default: return -1;
  }
}

/** Who counts at the current show step: non-dealer's hand, then dealer's hand, then dealer's crib. */
export function showOwner(s: CribState): number {
  return s.showStep === 0 ? pone(s) : s.dealer;
}
export function showCards(s: CribState): { cards: Card[]; crib: boolean } {
  if (s.showStep === 0) return { cards: s.kept[pone(s)], crib: false };
  if (s.showStep === 1) return { cards: s.kept[s.dealer], crib: false };
  return { cards: s.crib, crib: true };
}

export const canPlay = (s: CribState, seat: number) => s.hands[seat].some((c) => s.count + pip(c) <= 31);
export function legalCards(s: CribState, seat: number): Card[] {
  if (s.phase !== 'play' || s.turn !== seat) return [];
  return s.hands[seat].filter((c) => s.count + pip(c) <= 31);
}

export function legalMoves(s: CribState): CribMove[] {
  const seat = toMove(s);
  if (seat < 0) return [];
  if (s.phase === 'discard') {
    const h = s.hands[seat];
    const out: CribMove[] = [];
    for (let a = 0; a < h.length; a++) for (let b = a + 1; b < h.length; b++) out.push({ t: 'discard', cards: [h[a].id, h[b].id] });
    return out;
  }
  if (s.phase === 'cut') {
    const out: CribMove[] = [];
    for (let i = 4; i < s.pack.length - 4; i++) out.push({ t: 'cut', at: i });
    return out;
  }
  if (s.phase === 'play') return legalCards(s, seat).map((c) => ({ t: 'play', card: c.id }));
  if (s.phase === 'show') return [{ t: 'count', claim: trueShowScore(s) }];
  return [];
}

export function trueShowScore(s: CribState): number {
  const sc = showCards(s);
  return scoreShow(sc.cards, s.starter, sc.crib).total;
}

export function isLegal(s: CribState, m: CribMove): boolean {
  const seat = toMove(s);
  if (seat < 0) return false;
  switch (m.t) {
    case 'discard':
      return s.phase === 'discard' && m.cards.length === 2 && m.cards[0] !== m.cards[1] && m.cards.every((id) => s.hands[seat].some((c) => c.id === id));
    case 'cut':
      return s.phase === 'cut' && Number.isInteger(m.at) && m.at >= 0 && m.at < s.pack.length;
    case 'play':
      return s.phase === 'play' && legalCards(s, seat).some((c) => c.id === m.card);
    case 'count':
      return s.phase === 'show' && Number.isInteger(m.claim) && m.claim >= 0 && m.claim <= 29;
  }
  return false;
}

const clone = (s: CribState): CribState => JSON.parse(JSON.stringify(s));

/** Add points; ends the game the moment someone reaches 121. Returns true if the game is over. */
function peg(s: CribState, seat: number, pts: number, ev: Omit<ScoreEvent, 'seat' | 'pts'>): boolean {
  if (pts <= 0 || s.winner >= 0) return s.winner >= 0;
  s.backPeg[seat] = s.scores[seat];
  s.scores[seat] = Math.min(TARGET, s.scores[seat] + pts);
  s.events.push({ seat, pts, ...ev });
  if (s.scores[seat] >= TARGET) {
    s.winner = seat;
    s.phase = 'gameOver';
    recordHand(s);
    return true;
  }
  return false;
}

function recordHand(s: CribState) {
  const pegged = [0, 0], hands = [0, 0];
  let crib = 0;
  for (const e of s.events) {
    if (e.phase !== 'show') pegged[e.seat] += e.pts;
    else if (e.what === 'crib' && !e.muggins) crib += e.pts;
    else hands[e.seat] += e.pts;
  }
  s.history.push({ dealer: s.dealer, pegged, hands, crib });
}

export function apply(state: CribState, m: CribMove): CribState {
  if (!isLegal(state, m)) throw new Error(`Illegal cribbage move ${JSON.stringify(m)}`);
  const s = clone(state);
  const seat = toMove(s);
  if (m.t === 'discard') {
    const thrown = m.cards.map((id) => s.hands[seat].find((c) => c.id === id)!);
    s.discards[seat] = thrown;
    s.hands[seat] = s.hands[seat].filter((c) => !m.cards.includes(c.id));
    s.kept[seat] = s.hands[seat].slice();
    if (s.discards[0] && s.discards[1]) {
      s.crib = [...s.discards[pone(s)]!, ...s.discards[s.dealer]!];
      s.phase = 'cut';
    }
    return s;
  }
  if (m.t === 'cut') {
    const at = Math.max(0, Math.min(s.pack.length - 1, m.at));
    s.starter = s.pack[at];
    s.pack.splice(at, 1);
    s.phase = 'play';
    s.turn = pone(s);
    if (s.starter.rank === 11) {
      if (peg(s, s.dealer, 2, { phase: 'cut', items: [{ kind: 'heels', pts: 2, cards: [s.starter] }] })) return s;
    }
    return s;
  }
  if (m.t === 'play') {
    const hand = s.hands[seat];
    const card = hand.splice(hand.findIndex((c) => c.id === m.card), 1)[0];
    s.seq.push(card);
    s.count += pip(card);
    s.plays.push({ seat, card });
    const items = pegItems(s.seq);
    const pts = items.reduce((a, b) => a + b.pts, 0);
    if (peg(s, seat, pts, { phase: 'play', items, count: s.count })) return s;
    advancePlay(s, seat);
    return s;
  }
  // count (the show)
  const sc = showCards(s);
  const res = scoreShow(sc.cards, s.starter, sc.crib);
  const what = sc.crib ? 'crib' : 'hand';
  // an overclaim is simply corrected to the true score; an undercount loses the difference
  const awarded = m.claim >= res.total ? res.total : m.claim;
  if (awarded > 0) {
    if (peg(s, seat, awarded, { phase: 'show', items: res.items, what })) return s;
  } else s.events.push({ seat, pts: 0, phase: 'show', items: [], what });
  const missed = res.total - awarded;
  if (missed > 0 && s.muggins) {
    if (peg(s, other(seat), missed, { phase: 'show', items: res.items, what, muggins: true })) return s;
  }
  s.showStep++;
  if (s.showStep > 2) {
    s.phase = 'handOver';
    recordHand(s);
  }
  return s;
}

/** After a card is played: decide who plays next, award go / last card, reset at 31. */
function advancePlay(s: CribState, justPlayed: number) {
  const opp = other(justPlayed);
  const done = !s.hands[0].length && !s.hands[1].length;
  if (s.count === 31) {
    s.plays[s.plays.length - 1].reset = true;
    resetCount(s);
    if (done) return toShow(s);
    s.turn = s.hands[opp].length ? opp : justPlayed;
    return;
  }
  if (canPlay(s, opp)) { s.turn = opp; return; }
  s.go[opp] = true;
  if (canPlay(s, justPlayed)) { s.turn = justPlayed; return; }
  // nobody can play: one for last card (a go)
  s.plays[s.plays.length - 1].reset = true;
  const kind = done ? 'last' : 'go';
  if (peg(s, justPlayed, 1, { phase: 'play', items: [{ kind, pts: 1, cards: [] }], count: s.count })) return;
  resetCount(s);
  if (done) return toShow(s);
  s.turn = s.hands[opp].length ? opp : justPlayed;
}

function resetCount(s: CribState) {
  s.seq = [];
  s.count = 0;
  s.go = [false, false];
}

function toShow(s: CribState) {
  s.phase = 'show';
  s.showStep = 0;
}

export function viewFor(s: CribState, seat: number): CribState {
  const v = clone(s);
  const o = other(seat);
  v.hands[o] = v.hands[o].map(hidden);
  if (s.phase !== 'show' && s.phase !== 'handOver' && s.phase !== 'gameOver') {
    v.kept[o] = v.kept[o].map(hidden);
    v.crib = v.crib.map(hidden);
  } else if (s.phase === 'show' && s.showStep < 2) {
    v.crib = v.crib.map(hidden);
  }
  if (v.discards[o]) v.discards[o] = v.discards[o]!.map(hidden);
  v.pack = v.pack.map(hidden);
  v.seed = 0;
  return v;
}

/** Skunk level of a finished game: 0 none, 1 skunk (loser under 91), 2 double skunk (under 61). */
export function skunkLevel(s: CribState): number {
  if (s.winner < 0) return 0;
  const lo = s.scores[other(s.winner)];
  return lo < DOUBLE_SKUNK ? 2 : lo < SKUNK ? 1 : 0;
}

export const cribbageEngine: MatchEngine<CribState, CribMove, CribOpts> = {
  id: 'cribbage',
  init: (opts, seed) => newGame(seed, opts),
  toMove,
  legalMoves,
  apply,
  isOver: (s) => s.phase === 'gameOver',
  result: (s) => [0, 1].map((i) => (i === s.winner ? 1 : 0)),
  viewFor,
};
