/**
 * Klondike draw-1 solver (unlimited redeals). Used to pick "winnable deals only".
 *
 * Model: with draw-one and unlimited passes, every card still in the stock/waste can be reached by turning
 * cards, so the talon is treated as a set any of whose cards may be played. That is exact for draw-1.
 * Depth-first search with: forced safe foundation moves, move ordering (reveal hidden cards first),
 * pruning of pointless shuffles, and a transposition table. A node budget keeps it bounded; deals that
 * hit the budget are simply skipped by the generator (they may be winnable, we just don't promise it).
 */
import type { KState } from './engine';
import { dealGame } from './engine';
import type { Card } from '@/cards/types';

const SUIT_IX: Record<string, number> = { S: 0, H: 1, D: 2, C: 3 };
const enc = (c: Card) => SUIT_IX[c.suit] * 13 + (c.rank - 1);
const rankOf = (c: number) => (c % 13) + 1;
const suitOf = (c: number) => Math.floor(c / 13);
const red = (c: number) => { const s = suitOf(c); return s === 1 || s === 2; };

interface S {
  piles: number[][];
  down: number[];
  talon: number[];
  found: number[]; // count per suit
}

/** A step of a solution. Cards are encoded suit*13 + rank-1 (suits S,H,D,C). 'done' = all face up, finish greedily. */
export type SolverStep =
  | { k: 'pf'; i: number } | { k: 'tf'; c: number } | { k: 'pp'; i: number; n: number; j: number }
  | { k: 'tp'; c: number; j: number } | { k: 'fp'; s: number; j: number } | { k: 'done' };
export interface SolveResult { solved: boolean; exhausted: boolean; nodes: number; path?: SolverStep[] }
export const decodeCard = (c: number) => ({ suit: 'SHDC'[Math.floor(c / 13)], rank: (c % 13) + 1 });

export function solveState(k: KState, maxNodes = 60000): SolveResult {
  const st: S = {
    piles: k.tab.map((p) => [...p.down, ...p.up].map(enc)),
    down: k.tab.map((p) => p.down.length),
    talon: [...k.stock.slice().reverse(), ...k.waste].map(enc),
    found: [0, 0, 0, 0],
  };
  for (const f of k.found) if (f.length) st.found[SUIT_IX[f[0].suit]] = f.length;
  return solve(st, maxNodes);
}

export function solveSeed(seed: number, maxNodes = 60000): SolveResult {
  return solveState(dealGame(seed, 1), maxNodes);
}

function solve(st: S, maxNodes: number): SolveResult {
  const seen = new Set<string>();
  let nodes = 0;
  let aborted = false;
  const { piles, down, talon, found } = st;

  const fits = (c: number, onto: number | undefined) => onto === undefined ? rankOf(c) === 13 : rankOf(onto) === rankOf(c) + 1 && red(onto) !== red(c);
  const canF = (c: number) => found[suitOf(c)] === rankOf(c) - 1;
  const safe = (c: number) => {
    const r = rankOf(c);
    if (r <= 2) return true;
    const s = suitOf(c);
    const o1 = s === 0 || s === 3 ? found[1] : found[0];
    const o2 = s === 0 || s === 3 ? found[2] : found[3];
    return Math.min(o1, o2) >= r - 1;
  };
  const topOf = (i: number) => piles[i][piles[i].length - 1];

  type Undo = () => void;
  const path: SolverStep[] = [];
  let solution: SolverStep[] | undefined;
  const rec = (st: SolverStep, u: Undo): Undo => { path.push(st); return () => { path.pop(); u(); }; };
  const popPile = (i: number, n: number): number[] => {
    const p = piles[i];
    const cards = p.splice(p.length - n, n);
    return cards;
  };
  /** after removing from pile i, flip if needed; returns undo for the flip */
  const flipIfNeeded = (i: number): boolean => {
    if (piles[i].length > 0 && down[i] === piles[i].length) { down[i]--; return true; }
    return false;
  };

  const doPileToF = (i: number): Undo => rec({ k: 'pf', i }, pileToF(i));
  const pileToF = (i: number): Undo => {
    const [c] = popPile(i, 1);
    found[suitOf(c)]++;
    const flipped = flipIfNeeded(i);
    return () => { if (flipped) down[i]++; found[suitOf(c)]--; piles[i].push(c); };
  };
  const doTalonToF = (t: number): Undo => rec({ k: 'tf', c: talon[t] }, talonToF(t));
  const talonToF = (t: number): Undo => {
    const c = talon[t];
    talon.splice(t, 1);
    found[suitOf(c)]++;
    return () => { found[suitOf(c)]--; talon.splice(t, 0, c); };
  };
  const doPileToPile = (i: number, n: number, j: number): Undo => rec({ k: 'pp', i, n, j }, pileToPile(i, n, j));
  const pileToPile = (i: number, n: number, j: number): Undo => {
    const cards = popPile(i, n);
    piles[j].push(...cards);
    const flipped = flipIfNeeded(i);
    return () => { if (flipped) down[i]++; piles[j].splice(piles[j].length - n, n); piles[i].push(...cards); };
  };
  const doTalonToPile = (t: number, j: number): Undo => rec({ k: 'tp', c: talon[t], j }, talonToPile(t, j));
  const talonToPile = (t: number, j: number): Undo => {
    const c = talon[t];
    talon.splice(t, 1);
    piles[j].push(c);
    return () => { piles[j].pop(); talon.splice(t, 0, c); };
  };
  const doFToPile = (s: number, j: number): Undo => rec({ k: 'fp', s, j }, fToPile(s, j));
  const fToPile = (s: number, j: number): Undo => {
    const c = s * 13 + found[s] - 1;
    found[s]--;
    piles[j].push(c);
    return () => { piles[j].pop(); found[s]++; };
  };

  const key = () => {
    const parts: string[] = [];
    for (let i = 0; i < 7; i++) {
      let s = String.fromCharCode(65 + down[i]);
      for (let k = down[i]; k < piles[i].length; k++) s += String.fromCharCode(48 + piles[i][k]);
      parts.push(s);
    }
    parts.sort();
    return found.join(',') + '|' + parts.join('/') + '|' + talon.length;
  };

  const autoSafe = (): Undo[] => {
    const undos: Undo[] = [];
    let again = true;
    while (again) {
      again = false;
      for (let i = 0; i < 7; i++) {
        const c = topOf(i);
        if (c !== undefined && piles[i].length > down[i] && canF(c) && safe(c)) { undos.push(doPileToF(i)); again = true; }
      }
      for (let t = 0; t < talon.length; t++) {
        const c = talon[t];
        if (canF(c) && safe(c)) { undos.push(doTalonToF(t)); again = true; break; }
      }
    }
    return undos;
  };

  const dfs = (): boolean => {
    if (found[0] + found[1] + found[2] + found[3] === 52) { solution ??= path.slice(); return true; }
    if (++nodes > maxNodes) { aborted = true; return false; }
    const auto = autoSafe();
    const undoAuto = () => { for (let k = auto.length - 1; k >= 0; k--) auto[k](); };
    if (found[0] + found[1] + found[2] + found[3] === 52) { solution ??= path.slice(); undoAuto(); return true; }
    const h = key();
    if (seen.has(h)) { undoAuto(); return false; }
    seen.add(h);

    // Everything face up: always solvable in draw-1 (the lowest unplayed card is a pile top or in the talon).
    if (down.every((d) => d === 0)) { solution ??= [...path, { k: 'done' }]; undoAuto(); return true; }

    const cand: { pri: number; run: () => Undo }[] = [];
    const firstEmpty = piles.findIndex((p) => p.length === 0);
    for (let i = 0; i < 7; i++) {
      const p = piles[i];
      if (p.length === down[i]) continue;
      const c = topOf(i);
      if (canF(c)) cand.push({ pri: 50 + (down[i] && p.length - down[i] === 1 ? 40 : 0), run: () => doPileToF(i) });
      for (let k = down[i]; k < p.length; k++) {
        const base = p[k];
        const n = p.length - k;
        const whole = k === down[i];
        if (!whole) {
          // partial moves only when the newly exposed card can go up
          if (!canF(p[k - 1])) continue;
        }
        for (let j = 0; j < 7; j++) {
          if (j === i) continue;
          const tj = piles[j].length ? piles[j][piles[j].length - 1] : undefined;
          if (tj === undefined) {
            if (j !== firstEmpty || rankOf(base) !== 13) continue;
            if (whole && down[i] === 0) continue; // king already at the bottom of a pile
          } else if (!fits(base, tj)) continue;
          const pri = whole ? (down[i] > 0 ? 60 + down[i] : 20) : 45;
          cand.push({ pri, run: () => doPileToPile(i, n, j) });
        }
      }
    }
    for (let t = 0; t < talon.length; t++) {
      const c = talon[t];
      if (canF(c)) cand.push({ pri: 40, run: () => doTalonToF(t) });
      for (let j = 0; j < 7; j++) {
        const tj = piles[j].length ? piles[j][piles[j].length - 1] : undefined;
        if (tj === undefined ? j === firstEmpty && rankOf(c) === 13 : fits(c, tj)) cand.push({ pri: 30, run: () => doTalonToPile(t, j) });
      }
    }
    for (let s = 0; s < 4; s++) {
      if (found[s] < 3) continue;
      const c = s * 13 + found[s] - 1;
      for (let j = 0; j < 7; j++) {
        const tj = piles[j].length ? piles[j][piles[j].length - 1] : undefined;
        if (tj !== undefined && fits(c, tj)) cand.push({ pri: 5, run: () => doFToPile(s, j) });
      }
    }
    cand.sort((a, b) => b.pri - a.pri);
    for (const m of cand) {
      const u = m.run();
      const ok = dfs();
      u();
      if (ok) { undoAuto(); return true; }
      if (aborted) break;
    }
    undoAuto();
    return false;
  };

  const solved = dfs();
  return { solved, exhausted: !solved && !aborted, nodes, path: solution };
}

/**
 * Find a winnable draw-1 deal, starting at `seed` and stepping forward. Returns the seed actually used.
 * The same seed always produces the same deal, so a winnable deal can be replayed.
 */
export function findWinnableSeed(seed: number, opts: { maxNodes?: number; maxTries?: number } = {}): { seed: number; tries: number; solved: boolean } {
  const { maxNodes = 60000, maxTries = 40 } = opts;
  for (let t = 0; t < maxTries; t++) {
    const s = (seed + t * 7919) >>> 0;
    if (solveSeed(s, maxNodes).solved) return { seed: s, tries: t + 1, solved: true };
  }
  return { seed, tries: maxTries, solved: false };
}
