/**
 * Four in a Row solver: bitboards, negamax with alpha-beta, transposition table, centre-first and
 * threat-based move ordering (after Pascal Pons' well-known solver design).
 *
 * The 7x6 board needs 49 bits (7 bits per column incl. a sentinel), more than JS's 32-bit bitwise ops,
 * so every bitboard is a pair: lo = columns 0-3 (28 bits), hi = columns 4-6 (21 bits).
 * Bit (c, r) is c * 7 + r in the 49-bit picture.
 */
import { COLS, ROWS, type FourState } from './engine';

const H = ROWS; // 6
const H1 = H + 1; // 7
const SIZE = COLS * ROWS; // 42
const LO_MASK = 0x0fffffff; // 28 bits
const HI_MASK = 0x1fffff; // 21 bits

// bottom row and full-board masks
let BOT_L = 0, BOT_H = 0, BOARD_L = 0, BOARD_H = 0;
for (let c = 0; c < COLS; c++) {
  const colBits = ((1 << H) - 1);
  if (c < 4) { BOT_L |= 1 << (c * H1); BOARD_L |= colBits << (c * H1); }
  else { BOT_H |= 1 << ((c - 4) * H1); BOARD_H |= colBits << ((c - 4) * H1); }
}
function colMask(c: number): [number, number] {
  const m = ((1 << H) - 1);
  return c < 4 ? [m << (c * H1), 0] : [0, m << ((c - 4) * H1)];
}
const COL_L: number[] = [], COL_H: number[] = [], TOP_L: number[] = [], TOP_H: number[] = [], BOTC_L: number[] = [], BOTC_H: number[] = [];
for (let c = 0; c < COLS; c++) {
  const [l, h] = colMask(c);
  COL_L.push(l); COL_H.push(h);
  if (c < 4) { TOP_L.push(1 << (c * H1 + H - 1)); TOP_H.push(0); BOTC_L.push(1 << (c * H1)); BOTC_H.push(0); }
  else { TOP_L.push(0); TOP_H.push(1 << ((c - 4) * H1 + H - 1)); BOTC_L.push(0); BOTC_H.push(1 << ((c - 4) * H1)); }
}

function popcount(x: number): number {
  x = x - ((x >>> 1) & 0x55555555);
  x = (x & 0x33333333) + ((x >>> 2) & 0x33333333);
  return (((x + (x >>> 4)) & 0x0f0f0f0f) * 0x01010101) >>> 24;
}

// shift helpers write into these (no allocation in the hot path)
let SL = 0, SH = 0;
function shl(l: number, h: number, s: number) {
  SL = (l << s) & LO_MASK;
  SH = ((h << s) | (l >>> (28 - s))) & HI_MASK;
}
function shr(l: number, h: number, s: number) {
  SL = ((l >>> s) | (h << (28 - s))) & LO_MASK;
  SH = h >>> s;
}

/** true if the stones (l, h) contain four in a row */
export function alignment(l: number, h: number): boolean {
  for (const s of [H1, H, H + 2, 1]) {
    shr(l, h, s);
    const ml = l & SL, mh = h & SH;
    shr(ml, mh, 2 * s);
    if ((ml & SL) | (mh & SH)) return true;
  }
  return false;
}

// winning cells output
let WL = 0, WH = 0;
/** empty cells where stones (pl, ph) would complete four, given occupancy (ml, mh) */
function winningCells(pl: number, ph: number, ml: number, mh: number) {
  // vertical
  shl(pl, ph, 1); let al = SL, ah = SH;
  shl(pl, ph, 2); al &= SL; ah &= SH;
  shl(pl, ph, 3); let rl = al & SL, rh = ah & SH;
  for (const s of [H1, H, H + 2]) {
    shl(pl, ph, s); let pL = SL, pH = SH;
    shl(pl, ph, 2 * s); pL &= SL; pH &= SH;
    shl(pl, ph, 3 * s); rl |= pL & SL; rh |= pH & SH;
    shr(pl, ph, s); rl |= pL & SL; rh |= pH & SH;
    shr(pl, ph, s); pL = SL; pH = SH;
    shr(pl, ph, 2 * s); pL &= SL; pH &= SH;
    shl(pl, ph, s); rl |= pL & SL; rh |= pH & SH;
    shr(pl, ph, 3 * s); rl |= pL & SL; rh |= pH & SH;
  }
  WL = rl & (BOARD_L ^ ml) & BOARD_L;
  WH = rh & (BOARD_H ^ mh) & BOARD_H;
}

/** Mutable position: cur = stones of the player to move. */
export class Pos {
  cl = 0; ch = 0; ml = 0; mh = 0; n = 0;
  static fromState(s: FourState): Pos {
    const p = new Pos();
    for (const c of s.moves) p.playCol(c);
    return p;
  }
  clone(): Pos {
    const p = new Pos();
    p.cl = this.cl; p.ch = this.ch; p.ml = this.ml; p.mh = this.mh; p.n = this.n;
    return p;
  }
  canPlay(c: number) { return ((this.ml & TOP_L[c]) | (this.mh & TOP_H[c])) === 0; }
  /** play a move given as a single-bit (l, h) */
  playBits(l: number, h: number) {
    this.cl ^= this.ml; this.ch ^= this.mh; // switch to the opponent's stones
    this.ml |= l; this.mh |= h;
    this.n++;
  }
  playCol(c: number) {
    // lowest empty cell in column c: (mask + bottom) & column
    const l = ((this.ml + BOTC_L[c]) & COL_L[c]);
    const h = ((this.mh + BOTC_H[c]) & COL_H[c]);
    const nl = l & ~this.ml, nh = h & ~this.mh;
    this.playBits(nl, nh);
  }
  /** cells where a stone can be dropped now */
  possible(): [number, number] {
    return [(this.ml + BOT_L) & BOARD_L, (this.mh + BOT_H) & BOARD_H];
  }
  /** does the player to move have an immediate win in column c? */
  isWinningMove(c: number): boolean {
    winningCells(this.cl, this.ch, this.ml, this.mh);
    const [pl, ph] = this.possible();
    return ((WL & pl & COL_L[c]) | (WH & ph & COL_H[c])) !== 0;
  }
  canWinNext(): boolean {
    winningCells(this.cl, this.ch, this.ml, this.mh);
    const [pl, ph] = this.possible();
    return ((WL & pl) | (WH & ph)) !== 0;
  }
  key(): number {
    // unique: current + mask fits in 49 bits; combine as an exact float
    return (this.ch + this.mh) * 0x20000000 + (this.cl + this.ml);
  }
  /** moves that do not hand the opponent an immediate win; [0,0] if none */
  nonLosing(): [number, number] {
    let [pl, ph] = this.possible();
    // opponent stones = cur ^ mask
    winningCells(this.cl ^ this.ml, this.ch ^ this.mh, this.ml, this.mh);
    const ol = WL, oh = WH;
    const fl = pl & ol, fh = ph & oh;
    if (fl | fh) {
      if (popcount(fl) + popcount(fh) > 1) return [0, 0];
      pl = fl; ph = fh;
    }
    shr(ol, oh, 1);
    return [pl & ~SL, ph & ~SH];
  }
  /** number of winning cells the player who just moved into (l,h) would have: move-ordering score */
  moveScore(l: number, h: number): number {
    winningCells(this.cl | l, this.ch | h, this.ml, this.mh);
    return popcount(WL) + popcount(WH);
  }
}

const ORDER = [3, 2, 4, 1, 5, 0, 6];
const MIN_SCORE = -(SIZE / 2) + 3;
const MAX_SCORE = (SIZE + 1) / 2 - 3;

class Abort extends Error {}

/** Exact solver. Scores: positive = side to move wins (bigger = sooner), 0 = draw. */
export class Solver {
  private tableSize: number;
  private keysLo: Uint32Array;
  private keysHi: Uint32Array;
  private vals: Int8Array;
  nodes = 0;
  budget = Infinity;
  deadline = Infinity;

  constructor(log2 = 20) {
    this.tableSize = 1 << log2;
    this.keysLo = new Uint32Array(this.tableSize);
    this.keysHi = new Uint32Array(this.tableSize);
    this.vals = new Int8Array(this.tableSize);
  }
  reset() { this.vals.fill(0); }

  private slot(k: number): number {
    const lo = k % 0x20000000, hi = Math.floor(k / 0x20000000);
    return (Math.imul(lo, 0x9e3779b1) ^ Math.imul(hi + 0x7f4a7c15, 0x85ebca6b)) >>> 0 & (this.tableSize - 1);
  }
  private get(k: number): number {
    const i = this.slot(k);
    const lo = k % 0x20000000, hi = Math.floor(k / 0x20000000);
    return this.keysLo[i] === lo && this.keysHi[i] === hi ? this.vals[i] : 0;
  }
  private put(k: number, v: number) {
    const i = this.slot(k);
    this.keysLo[i] = k % 0x20000000; this.keysHi[i] = Math.floor(k / 0x20000000); this.vals[i] = v;
  }

  /** assumes the side to move cannot win immediately */
  negamax(P: Pos, alpha: number, beta: number): number {
    if (++this.nodes > this.budget || ((this.nodes & 4095) === 0 && Date.now() > this.deadline)) throw new Abort();
    const [nl, nh] = P.nonLosing();
    if ((nl | nh) === 0) return -((SIZE - P.n) >> 1);
    if (P.n >= SIZE - 2) return 0;
    const min = -((SIZE - 2 - P.n) >> 1);
    if (alpha < min) { alpha = min; if (alpha >= beta) return alpha; }
    let max = (SIZE - 1 - P.n) >> 1;
    const k = P.key();
    const v = this.get(k);
    if (v) max = v + MIN_SCORE - 1;
    if (beta > max) { beta = max; if (alpha >= beta) return beta; }

    // order: by threats created, ties broken centre-first
    const ml: number[] = [], mh: number[] = [], sc: number[] = [];
    for (let i = 0; i < 7; i++) {
      const c = ORDER[i];
      const l = nl & COL_L[c], h = nh & COL_H[c];
      if ((l | h) === 0) continue;
      const s = P.moveScore(l, h);
      let j = sc.length;
      ml.push(0); mh.push(0); sc.push(0);
      while (j > 0 && sc[j - 1] < s) { ml[j] = ml[j - 1]; mh[j] = mh[j - 1]; sc[j] = sc[j - 1]; j--; }
      ml[j] = l; mh[j] = h; sc[j] = s;
    }
    for (let i = 0; i < sc.length; i++) {
      const P2 = P.clone();
      P2.playBits(ml[i], mh[i]);
      const score = -this.negamax(P2, -beta, -alpha);
      if (score >= beta) return score;
      if (score > alpha) alpha = score;
    }
    this.put(k, alpha - MIN_SCORE + 1);
    return alpha;
  }

  /** Exact score of P for the side to move. Throws Abort if over budget. */
  solve(P: Pos, weak = false): number {
    if (P.canWinNext()) return (SIZE + 1 - P.n) >> 1;
    let min = -((SIZE - P.n) >> 1);
    let max = (SIZE + 1 - P.n) >> 1;
    if (weak) { min = -1; max = 1; }
    while (min < max) {
      let med = min + Math.trunc((max - min) / 2);
      if (med <= 0 && Math.trunc(min / 2) < med) med = Math.trunc(min / 2);
      else if (med >= 0 && Math.trunc(max / 2) > med) med = Math.trunc(max / 2);
      const r = this.negamax(P, med, med + 1);
      if (r <= med) max = r; else min = r;
    }
    return min;
  }

  /** Exact score for each column (null = column full), from the mover's perspective. Throws Abort. */
  analyse(P: Pos, weak = false): (number | null)[] {
    const out: (number | null)[] = [];
    for (let c = 0; c < COLS; c++) {
      if (!P.canPlay(c)) { out.push(null); continue; }
      if (P.isWinningMove(c)) { out.push((SIZE + 1 - P.n) >> 1); continue; }
      const P2 = P.clone(); P2.playCol(c);
      out.push(-this.solve(P2, weak));
    }
    return out;
  }
}

export { Abort, MIN_SCORE, MAX_SCORE, ORDER };

// ---------------- heuristic search (for the opening, before exact solving is affordable) ----------------

/** Static evaluation for the side to move: threats, with odd/even row parity, plus centre stones. */
export function evaluate(P: Pos): number {
  const ol = P.cl ^ P.ml, oh = P.ch ^ P.mh;
  winningCells(P.cl, P.ch, P.ml, P.mh);
  const myL = WL, myH = WH;
  winningCells(ol, oh, P.ml, P.mh);
  const opL = WL, opH = WH;
  // the first player (n even when they are to move) likes threats on odd rows (1,3,5 counting from 1 = r 0,2,4)
  const firstToMove = (P.n & 1) === 0;
  let s = 0;
  for (let c = 0; c < COLS; c++) {
    for (let r = 0; r < H; r++) {
      const bitL = c < 4 ? 1 << (c * H1 + r) : 0, bitH = c < 4 ? 0 : 1 << ((c - 4) * H1 + r);
      const oddRow = (r & 1) === 0;
      if ((myL & bitL) | (myH & bitH)) s += 8 + ((firstToMove ? oddRow : !oddRow) ? 6 : 0);
      if ((opL & bitL) | (opH & bitH)) s -= 8 + ((firstToMove ? !oddRow : oddRow) ? 6 : 0);
      // centre stones
      const w = c === 3 ? 3 : c === 2 || c === 4 ? 2 : c === 1 || c === 5 ? 1 : 0;
      if ((P.cl & bitL) | (P.ch & bitH)) s += w;
      else if ((ol & bitL) | (oh & bitH)) s -= w;
    }
  }
  return s;
}

const WIN = 10000;

/** Depth-limited alpha-beta with heuristic leaves. Win scores are WIN + moves left (sooner = bigger). */
export function heuristicSearch(P: Pos, depth: number, alpha: number, beta: number, deadline: number, counter: { n: number }): number {
  if ((++counter.n & 1023) === 0 && Date.now() > deadline) throw new Abort();
  if (P.canWinNext()) return WIN + (SIZE - P.n);
  const [nl, nh] = P.nonLosing();
  if ((nl | nh) === 0) return -(WIN + (SIZE - P.n - 1));
  if (P.n >= SIZE - 2) return 0;
  if (depth <= 0) return evaluate(P);
  const ml: number[] = [], mh: number[] = [], sc: number[] = [];
  for (let i = 0; i < 7; i++) {
    const c = ORDER[i];
    const l = nl & COL_L[c], h = nh & COL_H[c];
    if ((l | h) === 0) continue;
    const s = P.moveScore(l, h);
    let j = sc.length;
    ml.push(0); mh.push(0); sc.push(0);
    while (j > 0 && sc[j - 1] < s) { ml[j] = ml[j - 1]; mh[j] = mh[j - 1]; sc[j] = sc[j - 1]; j--; }
    ml[j] = l; mh[j] = h; sc[j] = s;
  }
  for (let i = 0; i < sc.length; i++) {
    const P2 = P.clone();
    P2.playBits(ml[i], mh[i]);
    const score = -heuristicSearch(P2, depth - 1, -beta, -alpha, deadline, counter);
    if (score >= beta) return score;
    if (score > alpha) alpha = score;
  }
  return alpha;
}

/** Heuristic score per column at a fixed depth (null = full). */
export function heuristicScores(P: Pos, depth: number, deadline = Infinity): (number | null)[] {
  const counter = { n: 0 };
  const out: (number | null)[] = [];
  for (let c = 0; c < COLS; c++) {
    if (!P.canPlay(c)) { out.push(null); continue; }
    if (P.isWinningMove(c)) { out.push(WIN + SIZE - P.n); continue; }
    const P2 = P.clone(); P2.playCol(c);
    out.push(-heuristicSearch(P2, depth - 1, -Infinity, Infinity, deadline, counter));
  }
  return out;
}
export { WIN };
