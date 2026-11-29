/**
 * Tactical motif classifier: given a position and a move, does the move create a fork, pin, skewer or
 * discovered attack? Used by the offline puzzle generator and by the tests that re-check every tactic
 * puzzle, and to word the explanation. Pure functions over engine.Position.
 */
import { Position, RAYS, KNIGHT_TARGETS, KING_TARGETS, sqName, mFrom, mTo, P, N, B, R, Q, K, PIECE_NAMES, pieceTypeOf } from '../engine';

export type Theme = 'fork' | 'pin' | 'skewer' | 'discovered' | 'backrank';
const VAL = [0, 1, 3, 3, 5, 9, 100];
const nm = (code: number) => PIECE_NAMES[pieceTypeOf(code)];

/** squares attacked by the piece on s (pseudo, through the current board) */
export function attacksFrom(pos: Position, s: number): number[] {
  const p = pos.sq[s];
  const a = Math.abs(p);
  const out: number[] = [];
  if (a === P) {
    const f = s & 7, fwd = p > 0 ? 8 : -8;
    if (f > 0 && s + fwd - 1 >= 0 && s + fwd - 1 < 64) out.push(s + fwd - 1);
    if (f < 7 && s + fwd + 1 >= 0 && s + fwd + 1 < 64) out.push(s + fwd + 1);
  } else if (a === N) out.push(...KNIGHT_TARGETS[s]);
  else if (a === K) out.push(...KING_TARGETS[s]);
  else {
    const d0 = a === B ? 4 : 0, d1 = a === R ? 4 : 8;
    for (let d = d0; d < d1; d++) for (const t of RAYS[d][s]) { out.push(t); if (pos.sq[t]) break; }
  }
  return out;
}

export interface MotifInfo {
  theme: Theme;
  /** plain-English sentence about the key move */
  text: string;
  /** squares to mark (targets) */
  targets: string[];
}

function lineDirs(a: number): number[] {
  return a === B ? [4, 5, 6, 7] : a === R ? [0, 1, 2, 3] : a === Q ? [0, 1, 2, 3, 4, 5, 6, 7] : [];
}

/** worth attacking: the king, a more valuable piece, or an undefended piece (of value >= 3) */
function worthy(pos: Position, attackerCode: number, t: number): boolean {
  const q = pos.sq[t];
  const a = Math.abs(q);
  if (a === K) return true;
  if (a < N) return false;
  if (VAL[a] > VAL[Math.abs(attackerCode)]) return true;
  return pos.attackers(t, Math.sign(q)).length === 0;
}

/** classify the motif of `uci` played in `fen` (or null) */
export function classify(fen: string, uci: string): MotifInfo[] {
  const pos = Position.fromFen(fen);
  const m = pos.parseUci(uci);
  if (m == null) return [];
  const us = pos.side;
  const from = mFrom(m), to = mTo(m);
  pos.make(m);
  const mover = pos.sq[to];
  const ma = Math.abs(mover);
  const out: MotifInfo[] = [];
  const W = (s: number) => sqName(s);

  // fork: the moved piece attacks two worthwhile targets
  const hits = attacksFrom(pos, to).filter((t) => pos.sq[t] * us < 0 && worthy(pos, mover, t));
  if (hits.length >= 2) {
    const names = hits.slice(0, 2).map((t) => `the ${nm(pos.sq[t])} on ${W(t)}`);
    out.push({ theme: 'fork', targets: hits.map(W), text: `The ${nm(mover)} on ${W(to)} attacks ${names[0]} and ${names[1]} at once. Only one can be saved.` });
  }

  // pin / skewer along the moved slider's lines
  for (const d of lineDirs(ma)) {
    const ray = RAYS[d][to];
    let first = -1, second = -1;
    for (const t of ray) {
      if (!pos.sq[t]) continue;
      if (first < 0) { first = t; continue; }
      second = t;
      break;
    }
    if (first < 0 || second < 0) continue;
    const A = pos.sq[first], Bc = pos.sq[second];
    if (A * us >= 0 || Bc * us >= 0) continue;
    const aa = Math.abs(A), ba = Math.abs(Bc);
    if (aa !== K && aa >= N && (ba === K || VAL[ba] > VAL[aa]) && VAL[aa] >= 3) {
      out.push({
        theme: 'pin', targets: [W(first), W(second)],
        text: ba === K
          ? `The ${nm(mover)} pins the ${nm(A)} on ${W(first)} to its king: it cannot move without exposing the king.`
          : `The ${nm(mover)} pins the ${nm(A)} on ${W(first)} to the ${nm(Bc)} behind it.`,
      });
    }
    if ((aa === K || (aa === Q && VAL[ba] >= 3 && ba !== Q)) && ba >= N && ba !== K) {
      out.push({
        theme: 'skewer', targets: [W(first), W(second)],
        text: aa === K
          ? `Check from the ${nm(mover)}. The king must step aside, and the ${nm(Bc)} on ${W(second)} behind it is lost.`
          : `The ${nm(mover)} attacks the queen; when she moves away, the ${nm(Bc)} on ${W(second)} behind her falls.`,
      });
    }
  }

  // discovered attack: another of our sliders now sees through `from`
  for (let s = 0; s < 64; s++) {
    const y = pos.sq[s];
    if (y * us <= 0 || s === to) continue;
    const ya = Math.abs(y);
    for (const d of lineDirs(ya)) {
      const ray = RAYS[d][s];
      const i = ray.indexOf(from);
      if (i < 0) continue;
      // squares between s and from must be empty
      if (ray.slice(0, i).some((t) => pos.sq[t])) continue;
      let hit = -1;
      for (const t of ray.slice(i + 1)) { if (pos.sq[t]) { hit = t; break; } }
      if (hit < 0 || pos.sq[hit] * us >= 0 || !worthy(pos, y, hit)) continue;
      const second = pos.inCheck() || hits.length >= 1;
      if (!second) continue;
      const what = Math.abs(pos.sq[hit]) === K ? 'check from' : 'an attack by';
      out.push({
        theme: 'discovered', targets: [W(hit)],
        text: `Moving the ${nm(mover)} uncovers ${what} the ${nm(y)} on ${W(s)} against the ${nm(pos.sq[hit])} on ${W(hit)}. Two threats, one reply.`,
      });
    }
  }
  pos.unmake();
  return out;
}
