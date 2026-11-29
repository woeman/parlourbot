/**
 * Mancala, Kalah rules. Pure logic, no DOM.
 *
 * Pits are numbered counter-clockwise: 0..5 are seat 0's houses (bottom row, left to right),
 * 6 is seat 0's store (right end), 7..12 are seat 1's houses (top row, right to left),
 * 13 is seat 1's store (left end). Sowing runs 0 -> 1 -> ... -> 13 -> 0, skipping the opponent's store.
 */
import type { MatchEngine } from '@/core/match';

export const HOUSES = 6;
export const STORE = [6, 13] as const;

export interface ManOpts {
  /** seeds per house at the start: 3, 4, 5 or 6 */
  seeds: number;
  /** house rule "empty capture": last seed in your own empty house is captured even if the opposite house is empty */
  emptyCapture: boolean;
}
export const DEFAULT_OPTS: ManOpts = { seeds: 4, emptyCapture: false };

export interface ManMove {
  pit: number;
}

export interface SowInfo {
  seat: number;
  pit: number;
  /** every pit a seed was dropped into, in order */
  path: number[];
  extra: boolean;
  /** house the capture came from (opposite), the landing house, and seeds won */
  capture: { from: number; at: number; seeds: number } | null;
  /** seeds swept into each store at the end of the game */
  sweep: [number, number] | null;
}

export interface ManState {
  v: 1;
  opts: ManOpts;
  pits: number[];
  turn: 0 | 1;
  over: boolean;
  moves: number[];
  last: SowInfo | null;
}

export const housesOf = (seat: number) => (seat === 0 ? [0, 1, 2, 3, 4, 5] : [7, 8, 9, 10, 11, 12]);
export const ownerOf = (pit: number) => (pit <= 6 ? 0 : 1);
export const opposite = (pit: number) => 12 - pit;

export function init(opts: Partial<ManOpts> = {}): ManState {
  const o = { ...DEFAULT_OPTS, ...opts };
  const pits = new Array(14).fill(o.seeds);
  pits[6] = 0;
  pits[13] = 0;
  return { v: 1, opts: o, pits, turn: 0, over: false, moves: [], last: null };
}

export function toMove(s: ManState): number {
  return s.over ? -1 : s.turn;
}

export function legalMoves(s: ManState): ManMove[] {
  if (s.over) return [];
  return housesOf(s.turn).filter((p) => s.pits[p] > 0).map((pit) => ({ pit }));
}

export function isLegal(s: ManState, m: ManMove): boolean {
  return !s.over && Number.isInteger(m?.pit) && ownerOf(m.pit) === s.turn && m.pit !== STORE[s.turn] && s.pits[m.pit] > 0;
}

/**
 * Sow in place on a 14-slot array. Returns 1 if the mover gets another turn, 0 otherwise.
 * Fills `info` when given. Does not handle the end-of-game sweep.
 */
export function sowInPlace(p: number[] | Int8Array | Int16Array, pit: number, seat: number, emptyCapture: boolean, info?: SowInfo): number {
  let hand = p[pit];
  p[pit] = 0;
  const skip = STORE[1 - seat];
  let i = pit;
  while (hand > 0) {
    i = (i + 1) % 14;
    if (i === skip) continue;
    p[i]++;
    hand--;
    info?.path.push(i);
  }
  if (i === STORE[seat]) {
    if (info) info.extra = true;
    return 1;
  }
  if (ownerOf(i) === seat && p[i] === 1) {
    const opp = opposite(i);
    if (p[opp] > 0 || emptyCapture) {
      const won = p[opp] + 1;
      if (info) info.capture = { from: opp, at: i, seeds: won };
      p[STORE[seat]] += won;
      p[opp] = 0;
      p[i] = 0;
    }
  }
  return 0;
}

/** True when either side has no seeds left in its houses. */
export function sideEmpty(p: ArrayLike<number>): boolean {
  let a = 0, b = 0;
  for (let k = 0; k < 6; k++) { a += p[k]; b += p[7 + k]; }
  return a === 0 || b === 0;
}

/** Move every seed left in the houses into its owner's store. Returns seeds swept per seat. */
export function sweepInPlace(p: number[] | Int8Array | Int16Array): [number, number] {
  let a = 0, b = 0;
  for (let k = 0; k < 6; k++) { a += p[k]; p[k] = 0; b += p[7 + k]; p[7 + k] = 0; }
  p[6] += a;
  p[13] += b;
  return [a, b];
}

export function apply(s: ManState, m: ManMove): ManState {
  if (!isLegal(s, m)) throw new Error('illegal move');
  const pits = s.pits.slice();
  const info: SowInfo = { seat: s.turn, pit: m.pit, path: [], extra: false, capture: null, sweep: null };
  const again = sowInPlace(pits, m.pit, s.turn, s.opts.emptyCapture, info);
  let over = false;
  if (sideEmpty(pits)) {
    info.sweep = sweepInPlace(pits);
    info.extra = false;
    over = true;
  }
  const turn = (over || !again ? 1 - s.turn : s.turn) as 0 | 1;
  return { v: 1, opts: s.opts, pits, turn, over, moves: [...s.moves, m.pit], last: info };
}

export function winner(s: ManState): number {
  if (!s.over) return -1;
  const a = s.pits[6], b = s.pits[13];
  return a > b ? 0 : b > a ? 1 : 2;
}

export function result(s: ManState): number[] {
  const w = winner(s);
  return w === 0 ? [1, 0] : w === 1 ? [0, 1] : w === 2 ? [0.5, 0.5] : [0, 0];
}

export const mancalaEngine: MatchEngine<ManState, ManMove, Partial<ManOpts>> = {
  id: 'mancala',
  init: (o) => init(o),
  toMove,
  legalMoves,
  apply,
  isOver: (s) => s.over,
  result,
  viewFor: (s) => s,
};
