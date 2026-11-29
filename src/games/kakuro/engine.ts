/**
 * Kakuro engine: pure logic, no DOM.
 *  - pattern generator (180-degree symmetric, runs 2..9, every white square in an across and a down run, connected)
 *  - digit filler + clue sums
 *  - uniqueness solver using run-combination sets (with exact permutation checks)
 *  - human-style logical solver for grading and hints
 *
 * The grid is size x size including the top row and left column of clue blocks.
 * A puzzle is fully described by its size and its solution (0 = black square).
 */
import { mulberry32, shuffle, type Rng } from '@/core/rng';

export type DifficultyId = 'easy' | 'medium' | 'hard' | 'expert';
export const DIFFICULTIES: DifficultyId[] = ['easy', 'medium', 'hard', 'expert'];

// ---------- digits, masks and combinations ----------
const POP = new Uint8Array(512);
for (let m = 1; m < 512; m++) POP[m] = POP[m >> 1] + (m & 1);
const DIGIT = new Uint8Array(512);
for (let d = 1; d <= 9; d++) DIGIT[1 << (d - 1)] = d;
export const bit = (d: number) => 1 << (d - 1);
export const popcount = (m: number) => POP[m & 511];
export const digitsOf = (m: number) => {
  const out: number[] = [];
  for (let d = 1; d <= 9; d++) if (m & (1 << (d - 1))) out.push(d);
  return out;
};
const sumOf = (m: number) => digitsOf(m).reduce((a, b) => a + b, 0);

/** COMBOS[len][sum] = list of digit masks with that many distinct digits and that sum */
export const COMBOS: number[][][] = Array.from({ length: 10 }, () => Array.from({ length: 46 }, () => [] as number[]));
for (let m = 1; m < 512; m++) COMBOS[POP[m]][sumOf(m)].push(m);

/** All the ways to make `sum` with `len` different digits, e.g. [[1,2,6],[1,3,5],[2,3,4]] */
export function combinations(len: number, sum: number): number[][] {
  if (len < 1 || len > 9 || sum < 0 || sum > 45) return [];
  return COMBOS[len][sum].map(digitsOf);
}

// ---------- layout ----------
export interface Run {
  dir: 'across' | 'down';
  sum: number;
  /** grid indices of the white squares, in order */
  cells: number[];
  /** grid index of the clue block */
  clue: number;
}

export interface Layout {
  size: number;
  /** true for a white (entry) square */
  white: boolean[];
  runs: Run[];
  /** run index per grid cell (-1 if none) */
  acrossOf: number[];
  downOf: number[];
  /** clue sums per grid cell for drawing (0 if none) */
  acrossClue: number[];
  downClue: number[];
}

/** Build runs and clues from a solution grid (0 = black). */
export function layoutFrom(size: number, solution: ArrayLike<number>): Layout {
  const n = size * size;
  const white = Array.from({ length: n }, (_, i) => solution[i] > 0);
  const runs: Run[] = [];
  const acrossOf = new Array(n).fill(-1), downOf = new Array(n).fill(-1);
  const acrossClue = new Array(n).fill(0), downClue = new Array(n).fill(0);
  for (let r = 0; r < size; r++) {
    for (let c = 0; c < size; c++) {
      const i = r * size + c;
      if (white[i]) continue;
      if (c + 1 < size && white[i + 1]) {
        const cells: number[] = [];
        for (let k = c + 1; k < size && white[r * size + k]; k++) cells.push(r * size + k);
        const sum = cells.reduce((a, x) => a + solution[x], 0);
        cells.forEach((x) => (acrossOf[x] = runs.length));
        acrossClue[i] = sum;
        runs.push({ dir: 'across', sum, cells, clue: i });
      }
      if (r + 1 < size && white[i + size]) {
        const cells: number[] = [];
        for (let k = r + 1; k < size && white[k * size + c]; k++) cells.push(k * size + c);
        const sum = cells.reduce((a, x) => a + solution[x], 0);
        cells.forEach((x) => (downOf[x] = runs.length));
        downClue[i] = sum;
        runs.push({ dir: 'down', sum, cells, clue: i });
      }
    }
  }
  return { size, white, runs, acrossOf, downOf, acrossClue, downClue };
}

// ---------- pattern generation ----------
interface PatternOpts {
  size: number;
  blackProb: number;
  maxRun: number;
  minWhite: number; // fraction of interior that must be white
}

function runLengths(size: number, white: boolean[], i: number) {
  const r = (i / size) | 0, c = i % size;
  let a = 1, d = 1;
  for (let k = c - 1; k >= 0 && white[r * size + k]; k--) a++;
  for (let k = c + 1; k < size && white[r * size + k]; k++) a++;
  for (let k = r - 1; k >= 0 && white[k * size + c]; k--) d++;
  for (let k = r + 1; k < size && white[k * size + c]; k++) d++;
  return [a, d];
}

function connected(size: number, white: boolean[]): boolean {
  const start = white.indexOf(true);
  if (start < 0) return false;
  const seen = new Uint8Array(white.length);
  const q = [start];
  seen[start] = 1;
  let count = 0;
  while (q.length) {
    const i = q.pop()!;
    count++;
    const r = (i / size) | 0, c = i % size;
    const ns = [c > 0 ? i - 1 : -1, c < size - 1 ? i + 1 : -1, r > 0 ? i - size : -1, r < size - 1 ? i + size : -1];
    for (const j of ns) if (j >= 0 && white[j] && !seen[j]) { seen[j] = 1; q.push(j); }
  }
  return count === white.filter(Boolean).length;
}

export function makePattern(rng: Rng, o: PatternOpts): boolean[] {
  const { size } = o;
  const mirror = (i: number) => {
    const r = (i / size) | 0, c = i % size;
    return (size - r) * size + (size - c);
  };
  for (let attempt = 0; attempt < 500; attempt++) {
    const white = new Array(size * size).fill(false);
    for (let r = 1; r < size; r++) for (let c = 1; c < size; c++) white[r * size + c] = true;
    for (let r = 1; r < size; r++) {
      for (let c = 1; c < size; c++) {
        const i = r * size + c, j = mirror(i);
        if (j < i) continue;
        if (rng() < o.blackProb) { white[i] = false; white[j] = false; }
      }
    }
    // repair: no 1-runs, no over-long runs
    for (let iter = 0; iter < 60; iter++) {
      let changed = false;
      for (let i = 0; i < white.length; i++) {
        if (!white[i]) continue;
        const [a, d] = runLengths(size, white, i);
        if (a === 1 || d === 1) { white[i] = false; white[mirror(i)] = false; changed = true; }
      }
      for (let i = 0; i < white.length; i++) {
        if (!white[i]) continue;
        const [a, d] = runLengths(size, white, i);
        if ((a > o.maxRun || d > o.maxRun) && rng() < 0.35) { white[i] = false; white[mirror(i)] = false; changed = true; }
      }
      if (!changed) break;
    }
    let ok = true;
    let whites = 0;
    for (let i = 0; i < white.length && ok; i++) {
      if (!white[i]) continue;
      whites++;
      const [a, d] = runLengths(size, white, i);
      if (a < 2 || d < 2 || a > o.maxRun || d > o.maxRun) ok = false;
    }
    if (!ok) continue;
    if (whites < o.minWhite * (size - 1) * (size - 1)) continue;
    if (!connected(size, white)) continue;
    // every row and column of the interior should have some white
    let empty = false;
    for (let k = 1; k < size && !empty; k++) {
      let rw = false, cw = false;
      for (let t = 1; t < size; t++) { rw ||= white[k * size + t]; cw ||= white[t * size + k]; }
      if (!rw || !cw) empty = true;
    }
    if (empty) continue;
    // no big dead patches of black inside the grid
    let patch = false;
    for (let r = 1; r + 2 < size && !patch; r++) {
      for (let c = 1; c + 2 < size && !patch; c++) {
        let any = false;
        for (let dr = 0; dr < 3 && !any; dr++) for (let dc = 0; dc < 3 && !any; dc++) any = white[(r + dr) * size + c + dc];
        if (!any) patch = true;
      }
    }
    if (patch) continue;
    return white;
  }
  throw new Error('pattern generation failed');
}

/** Fill white squares with digits so no run repeats a digit. `bias` pushes sums towards the extremes. */
function fillDigits(size: number, white: boolean[], rng: Rng, bias: number): number[] | null {
  const sol = new Array(size * size).fill(0);
  const L = layoutFrom(size, white.map((w) => (w ? 1 : 0)));
  const runBias = L.runs.map(() => (rng() < 0.5 ? -1 : 1) * (rng() < 0.85 ? 1 : 0));
  const used = new Int32Array(L.runs.length);
  const cells = white.map((w, i) => (w ? i : -1)).filter((i) => i >= 0);
  let nodes = 0;
  const rec = (): boolean => {
    if (++nodes > 20000) return false;
    let best = -1, bestMask = 0, bestN = 10;
    for (const i of cells) {
      if (sol[i]) continue;
      const m = ~(used[L.acrossOf[i]] | used[L.downOf[i]]) & 511;
      if (POP[m] < bestN) { bestN = POP[m]; best = i; bestMask = m; if (bestN <= 1) break; }
    }
    if (best < 0) return true;
    if (bestN === 0) return false;
    const b = runBias[L.acrossOf[best]] + runBias[L.downOf[best]];
    const ds = digitsOf(bestMask)
      .map((d) => ({ d, k: b * (d - 5) * bias + rng() * 4 }))
      .sort((x, y) => y.k - x.k)
      .map((x) => x.d);
    const a = L.acrossOf[best], dn = L.downOf[best];
    for (const d of ds) {
      sol[best] = d; used[a] |= bit(d); used[dn] |= bit(d);
      if (rec()) return true;
      sol[best] = 0; used[a] ^= bit(d); used[dn] ^= bit(d);
    }
    return false;
  };
  return rec() ? sol : null;
}

// ---------- run analysis ----------
/**
 * Exact analysis of one run: which digits can each cell take, given the candidate masks of
 * its cells and the sum. Uses each viable combination and a subset DP over assignments.
 * Returns null if the run is impossible.
 */
const RUN_MEMO = new Map<string, { allowed: number[]; combos: number[] } | null>();
export function analyseRun(cands: number[], sum: number): { allowed: number[]; combos: number[] } | null {
  const key = sum + ':' + cands.join(',');
  const hit = RUN_MEMO.get(key);
  if (hit !== undefined) return hit;
  const res = analyseRunRaw(cands, sum);
  if (RUN_MEMO.size > 60000) RUN_MEMO.clear();
  RUN_MEMO.set(key, res);
  return res;
}
function analyseRunRaw(cands: number[], sum: number): { allowed: number[]; combos: number[] } | null {
  const L = cands.length;
  const allowed = new Array(L).fill(0);
  const viable: number[] = [];
  let union = 0;
  for (const c of cands) union |= c;
  for (const m of COMBOS[L]?.[sum] ?? []) {
    if ((m & union) !== m) continue;
    let ok = true;
    for (const c of cands) if (!(c & m)) { ok = false; break; }
    if (!ok) continue;
    const ds = digitsOf(m);
    const lm = cands.map((c) => {
      let x = 0;
      for (let j = 0; j < L; j++) if (c & bit(ds[j])) x |= 1 << j;
      return x;
    });
    const full = (1 << L) - 1;
    const F = new Uint8Array(full + 1), B = new Uint8Array(full + 1);
    F[0] = 1; B[0] = 1;
    for (let mask = 1; mask <= full; mask++) {
      const p = POP[mask];
      const fi = lm[p - 1], bi = lm[L - p];
      for (let j = 0; j < L; j++) {
        const jb = 1 << j;
        if (!(mask & jb)) continue;
        if (!F[mask] && fi & jb && F[mask ^ jb]) F[mask] = 1;
        if (!B[mask] && bi & jb && B[mask ^ jb]) B[mask] = 1;
      }
    }
    if (!F[full]) continue;
    viable.push(m);
    for (let U = 0; U < full; U++) {
      if (!F[U]) continue;
      const i = POP[U];
      let opts = lm[i] & ~U;
      while (opts) {
        const jb = opts & -opts;
        opts ^= jb;
        if (B[full ^ U ^ jb]) allowed[i] |= bit(ds[31 - Math.clz32(jb)]);
      }
    }
  }
  if (!viable.length) return null;
  return { allowed, combos: viable };
}

// ---------- uniqueness solver ----------
interface Model {
  /** white cell index (grid) per variable */
  cells: number[];
  /** variable index per grid cell (-1 for black) */
  varOf: number[];
  runs: { vars: number[]; sum: number }[];
  runsOfVar: number[][];
}

function modelFrom(L: Layout): Model {
  const cells: number[] = [];
  const varOf = new Array(L.size * L.size).fill(-1);
  L.white.forEach((w, i) => { if (w) { varOf[i] = cells.length; cells.push(i); } });
  const runs = L.runs.map((r) => ({ vars: r.cells.map((c) => varOf[c]), sum: r.sum }));
  const runsOfVar: number[][] = cells.map(() => []);
  runs.forEach((r, k) => r.vars.forEach((v) => runsOfVar[v].push(k)));
  return { cells, varOf, runs, runsOfVar };
}

/** Propagate exact run constraints to a fixpoint. Returns false on contradiction. */
function propagate(M: Model, cand: Uint16Array, dirty?: number[]): boolean {
  const inQ = new Uint8Array(M.runs.length);
  const q: number[] = dirty ? dirty.slice() : M.runs.map((_, k) => k);
  q.forEach((k) => (inQ[k] = 1));
  while (q.length) {
    const k = q.pop()!;
    inQ[k] = 0;
    const run = M.runs[k];
    const cs = run.vars.map((v) => cand[v]);
    const a = analyseRun(cs, run.sum);
    if (!a) return false;
    for (let j = 0; j < run.vars.length; j++) {
      const v = run.vars[j];
      const nm = cand[v] & a.allowed[j];
      if (nm === cand[v]) continue;
      if (!nm) return false;
      cand[v] = nm;
      for (const r2 of M.runsOfVar[v]) if (r2 !== k && !inQ[r2]) { inQ[r2] = 1; q.push(r2); }
    }
  }
  return true;
}

/** Count solutions up to `limit`. Solutions are returned as full grids (0 for black). */
export function solveCount(L: Layout, limit = 2, maxNodes = 200000): { count: number; solutions: number[][]; aborted: boolean } {
  const M = modelFrom(L);
  const cand = new Uint16Array(M.cells.length).fill(511);
  const solutions: number[][] = [];
  let count = 0, nodes = 0, aborted = false;
  const rec = (cand: Uint16Array, dirty?: number[]): boolean => {
    if (++nodes > maxNodes) { aborted = true; return true; }
    if (!propagate(M, cand, dirty)) return false;
    let best = -1, bestN = 10;
    for (let v = 0; v < cand.length; v++) {
      const p = POP[cand[v]];
      if (p > 1 && p < bestN) { bestN = p; best = v; if (p === 2) break; }
    }
    if (best < 0) {
      count++;
      const g = new Array(L.size * L.size).fill(0);
      M.cells.forEach((c, v) => (g[c] = DIGIT[cand[v]]));
      solutions.push(g);
      return count >= limit;
    }
    for (const d of digitsOf(cand[best])) {
      const c2 = cand.slice();
      c2[best] = bit(d);
      if (rec(c2, M.runsOfVar[best])) return true;
    }
    return false;
  };
  rec(cand);
  return { count, solutions, aborted };
}

// ---------- human-style solver ----------
export type TechId = 'single-combo' | 'last-square' | 'no-repeat' | 'combo-digits' | 'crossing' | 'hidden-single' | 'combo-fit' | 'permutation' | 'what-if';
export const TECH_NAMES: Record<TechId, string> = {
  'single-combo': 'One way only',
  'last-square': 'Last square',
  'no-repeat': 'No repeats',
  'combo-digits': 'Possible digits',
  crossing: 'Crossing runs',
  'hidden-single': 'Only place',
  'combo-fit': 'Combinations that fit',
  permutation: 'Fitting the run together',
  'what-if': 'What if?',
};

export interface Step {
  tech: TechId;
  level: number;
  place?: { cell: number; digit: number };
  elim?: { cell: number; digit: number }[];
  /** grid cells to highlight */
  cells: number[];
  /** run indices involved */
  runs: number[];
  text: string;
}

const plus = (ds: number[]) => ds.join(' + ');
const andList = (xs: (string | number)[]) =>
  xs.length <= 1 ? String(xs[0] ?? '') : xs.slice(0, -1).join(', ') + ' and ' + xs[xs.length - 1];
const orList = (xs: (string | number)[]) =>
  xs.length <= 1 ? String(xs[0] ?? '') : xs.slice(0, -1).join(', ') + ' or ' + xs[xs.length - 1];
const numWord = (n: number) => ['no', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine'][n] ?? String(n);

export function describeRun(run: Run): string {
  return `the ${run.dir} run of ${numWord(run.cells.length)} squares adding up to ${run.sum}`;
}
/** "A 2-square run summing to 3 must be 1 and 2" style explanation of a run's combinations */
export function comboSentence(len: number, sum: number): string {
  const cs = combinations(len, sum);
  if (cs.length === 1) return `A ${len}-square run adding up to ${sum} must be ${andList(cs[0])}${len > 2 ? ', in some order' : ''}.`;
  const shown = cs.slice(0, 6).map(plus);
  return `A ${len}-square run adding up to ${sum} can be ${orList(shown)}${cs.length > 6 ? ' (and more)' : ''}.`;
}

export class KState {
  L: Layout;
  M: Model;
  cand: Uint16Array;
  values: Int8Array; // per var
  constructor(L: Layout, values?: ArrayLike<number>) {
    this.L = L;
    this.M = modelFrom(L);
    this.cand = new Uint16Array(this.M.cells.length).fill(511);
    this.values = new Int8Array(this.M.cells.length);
    if (values) this.M.cells.forEach((c, v) => { if (values[c]) this.place(v, values[c]); });
  }
  clone(): KState {
    const s = Object.create(KState.prototype) as KState;
    s.L = this.L; s.M = this.M; s.cand = this.cand.slice(); s.values = this.values.slice();
    return s;
  }
  place(v: number, d: number) {
    this.values[v] = d;
    this.cand[v] = bit(d);
  }
  solved() {
    for (let v = 0; v < this.values.length; v++) if (!this.values[v]) return false;
    return true;
  }
  broken() {
    for (let v = 0; v < this.cand.length; v++) if (!this.cand[v]) return true;
    for (const run of this.M.runs) {
      let seen = 0, sum = 0, full = true;
      for (const v of run.vars) {
        const d = this.values[v];
        if (!d) { full = false; continue; }
        if (seen & bit(d)) return true;
        seen |= bit(d); sum += d;
      }
      if (full && sum !== run.sum) return true;
    }
    return false;
  }
  apply(st: Step) {
    if (st.place) this.place(this.M.varOf[st.place.cell], st.place.digit);
    if (st.elim) for (const e of st.elim) this.cand[this.M.varOf[e.cell]] &= ~bit(e.digit);
  }
}

type Finder = (s: KState) => Step | null;

/** digits placed in run k, and the empty vars */
function runInfo(s: KState, k: number) {
  const run = s.M.runs[k];
  let placed = 0, placedSum = 0;
  const empty: number[] = [];
  for (const v of run.vars) {
    const d = s.values[v];
    if (d) { placed |= bit(d); placedSum += d; } else empty.push(v);
  }
  return { run, placed, placedSum, empty, rem: run.sum - placedSum };
}

function elimsFor(s: KState, vars: number[], allowed: number[] | number): { cell: number; digit: number }[] {
  const out: { cell: number; digit: number }[] = [];
  vars.forEach((v, j) => {
    const a = typeof allowed === 'number' ? allowed : allowed[j];
    for (const d of digitsOf(s.cand[v] & ~a)) out.push({ cell: s.M.cells[v], digit: d });
  });
  return out;
}

const nakedSingle: Finder = (s) => {
  for (let v = 0; v < s.cand.length; v++) {
    if (s.values[v] || POP[s.cand[v]] !== 1) continue;
    const d = DIGIT[s.cand[v]];
    const cell = s.M.cells[v];
    const ra = s.L.acrossOf[cell], rd = s.L.downOf[cell];
    const A = s.L.runs[ra], D = s.L.runs[rd];
    const ia = runInfo(s, ra), id = runInfo(s, rd);
    if (ia.empty.length === 1 || id.empty.length === 1) {
      const k = ia.empty.length === 1 ? ra : rd;
      const R = s.L.runs[k], info = k === ra ? ia : id;
      return {
        tech: 'last-square', level: 1, place: { cell, digit: d }, cells: [cell], runs: [k],
        text: `This is the last empty square in ${describeRun(R)}. The others already add up to ${info.placedSum}, so this one must be ${R.sum} - ${info.placedSum} = ${d}.`,
      };
    }
    const ma = unionFor(s, ra) & ~ia.placed, md = unionFor(s, rd) & ~id.placed;
    const both = ma & md;
    const can = (m: number) => (POP[m] >= 6 ? `anything except ${orList(digitsOf(511 & ~m))}` : orList(digitsOf(m)));
    return {
      tech: 'crossing', level: 1, place: { cell, digit: d }, cells: [cell], runs: [ra, rd],
      text: `Look where two runs cross. ${cap(describeRun(A))} can use ${can(ma)} here, and ${describeRun(D)} can use ${can(md)}. ` +
        (POP[both] === 1
          ? `The only digit that suits both is ${d}.`
          : `Both allow ${orList(digitsOf(both))}, but what we have already worked out in the neighbouring runs rules out all except ${d}.`),
    };
  }
  return null;
};

/** union of digits the remaining part of run k could use, by plain combinations */
function unionFor(s: KState, k: number): number {
  const { placed, empty, rem } = runInfo(s, k);
  let u = 0;
  for (const m of COMBOS[empty.length]?.[rem] ?? []) if (!(m & placed)) u |= m;
  return u;
}
const cap = (t: string) => t.charAt(0).toUpperCase() + t.slice(1);

/** Level 1: what plain combinations allow (uses digits already placed in the run, nothing else). */
const comboDigits: Finder = (s) => {
  for (let k = 0; k < s.M.runs.length; k++) {
    const { run, placed, empty, rem } = runInfo(s, k);
    if (!empty.length) continue;
    const allowed = unionFor(s, k);
    const elim = elimsFor(s, empty, allowed);
    if (!elim.length) continue;
    const R = s.L.runs[k];
    const cs = (COMBOS[empty.length]?.[rem] ?? []).filter((m) => !(m & placed));
    const emptyCells = empty.map((v) => s.M.cells[v]);
    const onlyRepeats = elim.every((e) => placed & bit(e.digit));
    if (onlyRepeats) {
      return {
        tech: 'no-repeat', level: 1, elim, cells: emptyCells, runs: [k],
        text: `A digit can only be used once in a run. ${cap(describeRun(R))} already has ${andList(digitsOf(placed))}, so cross ${placed && popcount(placed) > 1 ? 'those' : 'it'} off the other squares.`,
      };
    }
    if (placed === 0) {
      return {
        tech: cs.length === 1 ? 'single-combo' : 'combo-digits', level: 1, elim, cells: emptyCells, runs: [k],
        text: cs.length === 1
          ? `${comboSentence(run.vars.length, run.sum)} So every square in that ${R.dir} run is one of ${andList(digitsOf(cs[0]))}.`
          : `${comboSentence(run.vars.length, run.sum)} None of those use ${orList(digitsOf(511 & ~allowed))}, so ${popcount(511 & ~allowed) > 1 ? 'they' : 'it'} can't go in this run.`,
      };
    }
    return {
      tech: 'combo-digits', level: 1, elim, cells: emptyCells, runs: [k],
      text: `In ${describeRun(R)}, the squares already filled make ${run.sum - rem}, so the ${numWord(empty.length)} empty square${empty.length > 1 ? 's' : ''} must make ${rem} without using ${andList(digitsOf(placed))}. That leaves only ${orList(digitsOf(allowed))}.`,
    };
  }
  return null;
};

/** Level 2: a digit every remaining combination needs, with only one square that can take it. */
const hiddenSingle: Finder = (s) => {
  for (let k = 0; k < s.M.runs.length; k++) {
    const { placed, empty, rem } = runInfo(s, k);
    if (empty.length < 2) continue;
    let union = 0;
    for (const v of empty) union |= s.cand[v];
    const cs = (COMBOS[empty.length]?.[rem] ?? []).filter((m) => !(m & placed) && (m & union) === m && empty.every((v) => s.cand[v] & m));
    if (!cs.length) continue;
    let need = 511;
    for (const m of cs) need &= m;
    for (const d of digitsOf(need)) {
      const where = empty.filter((v) => s.cand[v] & bit(d));
      if (where.length !== 1) continue;
      const cell = s.M.cells[where[0]];
      const R = s.L.runs[k];
      return {
        tech: 'hidden-single', level: 2, place: { cell, digit: d }, cells: [cell], runs: [k],
        text: `Every way to finish ${describeRun(R)} needs a ${d}, and this is the only square in that run where a ${d} can still go. So it is ${d}.`,
      };
    }
  }
  return null;
};

/** Level 2: keep only combinations whose digits can actually be placed. */
const comboFit: Finder = (s) => {
  for (let k = 0; k < s.M.runs.length; k++) {
    const { placed, empty, rem } = runInfo(s, k);
    if (empty.length < 2) continue;
    let union = 0;
    for (const v of empty) union |= s.cand[v];
    const all = (COMBOS[empty.length]?.[rem] ?? []).filter((m) => !(m & placed));
    const cs = all.filter((m) => (m & union) === m && empty.every((v) => s.cand[v] & m));
    let allowed = 0;
    for (const m of cs) allowed |= m;
    const elim = elimsFor(s, empty, allowed);
    if (!elim.length) continue;
    const R = s.L.runs[k];
    const gone = all.filter((m) => !cs.includes(m)).map((m) => plus(digitsOf(m)));
    return {
      tech: 'combo-fit', level: 2, elim, cells: empty.map((v) => s.M.cells[v]), runs: [k],
      text: `In ${describeRun(R)}, ${orList(gone)} won't fit: one of those digits has nowhere to go, because of the runs crossing it. That leaves ${orList(cs.map((m) => plus(digitsOf(m))))}, so ${orList(digitsOf(elim.reduce((a, e) => a | bit(e.digit), 0)))} can be crossed off here.`,
    };
  }
  return null;
};

/** Level 3: exact fitting of the run's squares (pairs, order, sums). */
const permutation: Finder = (s) => {
  for (let k = 0; k < s.M.runs.length; k++) {
    const { placed, empty, rem } = runInfo(s, k);
    if (empty.length < 2) continue;
    const a = analyseRun(empty.map((v) => s.cand[v] & ~placed), rem);
    if (!a) continue; // broken state: leave it to the caller
    const elim = elimsFor(s, empty, a.allowed);
    if (!elim.length) continue;
    const R = s.L.runs[k];
    const e0 = elim[0];
    return {
      tech: 'permutation', level: 3, elim, cells: empty.map((v) => s.M.cells[v]), runs: [k],
      text: `Try fitting ${describeRun(R)} together square by square. With what each square can still hold, there is no way to complete the run with ${e0.digit} in the marked square${elim.length > 1 ? ' (and a few other pencil marks fail the same way)' : ''}, so ${elim.length > 1 ? 'those can' : 'it can'} be crossed off.`,
    };
  }
  return null;
};

const BASIC: Finder[] = [nakedSingle, comboDigits, hiddenSingle, comboFit, permutation];

/** run the basic finders to a fixpoint; returns false if a contradiction appears */
function settle(s: KState, maxSteps = 2000): boolean {
  for (let i = 0; i < maxSteps; i++) {
    if (s.broken()) return false;
    if (s.solved()) return true;
    let st: Step | null = null;
    for (const f of BASIC) if ((st = f(s))) break;
    if (!st) return true;
    s.apply(st);
  }
  return !s.broken();
}

/** Level 4: assume a digit, follow the consequences, and find a contradiction. */
const whatIf: Finder = (s) => {
  const order: number[] = [];
  for (let v = 0; v < s.cand.length; v++) if (!s.values[v] && POP[s.cand[v]] >= 2) order.push(v);
  order.sort((a, b) => POP[s.cand[a]] - POP[s.cand[b]]);
  for (const v of order.slice(0, 40)) {
    for (const d of digitsOf(s.cand[v])) {
      const t = s.clone();
      t.place(v, d);
      if (!settle(t)) {
        const cell = s.M.cells[v];
        return {
          tech: 'what-if', level: 4, elim: [{ cell, digit: d }], cells: [cell],
          runs: [s.L.acrossOf[cell], s.L.downOf[cell]],
          text: `Suppose this square were ${d}. Follow what that forces in the runs around it, and before long some run can no longer add up. So it can't be ${d}.`,
        };
      }
    }
  }
  return null;
};

const ALL: Finder[] = [...BASIC, whatIf];

export function nextStep(s: KState, maxLevel = 4): Step | null {
  for (const f of ALL) {
    const st = f(s);
    if (st) return st.level <= maxLevel ? st : null;
  }
  return null;
}

export interface Grade {
  solved: boolean;
  level: number;
  steps: number;
  used: Partial<Record<TechId, number>>;
}

export function grade(L: Layout, maxSteps = 5000): Grade {
  const s = new KState(L);
  let level = 1, steps = 0;
  const used: Partial<Record<TechId, number>> = {};
  while (!s.solved() && steps < maxSteps) {
    if (s.broken()) return { solved: false, level: 99, steps, used };
    const st = nextStep(s);
    if (!st) return { solved: false, level: 99, steps, used };
    s.apply(st);
    steps++;
    used[st.tech] = (used[st.tech] ?? 0) + 1;
    if (st.level > level) level = st.level;
  }
  return { solved: s.solved(), level: s.solved() ? level : 99, steps, used };
}

// ---------- generator ----------
export interface KakuroPuzzle {
  seed: number;
  difficulty: DifficultyId;
  size: number;
  /** solution grid, 0 for black squares */
  solution: number[];
  level: number;
}

interface DiffParams extends PatternOpts {
  bias: number;
  /** accepted grader levels */
  levels: [number, number];
  /** how many squares propagation may leave open before a uniqueness check (deeper logic) */
  slack: number;
  /** attempts before settling for a near-miss level */
  patience: number;
}

export const PARAMS: Record<DifficultyId, DiffParams> = {
  easy: { size: 7, blackProb: 0.2, maxRun: 4, minWhite: 0.55, bias: 1.6, levels: [1, 2], slack: 0, patience: 12 },
  medium: { size: 9, blackProb: 0.22, maxRun: 5, minWhite: 0.55, bias: 0.9, levels: [2, 3], slack: 0, patience: 8 },
  hard: { size: 10, blackProb: 0.22, maxRun: 6, minWhite: 0.58, bias: 0.6, levels: [3, 3], slack: 2, patience: 4 },
  expert: { size: 11, blackProb: 0.21, maxRun: 7, minWhite: 0.6, bias: 0.4, levels: [3, 4], slack: 4, patience: 3 },
};

/** How far a fill is from being pinned down by its clues: sum of (candidates - 1) after propagation. */
function looseness(L: Layout): { score: number; loose: number[] } {
  const M = modelFrom(L);
  const cand = new Uint16Array(M.cells.length).fill(511);
  propagate(M, cand);
  let score = 0;
  const loose: number[] = [];
  for (let v = 0; v < cand.length; v++) if (POP[cand[v]] > 1) { score += POP[cand[v]] - 1; loose.push(M.cells[v]); }
  return { score, loose };
}

/** Change the fill around a loose square: give it a new digit, or swap it with another square in one of its runs. */
function mutate(sol: number[], L: Layout, c: number, rng: Rng): boolean {
  const A = L.runs[L.acrossOf[c]], D = L.runs[L.downOf[c]];
  const usedBy = (cell: number, skip: number[]) => {
    let u = 0;
    for (const x of L.runs[L.acrossOf[cell]].cells) if (!skip.includes(x)) u |= bit(sol[x]);
    for (const x of L.runs[L.downOf[cell]].cells) if (!skip.includes(x)) u |= bit(sol[x]);
    return u;
  };
  if (rng() < 0.5) {
    // swap with a square in the same run (keeps that run's sum)
    const run = rng() < 0.5 ? A : D;
    const others = shuffle(run.cells.filter((x) => x !== c), rng);
    for (const o of others) {
      const a = sol[c], b = sol[o];
      // after swap c holds b, o holds a: check the crossing runs
      const uc = usedBy(c, [c, o]), uo = usedBy(o, [c, o]);
      if (uc & bit(b) || uo & bit(a)) continue;
      sol[c] = b; sol[o] = a;
      return true;
    }
  }
  const opts = digitsOf(~usedBy(c, [c]) & 511 & ~bit(sol[c]));
  if (!opts.length) return false;
  // extreme digits make the sums more telling
  const w = opts.map((d) => Math.abs(d - 5) + 1 + rng() * 3);
  sol[c] = opts[w.indexOf(Math.max(...w))];
  return true;
}

/**
 * Hill-climb a fill until its clues pin it down. Stops early (when `slack` > 0) once the fill is
 * unique even though propagation alone leaves a few squares open: those need deeper reasoning.
 */
const STALL = 200;
function settleFill(size: number, sol: number[], rng: Rng, maxIt: number, slack: number): boolean {
  let L = layoutFrom(size, sol);
  let cur = looseness(L);
  let lastChecked = -1;
  let best = cur.score, bestAt = 0;
  for (let it = 0; it < maxIt; it++) {
    if (cur.score === 0) return true;
    if (cur.score < best) { best = cur.score; bestAt = it; }
    else if (it - bestAt > STALL) return false; // stuck: a fresh fill is cheaper
    if (cur.score <= slack && cur.score !== lastChecked) {
      lastChecked = cur.score;
      const r = solveCount(L, 2, 20000);
      if (r.count === 1 && !r.aborted) return true;
    }
    const trial = sol.slice();
    const c = cur.loose[Math.floor(rng() * cur.loose.length)];
    if (!mutate(trial, L, c, rng)) continue;
    const L2 = layoutFrom(size, trial);
    const nx = looseness(L2);
    if (nx.score <= cur.score || rng() < 0.03) {
      for (let i = 0; i < sol.length; i++) sol[i] = trial[i];
      if (nx.score !== cur.score) lastChecked = -1;
      L = L2;
      cur = nx;
    }
  }
  return cur.score === 0;
}

export function generate(diff: DifficultyId, seed: number): KakuroPuzzle {
  const P = PARAMS[diff];
  const rng = mulberry32(seed ^ 0x51ed270b ^ (DIFFICULTIES.indexOf(diff) * 0x27d4eb2d));
  let fallback: KakuroPuzzle | null = null;
  for (let attempt = 0; attempt < 200; attempt++) {
    const white = makePattern(rng, P);
    const sol = fillDigits(P.size, white, rng, P.bias);
    if (!sol) continue;
    const ok = settleFill(P.size, sol, rng, P.size * P.size * 6, P.slack);
    if (!ok) continue;
    const L = layoutFrom(P.size, sol);
    const r = solveCount(L, 2);
    if (r.count !== 1 || r.aborted) continue;
    const g = grade(L);
    if (!g.solved) continue;
    const p: KakuroPuzzle = { seed, difficulty: diff, size: P.size, solution: sol, level: g.level };
    if (g.level >= P.levels[0] && g.level <= P.levels[1]) return p;
    // keep a near miss in case the preferred level is slow to turn up
    if (!fallback && Math.abs(g.level - P.levels[0]) <= 1) fallback = p;
    if (fallback && attempt >= P.patience) return fallback;
  }
  if (fallback) return fallback;
  throw new Error('Could not generate a Kakuro');
}

// ---------- hints ----------
export interface HintResult {
  kind: 'mistake' | 'step' | 'reveal' | 'done';
  cells: number[];
  runs: number[];
  place?: { cell: number; digit: number };
  text: string;
}

/**
 * A hint for the player's current grid: wrong squares first, otherwise the next square that
 * can be worked out, explained through the runs that cross it.
 */
export function hintFor(L: Layout, values: ArrayLike<number>, solution: ArrayLike<number>): HintResult {
  const wrong: number[] = [];
  for (let i = 0; i < values.length; i++) if (values[i] && values[i] !== solution[i]) wrong.push(i);
  if (wrong.length) {
    return {
      kind: 'mistake', cells: wrong, runs: [],
      text: wrong.length === 1
        ? `I am afraid the ${values[wrong[0]]} I have marked is not right. Do clear it before going on.`
        : `A few squares are not right yet (I have marked ${wrong.length} of them). Do clear those before going on.`,
    };
  }
  const s = new KState(L, values);
  if (s.solved()) return { kind: 'done', cells: [], runs: [], text: 'Every square is filled. Splendid!' };
  // Work silently until a square can be placed; explain that placement.
  const story: Step[] = [];
  for (let i = 0; i < 4000; i++) {
    const st = nextStep(s);
    if (!st) break;
    if (st.place) {
      const cell = st.place.cell;
      const related = story.filter((x) => x.runs.some((k) => k === L.acrossOf[cell] || k === L.downOf[cell]));
      let lead = '';
      // a simple single-combination run that touches this square is the nicest thing to mention
      const sc = related.find((x) => x.tech === 'single-combo');
      if (sc && st.tech === 'crossing') lead = sc.text.split('. ')[0] + '. ';
      if (st.tech === 'crossing') {
        const A = L.runs[L.acrossOf[cell]], D = L.runs[L.downOf[cell]];
        const ca = combinations(A.cells.length, A.sum), cd = combinations(D.cells.length, D.sum);
        if (ca.length === 1 && cd.length === 1) {
          const both = ca[0].filter((x) => cd[0].includes(x));
          if (both.length === 1) {
            return {
              kind: 'step', cells: [cell], runs: [L.acrossOf[cell], L.downOf[cell]], place: st.place,
              text: `${comboSentence(A.cells.length, A.sum)} ${comboSentence(D.cells.length, D.sum)} The only digit in both is ${both[0]}, so the square where they cross is ${both[0]}.`,
            };
          }
        }
      }
      return {
        kind: 'step', cells: [cell], runs: st.runs, place: st.place,
        text: `${TECH_NAMES[st.tech]}. ${lead}${st.text}`,
      };
    }
    story.push(st);
    s.apply(st);
  }
  let c = 0;
  while (!L.white[c] || values[c]) c++;
  return {
    kind: 'reveal', cells: [c], runs: [L.acrossOf[c], L.downOf[c]], place: { cell: c, digit: solution[c] },
    text: `Frankly, this one has defeated me too. I shall simply pencil in the marked square: it is ${solution[c]}.`,
  };
}
