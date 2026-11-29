/**
 * Reversi: pure rules, no DOM.
 * Squares are indexed r * 8 + c (r 0 = top row, c 0 = column a).
 * Seat 0 plays the dark discs (value 1) and moves first; seat 1 plays the light discs (value 2).
 * When the player to move has no legal move, `apply` records a pass automatically, so the
 * side to move always has a legal move unless the game is over.
 */
import type { MatchEngine } from '@/core/match';

export const N = 8;
export type Disc = 0 | 1 | 2;

export interface RevMove {
  sq: number;
}

export interface RevState {
  v: 1;
  board: Disc[];
  /** seat to move (0 dark, 1 light) */
  turn: 0 | 1;
  /** squares played in order; -1 marks an automatic pass */
  moves: number[];
  over: boolean;
  /** last square played and the discs it turned over (for animation) */
  last: number;
  flipped: number[];
  /** seat that had to pass after the last move, or -1 */
  passed: number;
}

const DIRS: [number, number][] = [[-1, -1], [-1, 0], [-1, 1], [0, -1], [0, 1], [1, -1], [1, 0], [1, 1]];

export const sqName = (sq: number) => 'abcdefgh'[sq % 8] + String(Math.floor(sq / 8) + 1);

export function newGame(): RevState {
  const board = new Array<Disc>(64).fill(0);
  // standard start: light on d4/e5, dark on e4/d5 (diagonal pairs)
  board[3 * 8 + 3] = 2;
  board[4 * 8 + 4] = 2;
  board[3 * 8 + 4] = 1;
  board[4 * 8 + 3] = 1;
  return { v: 1, board, turn: 0, moves: [], over: false, last: -1, flipped: [], passed: -1 };
}

/** Discs that a disc of `colour` placed on `sq` would turn over (empty if illegal). */
export function flipsFor(board: Disc[], sq: number, colour: Disc): number[] {
  if (board[sq] !== 0) return [];
  const opp = (3 - colour) as Disc;
  const r0 = Math.floor(sq / 8), c0 = sq % 8;
  const out: number[] = [];
  for (const [dr, dc] of DIRS) {
    let r = r0 + dr, c = c0 + dc;
    const run: number[] = [];
    while (r >= 0 && r < 8 && c >= 0 && c < 8 && board[r * 8 + c] === opp) {
      run.push(r * 8 + c);
      r += dr; c += dc;
    }
    if (run.length && r >= 0 && r < 8 && c >= 0 && c < 8 && board[r * 8 + c] === colour) out.push(...run);
  }
  return out;
}

export function legalSquares(board: Disc[], colour: Disc): number[] {
  const out: number[] = [];
  for (let sq = 0; sq < 64; sq++) if (board[sq] === 0 && flipsFor(board, sq, colour).length) out.push(sq);
  return out;
}

export const colourOf = (seat: number): Disc => (seat === 0 ? 1 : 2);

export function toMove(s: RevState): number {
  return s.over ? -1 : s.turn;
}

export function legalMoves(s: RevState): RevMove[] {
  if (s.over) return [];
  return legalSquares(s.board, colourOf(s.turn)).map((sq) => ({ sq }));
}

export function counts(board: Disc[]): [number, number] {
  let a = 0, b = 0;
  for (const d of board) {
    if (d === 1) a++;
    else if (d === 2) b++;
  }
  return [a, b];
}

export function isLegal(s: RevState, m: RevMove): boolean {
  return !s.over && Number.isInteger(m?.sq) && m.sq >= 0 && m.sq < 64 && flipsFor(s.board, m.sq, colourOf(s.turn)).length > 0;
}

export function apply(s: RevState, m: RevMove): RevState {
  if (!isLegal(s, m)) throw new Error('illegal move');
  const me = colourOf(s.turn);
  const flipped = flipsFor(s.board, m.sq, me);
  const board = s.board.slice();
  board[m.sq] = me;
  for (const f of flipped) board[f] = me;
  const moves = [...s.moves, m.sq];
  let turn = (1 - s.turn) as 0 | 1;
  let over = false;
  let passed = -1;
  if (legalSquares(board, colourOf(turn)).length === 0) {
    if (legalSquares(board, me).length === 0) over = true;
    else {
      passed = turn;
      moves.push(-1);
      turn = s.turn;
    }
  }
  return { v: 1, board, turn, moves, over, last: m.sq, flipped, passed };
}

/** Winner seat (0/1), 2 for a draw, -1 if not over. */
export function winner(s: RevState): number {
  if (!s.over) return -1;
  const [a, b] = counts(s.board);
  return a > b ? 0 : b > a ? 1 : 2;
}

export function result(s: RevState): number[] {
  const w = winner(s);
  if (w === 0) return [1, 0];
  if (w === 1) return [0, 1];
  if (w === 2) return [0.5, 0.5];
  return [0, 0];
}

/** Build a position from a 64-char string: '.' empty, 'X' dark, 'O' light (rows top to bottom). */
export function fromString(str: string, turn: 0 | 1 = 0): RevState {
  const clean = str.replace(/\s+/g, '');
  if (clean.length !== 64) throw new Error('need 64 squares');
  const board = [...clean].map((ch) => (ch === 'X' ? 1 : ch === 'O' ? 2 : 0)) as Disc[];
  const s: RevState = { v: 1, board, turn, moves: [], over: false, last: -1, flipped: [], passed: -1 };
  if (!legalSquares(board, colourOf(turn)).length) {
    if (!legalSquares(board, colourOf(1 - turn)).length) s.over = true;
    else s.turn = (1 - turn) as 0 | 1;
  }
  return s;
}

/** Replay a move list (squares; -1 passes are skipped since passes are automatic). */
export function replay(moves: number[]): RevState {
  let s = newGame();
  for (const sq of moves) if (sq >= 0) s = apply(s, { sq });
  return s;
}

export const reversiEngine: MatchEngine<RevState, RevMove> = {
  id: 'reversi',
  init: () => newGame(),
  toMove,
  legalMoves,
  apply,
  isOver: (s) => s.over,
  result,
  viewFor: (s) => s,
};
