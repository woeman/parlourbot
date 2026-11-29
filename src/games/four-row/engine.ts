/**
 * Four in a Row: 7 columns x 6 rows. Pure rules, no DOM.
 * Cells are indexed col * 6 + row, row 0 = bottom.
 * Seat 0 (claret) moves first; seat 1 (ochre) second.
 */
import type { MatchEngine } from '@/core/match';

export const COLS = 7;
export const ROWS = 6;

export interface FourMove {
  col: number;
}

export interface FourState {
  /** 0 = empty, 1 = seat 0, 2 = seat 1 */
  cells: number[];
  /** column sequence played so far */
  moves: number[];
  /** -1 none yet; 0 / 1 winner; 2 draw */
  result: -1 | 0 | 1 | 2;
  /** winning cells (4 or more) when someone has won */
  line: number[];
}

export const idx = (c: number, r: number) => c * ROWS + r;

export function newGame(): FourState {
  return { cells: new Array(COLS * ROWS).fill(0), moves: [], result: -1, line: [] };
}

export function height(s: FourState, c: number): number {
  let h = 0;
  while (h < ROWS && s.cells[idx(c, h)] !== 0) h++;
  return h;
}

export function toMove(s: FourState): number {
  return s.result === -1 ? s.moves.length % 2 : -1;
}

export function canPlay(s: FourState, c: number): boolean {
  return s.result === -1 && c >= 0 && c < COLS && Number.isInteger(c) && s.cells[idx(c, ROWS - 1)] === 0;
}

export function legalMoves(s: FourState): FourMove[] {
  const out: FourMove[] = [];
  for (let c = 0; c < COLS; c++) if (canPlay(s, c)) out.push({ col: c });
  return out;
}

const DIRS: [number, number][] = [[1, 0], [0, 1], [1, 1], [1, -1]];

/** All cells in a run of 4+ through (c, r) for player v, or [] if none. */
export function lineThrough(cells: number[], c: number, r: number, v: number): number[] {
  const won: number[] = [];
  for (const [dc, dr] of DIRS) {
    const run = [idx(c, r)];
    for (const sgn of [1, -1]) {
      let cc = c + dc * sgn, rr = r + dr * sgn;
      while (cc >= 0 && cc < COLS && rr >= 0 && rr < ROWS && cells[idx(cc, rr)] === v) {
        run.push(idx(cc, rr));
        cc += dc * sgn; rr += dr * sgn;
      }
    }
    if (run.length >= 4) for (const x of run) if (!won.includes(x)) won.push(x);
  }
  return won;
}

export function apply(s: FourState, m: FourMove): FourState {
  if (!canPlay(s, m.col)) throw new Error('illegal move');
  const seat = s.moves.length % 2;
  const v = seat + 1;
  const r = height(s, m.col);
  const cells = s.cells.slice();
  cells[idx(m.col, r)] = v;
  const moves = [...s.moves, m.col];
  const line = lineThrough(cells, m.col, r, v);
  let result: FourState['result'] = -1;
  if (line.length) result = seat as 0 | 1;
  else if (moves.length === COLS * ROWS) result = 2;
  return { cells, moves, result, line };
}

/** Rebuild a state from a column sequence (e.g. "4453" 1-based digits). */
export function fromSequence(seq: string | number[]): FourState {
  let s = newGame();
  const cols = typeof seq === 'string' ? [...seq].map((d) => Number(d) - 1) : seq;
  for (const c of cols) s = apply(s, { col: c });
  return s;
}

export function result(s: FourState): number[] {
  if (s.result === 0) return [1, 0];
  if (s.result === 1) return [0, 1];
  if (s.result === 2) return [0.5, 0.5];
  return [0, 0];
}

export const fourRowEngine: MatchEngine<FourState, FourMove> = {
  id: 'four-row',
  init: () => newGame(),
  toMove,
  legalMoves,
  apply,
  isOver: (s) => s.result !== -1,
  result,
  viewFor: (s) => s,
};

/** Cell where a disc dropped in column c would land, or -1. */
export function landing(s: FourState, c: number): number {
  const h = height(s, c);
  return h < ROWS ? idx(c, h) : -1;
}
