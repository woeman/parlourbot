/**
 * Hand strength helpers: preflop ranking (Chen formula -> percentile) and Monte Carlo equity against ranges.
 * Only uses the cards a seat can see: its own hole cards and the board.
 */
import { evaluate } from './eval';

/** Chen formula score for two card codes (0..51). Higher is better; about -1 to 20. */
export function chen(a: number, b: number): number {
  let r1 = a >> 2, r2 = b >> 2;
  if (r2 > r1) [r1, r2] = [r2, r1];
  const pts = (r: number) => (r === 12 ? 10 : r === 11 ? 8 : r === 10 ? 7 : r === 9 ? 6 : (r + 2) / 2);
  let score = pts(r1);
  if (r1 === r2) return Math.max(5, score * 2);
  if ((a & 3) === (b & 3)) score += 2;
  const gap = r1 - r2 - 1;
  score -= gap === 0 ? 0 : gap === 1 ? 1 : gap === 2 ? 2 : gap === 3 ? 4 : 5;
  if (gap <= 1 && r1 < 10) score += 1; // both below a queen and connected-ish: straight potential
  return Math.ceil(score);
}

/** percentile[c1*52+c2]: fraction of starting hands this hand beats or ties by Chen score (0..1, 1 = best) */
const PERCENTILE = new Float32Array(52 * 52);
(function init() {
  const scores: number[] = [];
  for (let a = 0; a < 52; a++) for (let b = a + 1; b < 52; b++) scores.push(chen(a, b));
  const sorted = scores.slice().sort((x, y) => x - y);
  const rankOf = (sc: number) => {
    // fraction of hands with a score <= sc
    let lo = 0, hi = sorted.length;
    while (lo < hi) { const mid = (lo + hi) >> 1; if (sorted[mid] <= sc) lo = mid + 1; else hi = mid; }
    return lo / sorted.length;
  };
  for (let a = 0; a < 52; a++) for (let b = 0; b < 52; b++) if (a !== b) PERCENTILE[a * 52 + b] = rankOf(chen(a, b));
})();
/** 1 = the very best starting hands (aces), near 0 = seven-deuce offsuit */
export const preflopPercentile = (a: number, b: number) => PERCENTILE[a * 52 + b];

export interface EquityOpts {
  /** per opponent: the weakest preflop percentile they would still hold (0 = any two cards) */
  ranges: number[];
  iters: number;
  rng: () => number;
}

const deckBuf = new Int32Array(52);
const hand7 = new Int32Array(7);

/**
 * Chance to win (ties shared) against the given number of opponents, each holding a hand from their range,
 * with the rest of the board dealt at random.
 */
export function equity(hole: number[], board: number[], opts: EquityOpts): number {
  const { ranges, iters, rng } = opts;
  const used = new Uint8Array(52);
  for (const c of hole) used[c] = 1;
  for (const c of board) used[c] = 1;
  let n = 0;
  for (let c = 0; c < 52; c++) if (!used[c]) deckBuf[n++] = c;
  const need = 5 - board.length;
  const opp = ranges.length;
  const oppCards = new Int32Array(opp * 2);
  const brd = new Int32Array(5);
  for (let i = 0; i < board.length; i++) brd[i] = board[i];
  let score = 0;
  for (let it = 0; it < iters; it++) {
    // partial Fisher-Yates: take cards from the front of a shuffled copy
    let top = 0;
    const take = () => {
      const j = top + Math.floor(rng() * (n - top));
      const t = deckBuf[top]; deckBuf[top] = deckBuf[j]; deckBuf[j] = t;
      return deckBuf[top++];
    };
    for (let o = 0; o < opp; o++) {
      const floor = ranges[o];
      let a = take(), b = take();
      // re-draw a few times to respect the range (rejection sampling); gives up gracefully on tiny ranges
      for (let tries = 0; floor > 0 && tries < 12 && PERCENTILE[a * 52 + b] < floor; tries++) {
        top -= 2;
        a = take(); b = take();
      }
      oppCards[o * 2] = a; oppCards[o * 2 + 1] = b;
    }
    for (let k = 0; k < need; k++) brd[board.length + k] = take();
    hand7[0] = hole[0]; hand7[1] = hole[1];
    for (let k = 0; k < 5; k++) hand7[2 + k] = brd[k];
    const mine = evaluate(hand7, 7);
    let best = 0, ties = 0, lost = false;
    for (let o = 0; o < opp && !lost; o++) {
      hand7[0] = oppCards[o * 2]; hand7[1] = oppCards[o * 2 + 1];
      const v = evaluate(hand7, 7);
      if (v > mine) lost = true;
      else if (v === mine) ties++;
      if (v > best) best = v;
    }
    if (!lost) score += 1 / (1 + ties);
  }
  return score / iters;
}
