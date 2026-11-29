/**
 * Bots, cube decisions and move analysis. Pure functions (the worker wraps them; tests call them directly).
 */
import type { Pos, Step } from './core';
import { legalPlays } from './core';
import { Encoder, Net, netProbs, type NetJSON, type NetPair } from './nn';
import { heuristicProbs } from './heuristic';
import { analyseCube, outcomeValues, equity, type CubeAnalysis, type MatchCtx, type Values } from './cube';
import { preRoll, rankPlays, analysePlay, type EvalFn, type MoveAnalysis, type Ranked } from './search';
import { type BgMove, type BgState, type Seat, canDouble, isMatch, posFor, other } from './engine';
import weights from './weights.json';

let nets: NetPair | null = null;
const enc = new Encoder();
function getNets(): NetPair {
  if (!nets) {
    const w = weights as unknown as { contact: NetJSON; race: NetJSON };
    nets = { contact: Net.fromJSON(w.contact), race: Net.fromJSON(w.race) };
  }
  return nets;
}
export const netEval: EvalFn = (p) => netProbs(getNets(), enc, p);
export const heurEval: EvalFn = heuristicProbs;
/** the strongest evaluator, used for analysis, hints and the top bots */
export const strongEval: EvalFn = netEval;

export type LevelId = 'novice' | 'casual' | 'club' | 'expert' | 'master';
export interface LevelSpec {
  ev: 'heur' | 'net';
  /** checker-play search depth */
  depth: number;
  widths?: number[];
  /** sd of gaussian noise added to each play's equity */
  noise: number;
  /** chance of picking a random legal play */
  wild: number;
  /** cube decisions: pre-roll search depth (-1 = crude rule of thumb) */
  cubeDepth: number;
  /** noise on cube equities */
  cubeNoise: number;
}
export const LEVELS: Record<LevelId, LevelSpec> = {
  novice: { ev: 'heur', depth: 0, noise: 0.25, wild: 0.3, cubeDepth: -1, cubeNoise: 0 },
  casual: { ev: 'heur', depth: 0, noise: 0.06, wild: 0.04, cubeDepth: 0, cubeNoise: 0.08 },
  club: { ev: 'net', depth: 0, noise: 0.03, wild: 0, cubeDepth: 0, cubeNoise: 0.03 },
  expert: { ev: 'net', depth: 1, widths: [6], noise: 0, wild: 0, cubeDepth: 1, cubeNoise: 0 },
  master: { ev: 'net', depth: 2, widths: [6, 3], noise: 0, wild: 0, cubeDepth: 1, cubeNoise: 0 },
};
const evalOf = (l: LevelSpec) => (l.ev === 'net' ? netEval : heurEval);

/** match context for a seat (null for a money game) */
export function matchCtx(s: BgState, seat: Seat): MatchCtx | null {
  if (!isMatch(s)) return null;
  const L = s.opts.matchLength;
  return { myAway: L - s.score[seat], oppAway: L - s.score[other(seat)], cube: s.cube.value, postCrawford: s.crawfordDone };
}
/** outcome values for seat (units of the current cube) */
export function valuesFor(s: BgState, seat: Seat): Values {
  const jacobyCentered = !isMatch(s) && s.opts.jacoby && s.cube.owner === -1;
  return outcomeValues(matchCtx(s, seat), jacobyCentered);
}

function gauss(rng: () => number) {
  const u = Math.max(1e-9, rng());
  return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * rng());
}

export function choosePlay(s: BgState, level: LevelId, rng: () => number): Step[] {
  const L = LEVELS[level];
  const pos = posFor(s, s.turn);
  const [a, b] = s.dice;
  const plays = legalPlays(pos, a, b);
  if (plays.length === 1) return plays[0].steps;
  if (L.wild && rng() < L.wild) return plays[Math.floor(rng() * plays.length)].steps;
  const v = valuesFor(s, s.turn);
  const ranked = rankPlays(evalOf(L), pos, a, b, v, L.depth, L.widths);
  if (!L.noise) return ranked[0].steps;
  let best = ranked[0];
  let bestE = -Infinity;
  for (const r of ranked) {
    const e = r.eq + gauss(rng) * L.noise;
    if (e > bestE) { bestE = e; best = r; }
  }
  return best.steps;
}

/** Cube analysis for `seat` (the player on roll, considering a double) using an evaluator and depth. */
export function cubeAnalysis(s: BgState, seat: Seat, ev: EvalFn = strongEval, depth = 1): CubeAnalysis {
  const pos = posFor(s, seat);
  const v = valuesFor(s, seat);
  const r = preRoll(ev, pos, depth, v, true);
  const owner = s.cube.owner === -1 ? 'centre' : 'me';
  return analyseCube(r, matchCtx(s, seat), owner, !isMatch(s) && s.opts.jacoby);
}

/** Rough pre-roll win chance, for the novice's rule of thumb. */
function crudeWin(s: BgState, seat: Seat): number {
  return heurEval(posFor(s, seat))[0];
}

export function botMove(s: BgState, level: LevelId, rng: () => number): BgMove {
  const L = LEVELS[level];
  if (s.phase === 'move') return { t: 'play', steps: choosePlay(s, level, rng) };
  if (s.phase === 'decide') {
    const seat = s.turn;
    if (!canDouble(s, seat)) return { t: 'roll' };
    // post-Crawford: the trailer should double at once
    if (isMatch(s) && s.crawfordDone && s.opts.matchLength - s.score[other(seat)] === 1 && s.cube.value === 1 && L.cubeDepth >= 0) return { t: 'double' };
    if (L.cubeDepth < 0) return crudeWin(s, seat) > 0.74 && rng() < 0.7 ? { t: 'double' } : { t: 'roll' };
    const c = cubeAnalysis(s, seat, evalOf(L), L.cubeDepth);
    const n = L.cubeNoise ? gauss(rng) * L.cubeNoise : 0;
    return Math.min(c.doubleTake, c.doublePass) > c.noDouble + n ? { t: 'double' } : { t: 'roll' };
  }
  if (s.phase === 'offered') {
    const doubler = s.turn;
    const taker = other(doubler);
    if (L.cubeDepth < 0) return crudeWin(s, taker) > 0.18 || rng() < 0.3 ? { t: 'take' } : { t: 'drop' };
    // post-Crawford doubles from the trailer are almost always takes for the leader
    const c = cubeAnalysis(s, doubler, evalOf(L), L.cubeDepth);
    const n = L.cubeNoise ? gauss(rng) * L.cubeNoise : 0;
    return c.doubleTake < c.doublePass + n ? { t: 'take' } : { t: 'drop' };
  }
  if (s.phase === 'gameOver') return { t: 'next' };
  throw new Error('bot has nothing to do in phase ' + s.phase);
}

// ---------------- analysis of the human's decisions ----------------

/** Thresholds (equity, units of the current cube, cubeless for checker play). */
export const ERROR_T = 0.04;
export const BLUNDER_T = 0.1;

export interface PlayReview {
  kind: 'play';
  loss: number;
  dice: number[];
  played: string;
  best: string;
  bestSteps: Step[];
  before: Pos;
}
export interface CubeReview {
  kind: 'cube';
  loss: number;
  action: 'double' | 'no double' | 'take' | 'drop';
  bestAction: string;
  before: Pos;
  /** true if this decision should count toward "moves checked" */
  counted: boolean;
}
export type Review = PlayReview | CubeReview;

export function analyseHumanPlay(s: BgState, steps: Step[], depth = 1): MoveAnalysis {
  const pos = posFor(s, s.turn);
  return analysePlay(strongEval, pos, s.dice[0], s.dice[1], steps, valuesFor(s, s.turn), depth);
}

/**
 * The human's cube action. `s` is the state BEFORE the action; seat is the human.
 * 'double' / 'no double' in phase decide (human on roll); 'take' / 'drop' in phase offered.
 */
export function analyseHumanCube(s: BgState, seat: Seat, action: CubeReview['action']): CubeReview {
  const doubler = s.phase === 'offered' ? other(seat) : seat;
  const c = cubeAnalysis(s, doubler, strongEval, 1);
  const before = structuredClone(posFor(s, seat));
  if (action === 'take' || action === 'drop') {
    // from the doubler's view: taker wants the smaller of DT and DP
    const best = c.doubleTake < c.doublePass ? 'take' : 'drop';
    const chosen = action === 'take' ? c.doubleTake : c.doublePass;
    const loss = Math.max(0, chosen - Math.min(c.doubleTake, c.doublePass));
    return { kind: 'cube', loss, action, bestAction: best, before, counted: true };
  }
  const dbl = Math.min(c.doubleTake, c.doublePass);
  const bestEq = Math.max(dbl, c.noDouble);
  const chosen = action === 'double' ? dbl : c.noDouble;
  const loss = Math.max(0, bestEq - chosen);
  const bestAction = dbl > c.noDouble ? 'double' : c.tooGood ? 'no double (too good: play on for the gammon)' : 'no double';
  // a "no double" only counts as a decision when doubling was right or close
  const counted = action === 'double' || dbl > c.noDouble - 0.05;
  return { kind: 'cube', loss, action, bestAction, before, counted };
}

export function rankForHint(s: BgState, depth = 1): Ranked[] {
  const pos = posFor(s, s.turn);
  return rankPlays(strongEval, pos, s.dice[0], s.dice[1], valuesFor(s, s.turn), depth, [5]);
}

export { equity };
