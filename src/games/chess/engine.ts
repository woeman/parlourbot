/**
 * Chess rules engine (pure TypeScript, no DOM).
 *
 * Three layers, pick the one you need:
 *
 * 1. `Position`  — fast mutable board with make/unmake on integer moves. Used by the bot and perft.
 *    Squares are 0..63 with a1 = 0, b1 = 1, ..., h8 = 63. Pieces are signed ints: +1..+6 white P N B R Q K,
 *    -1..-6 black. Moves are packed ints (see `mFrom`, `mTo`, `mPromo`, `mFlag`).
 *
 * 2. `Chess`     — friendly mutable game object (like chess.js): `new Chess(fen?)`, `.moves()`, `.move('Nf3')`,
 *    `.undo()`, `.fen()`, `.isCheckmate()`, `.drawReason()`, `.pgn()`. Moves come back as `MoveInfo`
 *    objects with algebraic squares ('e4'), SAN and UCI. Lessons and puzzles should use this.
 *
 * 3. `ChessGame` — plain-JSON game record + `chessMatch` (MatchEngine) for seats, saving and future online play.
 *
 * Rules follow the FIDE Laws of Chess (see RULES.md). Threefold repetition and the fifty-move rule are applied
 * automatically (as most apps do) rather than by claim.
 *
 * Related modules for lessons / puzzles / academy:
 *   bot.ts      bestMove(fen, { depth } | { timeMs }), solveMate(fen, n, { exact }) exact mate-in-N verifier,
 *               chooseMove(game, levelId, rng) for practice opponents, evaluate(pos), LEVELS
 *   botClient.ts  the same through the Web Worker (botMove / botAnalyse / botAcceptsDraw): use these in the UI
 *   explain.ts  ideaOf(fen, uci) "It attacks the undefended knight on c6.", describeMove, threatsAgainst, explainPlayed
 *   Board.tsx   controlled <Board fen ... /> with arrows, marks, fog, move restriction (see its header)
 *   pieces.tsx  <PieceIcon type color size /> for piece pictures in text
 */
import type { MatchEngine } from '@/core/match';

// ---------------------------------------------------------------- types

export type Color = 'w' | 'b';
export type PieceType = 'p' | 'n' | 'b' | 'r' | 'q' | 'k';
/** algebraic square name, e.g. 'e4' */
export type Sq = string;
export interface Piece { type: PieceType; color: Color }

export type DrawReason = 'stalemate' | 'fifty' | 'threefold' | 'insufficient';
export type Termination = 'checkmate' | DrawReason | 'resign' | 'timeout' | 'agreement';
export type ResultStr = '1-0' | '0-1' | '1/2-1/2';

/** A legal move, described for humans and UIs. */
export interface MoveInfo {
  from: Sq;
  to: Sq;
  color: Color;
  piece: PieceType;
  captured?: PieceType;
  promotion?: PieceType;
  /** 'K' king-side (O-O) or 'Q' queen-side (O-O-O) */
  castle?: 'K' | 'Q';
  enPassant?: boolean;
  doublePush?: boolean;
  /** Standard Algebraic Notation with check suffix, e.g. 'Nxe5+', 'O-O', 'e8=Q#' */
  san: string;
  /** UCI long algebraic, e.g. 'e2e4', 'e7e8q', 'e1g1' (castling as king move) */
  uci: string;
  /** move gives check / mate */
  check: boolean;
  mate: boolean;
}

/** What a UI may send: from/to squares and an optional promotion piece (defaults to queen). */
export interface MoveInput { from: Sq; to: Sq; promotion?: PieceType }

export const START_FEN = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';

// ---------------------------------------------------------------- squares

export const P = 1, N = 2, B = 3, R = 4, Q = 5, K = 6;
const TYPE_CH = ' pnbrqk';
const FILES = 'abcdefgh';

export const fileOf = (s: number) => s & 7;
export const rankOf = (s: number) => s >> 3;
export function sqName(s: number): Sq { return FILES[s & 7] + ((s >> 3) + 1); }
export function sqIndex(name: Sq): number {
  if (typeof name !== 'string' || name.length !== 2) return -1;
  const f = FILES.indexOf(name[0]);
  const r = name.charCodeAt(1) - 49;
  return f < 0 || r < 0 || r > 7 ? -1 : r * 8 + f;
}
/** true if the square is a light square (h1 is light) */
export function isLightSquare(s: Sq | number): boolean {
  const i = typeof s === 'number' ? s : sqIndex(s);
  return ((i >> 3) + (i & 7)) % 2 === 1;
}
export function pieceTypeOf(code: number): PieceType { return TYPE_CH[Math.abs(code)] as PieceType; }
export function codeOf(type: PieceType, color: Color): number {
  const t = TYPE_CH.indexOf(type);
  return color === 'w' ? t : -t;
}

// ---------------------------------------------------------------- move packing

export const F_NONE = 0, F_DOUBLE = 1, F_EP = 2, F_CASTLE = 3;
export const mFrom = (m: number) => m & 63;
export const mTo = (m: number) => (m >> 6) & 63;
export const mPromo = (m: number) => (m >> 12) & 7;
export const mFlag = (m: number) => (m >> 15) & 3;
export const mk = (from: number, to: number, promo = 0, flag = 0) => from | (to << 6) | (promo << 12) | (flag << 15);

// ---------------------------------------------------------------- tables

const KNIGHT: number[][] = [];
const KING: number[][] = [];
/** RAYS[d][s]: squares from s outward in direction d. d 0-3 orthogonal (N,S,E,W), 4-7 diagonal (NE,NW,SE,SW). */
const RAYS: number[][][] = [];
{
  const dirs = [[0, 1], [0, -1], [1, 0], [-1, 0], [1, 1], [-1, 1], [1, -1], [-1, -1]];
  for (let d = 0; d < 8; d++) RAYS.push([]);
  for (let s = 0; s < 64; s++) {
    const f = s & 7, r = s >> 3;
    KNIGHT[s] = [];
    for (const [df, dr] of [[1, 2], [2, 1], [2, -1], [1, -2], [-1, -2], [-2, -1], [-2, 1], [-1, 2]]) {
      const nf = f + df, nr = r + dr;
      if (nf >= 0 && nf < 8 && nr >= 0 && nr < 8) KNIGHT[s].push(nr * 8 + nf);
    }
    KING[s] = [];
    for (const [df, dr] of dirs) {
      const nf = f + df, nr = r + dr;
      if (nf >= 0 && nf < 8 && nr >= 0 && nr < 8) KING[s].push(nr * 8 + nf);
    }
    for (let d = 0; d < 8; d++) {
      const ray: number[] = [];
      let nf = f + dirs[d][0], nr = r + dirs[d][1];
      while (nf >= 0 && nf < 8 && nr >= 0 && nr < 8) {
        ray.push(nr * 8 + nf);
        nf += dirs[d][0];
        nr += dirs[d][1];
      }
      RAYS[d][s] = ray;
    }
  }
}
export { KNIGHT as KNIGHT_TARGETS, KING as KING_TARGETS, RAYS };

/** castling rights mask by square: moving from/to these squares clears rights */
const CASTLE_MASK = new Array(64).fill(15);
CASTLE_MASK[0] = 15 & ~2; CASTLE_MASK[7] = 15 & ~1; CASTLE_MASK[4] = 15 & ~3;
CASTLE_MASK[56] = 15 & ~8; CASTLE_MASK[63] = 15 & ~4; CASTLE_MASK[60] = 15 & ~12;

// Zobrist keys (two 32-bit halves), fixed seed so hashes are stable across runs.
function rng32(seed: number) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return (t ^ (t >>> 14)) >>> 0;
  };
}
const ZR = rng32(0xc4e55);
const Z_LO = new Int32Array(13 * 64), Z_HI = new Int32Array(13 * 64);
for (let i = 0; i < 13 * 64; i++) { Z_LO[i] = ZR(); Z_HI[i] = ZR(); }
const Z_CASTLE_LO = Int32Array.from({ length: 16 }, () => ZR()), Z_CASTLE_HI = Int32Array.from({ length: 16 }, () => ZR());
const Z_EP_LO = Int32Array.from({ length: 8 }, () => ZR()), Z_EP_HI = Int32Array.from({ length: 8 }, () => ZR());
const Z_SIDE_LO = ZR() | 0, Z_SIDE_HI = ZR() | 0;
const zi = (p: number, s: number) => (p + 6) * 64 + s;

// ---------------------------------------------------------------- Position

interface Undo { m: number; cap: number; castle: number; ep: number; half: number; lo: number; hi: number }

/**
 * Mutable position with make/unmake. Fast enough for perft and the bot; lessons normally use `Chess`.
 */
export class Position {
  sq = new Int8Array(64);
  /** 1 = white to move, -1 = black */
  side: 1 | -1 = 1;
  /** castling rights bitmask: 1 = K, 2 = Q, 4 = k, 8 = q */
  castle = 0;
  /** en-passant target square or -1 */
  ep = -1;
  half = 0;
  full = 1;
  /** king squares: [white, black] */
  kings = [4, 60];
  lo = 0;
  hi = 0;
  private stack: Undo[] = [];

  static fromFen(fen: string): Position {
    const p = new Position();
    p.setFen(fen);
    return p;
  }

  clone(): Position {
    const p = new Position();
    p.sq.set(this.sq);
    p.side = this.side; p.castle = this.castle; p.ep = this.ep; p.half = this.half; p.full = this.full;
    p.kings = this.kings.slice(); p.lo = this.lo; p.hi = this.hi;
    return p;
  }

  setFen(fen: string) {
    const parts = fen.trim().split(/\s+/);
    if (parts.length < 4) throw new Error('FEN needs at least 4 fields');
    const rows = parts[0].split('/');
    if (rows.length !== 8) throw new Error('FEN board needs 8 ranks');
    this.sq.fill(0);
    let wk = 0, bk = 0;
    for (let i = 0; i < 8; i++) {
      const r = 7 - i;
      let f = 0;
      for (const ch of rows[i]) {
        if (ch >= '1' && ch <= '8') { f += +ch; continue; }
        const t = TYPE_CH.indexOf(ch.toLowerCase());
        if (t < 1 || f > 7) throw new Error(`Bad FEN piece '${ch}'`);
        const code = ch === ch.toUpperCase() ? t : -t;
        this.sq[r * 8 + f] = code;
        if (code === K) { wk++; this.kings[0] = r * 8 + f; }
        if (code === -K) { bk++; this.kings[1] = r * 8 + f; }
        f++;
      }
      if (f !== 8) throw new Error(`FEN rank ${r + 1} does not have 8 squares`);
    }
    if (wk !== 1 || bk !== 1) throw new Error('Each side needs exactly one king');
    for (let f = 0; f < 8; f++) {
      if (Math.abs(this.sq[f]) === P || Math.abs(this.sq[56 + f]) === P) throw new Error('Pawns cannot stand on the first or last rank');
    }
    if (parts[1] !== 'w' && parts[1] !== 'b') throw new Error('FEN side to move must be w or b');
    this.side = parts[1] === 'w' ? 1 : -1;
    this.castle = 0;
    if (parts[2] !== '-') {
      for (const c of parts[2]) {
        const bit = 'KQkq'.indexOf(c);
        if (bit < 0) throw new Error('Bad FEN castling field');
        this.castle |= 1 << bit;
      }
    }
    // drop castling rights that the board contradicts
    if (this.sq[4] !== K) this.castle &= ~3;
    if (this.sq[7] !== R) this.castle &= ~1;
    if (this.sq[0] !== R) this.castle &= ~2;
    if (this.sq[60] !== -K) this.castle &= ~12;
    if (this.sq[63] !== -R) this.castle &= ~4;
    if (this.sq[56] !== -R) this.castle &= ~8;
    this.ep = parts[3] === '-' ? -1 : sqIndex(parts[3]);
    if (parts[3] !== '-' && this.ep < 0) throw new Error('Bad FEN en-passant square');
    if (this.ep >= 0 && rankOf(this.ep) !== (this.side === 1 ? 5 : 2)) this.ep = -1;
    this.half = parts[4] != null ? Math.max(0, parseInt(parts[4], 10) || 0) : 0;
    this.full = parts[5] != null ? Math.max(1, parseInt(parts[5], 10) || 1) : 1;
    this.stack = [];
    this.rehash();
    // the side NOT to move must not be in check
    if (this.attacked(this.kings[this.side === 1 ? 1 : 0], this.side)) throw new Error('The side not to move is in check');
  }

  rehash() {
    let lo = 0, hi = 0;
    for (let s = 0; s < 64; s++) if (this.sq[s]) { lo ^= Z_LO[zi(this.sq[s], s)]; hi ^= Z_HI[zi(this.sq[s], s)]; }
    lo ^= Z_CASTLE_LO[this.castle]; hi ^= Z_CASTLE_HI[this.castle];
    if (this.ep >= 0) { lo ^= Z_EP_LO[this.ep & 7]; hi ^= Z_EP_HI[this.ep & 7]; }
    if (this.side === -1) { lo ^= Z_SIDE_LO; hi ^= Z_SIDE_HI; }
    this.lo = lo; this.hi = hi;
  }

  fen(): string {
    let s = '';
    for (let r = 7; r >= 0; r--) {
      let empty = 0;
      for (let f = 0; f < 8; f++) {
        const p = this.sq[r * 8 + f];
        if (!p) { empty++; continue; }
        if (empty) { s += empty; empty = 0; }
        const ch = TYPE_CH[Math.abs(p)];
        s += p > 0 ? ch.toUpperCase() : ch;
      }
      if (empty) s += empty;
      if (r) s += '/';
    }
    let c = '';
    if (this.castle & 1) c += 'K';
    if (this.castle & 2) c += 'Q';
    if (this.castle & 4) c += 'k';
    if (this.castle & 8) c += 'q';
    return `${s} ${this.side === 1 ? 'w' : 'b'} ${c || '-'} ${this.ep >= 0 ? sqName(this.ep) : '-'} ${this.half} ${this.full}`;
  }

  /**
   * Repetition key: placement, side, castling, and en passant only when an en-passant capture is
   * actually legal (FIDE 9.2.3: positions are the same when the same moves are possible).
   */
  repKey(): string {
    const f = this.fen().split(' ');
    let ep = '-';
    if (this.ep >= 0 && this.legalMoves().some((m) => mFlag(m) === F_EP)) ep = f[3];
    return `${f[0]} ${f[1]} ${f[2]} ${ep}`;
  }

  /** is square s attacked by side `by` (1 white, -1 black)? */
  attacked(s: number, by: number): boolean {
    const sq = this.sq;
    const f = s & 7;
    if (by === 1) {
      if (f > 0 && s >= 9 && sq[s - 9] === P) return true;
      if (f < 7 && s >= 7 && sq[s - 7] === P) return true;
    } else {
      if (f > 0 && s + 7 < 64 && sq[s + 7] === -P) return true;
      if (f < 7 && s + 9 < 64 && sq[s + 9] === -P) return true;
    }
    const kn = N * by, kg = K * by, rk = R * by, bs = B * by, qn = Q * by;
    for (const t of KNIGHT[s]) if (sq[t] === kn) return true;
    for (const t of KING[s]) if (sq[t] === kg) return true;
    for (let d = 0; d < 4; d++) {
      for (const t of RAYS[d][s]) {
        const p = sq[t];
        if (!p) continue;
        if (p === rk || p === qn) return true;
        break;
      }
    }
    for (let d = 4; d < 8; d++) {
      for (const t of RAYS[d][s]) {
        const p = sq[t];
        if (!p) continue;
        if (p === bs || p === qn) return true;
        break;
      }
    }
    return false;
  }

  /** squares of pieces of side `by` attacking s (pins ignored: these are attacks, not legal captures) */
  attackers(s: number, by: number): number[] {
    const out: number[] = [];
    const sq = this.sq;
    const f = s & 7;
    if (by === 1) {
      if (f > 0 && s >= 9 && sq[s - 9] === P) out.push(s - 9);
      if (f < 7 && s >= 7 && sq[s - 7] === P) out.push(s - 7);
    } else {
      if (f > 0 && s + 7 < 64 && sq[s + 7] === -P) out.push(s + 7);
      if (f < 7 && s + 9 < 64 && sq[s + 9] === -P) out.push(s + 9);
    }
    for (const t of KNIGHT[s]) if (sq[t] === N * by) out.push(t);
    for (const t of KING[s]) if (sq[t] === K * by) out.push(t);
    for (let d = 0; d < 8; d++) {
      for (const t of RAYS[d][s]) {
        const p = sq[t];
        if (!p) continue;
        const a = Math.abs(p);
        if (p * by > 0 && (a === Q || (d < 4 ? a === R : a === B))) out.push(t);
        break;
      }
    }
    return out;
  }

  inCheck(): boolean {
    return this.attacked(this.kings[this.side === 1 ? 0 : 1], -this.side);
  }

  /** pseudo-legal moves appended to `out` (captures only when capturesOnly) */
  genPseudo(out: number[], capturesOnly = false): number[] {
    const sq = this.sq, us = this.side;
    for (let s = 0; s < 64; s++) {
      const p = sq[s] * us;
      if (p <= 0) continue;
      if (p === P) {
        const fwd = us === 1 ? 8 : -8;
        const r = s >> 3, f = s & 7;
        const promoRank = us === 1 ? 6 : 1;
        const startRank = us === 1 ? 1 : 6;
        const t = s + fwd;
        if (!sq[t]) {
          if (r === promoRank) { for (const pr of [Q, R, B, N]) out.push(mk(s, t, pr)); }
          else if (!capturesOnly) {
            out.push(mk(s, t));
            if (r === startRank && !sq[t + fwd]) out.push(mk(s, t + fwd, 0, F_DOUBLE));
          }
        }
        for (const df of [-1, 1]) {
          if (f + df < 0 || f + df > 7) continue;
          const c = t + df;
          if (sq[c] * us < 0) {
            if (r === promoRank) { for (const pr of [Q, R, B, N]) out.push(mk(s, c, pr)); }
            else out.push(mk(s, c));
          } else if (c === this.ep) out.push(mk(s, c, 0, F_EP));
        }
      } else if (p === N || p === K) {
        for (const t of p === N ? KNIGHT[s] : KING[s]) {
          const q = sq[t] * us;
          if (q > 0) continue;
          if (capturesOnly && q === 0) continue;
          out.push(mk(s, t));
        }
        if (p === K && !capturesOnly) this.genCastles(out);
      } else {
        const d0 = p === B ? 4 : 0, d1 = p === R ? 4 : 8;
        for (let d = d0; d < d1; d++) {
          for (const t of RAYS[d][s]) {
            const q = sq[t] * us;
            if (q > 0) break;
            if (q < 0) { out.push(mk(s, t)); break; }
            if (!capturesOnly) out.push(mk(s, t));
          }
        }
      }
    }
    return out;
  }

  private genCastles(out: number[]) {
    const sq = this.sq;
    if (this.side === 1) {
      if (this.castle & 1 && !sq[5] && !sq[6] && !this.attacked(4, -1) && !this.attacked(5, -1) && !this.attacked(6, -1)) out.push(mk(4, 6, 0, F_CASTLE));
      if (this.castle & 2 && !sq[3] && !sq[2] && !sq[1] && !this.attacked(4, -1) && !this.attacked(3, -1) && !this.attacked(2, -1)) out.push(mk(4, 2, 0, F_CASTLE));
    } else {
      if (this.castle & 4 && !sq[61] && !sq[62] && !this.attacked(60, 1) && !this.attacked(61, 1) && !this.attacked(62, 1)) out.push(mk(60, 62, 0, F_CASTLE));
      if (this.castle & 8 && !sq[59] && !sq[58] && !sq[57] && !this.attacked(60, 1) && !this.attacked(59, 1) && !this.attacked(58, 1)) out.push(mk(60, 58, 0, F_CASTLE));
    }
  }

  /** make a pseudo-legal move; returns false (and unmakes) if it leaves own king in check */
  make(m: number): boolean {
    const sq = this.sq;
    const from = m & 63, to = (m >> 6) & 63, promo = (m >> 12) & 7, flag = (m >> 15) & 3;
    const us = this.side;
    const piece = sq[from];
    let cap = sq[to];
    this.stack.push({ m, cap, castle: this.castle, ep: this.ep, half: this.half, lo: this.lo, hi: this.hi });
    let lo = this.lo, hi = this.hi;
    // remove ep / castle from hash
    if (this.ep >= 0) { lo ^= Z_EP_LO[this.ep & 7]; hi ^= Z_EP_HI[this.ep & 7]; }
    lo ^= Z_CASTLE_LO[this.castle]; hi ^= Z_CASTLE_HI[this.castle];
    lo ^= Z_LO[zi(piece, from)]; hi ^= Z_HI[zi(piece, from)];
    if (flag === F_EP) {
      const cs = to - 8 * us;
      cap = sq[cs];
      sq[cs] = 0;
      lo ^= Z_LO[zi(cap, cs)]; hi ^= Z_HI[zi(cap, cs)];
      this.stack[this.stack.length - 1].cap = cap;
    } else if (cap) {
      lo ^= Z_LO[zi(cap, to)]; hi ^= Z_HI[zi(cap, to)];
    }
    const placed = promo ? promo * us : piece;
    sq[to] = placed;
    sq[from] = 0;
    lo ^= Z_LO[zi(placed, to)]; hi ^= Z_HI[zi(placed, to)];
    if (flag === F_CASTLE) {
      let rf: number, rt: number;
      if (to === 6) { rf = 7; rt = 5; } else if (to === 2) { rf = 0; rt = 3; } else if (to === 62) { rf = 63; rt = 61; } else { rf = 56; rt = 59; }
      const rook = sq[rf];
      sq[rt] = rook; sq[rf] = 0;
      lo ^= Z_LO[zi(rook, rf)] ^ Z_LO[zi(rook, rt)]; hi ^= Z_HI[zi(rook, rf)] ^ Z_HI[zi(rook, rt)];
    }
    if (piece === K) this.kings[0] = to;
    else if (piece === -K) this.kings[1] = to;
    this.castle &= CASTLE_MASK[from] & CASTLE_MASK[to];
    lo ^= Z_CASTLE_LO[this.castle]; hi ^= Z_CASTLE_HI[this.castle];
    this.ep = flag === F_DOUBLE ? (from + to) >> 1 : -1;
    if (this.ep >= 0) { lo ^= Z_EP_LO[this.ep & 7]; hi ^= Z_EP_HI[this.ep & 7]; }
    this.half = Math.abs(piece) === P || cap ? 0 : this.half + 1;
    if (us === -1) this.full++;
    this.side = -us as 1 | -1;
    lo ^= Z_SIDE_LO; hi ^= Z_SIDE_HI;
    this.lo = lo; this.hi = hi;
    if (this.attacked(this.kings[us === 1 ? 0 : 1], -us)) {
      this.unmake();
      return false;
    }
    return true;
  }

  unmake() {
    const u = this.stack.pop()!;
    const sq = this.sq;
    const m = u.m;
    const from = m & 63, to = (m >> 6) & 63, promo = (m >> 12) & 7, flag = (m >> 15) & 3;
    this.side = -this.side as 1 | -1;
    const us = this.side;
    if (us === -1) this.full--;
    const moved = promo ? P * us : sq[to];
    sq[from] = moved;
    if (flag === F_EP) { sq[to] = 0; sq[to - 8 * us] = u.cap; }
    else sq[to] = u.cap;
    if (flag === F_CASTLE) {
      let rf: number, rt: number;
      if (to === 6) { rf = 7; rt = 5; } else if (to === 2) { rf = 0; rt = 3; } else if (to === 62) { rf = 63; rt = 61; } else { rf = 56; rt = 59; }
      sq[rf] = sq[rt]; sq[rt] = 0;
    }
    if (moved === K) this.kings[0] = from;
    else if (moved === -K) this.kings[1] = from;
    this.castle = u.castle; this.ep = u.ep; this.half = u.half; this.lo = u.lo; this.hi = u.hi;
  }

  /** pass the move (for null-move pruning in search). Undo with unmakeNull. */
  makeNull() {
    this.stack.push({ m: -1, cap: 0, castle: this.castle, ep: this.ep, half: this.half, lo: this.lo, hi: this.hi });
    if (this.ep >= 0) { this.lo ^= Z_EP_LO[this.ep & 7]; this.hi ^= Z_EP_HI[this.ep & 7]; }
    this.ep = -1;
    this.side = -this.side as 1 | -1;
    this.lo ^= Z_SIDE_LO; this.hi ^= Z_SIDE_HI;
    this.half++;
  }
  unmakeNull() {
    const u = this.stack.pop()!;
    this.side = -this.side as 1 | -1;
    this.ep = u.ep; this.half = u.half; this.lo = u.lo; this.hi = u.hi;
  }

  legalMoves(): number[] {
    const out: number[] = [];
    for (const m of this.genPseudo([])) if (this.make(m)) { this.unmake(); out.push(m); }
    return out;
  }

  hasLegalMove(): boolean {
    for (const m of this.genPseudo([])) if (this.make(m)) { this.unmake(); return true; }
    return false;
  }

  /** FIDE dead positions we detect: K v K, K+minor v K, and bishops-only all on one colour. */
  insufficientMaterial(): boolean {
    let minors = 0, knights = 0;
    let bishopColours = 0; // bit 1 light, bit 2 dark
    let bishops = 0;
    for (let s = 0; s < 64; s++) {
      const a = Math.abs(this.sq[s]);
      if (!a || a === K) continue;
      if (a === P || a === R || a === Q) return false;
      minors++;
      if (a === N) knights++;
      else { bishops++; bishopColours |= isLightSquare(s) ? 1 : 2; }
    }
    if (minors <= 1) return true;
    if (knights === 0 && bishops > 0 && bishopColours !== 3) return true;
    return false;
  }

  /** perft node count (move-generation test) */
  perft(depth: number): number {
    if (depth === 0) return 1;
    let n = 0;
    const moves = this.genPseudo([]);
    for (const m of moves) {
      if (!this.make(m)) continue;
      n += depth === 1 ? 1 : this.perft(depth - 1);
      this.unmake();
    }
    return n;
  }

  /** SAN for a legal move (with + / # suffix) */
  san(m: number, legal = this.legalMoves()): string {
    const from = mFrom(m), to = mTo(m), promo = mPromo(m), flag = mFlag(m);
    const piece = Math.abs(this.sq[from]);
    let s: string;
    if (flag === F_CASTLE) s = (to & 7) === 6 ? 'O-O' : 'O-O-O';
    else {
      const capture = !!this.sq[to] || flag === F_EP;
      if (piece === P) {
        s = (capture ? FILES[from & 7] + 'x' : '') + sqName(to);
        if (promo) s += '=' + TYPE_CH[promo].toUpperCase();
      } else {
        s = TYPE_CH[piece].toUpperCase();
        const rivals = legal.filter((o) => o !== m && mTo(o) === to && Math.abs(this.sq[mFrom(o)]) === piece);
        if (rivals.length) {
          const sameFile = rivals.some((o) => (mFrom(o) & 7) === (from & 7));
          const sameRank = rivals.some((o) => mFrom(o) >> 3 === from >> 3);
          if (!sameFile) s += FILES[from & 7];
          else if (!sameRank) s += (from >> 3) + 1;
          else s += sqName(from);
        }
        if (capture) s += 'x';
        s += sqName(to);
      }
    }
    this.make(m);
    if (this.inCheck()) s += this.hasLegalMove() ? '+' : '#';
    this.unmake();
    return s;
  }

  uci(m: number): string {
    return sqName(mFrom(m)) + sqName(mTo(m)) + (mPromo(m) ? TYPE_CH[mPromo(m)] : '');
  }

  /** find a legal move from UCI ('e2e4', 'e7e8q'); also accepts king-takes-rook castling ('e1h1'). */
  parseUci(u: string, legal = this.legalMoves()): number | null {
    const s = u.trim().toLowerCase();
    if (!/^[a-h][1-8][a-h][1-8][qrbn]?$/.test(s)) return null;
    const from = sqIndex(s.slice(0, 2));
    let to = sqIndex(s.slice(2, 4));
    const pr = s[4] ? TYPE_CH.indexOf(s[4]) : 0;
    if (Math.abs(this.sq[from]) === K && this.sq[to] * this.side === R) to = to > from ? from + 2 : from - 2;
    for (const m of legal) if (mFrom(m) === from && mTo(m) === to && mPromo(m) === pr) return m;
    return null;
  }

  /** find a legal move from SAN; lenient about +, #, !, ?, '=', 'x', '0-0', and 'e.p.' */
  parseSan(input: string, legal = this.legalMoves()): number | null {
    const clean = (x: string) => x.replace(/e\.p\.|[+#!?]/g, '').replace(/0/g, 'O').trim();
    const loose = (x: string) => clean(x).replace(/[=x:-]/g, '').replace(/^(?=[a-h][1-8][qrbn]$)/, '');
    const want = clean(input);
    if (!want) return null;
    const la = /^([a-h][1-8])[-x:]?([a-h][1-8])=?([qrbnQRBN])?$/.exec(want);
    if (la) { const u = this.parseUci(la[1] + la[2] + (la[3] ?? '').toLowerCase(), legal); if (u != null) return u; }
    const sans = legal.map((m) => clean(this.san(m, legal)));
    let i = sans.indexOf(want);
    if (i >= 0) return legal[i];
    // pawn promotion lowercase piece, e.g. e8q
    const w2 = loose(want).replace(/([a-h][1-8])([qrbn])$/, (_, a, b) => a + b.toUpperCase());
    const l = sans.map(loose);
    i = l.indexOf(w2);
    if (i >= 0 && l.indexOf(w2, i + 1) < 0) return legal[i];
    // over-specified disambiguation, e.g. Ng1f3
    const m = /^([NBRQK])([a-h]?)([1-8]?)x?([a-h][1-8])$/.exec(want.replace(/[=:-]/g, ''));
    if (m) {
      const t = TYPE_CH.indexOf(m[1].toLowerCase());
      const to = sqIndex(m[4]);
      const hits = legal.filter((mv) => mTo(mv) === to && Math.abs(this.sq[mFrom(mv)]) === t &&
        (!m[2] || FILES[mFrom(mv) & 7] === m[2]) && (!m[3] || String((mFrom(mv) >> 3) + 1) === m[3]));
      if (hits.length === 1) return hits[0];
    }
    return null;
  }

  /** describe a legal move (call before making it) */
  info(m: number, legal = this.legalMoves()): MoveInfo {
    const from = mFrom(m), to = mTo(m), promo = mPromo(m), flag = mFlag(m);
    const p = this.sq[from];
    const capCode = flag === F_EP ? -this.side * P : this.sq[to];
    const san = this.san(m, legal);
    const mi: MoveInfo = {
      from: sqName(from), to: sqName(to), color: p > 0 ? 'w' : 'b', piece: pieceTypeOf(p),
      san, uci: this.uci(m), check: /[+#]$/.test(san), mate: san.endsWith('#'),
    };
    if (capCode) mi.captured = pieceTypeOf(capCode);
    if (promo) mi.promotion = TYPE_CH[promo] as PieceType;
    if (flag === F_CASTLE) mi.castle = (to & 7) === 6 ? 'K' : 'Q';
    if (flag === F_EP) mi.enPassant = true;
    if (flag === F_DOUBLE) mi.doublePush = true;
    return mi;
  }
}

// ---------------------------------------------------------------- Chess (friendly mutable API)

interface HistEntry { move: number; info: MoveInfo; fenBefore: string }

/**
 * Friendly game object. Every method validates; nothing throws during normal play except bad FEN.
 *
 *   const c = new Chess();             // or new Chess(fen)
 *   c.move('e4'); c.move({ from: 'e7', to: 'e5' }); c.move('g1f3');
 *   c.moves();                         // MoveInfo[] for the side to move
 *   c.moves({ square: 'b8' });         // just the knight's moves
 *   c.isGameOver(); c.result(); c.pgn();
 */
export class Chess {
  readonly pos: Position;
  private startFen: string;
  private hist: HistEntry[] = [];
  private keys: string[] = [];
  /** PGN header tags (Event, White, Black, ...) */
  headers: Record<string, string> = {};

  constructor(fen: string = START_FEN) {
    this.pos = Position.fromFen(fen);
    this.startFen = this.pos.fen();
    this.keys = [this.pos.repKey()];
  }

  /** replay a ChessGame record or a list of moves (SAN or UCI) from a start FEN */
  static fromMoves(moves: string[], fen: string = START_FEN): Chess {
    const c = new Chess(fen);
    for (const m of moves) if (!c.move(m)) throw new Error(`Illegal move in list: ${m}`);
    return c;
  }

  fen(): string { return this.pos.fen(); }
  startingFen(): string { return this.startFen; }
  turn(): Color { return this.pos.side === 1 ? 'w' : 'b'; }
  moveNumber(): number { return this.pos.full; }

  get(square: Sq): Piece | null {
    const c = this.pos.sq[sqIndex(square)];
    return c ? { type: pieceTypeOf(c), color: c > 0 ? 'w' : 'b' } : null;
  }

  /** all pieces, keyed by square */
  pieces(): Record<Sq, Piece> {
    const o: Record<Sq, Piece> = {};
    for (let s = 0; s < 64; s++) { const c = this.pos.sq[s]; if (c) o[sqName(s)] = { type: pieceTypeOf(c), color: c > 0 ? 'w' : 'b' }; }
    return o;
  }

  /** legal moves, optionally only those from one square */
  moves(opts: { square?: Sq } = {}): MoveInfo[] {
    const legal = this.pos.legalMoves();
    const f = opts.square ? sqIndex(opts.square) : -1;
    return legal.filter((m) => f < 0 || mFrom(m) === f).map((m) => this.pos.info(m, legal));
  }

  /** resolve SAN, UCI or {from,to,promotion} to a legal move without playing it */
  find(move: string | MoveInput): MoveInfo | null {
    const legal = this.pos.legalMoves();
    const m = this.resolve(move, legal);
    return m == null ? null : this.pos.info(m, legal);
  }

  private resolve(move: string | MoveInput, legal: number[]): number | null {
    if (typeof move === 'string') return this.pos.parseUci(move, legal) ?? this.pos.parseSan(move, legal);
    const pr = move.promotion ?? 'q';
    const from = sqIndex(move.from), to = sqIndex(move.to);
    const isPromo = Math.abs(this.pos.sq[from]) === P && (rankOf(to) === 7 || rankOf(to) === 0);
    return this.pos.parseUci(move.from + move.to + (isPromo ? pr : ''), legal);
  }

  /** play a move (SAN, UCI or object). Returns the MoveInfo, or null if illegal or the game is over. */
  move(move: string | MoveInput): MoveInfo | null {
    if (this.isGameOver()) return null;
    const legal = this.pos.legalMoves();
    const m = this.resolve(move, legal);
    if (m == null) return null;
    const info = this.pos.info(m, legal);
    const fenBefore = this.pos.fen();
    this.pos.make(m);
    this.hist.push({ move: m, info, fenBefore });
    this.keys.push(this.pos.repKey());
    return info;
  }

  undo(): MoveInfo | null {
    const h = this.hist.pop();
    if (!h) return null;
    this.pos.unmake();
    this.keys.pop();
    return h.info;
  }

  history(): MoveInfo[] { return this.hist.map((h) => h.info); }
  /** FEN before each move (index i = before move i) */
  fenHistory(): string[] { return this.hist.map((h) => h.fenBefore); }
  lastMove(): MoveInfo | null { return this.hist.length ? this.hist[this.hist.length - 1].info : null; }

  inCheck(): boolean { return this.pos.inCheck(); }
  isCheckmate(): boolean { return this.pos.inCheck() && !this.pos.hasLegalMove(); }
  isStalemate(): boolean { return !this.pos.inCheck() && !this.pos.hasLegalMove(); }
  isInsufficientMaterial(): boolean { return this.pos.insufficientMaterial(); }
  isFiftyMoves(): boolean { return this.pos.half >= 100; }
  isThreefold(): boolean {
    const k = this.keys[this.keys.length - 1];
    let n = 0;
    for (const x of this.keys) if (x === k) n++;
    return n >= 3;
  }
  /** square of the king in check, if any */
  checkSquare(): Sq | null { return this.pos.inCheck() ? sqName(this.pos.kings[this.pos.side === 1 ? 0 : 1]) : null; }

  /** why the game is drawn, or null. Checkmate wins over everything (FIDE 9.3/9.6). */
  drawReason(): DrawReason | null {
    if (!this.pos.hasLegalMove()) return this.pos.inCheck() ? null : 'stalemate';
    if (this.pos.insufficientMaterial()) return 'insufficient';
    if (this.isThreefold()) return 'threefold';
    if (this.isFiftyMoves()) return 'fifty';
    return null;
  }
  isDraw(): boolean { return this.drawReason() != null; }
  isGameOver(): boolean { return this.isCheckmate() || this.isDraw(); }
  /** '1-0', '0-1', '1/2-1/2' or '*' */
  result(): ResultStr | '*' {
    if (this.isCheckmate()) return this.pos.side === 1 ? '0-1' : '1-0';
    return this.isDraw() ? '1/2-1/2' : '*';
  }

  /** squares (algebraic) of `color`'s pieces attacking `square` */
  attackers(square: Sq, color: Color): Sq[] {
    return this.pos.attackers(sqIndex(square), color === 'w' ? 1 : -1).map(sqName);
  }
  isAttacked(square: Sq, by: Color): boolean { return this.pos.attacked(sqIndex(square), by === 'w' ? 1 : -1); }

  /** PGN text (headers + movetext). `result` overrides the computed result (e.g. after resignation). */
  pgn(opts: { result?: ResultStr | '*'; maxWidth?: number } = {}): string {
    return toPgn(this.startFen, this.history().map((h) => h.san), { ...this.headers }, opts.result ?? this.result(), opts.maxWidth);
  }
}

/** Build PGN from SAN moves (Seven Tag Roster + SetUp/FEN for non-standard starts). */
export function toPgn(startFen: string, sans: string[], headers: Record<string, string> = {}, result: string = '*', maxWidth = 80): string {
  const tags: Record<string, string> = {
    Event: 'Casual game', Site: 'Parlour Bot', Date: pgnDate(new Date()), Round: '-', White: '?', Black: '?', Result: result,
    ...headers,
  };
  tags.Result = result;
  if (startFen !== START_FEN) { tags.SetUp = '1'; tags.FEN = startFen; }
  const head = Object.entries(tags).map(([k, v]) => `[${k} "${String(v).replace(/\\/g, '\\\\').replace(/"/g, '\\"')}"]`).join('\n');
  const f = startFen.split(' ');
  let num = parseInt(f[5] ?? '1', 10) || 1;
  let white = f[1] !== 'b';
  const toks: string[] = [];
  sans.forEach((s, i) => {
    if (white) toks.push(`${num}.`);
    else if (i === 0) toks.push(`${num}...`);
    toks.push(s);
    if (!white) num++;
    white = !white;
  });
  toks.push(result);
  const lines: string[] = [];
  let line = '';
  for (const t of toks) {
    if (line && line.length + 1 + t.length > maxWidth) { lines.push(line); line = t; }
    else line = line ? line + ' ' + t : t;
  }
  if (line) lines.push(line);
  return `${head}\n\n${lines.join('\n')}\n`;
}
function pgnDate(d: Date): string {
  return `${d.getFullYear()}.${String(d.getMonth() + 1).padStart(2, '0')}.${String(d.getDate()).padStart(2, '0')}`;
}

/** Parse PGN movetext (headers, comments, variations and NAGs are skipped) into a Chess object. */
export function fromPgn(pgn: string): Chess {
  const headers: Record<string, string> = {};
  for (const m of pgn.matchAll(/\[(\w+)\s+"((?:[^"\\]|\\.)*)"\]/g)) headers[m[1]] = m[2].replace(/\\(.)/g, '$1');
  let body = pgn.replace(/\[[^\]]*\]/g, ' ').replace(/\{[^}]*\}/g, ' ').replace(/;[^\n]*/g, ' ');
  let prev = '';
  while (prev !== body) { prev = body; body = body.replace(/\([^()]*\)/g, ' '); }
  const c = new Chess(headers.FEN ?? START_FEN);
  c.headers = headers;
  for (const tok of body.split(/\s+/)) {
    const t = tok.replace(/^\d+\.+/, '');
    if (!t || /^\$\d+$/.test(t) || /^(1-0|0-1|1\/2-1\/2|\*)$/.test(t) || /^\d+\.*$/.test(t)) continue;
    if (!c.move(t)) throw new Error(`Illegal or unreadable move in PGN: ${t}`);
  }
  return c;
}

/** convenience: is this FEN loadable? Returns an error message or null. */
export function validateFen(fen: string): string | null {
  try { Position.fromFen(fen); return null; } catch (e) { return (e as Error).message; }
}

// ---------------------------------------------------------------- ChessGame (JSON) + MatchEngine

/** Plain-JSON game record. Safe to save, send over a relay, or replay. */
export interface ChessGame {
  startFen: string;
  fen: string;
  /** moves so far in UCI */
  moves: string[];
  /** same moves in SAN */
  sans: string[];
  /** repetition key of every position since the start (index 0 = start) */
  keys: string[];
  result?: ResultStr;
  termination?: Termination;
  /** who resigned / ran out of time, when relevant */
  loser?: Color;
}

export type ChessMatchMove =
  | { uci: string }
  | { resign: Color }
  | { flag: Color } // this colour ran out of time
  | { draw: 'agreed' };

export function newGame(fen: string = START_FEN): ChessGame {
  const p = Position.fromFen(fen);
  const g: ChessGame = { startFen: p.fen(), fen: p.fen(), moves: [], sans: [], keys: [p.repKey()] };
  return settle(g, p);
}

function settle(g: ChessGame, p: Position): ChessGame {
  if (g.result) return g;
  if (!p.hasLegalMove()) {
    if (p.inCheck()) return { ...g, result: p.side === 1 ? '0-1' : '1-0', termination: 'checkmate' };
    return { ...g, result: '1/2-1/2', termination: 'stalemate' };
  }
  if (p.insufficientMaterial()) return { ...g, result: '1/2-1/2', termination: 'insufficient' };
  const k = g.keys[g.keys.length - 1];
  if (g.keys.filter((x) => x === k).length >= 3) return { ...g, result: '1/2-1/2', termination: 'threefold' };
  if (p.half >= 100) return { ...g, result: '1/2-1/2', termination: 'fifty' };
  return g;
}

/** Load the record's current position into a Position (fast; uses the stored FEN). */
export function positionOf(g: ChessGame): Position { return Position.fromFen(g.fen); }
/** Rebuild a full Chess object (with history) from a record. */
export function chessOf(g: ChessGame): Chess {
  const c = Chess.fromMoves(g.moves, g.startFen);
  return c;
}
export function turnOf(g: ChessGame): Color { return g.fen.split(' ')[1] === 'b' ? 'b' : 'w'; }

/** Play a move (SAN, UCI or object). Returns the new record, or null if illegal / game over. */
export function playMove(g: ChessGame, move: string | MoveInput): ChessGame | null {
  if (g.result) return null;
  const p = positionOf(g);
  const legal = p.legalMoves();
  let m: number | null;
  if (typeof move === 'string') m = p.parseUci(move, legal) ?? p.parseSan(move, legal);
  else {
    const from = sqIndex(move.from), to = sqIndex(move.to);
    const promo = Math.abs(p.sq[from]) === P && (rankOf(to) === 7 || rankOf(to) === 0) ? move.promotion ?? 'q' : '';
    m = p.parseUci(move.from + move.to + promo, legal);
  }
  if (m == null) return null;
  const san = p.san(m, legal);
  const uci = p.uci(m);
  p.make(m);
  const ng: ChessGame = { ...g, fen: p.fen(), moves: [...g.moves, uci], sans: [...g.sans, san], keys: [...g.keys, p.repKey()] };
  return settle(ng, p);
}

/** Undo the last n moves (replays from the start; clears any result). */
export function takeBack(g: ChessGame, n = 1): ChessGame {
  const keep = g.moves.slice(0, Math.max(0, g.moves.length - n));
  let ng = newGame(g.startFen);
  for (const u of keep) ng = playMove(ng, u)!;
  return ng;
}

export function endGame(g: ChessGame, how: 'resign' | 'timeout' | 'agreement', loser?: Color): ChessGame {
  if (g.result) return g;
  if (how === 'agreement') return { ...g, result: '1/2-1/2', termination: 'agreement' };
  const l = loser ?? turnOf(g);
  if (how === 'timeout') {
    // FIDE 6.9: flag fall is a draw if the opponent cannot possibly checkmate.
    const winner: Color = l === 'w' ? 'b' : 'w';
    if (!canEverMate(positionOf(g), winner)) return { ...g, result: '1/2-1/2', termination: 'timeout', loser: l };
  }
  return { ...g, result: l === 'w' ? '0-1' : '1-0', termination: how, loser: l };
}

/** crude "could this side ever mate?" (FIDE 6.9): false for a bare king, or a lone knight or bishop. */
export function canEverMate(p: Position, color: Color): boolean {
  const s = color === 'w' ? 1 : -1;
  let minors = 0;
  for (let i = 0; i < 64; i++) {
    const c = p.sq[i] * s;
    if (c <= 0 || c === K) continue;
    if (c === P || c === R || c === Q) return true;
    minors++;
  }
  return minors >= 2;
}

export function gamePgn(g: ChessGame, headers: Record<string, string> = {}): string {
  return toPgn(g.startFen, g.sans, headers, g.result ?? '*');
}

/** MatchEngine wrapper: seat 0 = White, seat 1 = Black. Moves are JSON. */
export const chessMatch: MatchEngine<ChessGame, ChessMatchMove, { fen?: string }> = {
  id: 'chess',
  init: (opts) => newGame(opts?.fen ?? START_FEN),
  toMove: (g) => (g.result ? -1 : turnOf(g) === 'w' ? 0 : 1),
  legalMoves: (g) => {
    if (g.result) return [];
    const p = positionOf(g);
    return p.legalMoves().map((m) => ({ uci: p.uci(m) }));
  },
  apply: (g, mv) => {
    if ('uci' in mv) return playMove(g, mv.uci) ?? g;
    if ('resign' in mv) return endGame(g, 'resign', mv.resign);
    if ('flag' in mv) return endGame(g, 'timeout', mv.flag);
    return endGame(g, 'agreement');
  },
  isOver: (g) => !!g.result,
  result: (g) => (g.result === '1-0' ? [1, 0] : g.result === '0-1' ? [0, 1] : g.result ? [0.5, 0.5] : [0, 0]),
};

export const PIECE_NAMES: Record<PieceType, string> = { p: 'pawn', n: 'knight', b: 'bishop', r: 'rook', q: 'queen', k: 'king' };
export const PIECE_VALUES: Record<PieceType, number> = { p: 1, n: 3, b: 3, r: 5, q: 9, k: 0 };
