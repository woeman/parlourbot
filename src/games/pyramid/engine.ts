/**
 * Pyramid patience: pure rules, no DOM.
 *
 * 28 cards in a pyramid of 7 rows (row r has r + 1 cards; each card is covered by the two below it).
 * The other 24 cards are the talon. Turning the stock moves its top card to the "draw" spot; the card that
 * was there goes on the waste. The draw card and the top waste card are both free to play.
 * Pairs that total 13 are removed (A=1, J=11, Q=12); a King (13) is removed alone.
 * Three passes through the stock (two redeals). Won when the pyramid is cleared.
 *
 * The talon is stored in its original order with a "gone" flag per card and a pointer `p` to the next card
 * to turn. Because a redeal turns the waste back over, the order never changes, which keeps states tiny.
 */
import { makeDeck, shuffled } from '@/cards/deck';
import { mulberry32 } from '@/core/rng';
import type { Card } from '@/cards/types';

export const ROWS = 7;
export const PYR = 28;
export const PASSES = 3;

export interface PState {
  seed: number;
  pyr: (Card | null)[];
  talon: Card[];
  /** talon card removed in a pair */
  tgone: boolean[];
  /** index of the next talon card to turn (cards below p have been turned this pass) */
  p: number;
  /** 1, 2 or 3 */
  pass: number;
  score: number;
  moves: number;
  /** removed cards, in the order they went (drawn as the discard pile) */
  out: Card[];
}

/** p = pyramid position, d = the draw card, w = top of the waste */
export type Pos = { k: 'p'; i: number } | { k: 'd' } | { k: 'w' };
export type Move = { t: 'pair'; a: Pos; b?: Pos } | { t: 'draw' } | { t: 'recycle' };

export const SCORE = { pyramidCard: 5, talonCard: 2, clearBonus: 100, spareRedeal: 50 };

export const rowOf = (i: number) => {
  let r = 0;
  while (((r + 1) * (r + 2)) / 2 <= i) r++;
  return r;
};
export const posIndex = (r: number, j: number) => (r * (r + 1)) / 2 + j;
/** the two positions covering i (none for the bottom row) */
export function coverers(i: number): number[] {
  const r = rowOf(i);
  if (r === ROWS - 1) return [];
  const j = i - (r * (r + 1)) / 2;
  return [posIndex(r + 1, j), posIndex(r + 1, j + 1)];
}

export function dealGame(seed: number): PState {
  const deck = shuffled(makeDeck(), mulberry32(seed));
  return fromDeck(deck, seed);
}
export function fromDeck(deck: Card[], seed = 0): PState {
  return {
    seed,
    pyr: deck.slice(0, PYR),
    talon: deck.slice(PYR),
    tgone: deck.slice(PYR).map(() => false),
    p: 0,
    pass: 1,
    score: 0,
    moves: 0,
    out: [],
  };
}

export function isExposed(s: PState, i: number): boolean {
  return !!s.pyr[i] && coverers(i).every((c) => !s.pyr[c]);
}
/** index of the draw card in the talon, or -1 */
export function drawIndex(s: PState): number {
  return s.p > 0 && !s.tgone[s.p - 1] ? s.p - 1 : -1;
}
/** index of the top waste card in the talon, or -1 */
export function wasteIndex(s: PState): number {
  let i = (drawIndex(s) >= 0 ? s.p - 1 : s.p) - 1;
  while (i >= 0 && s.tgone[i]) i--;
  return i;
}
export const stockCount = (s: PState) => s.talon.length - s.p;
/** waste cards, bottom first (excluding the draw card) */
export function wasteCards(s: PState): Card[] {
  const end = drawIndex(s) >= 0 ? s.p - 1 : s.p;
  const out: Card[] = [];
  for (let i = 0; i < end; i++) if (!s.tgone[i]) out.push(s.talon[i]);
  return out;
}

export function cardAt(s: PState, p: Pos): Card | null {
  if (p.k === 'p') return isExposed(s, p.i) ? s.pyr[p.i] : null;
  const i = p.k === 'd' ? drawIndex(s) : wasteIndex(s);
  return i >= 0 ? s.talon[i] : null;
}

export const samePos = (a: Pos, b: Pos) => a.k === b.k && (a.k !== 'p' || a.i === (b as { i: number }).i);

export function isLegal(s: PState, m: Move): boolean {
  if (isWon(s)) return false;
  if (m.t === 'draw') return s.p < s.talon.length;
  if (m.t === 'recycle') return s.p >= s.talon.length && s.pass < PASSES && s.talon.some((_, i) => !s.tgone[i]);
  const a = cardAt(s, m.a);
  if (!a) return false;
  if (!m.b) return a.rank === 13;
  if (samePos(m.a, m.b)) return false;
  const b = cardAt(s, m.b);
  return !!b && a.rank + b.rank === 13;
}

export function apply(s: PState, m: Move): PState {
  if (!isLegal(s, m)) throw new Error(`illegal move ${JSON.stringify(m)}`);
  const n: PState = { ...s, pyr: s.pyr.slice(), tgone: s.tgone.slice(), moves: s.moves + 1, out: s.out.slice() };
  if (m.t === 'draw') { n.p++; return n; }
  if (m.t === 'recycle') { n.p = 0; n.pass++; return n; }
  // a pair (or a lone King): resolve talon indices before removing anything
  const take = [m.a, ...(m.b ? [m.b] : [])].map((p) => (p.k === 'p' ? { p: true, i: p.i } : { p: false, i: p.k === 'd' ? drawIndex(s) : wasteIndex(s) }));
  for (const t of take) {
    if (t.p) { n.out.push(s.pyr[t.i]!); n.pyr[t.i] = null; n.score += SCORE.pyramidCard; }
    else { n.out.push(s.talon[t.i]); n.tgone[t.i] = true; n.score += SCORE.talonCard; }
  }
  if (isWon(n)) n.score += SCORE.clearBonus + SCORE.spareRedeal * (PASSES - n.pass);
  return n;
}

export const isWon = (s: PState) => s.pyr.every((c) => !c);
export const pyramidLeft = (s: PState) => s.pyr.filter(Boolean).length;

/** every available card position right now */
export function available(s: PState): Pos[] {
  const out: Pos[] = [];
  for (let i = 0; i < PYR; i++) if (isExposed(s, i)) out.push({ k: 'p', i });
  if (drawIndex(s) >= 0) out.push({ k: 'd' });
  if (wasteIndex(s) >= 0) out.push({ k: 'w' });
  return out;
}

/** removal moves only (kings and pairs) */
export function removals(s: PState): Move[] {
  const av = available(s);
  const out: Move[] = [];
  for (let x = 0; x < av.length; x++) {
    const a = cardAt(s, av[x])!;
    if (a.rank === 13) { out.push({ t: 'pair', a: av[x] }); continue; }
    for (let y = x + 1; y < av.length; y++) {
      const b = cardAt(s, av[y])!;
      if (a.rank + b.rank === 13) out.push({ t: 'pair', a: av[x], b: av[y] });
    }
  }
  return out;
}

export function legalMoves(s: PState): Move[] {
  const out = removals(s);
  if (isLegal(s, { t: 'draw' })) out.push({ t: 'draw' });
  if (isLegal(s, { t: 'recycle' })) out.push({ t: 'recycle' });
  return out;
}

/** no move at all: the game is lost */
export const isStuck = (s: PState) => !isWon(s) && legalMoves(s).length === 0;
