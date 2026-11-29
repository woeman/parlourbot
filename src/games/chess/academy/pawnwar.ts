/**
 * Pawn Wars: only pawns, no kings. Pawns move and capture as in chess (two-step first move, en passant).
 * You win by reaching the far rank first, by capturing every enemy pawn, or when your opponent cannot
 * move on their turn (house rule, see academy/SOURCES.md). Pure logic plus a small alpha-beta bot and an
 * exact solver for the tests.
 */
import { sqIndex, sqName, type Sq } from '../engine';

export interface PawnState {
  /** 1 white pawn, -1 black pawn, 0 empty; a1 = 0 */
  b: number[];
  side: 1 | -1;
  /** en-passant target square index or -1 */
  ep: number;
  /** winner once decided */
  winner?: 1 | -1;
}
export interface PawnMove { from: number; to: number; ep?: boolean }

export function pawnStart(white: Sq[], black: Sq[], side: 1 | -1 = 1): PawnState {
  const b = new Array(64).fill(0);
  for (const s of white) b[sqIndex(s)] = 1;
  for (const s of black) b[sqIndex(s)] = -1;
  return { b, side, ep: -1 };
}

export function pawnMoves(st: PawnState): PawnMove[] {
  if (st.winner) return [];
  const out: PawnMove[] = [];
  const us = st.side, fwd = us === 1 ? 8 : -8, startRank = us === 1 ? 1 : 6;
  for (let s = 0; s < 64; s++) {
    if (st.b[s] !== us) continue;
    const t = s + fwd;
    if (t < 0 || t > 63) continue;
    if (!st.b[t]) {
      out.push({ from: s, to: t });
      if ((s >> 3) === startRank && !st.b[t + fwd]) out.push({ from: s, to: t + fwd });
    }
    for (const df of [-1, 1]) {
      const f = (s & 7) + df;
      if (f < 0 || f > 7) continue;
      const c = t + df;
      if (st.b[c] === -us) out.push({ from: s, to: c });
      else if (c === st.ep) out.push({ from: s, to: c, ep: true });
    }
  }
  return out;
}

export function pawnApply(st: PawnState, m: PawnMove): PawnState {
  const b = st.b.slice();
  const us = st.side;
  b[m.to] = us;
  b[m.from] = 0;
  if (m.ep) b[m.to - (us === 1 ? 8 : -8)] = 0;
  const ep = Math.abs(m.to - m.from) === 16 ? (m.from + m.to) / 2 : -1;
  const next: PawnState = { b, side: (-us) as 1 | -1, ep };
  const rank = m.to >> 3;
  if ((us === 1 && rank === 7) || (us === -1 && rank === 0)) next.winner = us;
  else if (!b.some((x) => x === -us)) next.winner = us;
  else if (!pawnMoves(next).length) next.winner = us; // opponent cannot move: they lose
  return next;
}

export const moveName = (m: PawnMove) => sqName(m.from) + sqName(m.to);

/** evaluation from the side to move's view */
function evaluate(st: PawnState): number {
  let sc = 0;
  for (let s = 0; s < 64; s++) {
    const p = st.b[s];
    if (!p) continue;
    const r = s >> 3, f = s & 7;
    const adv = p === 1 ? r - 1 : 6 - r;
    let v = 100 + adv * adv * 6;
    // passed pawn: no enemy pawn ahead on this or neighbouring files
    let passed = true;
    for (let rr = p === 1 ? r + 1 : r - 1; rr >= 0 && rr <= 7; rr += p) {
      for (const ff of [f - 1, f, f + 1]) if (ff >= 0 && ff < 8 && st.b[rr * 8 + ff] === -p) passed = false;
    }
    if (passed) v += 40 + adv * 25;
    sc += v * p;
  }
  return sc * st.side + 10; // small bonus for having the move
}

const WIN = 100000;

function negamax(st: PawnState, depth: number, alpha: number, beta: number, ply: number, nodes: { n: number }): number {
  nodes.n++;
  if (st.winner) return st.winner === st.side ? WIN - ply : -(WIN - ply);
  if (depth <= 0) return evaluate(st);
  const ms = pawnMoves(st);
  // promotions and captures first
  ms.sort((a, b) => score(st, b) - score(st, a));
  let best = -Infinity;
  for (const m of ms) {
    const v = -negamax(pawnApply(st, m), depth - 1, -beta, -alpha, ply + 1, nodes);
    if (v > best) best = v;
    if (v > alpha) alpha = v;
    if (alpha >= beta) break;
  }
  return best;
}
function score(st: PawnState, m: PawnMove): number {
  const r = m.to >> 3;
  return (r === 7 || r === 0 ? 1000 : 0) + (st.b[m.to] || m.ep ? 100 : 0) + (st.side === 1 ? r : 7 - r);
}

/** bot move: alpha-beta to `depth` plies; `noise` adds randomness (centipawns) for weaker levels */
export function pawnBotMove(st: PawnState, depth: number, rng: () => number = Math.random, noise = 0): PawnMove | null {
  const ms = pawnMoves(st);
  if (!ms.length) return null;
  let best: PawnMove = ms[0], bestV = -Infinity;
  const nodes = { n: 0 };
  for (const m of ms) {
    let v = -negamax(pawnApply(st, m), depth - 1, -Infinity, Infinity, 1, nodes);
    if (Math.abs(v) < WIN - 1000) v += (rng() - 0.5) * 2 * noise;
    else v += rng() * 0.5; // vary between equally forced moves
    if (v > bestV) { bestV = v; best = m; }
  }
  return best;
}

/** exact game value for the side to move: 1 win, -1 loss (pawn games always end). Small positions only. */
export function pawnSolve(st: PawnState, memo = new Map<string, number>()): number {
  if (st.winner) return st.winner === st.side ? 1 : -1;
  const key = st.b.join('') + st.side + st.ep;
  const c = memo.get(key);
  if (c !== undefined) return c;
  let v = -1;
  for (const m of pawnMoves(st)) {
    if (-pawnSolve(pawnApply(st, m), memo) === 1) { v = 1; break; }
  }
  memo.set(key, v);
  return v;
}

/** the winning moves for the side to move (exact; small positions only) */
export function pawnWinningMoves(st: PawnState): PawnMove[] {
  const memo = new Map<string, number>();
  return pawnMoves(st).filter((m) => -pawnSolve(pawnApply(st, m), memo) === 1);
}
