/**
 * Glicko-2 rating system (Mark Glickman, "Example of the Glicko-2 system", 2013 revision).
 * http://www.glicko.net/glicko/glicko2.pdf
 * We rate one game at a time (a rating period of one game), which is common for casual apps.
 * Also exports a classic Elo update for the explainer page.
 */
export interface Glicko {
  rating: number; // r, Glicko scale (starts 1500)
  rd: number; // rating deviation (starts 350)
  vol: number; // volatility sigma (starts 0.06)
  games: number;
}

export const DEFAULT_GLICKO: Glicko = { rating: 1500, rd: 350, vol: 0.06, games: 0 };
const SCALE = 173.7178;
const TAU = 0.5;

const g = (phi: number) => 1 / Math.sqrt(1 + (3 * phi * phi) / (Math.PI * Math.PI));
const E = (mu: number, muj: number, phij: number) => 1 / (1 + Math.exp(-g(phij) * (mu - muj)));

export interface Opponent {
  rating: number;
  rd: number;
  score: number; // 1 win, 0.5 draw, 0 loss
}

export function glickoUpdate(p: Glicko, results: Opponent[]): Glicko {
  const mu = (p.rating - 1500) / SCALE;
  const phi = p.rd / SCALE;
  if (results.length === 0) {
    const phiStar = Math.sqrt(phi * phi + p.vol * p.vol);
    return { ...p, rd: Math.min(350, phiStar * SCALE) };
  }
  let vInv = 0;
  let deltaSum = 0;
  for (const o of results) {
    const muj = (o.rating - 1500) / SCALE;
    const phij = o.rd / SCALE;
    const e = E(mu, muj, phij);
    vInv += g(phij) ** 2 * e * (1 - e);
    deltaSum += g(phij) * (o.score - e);
  }
  const v = 1 / vInv;
  const delta = v * deltaSum;

  // Step 5: new volatility via Illinois algorithm
  const a = Math.log(p.vol * p.vol);
  const f = (x: number) => {
    const ex = Math.exp(x);
    return (ex * (delta * delta - phi * phi - v - ex)) / (2 * (phi * phi + v + ex) ** 2) - (x - a) / (TAU * TAU);
  };
  let A = a;
  let B: number;
  if (delta * delta > phi * phi + v) B = Math.log(delta * delta - phi * phi - v);
  else {
    let k = 1;
    while (f(a - k * TAU) < 0) k++;
    B = a - k * TAU;
  }
  let fA = f(A);
  let fB = f(B);
  for (let i = 0; i < 100 && Math.abs(B - A) > 1e-6; i++) {
    const C = A + ((A - B) * fA) / (fB - fA);
    const fC = f(C);
    if (fC * fB <= 0) {
      A = B;
      fA = fB;
    } else fA /= 2;
    B = C;
    fB = fC;
  }
  const newVol = Math.exp(A / 2);
  const phiStar = Math.sqrt(phi * phi + newVol * newVol);
  const newPhi = 1 / Math.sqrt(1 / (phiStar * phiStar) + 1 / v);
  const newMu = mu + newPhi * newPhi * deltaSum;
  return {
    rating: newMu * SCALE + 1500,
    rd: Math.max(30, newPhi * SCALE),
    vol: newVol,
    games: p.games + results.length,
  };
}

/** Expected score in classic Elo. */
export function eloExpected(ra: number, rb: number): number {
  return 1 / (1 + 10 ** ((rb - ra) / 400));
}
export function eloUpdate(ra: number, rb: number, score: number, k = 32): number {
  return ra + k * (score - eloExpected(ra, rb));
}

/** A rating shown to the family: rounded, with a "provisional" flag while RD is high. */
export function displayRating(gl: Glicko): { value: number; provisional: boolean; range: [number, number] } {
  return {
    value: Math.round(gl.rating),
    provisional: gl.rd > 110,
    range: [Math.round(gl.rating - 2 * gl.rd), Math.round(gl.rating + 2 * gl.rd)],
  };
}
