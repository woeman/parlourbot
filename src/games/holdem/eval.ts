/**
 * Fast 5-to-7 card poker hand evaluator.
 *
 * Cards are small ints 0..51: rank r = code >> 2 (0 = deuce ... 12 = ace), suit = code & 3.
 * evaluate() returns one integer; a bigger number is a better hand and equal numbers tie exactly.
 *   bits 20-23: category (0 high card ... 8 straight flush)
 *   bits 0-19:  up to five 4-bit rank nibbles, most significant first (the kickers that matter)
 * No allocation per call: suit masks and rank counts live in scratch typed arrays.
 */
import type { Card } from '@/cards/types';

export const HIGH_CARD = 0, PAIR = 1, TWO_PAIR = 2, TRIPS = 3, STRAIGHT = 4, FLUSH = 5, FULL_HOUSE = 6, QUADS = 7, STRAIGHT_FLUSH = 8;
export const CATEGORY_NAMES = ['High card', 'One pair', 'Two pair', 'Three of a kind', 'Straight', 'Flush', 'Full house', 'Four of a kind', 'Straight flush'];

/** for each 13-bit rank mask: rank index of the top card of the best straight in it, or -1 */
const STRAIGHT_HI = new Int8Array(8192);
/** for each rank mask: the top five ranks packed into nibbles */
const TOP5 = new Int32Array(8192);
const BITCOUNT = new Uint8Array(8192);
(function init() {
  for (let m = 0; m < 8192; m++) {
    let hi = -1;
    for (let top = 12; top >= 4; top--) {
      const run = 0x1f << (top - 4);
      if ((m & run) === run) { hi = top; break; }
    }
    if (hi < 0 && (m & 0x100f) === 0x100f) hi = 3; // A-2-3-4-5, the wheel: five high
    STRAIGHT_HI[m] = hi;
    let v = 0, n = 0, c = 0;
    for (let r = 12; r >= 0; r--) if (m & (1 << r)) { c++; if (n < 5) { v = (v << 4) | r; n++; } }
    while (n < 5) { v <<= 4; n++; }
    TOP5[m] = v;
    BITCOUNT[m] = c;
  }
})();

const suitMask = new Int32Array(4);
const counts = new Uint8Array(13);

/** Evaluate the best five-card hand from `n` cards (5 to 7). */
export function evaluate(cards: ArrayLike<number>, n = cards.length): number {
  suitMask[0] = suitMask[1] = suitMask[2] = suitMask[3] = 0;
  counts.fill(0);
  let all = 0;
  for (let i = 0; i < n; i++) {
    const c = cards[i];
    const r = c >> 2;
    suitMask[c & 3] |= 1 << r;
    counts[r]++;
    all |= 1 << r;
  }
  // flushes (with 7 cards, at most one suit can have five)
  for (let s = 0; s < 4; s++) {
    const m = suitMask[s];
    if (BITCOUNT[m] >= 5) {
      const sh = STRAIGHT_HI[m];
      if (sh >= 0) return (STRAIGHT_FLUSH << 20) | (sh << 16);
      return (FLUSH << 20) | TOP5[m];
    }
  }
  let quad = -1, trip1 = -1, trip2 = -1, pair1 = -1, pair2 = -1, pair3 = -1;
  for (let r = 12; r >= 0; r--) {
    const k = counts[r];
    if (k === 4) quad = r;
    else if (k === 3) { if (trip1 < 0) trip1 = r; else if (trip2 < 0) trip2 = r; }
    else if (k === 2) { if (pair1 < 0) pair1 = r; else if (pair2 < 0) pair2 = r; else if (pair3 < 0) pair3 = r; }
  }
  if (quad >= 0) {
    const kick = 31 - Math.clz32(all & ~(1 << quad));
    return (QUADS << 20) | (quad << 16) | (kick << 12);
  }
  if (trip1 >= 0 && (trip2 >= 0 || pair1 >= 0)) {
    const p = Math.max(trip2, pair1);
    return (FULL_HOUSE << 20) | (trip1 << 16) | (p << 12);
  }
  const sh = STRAIGHT_HI[all];
  if (sh >= 0) return (STRAIGHT << 20) | (sh << 16);
  if (trip1 >= 0) {
    const rest = all & ~(1 << trip1);
    return (TRIPS << 20) | (trip1 << 16) | ((TOP5[rest] >> 12) & 0xff) << 8;
  }
  if (pair2 >= 0) {
    const rest = all & ~(1 << pair1) & ~(1 << pair2);
    return (TWO_PAIR << 20) | (pair1 << 16) | (pair2 << 12) | (((TOP5[rest] >> 16) & 0xf) << 8);
  }
  if (pair1 >= 0) {
    const rest = all & ~(1 << pair1);
    return (PAIR << 20) | (pair1 << 16) | (((TOP5[rest] >> 8) & 0xfff) << 4);
  }
  return TOP5[all];
}

export const categoryOf = (v: number) => v >> 20;

// ---------- conversions ----------
/** Card (A = 1 ... K = 13) to a code 0..51 */
export function code(c: Card): number {
  const r = c.rank === 1 ? 12 : c.rank - 2;
  return (r << 2) | 'SHDC'.indexOf(c.suit);
}
export const codes = (cs: Card[]) => cs.map(code);

const RANK_WORD = ['two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten', 'jack', 'queen', 'king', 'ace'];
const RANK_PLURAL = ['twos', 'threes', 'fours', 'fives', 'sixes', 'sevens', 'eights', 'nines', 'tens', 'jacks', 'queens', 'kings', 'aces'];
export const rankWord = (r: number) => RANK_WORD[r];
export const rankPlural = (r: number) => RANK_PLURAL[r];
const nib = (v: number, i: number) => (v >> (16 - 4 * i)) & 0xf;

/** "a pair of eights", "two pair, kings and fives", "a straight, ten high" */
export function describe(v: number): string {
  const cat = categoryOf(v);
  const a = nib(v, 0), b = nib(v, 1);
  switch (cat) {
    case HIGH_CARD: return `${a === 12 ? 'ace' : rankWord(a)} high`;
    case PAIR: return `a pair of ${rankPlural(a)}`;
    case TWO_PAIR: return `two pair, ${rankPlural(a)} and ${rankPlural(b)}`;
    case TRIPS: return `three ${rankPlural(a)}`;
    case STRAIGHT: return `a straight, ${rankWord(a)} high`;
    case FLUSH: return `a flush, ${rankWord(a)} high`;
    case FULL_HOUSE: return `a full house, ${rankPlural(a)} full of ${rankPlural(b)}`;
    case QUADS: return `four ${rankPlural(a)}`;
    case STRAIGHT_FLUSH: return a === 12 ? 'a royal flush' : `a straight flush, ${rankWord(a)} high`;
  }
  return 'something';
}

/** A short name for a two-card starting hand: "a pair of eights", "ace-king suited". */
export function describeHole(cs: Card[]): string {
  const [x, y] = codes(cs).sort((p, q) => q - p);
  const rx = x >> 2, ry = y >> 2;
  if (rx === ry) return `a pair of ${rankPlural(rx)}`;
  return `${rankWord(rx)}-${rankWord(ry)} ${(x & 3) === (y & 3) ? 'suited' : 'offsuit'}`;
}
