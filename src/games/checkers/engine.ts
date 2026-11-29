/**
 * Checkers / English draughts on 8x8, pure rules, no DOM.
 *
 * The 32 playable dark squares are indexed 0..31 (standard square number = index + 1).
 * Row 0 is the top as drawn from Light's side; Dark starts on squares 1-12 (rows 0-2) and moves down,
 * Light starts on squares 21-32 (rows 5-7) and moves up. Dark moves first (seat 0).
 *
 * Board values: 1 dark man, 2 dark king, -1 light man, -2 light king, 0 empty.
 */
import type { MatchEngine } from '@/core/match';

export interface CkMove {
  /** squares visited, starting square first (indices 0..31) */
  path: number[];
}

export type CkReason = 'no-moves' | 'no-pieces' | 'forty' | 'repetition' | 'agreed' | 'resign';

export interface CkState {
  board: number[];
  /** 0 = Dark to move, 1 = Light */
  turn: 0 | 1;
  ply: number;
  /** plies since the last capture or man move (40-move rule = 80 plies) */
  quiet: number;
  /** repetition counts for positions since the last irreversible move */
  seen: Record<string, number>;
  /** -1 playing, 0 dark won, 1 light won, 2 draw */
  result: -1 | 0 | 1 | 2;
  reason?: CkReason;
  /** move notation so far, e.g. "11-15", "15x22x29" */
  log: string[];
  last?: CkMove;
}

export interface RawMove {
  path: number[];
  caps: number[];
  crown: boolean;
}

export const FORTY_MOVE_PLIES = 80;

// ---- geometry ----
export const rowOf = (i: number) => i >> 2;
export const colOf = (i: number) => 2 * (i & 3) + ((i >> 2) & 1 ? 0 : 1);
export function sqAt(r: number, c: number): number {
  if (r < 0 || r > 7 || c < 0 || c > 7 || ((r + c) & 1) === 0) return -1;
  return r * 4 + (c >> 1);
}
/** directions: 0 up-left, 1 up-right, 2 down-left, 3 down-right */
const DR = [-1, -1, 1, 1];
const DC = [-1, 1, -1, 1];
/** NB[i*4+d] = adjacent square, JP[i*4+d] = landing square two away */
export const NB = new Int8Array(128).fill(-1);
export const JP = new Int8Array(128).fill(-1);
for (let i = 0; i < 32; i++) {
  for (let d = 0; d < 4; d++) {
    NB[i * 4 + d] = sqAt(rowOf(i) + DR[d], colOf(i) + DC[d]);
    JP[i * 4 + d] = sqAt(rowOf(i) + 2 * DR[d], colOf(i) + 2 * DC[d]);
  }
}
/** dirs a piece may move in */
const DIRS_DARK_MAN = [2, 3];
const DIRS_LIGHT_MAN = [0, 1];
const DIRS_KING = [0, 1, 2, 3];
export function dirsFor(v: number): number[] {
  return v === 2 || v === -2 ? DIRS_KING : v === 1 ? DIRS_DARK_MAN : DIRS_LIGHT_MAN;
}
const crownRow = (v: number) => (v > 0 ? 7 : 0);

export function initialBoard(): number[] {
  const b = new Array(32).fill(0);
  for (let i = 0; i < 12; i++) b[i] = 1;
  for (let i = 20; i < 32; i++) b[i] = -1;
  return b;
}

// ---- move generation (works on number[] or Int8Array) ----
type Board = ArrayLike<number> & { [i: number]: number };

function jumpsFrom(b: Board, sq: number, v: number, sign: number, path: number[], caps: number[], out: RawMove[]): void {
  let any = false;
  const dirs = dirsFor(v);
  for (let k = 0; k < dirs.length; k++) {
    const d = dirs[k];
    const land = JP[sq * 4 + d];
    if (land < 0) continue;
    const over = NB[sq * 4 + d];
    if (b[over] * sign >= 0 || b[land] !== 0 || caps.includes(over)) continue;
    any = true;
    path.push(land);
    caps.push(over);
    if ((v === 1 || v === -1) && rowOf(land) === crownRow(v)) out.push({ path: path.slice(), caps: caps.slice(), crown: true });
    else jumpsFrom(b, land, v, sign, path, caps, out);
    path.pop();
    caps.pop();
  }
  if (!any && caps.length) out.push({ path: path.slice(), caps: caps.slice(), crown: false });
}

/** All captures for one piece (any length; the move continues until no further jump). */
export function capturesFor(b: Board, sq: number): RawMove[] {
  const v = b[sq];
  if (!v) return [];
  const out: RawMove[] = [];
  b[sq] = 0; // the jumping piece leaves its square (so a king may land back on it)
  jumpsFrom(b, sq, v, v > 0 ? 1 : -1, [sq], [], out);
  b[sq] = v;
  return out;
}

/** Legal moves for the side: captures if any exist (compulsory), else simple moves. */
export function generate(b: Board, side: 0 | 1): RawMove[] {
  const sign = side === 0 ? 1 : -1;
  const caps: RawMove[] = [];
  for (let i = 0; i < 32; i++) if (b[i] * sign > 0) { const c = capturesFor(b, i); for (const m of c) caps.push(m); }
  if (caps.length) return caps;
  const out: RawMove[] = [];
  for (let i = 0; i < 32; i++) {
    const v = b[i];
    if (v * sign <= 0) continue;
    const dirs = dirsFor(v);
    for (let k = 0; k < dirs.length; k++) {
      const to = NB[i * 4 + dirs[k]];
      if (to >= 0 && b[to] === 0) out.push({ path: [i, to], caps: [], crown: (v === 1 || v === -1) && rowOf(to) === crownRow(v) });
    }
  }
  return out;
}

export function hasCapture(b: Board, side: 0 | 1): boolean {
  const sign = side === 0 ? 1 : -1;
  for (let i = 0; i < 32; i++) {
    const v = b[i];
    if (v * sign <= 0) continue;
    const dirs = dirsFor(v);
    for (let k = 0; k < dirs.length; k++) {
      const d = dirs[k];
      const land = JP[i * 4 + d];
      if (land >= 0 && b[land] === 0 && b[NB[i * 4 + d]] * sign < 0) return true;
    }
  }
  return false;
}

/** squares of pieces that are able to capture (to highlight compulsory jumps) */
export function mustCaptureSquares(s: CkState): number[] {
  const out = new Set<number>();
  for (const m of generate(s.board, s.turn)) if (m.caps.length) out.add(m.path[0]);
  return [...out];
}

export function legalRaw(s: CkState): RawMove[] {
  return s.result === -1 ? generate(s.board, s.turn) : [];
}
export function legalMoves(s: CkState): CkMove[] {
  return legalRaw(s).map((m) => ({ path: m.path }));
}

const samePath = (a: number[], b: number[]) => a.length === b.length && a.every((x, i) => x === b[i]);
export function findRaw(s: CkState, m: CkMove): RawMove | undefined {
  return legalRaw(s).find((r) => samePath(r.path, m.path));
}

export const posKey = (b: ArrayLike<number>, turn: number) => {
  let k = turn ? 'L' : 'D';
  for (let i = 0; i < 32; i++) k += 'mMxXo'[b[i] === 1 ? 0 : b[i] === 2 ? 1 : b[i] === -1 ? 2 : b[i] === -2 ? 3 : 4];
  return k;
};

export function notation(m: RawMove): string {
  return m.path.map((x) => x + 1).join(m.caps.length ? 'x' : '-');
}

export function newGame(): CkState {
  const board = initialBoard();
  return { board, turn: 0, ply: 0, quiet: 0, seen: { [posKey(board, 0)]: 1 }, result: -1, log: [] };
}

export function apply(s: CkState, m: CkMove): CkState {
  const raw = findRaw(s, m);
  if (!raw) throw new Error('illegal move');
  const b = s.board.slice();
  const from = raw.path[0], to = raw.path[raw.path.length - 1];
  const v = b[from];
  b[from] = 0;
  for (const c of raw.caps) b[c] = 0;
  b[to] = raw.crown ? 2 * Math.sign(v) : v;
  const isMan = v === 1 || v === -1;
  const irreversible = raw.caps.length > 0 || isMan;
  const turn = (1 - s.turn) as 0 | 1;
  const quiet = irreversible ? 0 : s.quiet + 1;
  const key = posKey(b, turn);
  const seen = irreversible ? {} : { ...s.seen };
  seen[key] = (seen[key] ?? 0) + 1;
  const n: CkState = { board: b, turn, ply: s.ply + 1, quiet, seen, result: -1, log: [...s.log, notation(raw)], last: { path: raw.path } };
  const sign = turn === 0 ? 1 : -1;
  if (!b.some((x) => x * sign > 0)) { n.result = s.turn; n.reason = 'no-pieces'; }
  else if (!generate(b, turn).length) { n.result = s.turn; n.reason = 'no-moves'; }
  else if (quiet >= FORTY_MOVE_PLIES) { n.result = 2; n.reason = 'forty'; }
  else if (seen[key] >= 3) { n.result = 2; n.reason = 'repetition'; }
  return n;
}

/** End the game by agreement (draw) or resignation of `seat`. */
export function finish(s: CkState, how: 'agreed' | 'resign', seat = s.turn): CkState {
  return { ...s, result: how === 'agreed' ? 2 : ((1 - seat) as 0 | 1), reason: how };
}

export function toMove(s: CkState): number {
  return s.result === -1 ? s.turn : -1;
}

export function result(s: CkState): number[] {
  if (s.result === 0) return [1, 0];
  if (s.result === 1) return [0, 1];
  if (s.result === 2) return [0.5, 0.5];
  return [0, 0];
}

export const checkersEngine: MatchEngine<CkState, CkMove> = {
  id: 'checkers',
  init: () => newGame(),
  toMove,
  legalMoves,
  apply,
  isOver: (s) => s.result !== -1,
  result,
  viewFor: (s) => s,
};

/** Build a state from a custom position (for the tutorial and tests). */
export function fromPosition(board: number[], turn: 0 | 1 = 0): CkState {
  return { board: board.slice(), turn, ply: 0, quiet: 0, seen: { [posKey(board, turn)]: 1 }, result: -1, log: [] };
}
/** Board from lists of standard square numbers (1..32). */
export function boardFrom(p: { dm?: number[]; dk?: number[]; lm?: number[]; lk?: number[] }): number[] {
  const b = new Array(32).fill(0);
  for (const x of p.dm ?? []) b[x - 1] = 1;
  for (const x of p.dk ?? []) b[x - 1] = 2;
  for (const x of p.lm ?? []) b[x - 1] = -1;
  for (const x of p.lk ?? []) b[x - 1] = -2;
  return b;
}

export function countPieces(b: number[]) {
  let dm = 0, dk = 0, lm = 0, lk = 0;
  for (const v of b) { if (v === 1) dm++; else if (v === 2) dk++; else if (v === -1) lm++; else if (v === -2) lk++; }
  return { dm, dk, lm, lk };
}
