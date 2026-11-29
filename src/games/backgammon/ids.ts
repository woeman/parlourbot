/**
 * Stable identities for checkers so moves animate: ids[seat][point] is a stack of checker ids
 * (points in that seat's own numbering: 1..24, 25 bar, 0 off).
 */
import type { Side } from './core';
import type { CheckerView } from './Board';

export type IdMap = number[][][];

export function freshIds(board: [Side, Side]): IdMap {
  let n = 0;
  return board.map((s) => s.map((c) => Array.from({ length: c }, () => n++)));
}

export function consistent(map: IdMap, board: [Side, Side]): boolean {
  for (let s = 0; s < 2; s++) for (let p = 0; p < 26; p++) if (map[s][p].length !== board[s][p]) return false;
  return true;
}

export function cloneIds(map: IdMap): IdMap {
  return map.map((s) => s.map((p) => p.slice()));
}

/** move the top checker of `seat` from -> to (own numbering), hitting an opposing blot on `to` */
export function moveId(map: IdMap, seat: 0 | 1, from: number, to: number): void {
  const id = map[seat][from].pop();
  if (id == null) return;
  if (to >= 1 && to <= 24) {
    const o = 1 - seat;
    const op = 25 - to;
    if (map[o][op].length === 1) map[o][25].push(map[o][op].pop()!);
  }
  map[seat][to].push(id);
}

/** seat-0 numbering for display */
export const toView = (seat: 0 | 1, p: number) => (seat === 0 || p === 0 || p === 25 ? p : 25 - p);

export function views(map: IdMap): CheckerView[] {
  const out: CheckerView[] = [];
  for (const seat of [0, 1] as const)
    for (let p = 0; p < 26; p++) {
      const st = map[seat][p];
      st.forEach((id, index) => out.push({ id, seat, point: toView(seat, p), index, count: st.length }));
    }
  out.sort((a, b) => a.id - b.id);
  return out;
}
