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
/** variant wins: king on the hill, third check, king blown up (atomic), every white piece taken (horde) */
export type VariantTermination = 'hill' | 'checks' | 'explosion' | 'wipeout';
export type Termination = 'checkmate' | DrawReason | 'resign' | 'timeout' | 'agreement' | VariantTermination;

/**
 * Rule sets. The variant travels inside the FEN as an extra token after the move counters
 * (e.g. `... w KQkq - 0 1 atomic`), so every `new Chess(fen)` (the Board, explanations, the bot) plays by the
 * right rules without extra plumbing. Standard chess FENs are unchanged. Three-check adds the checks given
 * so far as `+W+B` (python-chess / Lichess style); the Lichess "remaining checks" field `3+3` is read too.
 * Chess960 castling is written in Shredder-FEN (`HAha`: the files of the castling rooks); X-FEN `KQkq`
 * (outermost rook) is read as well. See RULES.md.
 */
export type Variant = 'standard' | 'chess960' | 'king-of-the-hill' | 'three-check' | 'atomic' | 'horde';
export const VARIANTS: Variant[] = ['standard', 'chess960', 'king-of-the-hill', 'three-check', 'atomic', 'horde'];
const VARIANT_TERM: Record<Variant, VariantTermination | null> = {
  standard: null, chess960: null, 'king-of-the-hill': 'hill', 'three-check': 'checks', atomic: 'explosion', horde: 'wipeout',
};
/** PGN [Variant] names, as Lichess writes them */
export const VARIANT_PGN: Record<Variant, string> = {
  standard: 'Standard', chess960: 'Chess960', 'king-of-the-hill': 'King of the Hill', 'three-check': 'Three-check', atomic: 'Atomic', horde: 'Horde',
};
/** the four centre squares of King of the Hill: d4, e4, d5, e5 */
export const HILL = [27, 28, 35, 36];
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
// variant and three-check keys (drawn after the standard ones, so standard hashes are unchanged; standard = 0)
const Z_VAR_LO = Int32Array.from({ length: VARIANTS.length }, (_, i) => (i ? ZR() : 0));
const Z_VAR_HI = Int32Array.from({ length: VARIANTS.length }, (_, i) => (i ? ZR() : 0));
const Z_CHK_LO = Int32Array.from({ length: 8 }, () => ZR()), Z_CHK_HI = Int32Array.from({ length: 8 }, () => ZR());
const zi = (p: number, s: number) => (p + 6) * 64 + s;
const adjacent = (a: number, b: number) => Math.abs((a & 7) - (b & 7)) <= 1 && Math.abs((a >> 3) - (b >> 3)) <= 1;

// ---------------------------------------------------------------- Position

interface Undo {
  m: number; cap: number; castle: number; ep: number; half: number; lo: number; hi: number;
  /** king squares before the move */
  k0: number; k1: number;
  /** 1 if this move added a three-check check */
  ch: number;
  /** atomic: [square, piece, ...] removed by the explosion (the capturer first) */
  exp: number[] | null;
}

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
  /** king squares: [white, black]; -1 when there is none (Horde's White, or a king blown up in Atomic) */
  kings = [4, 60];
  lo = 0;
  hi = 0;
  /** rule set (see `Variant`) */
  variant: Variant = 'standard';
  /** Chess960-style castling: the move is written king-takes-own-rook (e1h1) and the rooks may start anywhere */
  c960 = false;
  /** castling rook square for each right bit: [K, Q, k, q] */
  crook = [7, 0, 63, 56];
  /** moving from / to a square keeps only these castling rights */
  cmask = Uint8Array.from(CASTLE_MASK);
  /** three-check: checks given by [white, black] */
  checks = [0, 0];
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
    p.variant = this.variant; p.c960 = this.c960; p.crook = this.crook.slice(); p.cmask = this.cmask.slice(); p.checks = this.checks.slice();
    return p;
  }

  setFen(fen: string) {
    const parts = fen.trim().split(/\s+/);
    if (parts.length < 4) throw new Error('FEN needs at least 4 fields');
    // fields after the en-passant square: move counters, then (ours) variant and three-check counts, in any order
    let variant: Variant = 'standard';
    let chk: number[] | null = null;
    const nums: string[] = [];
    for (const t of parts.slice(4)) {
      if ((VARIANTS as string[]).includes(t)) variant = t as Variant;
      else if (/^\+\d\+\d$/.test(t)) chk = [+t[1], +t[3]];
      else if (/^\d\+\d$/.test(t)) { chk = [3 - +t[0], 3 - +t[2]]; if (variant === 'standard') variant = 'three-check'; }
      else nums.push(t);
    }
    const horde = variant === 'horde';
    const rows = parts[0].split('/');
    if (rows.length !== 8) throw new Error('FEN board needs 8 ranks');
    this.sq.fill(0);
    let wk = 0, bk = 0;
    this.kings = [-1, -1];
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
    // (Horde: White has no king. Atomic: a finished game may have one king blown away.)
    const kingsOk = variant === 'atomic' ? wk <= 1 && bk <= 1 && wk + bk >= 1 : bk === 1 && (wk === 1 || (wk === 0 && horde));
    if (!kingsOk) throw new Error('Each side needs exactly one king');
    for (let f = 0; f < 8; f++) {
      // Horde: White's pawns may stand on the first rank
      if (this.sq[f] === -P || (this.sq[f] === P && !horde) || Math.abs(this.sq[56 + f]) === P) throw new Error('Pawns cannot stand on the first or last rank');
    }
    if (parts[1] !== 'w' && parts[1] !== 'b') throw new Error('FEN side to move must be w or b');
    this.side = parts[1] === 'w' ? 1 : -1;
    this.variant = variant;
    // castling: KQkq (X-FEN: outermost rook on that side) or rook files A-H / a-h (Shredder-FEN)
    this.castle = 0;
    this.crook = [7, 0, 63, 56];
    let odd = false;
    if (parts[2] !== '-') {
      for (const c of parts[2]) {
        if (!/^[KQkqA-Ha-h]$/.test(c)) throw new Error('Bad FEN castling field');
        const white = c === c.toUpperCase();
        const ci = white ? 0 : 1, base = white ? 0 : 56, ks = this.kings[ci], rook = white ? R : -R;
        if (ks < 0 || ks >> 3 !== base >> 3) continue;
        const lc = c.toLowerCase();
        let rs = -1, kingside: boolean;
        if (lc === 'k' || lc === 'q') {
          kingside = lc === 'k';
          if (kingside) { for (let f = 7; f > (ks & 7); f--) if (this.sq[base + f] === rook) { rs = base + f; break; } }
          else { for (let f = 0; f < (ks & 7); f++) if (this.sq[base + f] === rook) { rs = base + f; break; } }
        } else {
          const f = lc.charCodeAt(0) - 97;
          kingside = f > (ks & 7);
          if (f !== (ks & 7) && this.sq[base + f] === rook) rs = base + f;
        }
        if (rs < 0) continue;
        const unusual = (ks & 7) !== 4 || (rs & 7) !== (kingside ? 7 : 0);
        if (unusual && variant === 'standard') continue; // ordinary chess castles only from e1/h1/a1
        const bit = ci * 2 + (kingside ? 0 : 1);
        this.castle |= 1 << bit;
        this.crook[bit] = rs;
        if (unusual) odd = true;
      }
    }
    this.c960 = variant === 'chess960' || odd;
    this.cmask = Uint8Array.from(CASTLE_MASK);
    if (this.c960) {
      this.cmask.fill(15);
      if (this.kings[0] >= 0) this.cmask[this.kings[0]] &= ~3;
      if (this.kings[1] >= 0) this.cmask[this.kings[1]] &= ~12;
      for (let b = 0; b < 4; b++) if (this.castle & (1 << b)) this.cmask[this.crook[b]] &= ~(1 << b);
    }
    this.ep = parts[3] === '-' ? -1 : sqIndex(parts[3]);
    if (parts[3] !== '-' && this.ep < 0) throw new Error('Bad FEN en-passant square');
    // (Horde: a first-rank pawn's double step leaves its en-passant square on the second rank)
    if (this.ep >= 0 && !(this.side === 1 ? rankOf(this.ep) === 5 : rankOf(this.ep) === 2 || (horde && rankOf(this.ep) === 1))) this.ep = -1;
    this.half = nums[0] != null ? Math.max(0, parseInt(nums[0], 10) || 0) : 0;
    this.full = nums[1] != null ? Math.max(1, parseInt(nums[1], 10) || 1) : 1;
    this.checks = variant === 'three-check' && chk ? [Math.min(3, chk[0]), Math.min(3, chk[1])] : [0, 0];
    this.stack = [];
    this.rehash();
    // the side NOT to move must not be in check
    if (this.kingAttacked(this.side === 1 ? 1 : 0)) throw new Error('The side not to move is in check');
  }

  rehash() {
    let lo = 0, hi = 0;
    for (let s = 0; s < 64; s++) if (this.sq[s]) { lo ^= Z_LO[zi(this.sq[s], s)]; hi ^= Z_HI[zi(this.sq[s], s)]; }
    lo ^= Z_CASTLE_LO[this.castle]; hi ^= Z_CASTLE_HI[this.castle];
    if (this.ep >= 0) { lo ^= Z_EP_LO[this.ep & 7]; hi ^= Z_EP_HI[this.ep & 7]; }
    if (this.side === -1) { lo ^= Z_SIDE_LO; hi ^= Z_SIDE_HI; }
    const vi = VARIANTS.indexOf(this.variant);
    lo ^= Z_VAR_LO[vi]; hi ^= Z_VAR_HI[vi];
    if (this.variant === 'three-check') {
      lo ^= Z_CHK_LO[this.checks[0]] ^ Z_CHK_LO[4 + this.checks[1]];
      hi ^= Z_CHK_HI[this.checks[0]] ^ Z_CHK_HI[4 + this.checks[1]];
    }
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
    for (let b = 0; b < 4; b++) {
      if (!(this.castle & (1 << b))) continue;
      if (this.c960) { const l = FILES[this.crook[b] & 7]; c += b < 2 ? l.toUpperCase() : l; }
      else c += 'KQkq'[b];
    }
    let tail = '';
    if (this.variant !== 'standard') tail += ' ' + this.variant;
    if (this.variant === 'three-check') tail += ` +${this.checks[0]}+${this.checks[1]}`;
    return `${s} ${this.side === 1 ? 'w' : 'b'} ${c || '-'} ${this.ep >= 0 ? sqName(this.ep) : '-'} ${this.half} ${this.full}${tail}`;
  }

  /**
   * Repetition key: placement, side, castling, and en passant only when an en-passant capture is
   * actually legal (FIDE 9.2.3: positions are the same when the same moves are possible).
   */
  repKey(): string {
    const f = this.fen().split(' ');
    let ep = '-';
    if (this.ep >= 0 && this.legalMoves().some((m) => mFlag(m) === F_EP)) ep = f[3];
    const k = `${f[0]} ${f[1]} ${f[2]} ${ep}`;
    return this.variant === 'three-check' ? `${k} +${this.checks[0]}+${this.checks[1]}` : k;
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

  /**
   * Is this side's king (0 white, 1 black) in check? False when it has no king (Horde). Atomic: kings that
   * touch cannot check each other (taking one would blow up the other), and kings never capture.
   */
  kingAttacked(ci: number): boolean {
    const k = this.kings[ci];
    if (k < 0) return false;
    if (this.variant === 'atomic') {
      const o = this.kings[1 - ci];
      if (o < 0 || adjacent(k, o)) return false;
    }
    return this.attacked(k, ci === 0 ? -1 : 1);
  }

  inCheck(): boolean {
    return this.kingAttacked(this.side === 1 ? 0 : 1);
  }

  /**
   * The winner under the variant's own rules (hill, third check, king exploded, horde wiped out), or null.
   * Always the side that just moved; the game is then over and there are no legal moves.
   */
  variantWinner(): Color | null {
    switch (this.variant) {
      case 'king-of-the-hill':
        if (HILL.includes(this.kings[0])) return 'w';
        if (HILL.includes(this.kings[1])) return 'b';
        return null;
      case 'three-check':
        return this.checks[0] >= 3 ? 'w' : this.checks[1] >= 3 ? 'b' : null;
      case 'atomic':
        return this.kings[1] < 0 ? 'w' : this.kings[0] < 0 ? 'b' : null;
      case 'horde':
        for (let s = 0; s < 64; s++) if (this.sq[s] > 0) return null;
        return 'b';
      default:
        return null;
    }
  }
  /** how the variant ended the game (null if it has not) */
  variantTermination(): VariantTermination | null {
    return this.variantWinner() ? VARIANT_TERM[this.variant] : null;
  }

  /** pseudo-legal moves appended to `out` (captures only when capturesOnly) */
  genPseudo(out: number[], capturesOnly = false): number[] {
    const sq = this.sq, us = this.side;
    const atomic = this.variant === 'atomic';
    const hordeWhite = this.variant === 'horde' && us === 1;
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
            if ((r === startRank || (hordeWhite && r === 0)) && !sq[t + fwd]) out.push(mk(s, t + fwd, 0, F_DOUBLE));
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
        const kingNoCapture = atomic && p === K; // atomic kings never capture
        for (const t of p === N ? KNIGHT[s] : KING[s]) {
          const q = sq[t] * us;
          if (q > 0) continue;
          if (capturesOnly && q === 0) continue;
          if (kingNoCapture && q < 0) continue;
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

  /** squares the king may not cross while castling (atomic: a square touching the enemy king is safe) */
  private castleUnsafe(s: number, by: number): boolean {
    if (this.variant === 'atomic') {
      const ek = this.kings[by === 1 ? 0 : 1];
      if (ek >= 0 && adjacent(ek, s)) return false;
    }
    return this.attacked(s, by);
  }

  /**
   * Castling for any start position (FIDE 3.8.2 and the Chess960 rules, FIDE Guidelines III / Appendix):
   * king to g/c, rook to f/d; every square between the king, the rook and their destinations empty (apart from
   * those two); the king not in check and not crossing an attacked square. The landing square is checked by make().
   */
  private genCastles(out: number[]) {
    const sq = this.sq, us = this.side;
    const ci = us === 1 ? 0 : 1, base = us === 1 ? 0 : 56;
    const ks = this.kings[ci];
    if (ks < 0) return;
    for (let side = 0; side < 2; side++) {
      const bit = ci * 2 + side;
      if (!(this.castle & (1 << bit))) continue;
      const rs = this.crook[bit];
      const kd = base + (side === 0 ? 6 : 2), rd = base + (side === 0 ? 5 : 3);
      const lo = Math.min(ks, rs, kd, rd), hi = Math.max(ks, rs, kd, rd);
      let ok = true;
      for (let s = lo; s <= hi && ok; s++) if (s !== ks && s !== rs && sq[s]) ok = false;
      if (!ok) continue;
      // the king's path, looked at with the king lifted off its square (as Lichess / shakmaty; this only
      // matters in Atomic, where the start square can be safe beside the enemy king while a ray runs through it)
      // (the landing square is checked by make(), with the rook already on its new square)
      const step = kd > ks ? 1 : -1;
      const king = sq[ks];
      sq[ks] = 0;
      for (let s = ks; ok; s += step) { if (this.castleUnsafe(s, -us)) ok = false; if (s === kd || s + step === kd) break; }
      sq[ks] = king;
      if (!ok) continue;
      out.push(mk(ks, this.c960 ? rs : kd, 0, F_CASTLE));
    }
  }

  /** rook from / to and king destination of a castling move (from the king's square and the move's `to`) */
  castleSquares(from: number, to: number, us: number): { rs: number; kd: number; rd: number } {
    const base = us === 1 ? 0 : 56;
    const kingside = this.c960 ? to > from : (to & 7) === 6;
    const bit = (us === 1 ? 0 : 2) + (kingside ? 0 : 1);
    return { rs: this.crook[bit], kd: base + (kingside ? 6 : 2), rd: base + (kingside ? 5 : 3) };
  }
  /** 'K' king-side or 'Q' queen-side, for a castling move */
  castleSide(m: number): 'K' | 'Q' {
    return (this.c960 ? mTo(m) > mFrom(m) : (mTo(m) & 7) === 6) ? 'K' : 'Q';
  }

  /** make a pseudo-legal move; returns false (and unmakes) if it is illegal (own king left in check, or blown up) */
  make(m: number): boolean {
    const sq = this.sq;
    const from = m & 63, to = (m >> 6) & 63, promo = (m >> 12) & 7, flag = (m >> 15) & 3;
    const us = this.side;
    const v = this.variant;
    const piece = sq[from];
    const u: Undo = { m, cap: 0, castle: this.castle, ep: this.ep, half: this.half, lo: this.lo, hi: this.hi, k0: this.kings[0], k1: this.kings[1], ch: 0, exp: null };
    this.stack.push(u);
    let lo = this.lo, hi = this.hi;
    // remove ep / castle from hash
    if (this.ep >= 0) { lo ^= Z_EP_LO[this.ep & 7]; hi ^= Z_EP_HI[this.ep & 7]; }
    lo ^= Z_CASTLE_LO[this.castle]; hi ^= Z_CASTLE_HI[this.castle];
    if (flag === F_CASTLE) {
      const { rs, kd, rd } = this.castleSquares(from, to, us);
      const rook = sq[rs];
      lo ^= Z_LO[zi(piece, from)] ^ Z_LO[zi(rook, rs)] ^ Z_LO[zi(piece, kd)] ^ Z_LO[zi(rook, rd)];
      hi ^= Z_HI[zi(piece, from)] ^ Z_HI[zi(rook, rs)] ^ Z_HI[zi(piece, kd)] ^ Z_HI[zi(rook, rd)];
      sq[from] = 0; sq[rs] = 0; sq[kd] = piece; sq[rd] = rook;
      this.kings[us === 1 ? 0 : 1] = kd;
      this.castle &= this.cmask[from];
      this.ep = -1;
      this.half++;
    } else {
      let cap = sq[to];
      lo ^= Z_LO[zi(piece, from)]; hi ^= Z_HI[zi(piece, from)];
      if (flag === F_EP) {
        const cs = to - 8 * us;
        cap = sq[cs];
        sq[cs] = 0;
        lo ^= Z_LO[zi(cap, cs)]; hi ^= Z_HI[zi(cap, cs)];
      } else if (cap) {
        lo ^= Z_LO[zi(cap, to)]; hi ^= Z_HI[zi(cap, to)];
      }
      u.cap = cap;
      const placed = promo ? promo * us : piece;
      sq[to] = placed;
      sq[from] = 0;
      lo ^= Z_LO[zi(placed, to)]; hi ^= Z_HI[zi(placed, to)];
      if (piece === K) this.kings[0] = to;
      else if (piece === -K) this.kings[1] = to;
      this.castle &= this.cmask[from] & this.cmask[to];
      // (Horde: a double step from the first rank cannot be taken en passant, as on Lichess)
      this.ep = flag === F_DOUBLE && from >> 3 !== 0 ? (from + to) >> 1 : -1;
      this.half = Math.abs(piece) === P || cap ? 0 : this.half + 1;
      if (cap && v === 'atomic') {
        // the capture explodes: the capturer, and every piece but pawns on the eight squares around
        const exp = [to, placed];
        sq[to] = 0;
        lo ^= Z_LO[zi(placed, to)]; hi ^= Z_HI[zi(placed, to)];
        for (const t of KING[to]) {
          const p = sq[t];
          if (!p || p === P || p === -P) continue;
          exp.push(t, p);
          sq[t] = 0;
          lo ^= Z_LO[zi(p, t)]; hi ^= Z_HI[zi(p, t)];
          this.castle &= this.cmask[t];
          if (p === K) this.kings[0] = -1;
          else if (p === -K) this.kings[1] = -1;
        }
        u.exp = exp;
      }
    }
    lo ^= Z_CASTLE_LO[this.castle]; hi ^= Z_CASTLE_HI[this.castle];
    if (this.ep >= 0) { lo ^= Z_EP_LO[this.ep & 7]; hi ^= Z_EP_HI[this.ep & 7]; }
    if (us === -1) this.full++;
    this.side = -us as 1 | -1;
    lo ^= Z_SIDE_LO; hi ^= Z_SIDE_HI;
    this.lo = lo; this.hi = hi;
    const ci = us === 1 ? 0 : 1;
    if (v === 'standard' || v === 'chess960') {
      if (this.attacked(this.kings[ci], -us)) { this.unmake(); return false; }
      return true;
    }
    if (v === 'atomic') {
      // blowing up your own king is illegal; blowing up theirs wins at once, check or no check
      if (this.kings[ci] < 0 || (this.kings[1 - ci] >= 0 && this.kingAttacked(ci))) { this.unmake(); return false; }
      return true;
    }
    if (this.kingAttacked(ci)) { this.unmake(); return false; }
    if (v === 'three-check' && this.kingAttacked(1 - ci) && this.checks[ci] < 3) {
      const o = ci * 4 + this.checks[ci];
      this.checks[ci]++;
      u.ch = 1;
      this.lo ^= Z_CHK_LO[o] ^ Z_CHK_LO[o + 1]; this.hi ^= Z_CHK_HI[o] ^ Z_CHK_HI[o + 1];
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
    if (u.ch) this.checks[us === 1 ? 0 : 1]--;
    if (flag === F_CASTLE) {
      const { rs, kd, rd } = this.castleSquares(from, to, us);
      const king = sq[kd], rook = sq[rd];
      sq[kd] = 0; sq[rd] = 0; sq[from] = king; sq[rs] = rook;
    } else {
      if (u.exp) for (let i = u.exp.length - 2; i >= 0; i -= 2) sq[u.exp[i]] = u.exp[i + 1];
      const moved = promo ? P * us : sq[to];
      sq[from] = moved;
      if (flag === F_EP) { sq[to] = 0; sq[to - 8 * us] = u.cap; }
      else sq[to] = u.cap;
    }
    this.kings[0] = u.k0; this.kings[1] = u.k1;
    this.castle = u.castle; this.ep = u.ep; this.half = u.half; this.lo = u.lo; this.hi = u.hi;
  }

  /** pass the move (for null-move pruning in search). Undo with unmakeNull. */
  makeNull() {
    this.stack.push({ m: -1, cap: 0, castle: this.castle, ep: this.ep, half: this.half, lo: this.lo, hi: this.hi, k0: this.kings[0], k1: this.kings[1], ch: 0, exp: null });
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

  /** true for the variants with an extra way to win (cheap check before variantWinner) */
  get special(): boolean { return this.variant !== 'standard' && this.variant !== 'chess960'; }

  legalMoves(): number[] {
    const out: number[] = [];
    if (this.special && this.variantWinner()) return out;
    for (const m of this.genPseudo([])) if (this.make(m)) { this.unmake(); out.push(m); }
    return out;
  }

  hasLegalMove(): boolean {
    if (this.special && this.variantWinner()) return false;
    for (const m of this.genPseudo([])) if (this.make(m)) { this.unmake(); return true; }
    return false;
  }

  /**
   * Positions where neither side can ever win, by the variant's rules. Standard / Chess960 (FIDE 5.2.2, the
   * cases we detect): K v K, K+minor v K, and bishops-only all on one colour. King of the Hill and Horde:
   * never (a king can always walk to the hill; Horde is decided by capture or mate). Three-check: bare kings.
   * Atomic: no material but at most one minor piece (as Lichess).
   */
  insufficientMaterial(): boolean {
    const v = this.variant;
    if (v === 'king-of-the-hill' || v === 'horde') return false;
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
    if (v === 'three-check') return minors === 0;
    if (minors <= 1) return true;
    if (v === 'atomic') return false;
    if (knights === 0 && bishops > 0 && bishopColours !== 3) return true;
    return false;
  }

  /** perft node count (move-generation test). Finished games (variant wins) have no moves. */
  perft(depth: number): number {
    if (depth === 0) return 1;
    if (this.special && this.variantWinner()) return 0;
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
    if (flag === F_CASTLE) s = this.castleSide(m) === 'K' ? 'O-O' : 'O-O-O';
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
    // '#' also marks a move that wins at once by the variant (an atomic king blown up, the third check)
    if (this.variant === 'atomic' && this.variantWinner()) s += '#';
    else if (this.inCheck()) s += this.hasLegalMove() ? '+' : '#';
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
    if (!this.c960 && Math.abs(this.sq[from]) === K && this.sq[to] * this.side === R) to = to > from ? from + 2 : from - 2;
    for (const m of legal) if (mFrom(m) === from && mTo(m) === to && mPromo(m) === pr) return m;
    // Chess960: also accept the king's landing square (e1g1) for a castling move written king-takes-rook
    if (this.c960 && Math.abs(this.sq[from]) === K) {
      for (const m of legal) {
        if (mFlag(m) !== F_CASTLE || mFrom(m) !== from) continue;
        if (this.castleSquares(from, mTo(m), this.side).kd === to) return m;
      }
    }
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
    const capCode = flag === F_EP ? -this.side * P : flag === F_CASTLE ? 0 : this.sq[to];
    const san = this.san(m, legal);
    const mi: MoveInfo = {
      from: sqName(from), to: sqName(to), color: p > 0 ? 'w' : 'b', piece: pieceTypeOf(p),
      san, uci: this.uci(m), check: /[+#]$/.test(san), mate: san.endsWith('#'),
    };
    if (capCode) mi.captured = pieceTypeOf(capCode);
    if (promo) mi.promotion = TYPE_CH[promo] as PieceType;
    if (flag === F_CASTLE) mi.castle = this.castleSide(m);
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
  /** the rule set this game is played under */
  variant(): Variant { return this.pos.variant; }
  /** winner by the variant's own rules (hill, third check, explosion, horde wiped out), or null */
  variantWinner(): Color | null { return this.pos.variantWinner(); }
  isCheckmate(): boolean { return !this.pos.variantWinner() && this.pos.inCheck() && !this.pos.hasLegalMove(); }
  isStalemate(): boolean { return !this.pos.variantWinner() && !this.pos.inCheck() && !this.pos.hasLegalMove(); }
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
    if (this.pos.variantWinner()) return null;
    if (!this.pos.hasLegalMove()) return this.pos.inCheck() ? null : 'stalemate';
    if (this.pos.insufficientMaterial()) return 'insufficient';
    if (this.isThreefold()) return 'threefold';
    if (this.isFiftyMoves()) return 'fifty';
    return null;
  }
  isDraw(): boolean { return this.drawReason() != null; }
  isGameOver(): boolean { return !!this.pos.variantWinner() || this.isCheckmate() || this.isDraw(); }
  /** '1-0', '0-1', '1/2-1/2' or '*' */
  result(): ResultStr | '*' {
    const vw = this.pos.variantWinner();
    if (vw) return vw === 'w' ? '1-0' : '0-1';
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
  const v = variantOfFen(startFen);
  const plain = startFen.split(' ').filter((t) => t !== v).join(' ');
  if (v !== 'standard') tags.Variant = VARIANT_PGN[v];
  if (plain !== START_FEN || v === 'chess960') { tags.SetUp = '1'; tags.FEN = plain; }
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
  const pv = VARIANTS.find((x) => VARIANT_PGN[x].toLowerCase() === (headers.Variant ?? '').toLowerCase() || x === (headers.Variant ?? '').toLowerCase());
  let startFen = headers.FEN ?? START_FEN;
  if (pv && pv !== 'standard' && variantOfFen(startFen) === 'standard') startFen += ' ' + pv;
  const c = new Chess(startFen);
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
  const vw = p.variantWinner();
  if (vw) return { ...g, result: vw === 'w' ? '1-0' : '0-1', termination: p.variantTermination()! };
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
  if (p.variant === 'king-of-the-hill') return true; // a bare king can still walk to the hill
  if (p.special) {
    for (let i = 0; i < 64; i++) { const c = p.sq[i] * s; if (c > 0 && c !== K) return true; }
    return false;
  }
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

// ---------------------------------------------------------------- variants: start positions and helpers

/** the variant named in a FEN (standard when none) */
export function variantOfFen(fen: string): Variant {
  for (const t of fen.trim().split(/\s+/).slice(4)) if ((VARIANTS as string[]).includes(t)) return t as Variant;
  return /\s\d\+\d(\s|$)/.test(fen) ? 'three-check' : 'standard';
}

/**
 * Chess960 start position number n (0..959) in the standard numbering (Reinhard Scharnagl; n = 518 is the
 * ordinary start). Bishops on opposite colours, the king between the rooks, Black mirrors White.
 */
export function chess960Fen(n: number): string {
  n = ((Math.floor(n) % 960) + 960) % 960;
  const row: string[] = new Array(8).fill('');
  let k = n;
  row[(k % 4) * 2 + 1] = 'B'; k = Math.floor(k / 4); // light-squared bishop on b, d, f or h
  row[(k % 4) * 2] = 'B'; k = Math.floor(k / 4); // dark-squared bishop on a, c, e or g
  const empties = () => row.map((x, i) => (x ? -1 : i)).filter((i) => i >= 0);
  row[empties()[k % 6]] = 'Q'; k = Math.floor(k / 6);
  const KN = [[0, 1], [0, 2], [0, 3], [0, 4], [1, 2], [1, 3], [1, 4], [2, 3], [2, 4], [3, 4]][k];
  const e5 = empties();
  row[e5[KN[0]]] = 'N'; row[e5[KN[1]]] = 'N';
  const e3 = empties();
  row[e3[0]] = 'R'; row[e3[1]] = 'K'; row[e3[2]] = 'R';
  const w = row.join('');
  const castle = (FILES[e3[2]].toUpperCase() + FILES[e3[0]].toUpperCase()) + (FILES[e3[2]] + FILES[e3[0]]);
  return `${w.toLowerCase()}/pppppppp/8/8/8/8/PPPPPPPP/${w} w ${castle} - 0 1 chess960`;
}

/** the Horde start (Lichess): 36 white pawns, no white king, against an ordinary black army */
export const HORDE_FEN = 'rnbqkbnr/pppppppp/8/1PP2PP1/PPPPPPPP/PPPPPPPP/PPPPPPPP/PPPPPPPP w kq - 0 1 horde';

/** start FEN for a variant (Chess960: position `n`, default random) */
export function variantStartFen(v: Variant, n = Math.floor(Math.random() * 960)): string {
  if (v === 'chess960') return chess960Fen(n);
  if (v === 'horde') return HORDE_FEN;
  if (v === 'three-check') return START_FEN + ' three-check +0+0';
  if (v === 'standard') return START_FEN;
  return START_FEN + ' ' + v;
}

/**
 * Odds ("handicap") games, standard rules. The giver removes (traditional choices, see RULES.md):
 * pawn and move: the f7 pawn, and the giver takes Black; knight: the queen's knight (b1 / b8);
 * rook: the queen's rook (a1 / a8, so no long castling); queen: the queen.
 */
export type Odds = 'pawn' | 'knight' | 'rook' | 'queen';
export function oddsFen(odds: Odds, giver: Color): string {
  const T: Record<Odds, Record<Color, string>> = {
    pawn: { w: 'rnbqkbnr/ppppp1pp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1', b: 'rnbqkbnr/ppppp1pp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1' },
    knight: { w: 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/R1BQKBNR w KQkq - 0 1', b: 'r1bqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1' },
    rook: { w: 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/1NBQKBNR w Kkq - 0 1', b: '1nbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQk - 0 1' },
    queen: { w: 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNB1KBNR w KQkq - 0 1', b: 'rnb1kbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1' },
  };
  return T[odds][giver];
}
