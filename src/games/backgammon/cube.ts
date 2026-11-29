/**
 * Equity, match equity and doubling-cube decisions.
 *
 * Probabilities are always the 5-vector [win, winG+, winBG, loseG+, loseBG] for the player concerned.
 * "Outcome values" say what each result is worth to that player in units of the current cube
 * (money: 1/2/3 points; Jacoby with a centred cube: gammons count 1; match: normalised match-winning chances).
 */

/** [win1, win2, win3, lose1, lose2, lose3] in units of one game at the current cube (win1 = 1, lose1 = -1) */
export type Values = [number, number, number, number, number, number];

export const MONEY: Values = [1, 2, 3, -1, -2, -3];
export const NO_GAMMONS: Values = [1, 1, 1, -1, -1, -1];

export function equity(r: number[], v: Values = MONEY): number {
  const w = r[0], wg = r[1], wb = r[2], lg = r[3], lb = r[4];
  const l = 1 - w;
  return (w - wg) * v[0] + (wg - wb) * v[1] + wb * v[2] + (l - lg) * v[3] + (lg - lb) * v[4] + lb * v[5];
}
export const invert = (r: number[]): number[] => [1 - r[0], r[3], r[4], r[1], r[2]];

// ---------------- Match equity table ----------------
/**
 * MET[i][j] = chance that a player needing i points beats one needing j points (pre-Crawford).
 * Built by dynamic programming from a simple model (each game: 50% wins; of all games, 38% single,
 * 11% gammon, 1% backgammon per side), with the Crawford game played cubeless and post-Crawford games
 * where the trailer doubles at once. It lands within a few percent of the published Rockwell-Kazaross table,
 * which is plenty for gammon values and take points at these short match lengths.
 */
const PS = 0.38, PG = 0.11, PB = 0.01;
const MAXN = 25;
function buildMet() {
  // post-Crawford: leader needs 1. trailer needs j. T[j] = trailer's chance.
  const T: number[] = [1];
  for (let j = 1; j <= MAXN; j++) {
    const t = (k: number) => (j - k <= 0 ? 1 : T[j - k]);
    // trailer doubles immediately; cube 2 (if trailer needs just 1, there's no point doubling)
    T[j] = j === 1 ? 0.5 : PS * t(2) + PG * t(4) + PB * t(6);
  }
  // Crawford game: leader needs 1, trailer needs j, cubeless; if trailer wins, go post-Crawford
  const C: number[] = [0];
  for (let j = 1; j <= MAXN; j++) {
    const t = (k: number) => (j - k <= 0 ? 1 : T[j - k]);
    C[j] = 1 - (PS * t(1) + PG * t(2) + PB * t(3)); // leader's chance
  }
  const M: number[][] = [];
  for (let i = 0; i <= MAXN; i++) M.push(new Array(MAXN + 1).fill(0));
  const get = (i: number, j: number): number => {
    if (i <= 0) return 1;
    if (j <= 0) return 0;
    if (i === 1 && j === 1) return 0.5;
    if (i === 1) return C[j];
    if (j === 1) return 1 - C[i];
    return M[i][j];
  };
  // a cube-aware touch: before Crawford, assume games are typically played for 2 once the cube is turned
  // (about 60% of pre-Crawford games see a double/take). Cubeless and doubled outcomes are mixed.
  const mix = 0.55;
  for (let s = 4; s <= 2 * MAXN; s++)
    for (let i = 2; i <= MAXN; i++) {
      const j = s - i;
      if (j < 2 || j > MAXN) continue;
      const one = PS * get(i - 1, j) + PG * get(i - 2, j) + PB * get(i - 3, j)
        + PS * get(i, j - 1) + PG * get(i, j - 2) + PB * get(i, j - 3);
      const two = PS * get(i - 2, j) + PG * get(i - 4, j) + PB * get(i - 6, j)
        + PS * get(i, j - 2) + PG * get(i, j - 4) + PB * get(i, j - 6);
      M[i][j] = (1 - mix) * one + mix * two;
    }
  return { get, T };
}
const MET = buildMet();

/** Chance that a player needing `a` points wins against one needing `b`. crawford/postCrawford adjust 1-away. */
export function met(a: number, b: number, postCrawford = false): number {
  if (a <= 0) return 1;
  if (b <= 0) return 0;
  if (postCrawford) {
    if (a === 1 && b === 1) return 0.5;
    if (a === 1) return 1 - MET.T[b];
    if (b === 1) return MET.T[a];
  }
  return MET.get(a, b);
}

export interface MatchCtx {
  /** points I still need, points opponent needs (0 = money game) */
  myAway: number;
  oppAway: number;
  /** cube value now */
  cube: number;
  /** Crawford already happened (so a 1-away score is post-Crawford) */
  postCrawford: boolean;
}

/** Outcome values (normalised to the given cube) plus the MWC scale: mwc = mid + half * equity. Money: mid 0, half = cube units. */
export function outcomeScale(m: MatchCtx | null, jacobyCentered = false, cube = m?.cube ?? 1): { v: Values; mid: number; half: number } {
  if (!m) return { v: jacobyCentered ? NO_GAMMONS : MONEY, mid: 0, half: cube };
  const pc = m.postCrawford || m.myAway === 1 || m.oppAway === 1;
  const w = (k: number) => met(m.myAway - k * cube, m.oppAway, pc);
  const l = (k: number) => met(m.myAway, m.oppAway - k * cube, pc);
  const mid = (w(1) + l(1)) / 2;
  const half = Math.max(1e-6, (w(1) - l(1)) / 2);
  const n = (x: number) => (x - mid) / half;
  return { v: [n(w(1)), n(w(2)), n(w(3)), n(l(1)), n(l(2)), n(l(3))], mid, half };
}
/** Outcome values for the current context, in units of the current cube. */
export function outcomeValues(m: MatchCtx | null, jacobyCentered = false): Values {
  return outcomeScale(m, jacobyCentered).v;
}

// ---------------- Cubeful equity (Janowski) ----------------
/** cube efficiency: how "live" the cube is (0 dead, 1 perfectly efficient). 0.68 is the classic money value. */
export const CUBE_X = 0.68;

function avgWinLoss(r: number[], v: Values): { p: number; W: number; L: number } {
  const p = Math.min(0.9999, Math.max(0.0001, r[0]));
  const winVal = (r[0] - r[1]) * v[0] + (r[1] - r[2]) * v[1] + r[2] * v[2];
  const l = 1 - r[0];
  const loseVal = -((l - r[3]) * v[3] + (r[3] - r[4]) * v[4] + r[4] * v[5]);
  return { p, W: winVal / p, L: loseVal / (1 - p) };
}

/**
 * Cubeful equity (units of the current cube) for the player with probabilities r.
 * owner: 'centre', 'me' or 'opp'. x = cube efficiency. canRedouble=false gives a dead cube for that side.
 */
export function cubeful(r: number[], v: Values, owner: 'centre' | 'me' | 'opp', x = CUBE_X): number {
  const { p, W, L } = avgWinLoss(r, v);
  const dead = p * W - (1 - p) * L;
  // live-cube take points (Janowski)
  const tpMe = (L - 0.5) / (W + L + 0.5); // my take point (as my win chance)
  const cpMe = (L + 1) / (W + L + 0.5); // my cash point
  let live: number;
  if (owner === 'centre') {
    if (p <= tpMe) live = -1;
    else if (p >= cpMe) live = 1;
    else live = -1 + (2 * (p - tpMe)) / (cpMe - tpMe);
  } else if (owner === 'me') {
    if (p >= cpMe) live = 1;
    else live = -L + ((1 + L) * p) / cpMe;
  } else {
    if (p <= tpMe) live = -1;
    else live = -1 + ((W + 1) * (p - tpMe)) / (1 - tpMe);
  }
  return x * live + (1 - x) * dead;
}

export interface CubeAnalysis {
  /** equities in units of the current cube, from the doubler's side */
  noDouble: number;
  doubleTake: number;
  doublePass: number;
  /** best action for the doubler */
  shouldDouble: boolean;
  /** best response for the taker */
  shouldTake: boolean;
  /** "too good": better to play on for the gammon */
  tooGood: boolean;
}

/**
 * Analyse a cube decision for the player on roll with pre-roll probabilities r.
 * owner: who holds the cube now ('centre' or 'me'). In a match, `m` gives the score; a post-Crawford trailer
 * and the opponent's redouble chances are handled through the outcome values and a deader cube.
 */
export function analyseCube(r: number[], m: MatchCtx | null, owner: 'centre' | 'me', jacoby = false): CubeAnalysis {
  const c = m?.cube ?? 1;
  const now = outcomeScale(m, jacoby && owner === 'centre', c);
  const dbl = outcomeScale(m, false, 2 * c);
  // In a match the cube loses its life as it approaches the match length.
  let x = CUBE_X;
  let xd = CUBE_X;
  if (m) {
    x = m.myAway <= c || m.oppAway <= c ? 0 : 0.6;
    xd = m.myAway <= 2 * c || m.oppAway <= 2 * c || m.postCrawford ? 0 : 0.6;
  }
  // everything in "MWC" (money: points), then back to units of the current cube
  const toNow = (mwc: number) => (mwc - now.mid) / now.half;
  const noDouble = cubeful(r, now.v, owner, x);
  const doubleTake = toNow(dbl.mid + dbl.half * cubeful(r, dbl.v, 'opp', xd));
  const doublePass = now.v[0];
  const doubleBest = Math.min(doubleTake, doublePass);
  const shouldDouble = doubleBest > noDouble + 1e-9;
  const shouldTake = doubleTake < doublePass;
  return { noDouble, doubleTake, doublePass, shouldDouble, shouldTake, tooGood: !shouldDouble && noDouble >= doublePass };
}
