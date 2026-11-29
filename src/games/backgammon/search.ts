/**
 * Search: n-ply expectimax over the 21 rolls, play ranking, and analysis of a player's move.
 *
 * All values are from the ROOT player's point of view. Outcome values v (see cube.ts) are zero-sum
 * (money points, or normalised match-winning chances), so the opponent simply minimises our equity.
 */
import { type Pos, type Play, type Step, flip, genPlays, legalPlays, winKind, ROLLS, posKey, applySteps } from './core';
import { equity, invert, type Values } from './cube';

/** Probabilities for the player on roll in `p`. */
export type EvalFn = (p: Pos) => number[];

/** Probabilities for the player who just moved to `after` (their perspective), at 0 ply. */
export function afterProbs0(ev: EvalFn, after: Pos): number[] {
  const k = winKind(after.me, after.opp);
  if (k) return [1, k >= 2 ? 1 : 0, k >= 3 ? 1 : 0, 0, 0];
  return invert(ev(flip(after)));
}

export interface SearchOpts {
  /** keep at most this many candidates at each deeper ply (by the shallower estimate) */
  prune: number;
}
const DEFAULT_SEARCH: SearchOpts = { prune: 3 };

/**
 * Pre-roll probabilities for the player on roll at the given depth.
 * depth 0: the evaluator. depth d: average over the 21 rolls of the best play's value at depth d-1.
 * rootOnRoll says whether the on-roll player is the root player (whose values v are used).
 */
export function preRoll(ev: EvalFn, p: Pos, depth: number, v: Values, rootOnRoll: boolean, so = DEFAULT_SEARCH): number[] {
  if (depth <= 0) return ev(p);
  const acc = [0, 0, 0, 0, 0];
  for (const [a, b, w] of ROLLS) {
    const r = bestAfter(ev, p, a, b, depth - 1, v, rootOnRoll, so);
    for (let k = 0; k < 5; k++) acc[k] += r[k] * w;
  }
  for (let k = 0; k < 5; k++) acc[k] /= 36;
  return acc;
}

/** value (mover-perspective probs) of a play, searching `depth` more plies after it */
export function afterProbs(ev: EvalFn, after: Pos, depth: number, v: Values, moverIsRoot: boolean, so = DEFAULT_SEARCH): number[] {
  const k = winKind(after.me, after.opp);
  if (k) return [1, k >= 2 ? 1 : 0, k >= 3 ? 1 : 0, 0, 0];
  return invert(preRoll(ev, flip(after), depth, v, !moverIsRoot, so));
}

/** the mover's equity of mover-perspective probs r, measured with the root's values */
function moverEq(r: number[], v: Values, moverIsRoot: boolean): number {
  return moverIsRoot ? equity(r, v) : -equity(invert(r), v);
}

/** best play's probs (mover perspective) for a roll, searching `depth` plies after the play */
function bestAfter(ev: EvalFn, p: Pos, a: number, b: number, depth: number, v: Values, isRoot: boolean, so: SearchOpts): number[] {
  const plays = genPlays(p, a, b);
  if (!plays.length) return afterProbs(ev, p, depth, v, isRoot, so);
  let cands = plays.map((pl) => pl.pos);
  if (depth > 0 && cands.length > so.prune) {
    cands = cands
      .map((pos) => ({ pos, e: moverEq(afterProbs0(ev, pos), v, isRoot) }))
      .sort((x, y) => y.e - x.e)
      .slice(0, so.prune)
      .map((x) => x.pos);
  }
  let best: number[] | null = null;
  let bestE = -Infinity;
  for (const pos of cands) {
    const r = depth > 0 ? afterProbs(ev, pos, depth, v, isRoot, so) : afterProbs0(ev, pos);
    const e = moverEq(r, v, isRoot);
    if (e > bestE) { bestE = e; best = r; }
  }
  return best!;
}

export interface Ranked {
  steps: Step[];
  pos: Pos;
  probs: number[];
  eq: number;
  /** ply this candidate was evaluated at */
  ply: number;
}

/**
 * Rank all legal plays for the root player. Plays are scored at 0 ply, then the best `widths[d-1]`
 * are re-scored at ply d, up to depth. Returned sorted best first (deeper plies first).
 */
export function rankPlays(ev: EvalFn, p: Pos, a: number, b: number, v: Values, depth: number, widths = [6, 3, 2], keep?: Pos[]): Ranked[] {
  const plays: Play[] = legalPlays(p, a, b);
  let list: Ranked[] = plays.map((pl) => {
    const probs = afterProbs0(ev, pl.pos);
    return { steps: pl.steps, pos: pl.pos, probs, eq: equity(probs, v), ply: 0 };
  });
  list.sort((x, y) => y.eq - x.eq);
  const keepKeys = new Set((keep ?? []).map(posKey));
  for (let d = 1; d <= depth; d++) {
    const w = widths[Math.min(d - 1, widths.length - 1)];
    const top = list.filter((x, i) => (i < w && list[0].eq - x.eq < 0.25) || keepKeys.has(posKey(x.pos)));
    for (const r of top) {
      r.probs = afterProbs(ev, r.pos, d, v, true);
      r.eq = equity(r.probs, v);
      r.ply = d;
    }
    list.sort((x, y) => y.ply - x.ply || y.eq - x.eq);
  }
  return list;
}

export interface MoveAnalysis {
  /** equity lost by the play actually made (>= 0), in units of the current cube */
  loss: number;
  best: Ranked;
  played: Ranked;
  /** top few alternatives (best first) */
  top: Ranked[];
}

/** Compare a played move with the best available. Every candidate compared is evaluated at the same ply. */
export function analysePlay(ev: EvalFn, p: Pos, a: number, b: number, steps: Step[], v: Values, depth = 1): MoveAnalysis {
  const after = genPlays(p, a, b);
  const found = steps.length ? after.find((pl) => sameSteps(pl.steps, steps)) : undefined;
  const playedPos: Pos = found ? found.pos : applySteps(p, steps);
  const ranked = rankPlays(ev, p, a, b, v, depth, [5, 3, 2], [playedPos]);
  const k = posKey(playedPos);
  const played = ranked.find((r) => posKey(r.pos) === k) ?? ranked[ranked.length - 1];
  const best = ranked[0];
  const loss = Math.max(0, best.eq - played.eq);
  return { loss, best, played, top: ranked.slice(0, 4) };
}

function sameSteps(a: Step[], b: Step[]) {
  return a.length === b.length && a.every((s, i) => s[0] === b[i][0] && s[1] === b[i][1]);
}
