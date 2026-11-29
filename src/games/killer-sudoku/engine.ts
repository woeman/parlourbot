/**
 * Killer Sudoku engine: pure logic, no DOM.
 *  - cage partition generator over a random complete sudoku grid
 *  - brute-force solver (sudoku + cage-combination constraints) that counts up to N solutions
 *  - human-style logical solver (cage combinations, the 45 rule, plus the classic sudoku techniques)
 *    used for grading and hints
 *
 * Cells are 0..80 row-major, digits 1..9, 0 = empty. Candidate masks use bit (d-1) for digit d.
 */
import { mulberry32, shuffle, type Rng } from '@/core/rng';
import {
  randomSolution, rowOf, colOf, boxOf, UNITS, PEERS, POP, digitsOf, LogicState, FINDERS, TECHNIQUES, cellName, unitName,
} from '@/games/sudoku/engine';

export { rowOf, colOf, boxOf, UNITS, PEERS, digitsOf, cellName, unitName };

export type DifficultyId = 'easy' | 'medium' | 'hard' | 'expert';
export const DIFFICULTIES: DifficultyId[] = ['easy', 'medium', 'hard', 'expert'];
/** logic level needed: 1 cage combinations and singles, 2 the 45 rule on one unit and pointing, 3 the 45 rule on
 * several units / multi-square innies and sudoku triples, wings */
export const LEVEL_OF: Record<DifficultyId, 1 | 2 | 3> = { easy: 1, medium: 2, hard: 3, expert: 3 };

export interface Cage {
  cells: number[];
  sum: number;
}

export interface Puzzle {
  seed: number;
  difficulty: DifficultyId;
  cages: Cage[];
  /** a few printed digits (Easy only, for beginners); otherwise all zero */
  givens: number[];
  solution: number[];
  level: number;
}

const bit = (d: number) => 1 << (d - 1);
const DIGIT = new Uint8Array(512);
for (let d = 1; d <= 9; d++) DIGIT[bit(d)] = d;
const SUM_OF = new Uint8Array(512);
for (let m = 1; m < 512; m++) for (let d = 1; d <= 9; d++) if (m & bit(d)) SUM_OF[m] += d;

/** COMBOS[n][s]: every set of n different digits adding to s, as masks */
export const COMBOS: number[][][] = Array.from({ length: 10 }, () => Array.from({ length: 46 }, () => [] as number[]));
for (let m = 1; m < 512; m++) COMBOS[POP[m]][SUM_OF[m]].push(m);

/** digits that can still appear in a cage with `left` empty squares needing `rem`, given digits already used */
const ALLOWED = new Int16Array(10 * 46 * 512).fill(-1);
export function cageAllowed(left: number, rem: number, used: number): number {
  if (left <= 0 || rem <= 0 || rem > 45) return 0;
  const k = (left * 46 + rem) * 512 + used;
  let a = ALLOWED[k];
  if (a < 0) {
    a = 0;
    for (const m of COMBOS[left][rem]) if (!(m & used)) a |= m;
    ALLOWED[k] = a;
  }
  return a;
}

export const comboText = (m: number) => digitsOf(m).join('+');
const andList = (xs: (string | number)[]) =>
  xs.length <= 1 ? String(xs[0] ?? '') : xs.slice(0, -1).join(', ') + ' and ' + xs[xs.length - 1];
const orList = (xs: (string | number)[]) =>
  xs.length <= 1 ? String(xs[0] ?? '') : xs.slice(0, -1).join(', ') + ' or ' + xs[xs.length - 1];
const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

export function cageIndex(cages: Cage[]): Int8Array {
  const of = new Int8Array(81).fill(-1);
  cages.forEach((k, i) => k.cells.forEach((c) => (of[c] = i)));
  return of;
}
/** where a cage is, for plain-English hints: its top-left square */
export const cageName = (k: Cage) => `the ${k.sum} cage at ${cellName(Math.min(...k.cells))}`;

// ---------- brute-force solver ----------
/** Count solutions up to `limit`; returns the first `limit` solutions found. */
export function solveCount(
  cages: Cage[], givens: ArrayLike<number> = new Array(81).fill(0), limit = 2,
  /** optional candidate masks to start from (e.g. after sound logical deductions) */
  start?: ArrayLike<number>, nodeLimit = Infinity,
): { count: number; solutions: number[][]; aborted: boolean; nodes: number } {
  const of = cageIndex(cages);
  const nC = cages.length;
  const cSum = new Int32Array(nC), cUsed = new Int32Array(nC), cLeft = new Int32Array(nC);
  cages.forEach((k, i) => { cSum[i] = k.sum; cLeft[i] = k.cells.length; });
  const g = new Int8Array(81);
  const rows = new Int32Array(9), cols = new Int32Array(9), boxes = new Int32Array(9);
  const put = (c: number, d: number) => {
    const b = bit(d), k = of[c];
    g[c] = d; rows[rowOf(c)] |= b; cols[colOf(c)] |= b; boxes[boxOf(c)] |= b;
    cUsed[k] |= b; cSum[k] -= d; cLeft[k]--;
  };
  const take = (c: number, d: number) => {
    const b = bit(d), k = of[c];
    g[c] = 0; rows[rowOf(c)] ^= b; cols[colOf(c)] ^= b; boxes[boxOf(c)] ^= b;
    cUsed[k] ^= b; cSum[k] += d; cLeft[k]++;
  };
  for (let c = 0; c < 81; c++) {
    const v = givens[c];
    if (!v) continue;
    const b = bit(v), k = of[c];
    if (rows[rowOf(c)] & b || cols[colOf(c)] & b || boxes[boxOf(c)] & b || cUsed[k] & b) return { count: 0, solutions: [], aborted: false, nodes: 0 };
    put(c, v);
  }
  const solutions: number[][] = [];
  const cm = new Int32Array(81);
  let nodes = 0;
  let aborted = false;
  const rec = (): boolean => {
    if (++nodes > nodeLimit) { aborted = true; return true; }
    let best = -1, bestMask = 0, bestN = 10;
    for (let c = 0; c < 81; c++) {
      if (g[c]) { cm[c] = 0; continue; }
      const k = of[c];
      let m = ~(rows[rowOf(c)] | cols[colOf(c)] | boxes[boxOf(c)]) & cageAllowed(cLeft[k], cSum[k], cUsed[k]) & 511;
      if (start) m &= start[c];
      if (cLeft[k] === 1) m &= cSum[k] >= 1 && cSum[k] <= 9 ? bit(cSum[k]) : 0;
      cm[c] = m;
      const p = POP[m];
      if (p < bestN) {
        bestN = p; best = c; bestMask = m;
        if (p === 0) return false;
      }
    }
    if (best < 0) {
      solutions.push(Array.from(g));
      return solutions.length >= limit;
    }
    if (bestN > 1) {
      // hidden singles (and dead units) before guessing
      for (let u = 0; u < 27; u++) {
        let once = 0, twice = 0, placed = 0;
        for (const c of UNITS[u]) {
          if (g[c]) { placed |= bit(g[c]); continue; }
          twice |= once & cm[c];
          once |= cm[c];
        }
        if ((once | placed) !== 511) return false;
        const single = once & ~twice;
        if (single) {
          const b = single & -single;
          for (const c of UNITS[u]) if (!g[c] && cm[c] & b) { best = c; bestMask = b; bestN = 1; break; }
          break;
        }
      }
    }
    let m = bestMask;
    while (m) {
      const b = m & -m;
      m ^= b;
      put(best, DIGIT[b]);
      const stop = rec();
      take(best, DIGIT[b]);
      if (stop) return true;
    }
    return false;
  };
  rec();
  return { count: solutions.length, solutions, aborted, nodes };
}

export const isUnique = (cages: Cage[], givens?: ArrayLike<number>) => solveCount(cages, givens, 2).count === 1;

// ---------- cages ----------
const NB: number[][] = [];
for (let c = 0; c < 81; c++) {
  const r = rowOf(c), k = colOf(c);
  NB.push([r > 0 ? c - 9 : -1, r < 8 ? c + 9 : -1, k > 0 ? c - 1 : -1, k < 8 ? c + 1 : -1].filter((x) => x >= 0));
}

/** cage size weights by difficulty: index = size */
const SIZE_WEIGHTS: Record<DifficultyId, number[]> = {
  easy: [0, 0, 6, 4, 1],
  medium: [0, 0, 4, 5, 3, 1],
  hard: [0, 0, 2, 4, 4, 2, 1],
  expert: [0, 0, 1, 3, 4, 3, 2, 1],
};
function pickSize(rng: Rng, w: number[]): number {
  const t = w.reduce((a, b) => a + b, 0);
  let x = rng() * t;
  for (let i = 0; i < w.length; i++) { x -= w[i]; if (x < 0) return i; }
  return w.length - 1;
}

/** Split the grid into connected cages with no repeated digit, sizes drawn from the difficulty's profile. */
export function makeCages(sol: number[], rng: Rng, diff: DifficultyId): Cage[] {
  const owner = new Int8Array(81).fill(-1);
  const groups: number[][] = [];
  const free = (c: number) => owner[c] < 0;
  const freeNbs = (c: number) => NB[c].filter(free).length;
  for (;;) {
    const left: number[] = [];
    for (let c = 0; c < 81; c++) if (free(c)) left.push(c);
    if (!left.length) break;
    // start in the tightest corner so we don't strand single squares
    let minN = 9;
    for (const c of left) minN = Math.min(minN, freeNbs(c));
    const tight = left.filter((c) => freeNbs(c) === minN);
    const start = tight[Math.floor(rng() * tight.length)];
    const target = pickSize(rng, SIZE_WEIGHTS[diff]);
    const gi = groups.length;
    const cells = [start];
    owner[start] = gi;
    let used = bit(sol[start]);
    while (cells.length < target) {
      const opts: number[] = [];
      for (const c of cells) for (const n of NB[c]) if (free(n) && !(used & bit(sol[n])) && !opts.includes(n)) opts.push(n);
      if (!opts.length) break;
      // prefer squares with few free neighbours: keeps the leftover region chunky
      opts.sort((a, b) => freeNbs(a) - freeNbs(b) + (rng() - 0.5) * 2.2);
      const n = opts[0];
      cells.push(n);
      owner[n] = gi;
      used |= bit(sol[n]);
    }
    groups.push(cells);
  }
  // fold single squares into a neighbouring cage when the digit fits
  const maxSize = SIZE_WEIGHTS[diff].length;
  for (let gi = 0; gi < groups.length; gi++) {
    const g = groups[gi];
    if (g.length !== 1) continue;
    const c = g[0];
    const opts = shuffle(NB[c].map((n) => owner[n]).filter((o, i, a) => o !== gi && a.indexOf(o) === i), rng)
      .filter((o) => groups[o].length > 0 && groups[o].length < maxSize && !groups[o].some((x) => sol[x] === sol[c]))
      .sort((a, b) => groups[a].length - groups[b].length);
    if (!opts.length) continue;
    groups[opts[0]].push(c);
    owner[c] = opts[0];
    groups[gi] = [];
  }
  return groups.filter((g) => g.length).map((cells) => ({ cells: cells.sort((a, b) => a - b), sum: cells.reduce((s, c) => s + sol[c], 0) }));
}

function connected(cells: number[]): boolean {
  if (!cells.length) return false;
  const set = new Set(cells);
  const seen = new Set([cells[0]]);
  const st = [cells[0]];
  while (st.length) {
    const c = st.pop()!;
    for (const n of NB[c]) if (set.has(n) && !seen.has(n)) { seen.add(n); st.push(n); }
  }
  return seen.size === cells.length;
}

/** split a cage into two connected pieces (random), or null if it can't be done */
function splitCage(k: Cage, sol: number[], rng: Rng): [Cage, Cage] | null {
  const n = k.cells.length;
  if (n < 2) return null;
  for (let t = 0; t < 20; t++) {
    const sizeA = 1 + Math.floor(rng() * (n - 1));
    // grow piece A from a random cell
    const a = [k.cells[Math.floor(rng() * n)]];
    while (a.length < sizeA) {
      const opts = k.cells.filter((c) => !a.includes(c) && NB[c].some((x) => a.includes(x)));
      if (!opts.length) break;
      a.push(opts[Math.floor(rng() * opts.length)]);
    }
    const b = k.cells.filter((c) => !a.includes(c));
    if (!b.length || !connected(b)) continue;
    const mk = (cells: number[]): Cage => ({ cells: cells.sort((x, y) => x - y), sum: cells.reduce((s, c) => s + sol[c], 0) });
    return [mk(a), mk(b)];
  }
  return null;
}

// ---------- logical solver ----------
export type TechId =
  | 'full-house' | 'hidden-single' | 'naked-single' | 'cage-last' | 'cage-combo'
  | 'innie' | 'outie' | 'cage-pointing'
  | 'pointing' | 'claiming' | 'naked-pair' | 'hidden-pair'
  | 'rule-45' | 'naked-triple' | 'hidden-triple' | 'x-wing' | 'xy-wing' | 'naked-quad' | 'hidden-quad'
  | 'swordfish' | 'xyz-wing' | 'colouring' | 'xy-chain' | 'jellyfish';

const OWN_TECH: { id: TechId; name: string; level: number }[] = [
  { id: 'cage-last', name: 'Last square in a cage', level: 1 },
  { id: 'cage-combo', name: 'Cage combinations', level: 1 },
  { id: 'innie', name: 'The 45 rule (innie)', level: 2 },
  { id: 'outie', name: 'The 45 rule (outie)', level: 2 },
  { id: 'cage-pointing', name: 'Cage pointing', level: 2 },
  { id: 'rule-45', name: 'The 45 rule', level: 3 },
];
export const TECH_NAME: Record<string, string> = Object.fromEntries([
  ...TECHNIQUES.map((t) => [t.id, t.name] as [string, string]),
  ...OWN_TECH.map((t) => [t.id, t.name] as [string, string]),
]);

export interface Step {
  tech: TechId;
  level: number;
  place?: { cell: number; digit: number };
  elim?: { cell: number; digit: number }[];
  /** cells that make the pattern (highlight) */
  cells: number[];
  units?: number[];
  /** cages involved (highlight) */
  cages?: number[];
  text: string;
}

/** A sudoku LogicState that also knows the cages: placing a digit clears it from the rest of its cage. */
export class KState {
  s: LogicState;
  of: Int8Array;
  constructor(public cages: Cage[], grid: ArrayLike<number>) {
    this.of = cageIndex(cages);
    this.s = new LogicState(new Array(81).fill(0));
    for (let c = 0; c < 81; c++) if (grid[c]) this.place(c, grid[c]);
  }
  get values() { return this.s.values; }
  get cand() { return this.s.cand; }
  place(c: number, d: number) {
    this.s.place(c, d);
    for (const x of this.cages[this.of[c]].cells) if (x !== c) this.s.cand[x] &= ~bit(d);
  }
  apply(st: Step) {
    if (st.place) this.place(st.place.cell, st.place.digit);
    if (st.elim) for (const e of st.elim) this.s.eliminate(e.cell, e.digit);
  }
  solved() { return this.s.solved(); }
  broken() { return this.s.broken(); }
}

/**
 * Every assignment of different digits (drawn from candidates) to `cells` adding up to `total`.
 * `distinct(i, j)` says whether two of the cells must differ. Returns, per cell, the digits that appear in some
 * assignment, plus the digit-sets used (when all cells must differ). Bails out (null) if the search is huge.
 */
function feasible(cells: number[], cand: number[], total: number, distinct: (a: number, b: number) => boolean): { per: number[]; sets: number[] } | null {
  const n = cells.length;
  const per = new Array(n).fill(0);
  const sets = new Set<number>();
  const cur = new Array(n).fill(0);
  let nodes = 0;
  const minLeft = new Array(n + 1).fill(0), maxLeft = new Array(n + 1).fill(0);
  for (let i = n - 1; i >= 0; i--) {
    const ds = digitsOf(cand[i]);
    minLeft[i] = minLeft[i + 1] + (ds[0] ?? 99);
    maxLeft[i] = maxLeft[i + 1] + (ds[ds.length - 1] ?? -99);
  }
  const rec = (i: number, sum: number, used: number): boolean => {
    if (++nodes > 60000) return false;
    if (i === n) {
      if (sum !== total) return true;
      for (let j = 0; j < n; j++) per[j] |= bit(cur[j]);
      sets.add(used);
      return true;
    }
    const rem = total - sum;
    if (rem < minLeft[i] || rem > maxLeft[i]) return true;
    let m = cand[i];
    while (m) {
      const b = m & -m;
      m ^= b;
      const d = DIGIT[b];
      let clash = false;
      for (let j = 0; j < i; j++) if (cur[j] === d && distinct(i, j)) { clash = true; break; }
      if (clash) continue;
      cur[i] = d;
      if (!rec(i + 1, sum + d, used | b)) return false;
    }
    return true;
  };
  if (!rec(0, 0, 0)) return null;
  return { per, sets: [...sets] };
}

/**
 * Cage feasibility (all squares different): for each combination of the right size and sum, check by a small
 * matching DP that the squares can actually take those digits. Returns per-square digits that can appear in a
 * full assignment, and the combinations that work. Cached: the same cage states recur constantly.
 */
const CAGE_CACHE = new Map<string, { per: number[]; sets: number[] }>();
export function cageFeasible(cand: number[], rem: number): { per: number[]; sets: number[] } {
  const n = cand.length;
  const key = rem + '|' + cand.join(',');
  const hit = CAGE_CACHE.get(key);
  if (hit) return hit;
  const per = new Array(n).fill(0);
  const sets: number[] = [];
  const full = (1 << n) - 1;
  const F: Uint8Array[] = Array.from({ length: n + 1 }, () => new Uint8Array(1 << n));
  const B: Uint8Array[] = Array.from({ length: n + 1 }, () => new Uint8Array(1 << n));
  const cm = new Array(n).fill(0);
  const pos = new Array(10).fill(-1);
  if (rem > 0 && rem <= 45 && n <= 9) for (const m of COMBOS[n][rem]) {
    const ds = digitsOf(m);
    ds.forEach((d, p) => (pos[d] = p));
    let ok = true;
    for (let i = 0; i < n; i++) {
      let x = 0;
      for (const d of digitsOf(cand[i] & m)) x |= 1 << pos[d];
      cm[i] = x;
      if (!x) { ok = false; break; }
    }
    if (!ok) continue;
    for (let i = 0; i <= n; i++) { F[i].fill(0); B[i].fill(0); }
    F[0][0] = 1;
    for (let i = 0; i < n; i++) for (let mask = 0; mask <= full; mask++) {
      if (!F[i][mask]) continue;
      let a = cm[i] & ~mask;
      while (a) { const b = a & -a; a ^= b; F[i + 1][mask | b] = 1; }
    }
    if (!F[n][full]) continue;
    B[n][0] = 1;
    for (let i = n - 1; i >= 0; i--) for (let mask = 0; mask <= full; mask++) {
      let a = cm[i] & mask;
      while (a) { const b = a & -a; a ^= b; if (B[i + 1][mask ^ b]) { B[i][mask] = 1; break; } }
    }
    for (let i = 0; i < n; i++) for (let mask = 0; mask <= full; mask++) {
      if (!F[i][mask]) continue;
      let a = cm[i] & ~mask;
      while (a) { const b = a & -a; a ^= b; if (B[i + 1][full ^ mask ^ b]) per[i] |= bit(ds[31 - Math.clz32(b)]); }
    }
    sets.push(m);
  }
  const out = { per, sets };
  if (CAGE_CACHE.size > 40000) CAGE_CACHE.clear();
  CAGE_CACHE.set(key, out);
  return out;
}

type Finder = (k: KState) => Step | null;

const sudokuFinder = (id: string) => FINDERS.find((f) => f.id === id)!.find as unknown as Finder;

/** squares of a cage not yet filled, the digits used and the sum still needed */
function cageRest(k: KState, i: number) {
  const cage = k.cages[i];
  const open: number[] = [];
  let used = 0, rem = cage.sum;
  for (const c of cage.cells) {
    const v = k.values[c];
    if (v) { used |= bit(v); rem -= v; } else open.push(c);
  }
  return { open, used, rem };
}

const cageOrder = (k: KState) => k.cages.map((_, i) => i).sort((a, b) => k.cages[a].cells.length - k.cages[b].cells.length || Math.min(...k.cages[a].cells) - Math.min(...k.cages[b].cells));

const cageLast: Finder = (k) => {
  for (let i = 0; i < k.cages.length; i++) {
    const { open, rem } = cageRest(k, i);
    if (open.length !== 1) continue;
    const c = open[0];
    if (rem < 1 || rem > 9 || !(k.cand[c] & bit(rem)) || POP[k.cand[c]] === 1) continue;
    const cage = k.cages[i];
    return {
      tech: 'cage-last', level: 1, place: { cell: c, digit: rem }, cells: [c], cages: [i],
      text: `The cage at ${cellName(Math.min(...cage.cells))} adds up to ${cage.sum}. Its other squares already make ${cage.sum - rem}, so the last one must be ${cage.sum} − ${cage.sum - rem} = ${rem}.`,
    };
  }
  return null;
};

function describeElims(elim: { cell: number; digit: number }[]): string {
  const byCell = new Map<number, number[]>();
  for (const e of elim) byCell.set(e.cell, [...(byCell.get(e.cell) ?? []), e.digit]);
  if (byCell.size === 1) {
    const [[c, ds]] = [...byCell];
    return `${cellName(c)} can't be ${orList(ds.sort())}`;
  }
  const ds = [...new Set(elim.map((e) => e.digit))].sort();
  return `you can cross ${orList(ds)} off ${byCell.size} squares`;
}

const cageCombo: Finder = (k) => {
  for (const i of cageOrder(k)) {
    const { open, used, rem } = cageRest(k, i);
    if (open.length < 2) continue;
    const f = cageFeasible(open.map((c) => k.cand[c] & ~used), rem);
    const elim: { cell: number; digit: number }[] = [];
    open.forEach((c, j) => { for (const d of digitsOf(k.cand[c] & ~f.per[j])) elim.push({ cell: c, digit: d }); });
    if (!elim.length) continue;
    const cage = k.cages[i];
    const sets = f.sets.sort((a, b) => a - b);
    const filled = cage.cells.length - open.length;
    const head = filled
      ? `The ${cage.sum} cage at ${cellName(Math.min(...cage.cells))} still needs ${rem} in its ${open.length} empty squares.`
      : `The cage at ${cellName(Math.min(...cage.cells))} has ${open.length} squares adding up to ${cage.sum}.`;
    const ways = sets.length === 1
      ? `The only way to make that is ${comboText(sets[0])}.`
      : sets.length <= 4
        ? `It can only be ${orList(sets.map(comboText))}.`
        : `Only the digits ${andList(digitsOf(sets.reduce((a, b) => a | b, 0)))} can fit.`;
    return {
      tech: 'cage-combo', level: 1, elim, cells: open, cages: [i],
      text: `${head} ${ways} So ${describeElims(elim)}.`,
    };
  }
  return null;
};

const cagePointing: Finder = (k) => {
  for (const i of cageOrder(k)) {
    const { open, used, rem } = cageRest(k, i);
    if (open.length < 2) continue;
    const f = cageFeasible(open.map((c) => k.cand[c] & ~used), rem);
    if (!f.sets.length) continue;
    const must = f.sets.reduce((a, b) => a & b, 511);
    for (const d of digitsOf(must)) {
      const where = open.filter((_, j) => f.per[j] & bit(d));
      if (!where.length) continue;
      for (const lineOf of [rowOf, colOf, boxOf]) {
        const line = lineOf(where[0]);
        if (!where.every((c) => lineOf(c) === line)) continue;
        const u = lineOf === rowOf ? line : lineOf === colOf ? 9 + line : 18 + line;
        const cageSet = k.cages[i].cells;
        const elim = UNITS[u].filter((c) => !cageSet.includes(c) && !k.values[c] && k.cand[c] & bit(d)).map((cell) => ({ cell, digit: d }));
        if (!elim.length) continue;
        const cage = k.cages[i];
        return {
          tech: 'cage-pointing', level: 2, elim, cells: where, cages: [i], units: [u],
          text: `Every way to finish the ${cage.sum} cage at ${cellName(Math.min(...cage.cells))} uses a ${d}, and that ${d} must sit in ${unitName(u)}. So no other square in ${unitName(u)} can be ${d}.`,
        };
      }
    }
  }
  return null;
};

/** groups of whole units for the 45 rule: k units adding to 45k */
interface Region { cells: number[]; k: number; name: string }
const REGIONS_1: Region[] = UNITS.map((u, i) => ({ cells: u, k: 1, name: unitName(i) }));
const REGIONS_N: Region[] = [];
for (let i = 0; i < 8; i++) {
  REGIONS_N.push({ cells: [...UNITS[i], ...UNITS[i + 1]], k: 2, name: `rows ${i + 1} and ${i + 2}` });
  REGIONS_N.push({ cells: [...UNITS[9 + i], ...UNITS[10 + i]], k: 2, name: `columns ${i + 1} and ${i + 2}` });
}
for (let b = 0; b < 3; b++) {
  REGIONS_N.push({ cells: [...UNITS[b * 3], ...UNITS[b * 3 + 1], ...UNITS[b * 3 + 2]], k: 3, name: `rows ${b * 3 + 1} to ${b * 3 + 3}` });
  REGIONS_N.push({ cells: [...UNITS[9 + b * 3], ...UNITS[10 + b * 3], ...UNITS[11 + b * 3]], k: 3, name: `columns ${b * 3 + 1} to ${b * 3 + 3}` });
}
for (let r = 0; r < 3; r++) for (let c = 0; c < 2; c++) {
  const a = 18 + r * 3 + c;
  REGIONS_N.push({ cells: [...UNITS[a], ...UNITS[a + 1]], k: 2, name: `${unitName(a)} and ${unitName(a + 1).replace(/^the /, 'the ')}` });
}
for (let r = 0; r < 2; r++) for (let c = 0; c < 3; c++) {
  const a = 18 + r * 3 + c;
  REGIONS_N.push({ cells: [...UNITS[a], ...UNITS[a + 3]], k: 2, name: `${unitName(a)} and ${unitName(a + 3)}` });
}

const seesOrCage = (k: KState, a: number, b: number) =>
  rowOf(a) === rowOf(b) || colOf(a) === colOf(b) || boxOf(a) === boxOf(b) || k.of[a] === k.of[b];

interface RegionInfo { reg: Region; ins: number[]; outs: number[]; inside: number[]; touching: number[]; sumIn: number; sumTouch: number }
const REGION_CACHE = new WeakMap<Cage[], Map<Region[], RegionInfo[]>>();
function regionInfo(cages: Cage[], regions: Region[]): RegionInfo[] {
  let m = REGION_CACHE.get(cages);
  if (!m) { m = new Map(); REGION_CACHE.set(cages, m); }
  let out = m.get(regions);
  if (out) return out;
  out = regions.map((reg) => {
    const inR = new Uint8Array(81);
    for (const c of reg.cells) inR[c] = 1;
    let sumIn = 0, sumTouch = 0;
    const covered = new Uint8Array(81);
    const outs: number[] = [];
    const inside: number[] = [], touching: number[] = [];
    cages.forEach((cage, i) => {
      const n = cage.cells.filter((c) => inR[c]).length;
      if (!n) return;
      touching.push(i);
      sumTouch += cage.sum;
      for (const c of cage.cells) if (!inR[c]) outs.push(c);
      if (n === cage.cells.length) {
        inside.push(i);
        sumIn += cage.sum;
        for (const c of cage.cells) covered[c] = 1;
      }
    });
    return { reg, ins: reg.cells.filter((c) => !covered[c]), outs, inside, touching, sumIn, sumTouch };
  });
  m.set(regions, out);
  return out;
}

function rule45(k: KState, regions: Region[], maxSet: number, level: number): Step | null {
  for (const { reg, ins, outs, inside, touching, sumIn, sumTouch } of regionInfo(k.cages, regions)) {
    const total = 45 * reg.k;
    const tries: { kind: 'innie' | 'outie'; cells: number[]; sum: number; cages: number[] }[] = [
      { kind: 'innie', cells: ins, sum: total - sumIn, cages: inside },
      { kind: 'outie', cells: outs, sum: sumTouch - total, cages: touching },
    ];
    for (const t of tries) {
      const n = t.cells.length;
      if (!n || n > maxSet) continue;
      if (level === 2 && n !== 1) continue;
      // a set that is exactly one cage tells us nothing new
      const ci = k.of[t.cells[0]];
      if (t.cells.every((c) => k.of[c] === ci) && k.cages[ci].cells.length === n) continue;
      const open = t.cells.filter((c) => !k.values[c]);
      if (!open.length) continue;
      const rem = t.sum - t.cells.reduce((s, c) => s + k.values[c], 0);
      const f = feasible(open, open.map((c) => k.cand[c]), rem, (a, b) => seesOrCage(k, open[a], open[b]));
      if (!f) continue;
      const elim: { cell: number; digit: number }[] = [];
      open.forEach((c, j) => { for (const d of digitsOf(k.cand[c] & ~f.per[j])) elim.push({ cell: c, digit: d }); });
      if (!elim.length) continue;
      const word = reg.k === 1 ? `${cap(reg.name)} adds up to 45` : `${cap(reg.name)} add up to ${total}`;
      if (n === 1 && open.length === 1 && POP[f.per[0]] === 1) {
        const d = DIGIT[f.per[0]];
        const c = open[0];
        const text = t.kind === 'innie'
          ? `The 45 rule. ${word}. The cages wholly inside make ${total - t.sum}, so the one square left over, ${cellName(c)}, must be ${total} − ${total - t.sum} = ${d}.`
          : `The 45 rule. ${word}. The cages that touch it make ${t.sum + total}, so the one square poking out, ${cellName(c)}, must be ${t.sum + total} − ${total} = ${d}.`;
        return { tech: reg.k === 1 ? t.kind : 'rule-45', level: reg.k === 1 ? 2 : 3, place: { cell: c, digit: d }, cells: [c], cages: t.cages, text };
      }
      const what = t.kind === 'innie'
        ? `The cages wholly inside make ${total - t.sum}, so the ${n} squares left over add up to ${t.sum}.`
        : `The cages that touch it make ${t.sum + total}, so the ${n} squares poking out add up to ${t.sum}.`;
      return {
        tech: 'rule-45', level: 3, elim, cells: t.cells, cages: t.cages,
        text: `The 45 rule. ${word}. ${what} So ${describeElims(elim)}.`,
      };
    }
  }
  return null;
}

const ORDER: { id: TechId; level: number; find: Finder }[] = [
  { id: 'full-house', level: 1, find: sudokuFinder('full-house') },
  { id: 'naked-single', level: 1, find: sudokuFinder('naked-single') },
  { id: 'hidden-single', level: 1, find: sudokuFinder('hidden-single') },
  { id: 'cage-last', level: 1, find: cageLast },
  { id: 'cage-combo', level: 1, find: cageCombo },
  { id: 'innie', level: 2, find: (k) => rule45(k, REGIONS_1, 1, 2) },
  { id: 'cage-pointing', level: 2, find: cagePointing },
  ...(['pointing', 'claiming', 'naked-pair', 'hidden-pair'] as TechId[]).map((id) => ({ id, level: 2, find: sudokuFinder(id) })),
  { id: 'rule-45', level: 3, find: (k) => rule45(k, REGIONS_1, 3, 3) ?? rule45(k, REGIONS_N, 3, 3) },
  ...(['naked-triple', 'hidden-triple', 'x-wing', 'xy-wing'] as TechId[]).map((id) => ({ id, level: 3, find: sudokuFinder(id) })),
  ...(['naked-quad', 'hidden-quad', 'swordfish', 'xyz-wing', 'colouring', 'xy-chain', 'jellyfish'] as TechId[]).map((id) => ({ id, level: 4, find: sudokuFinder(id) })),
];

const OWN = new Set<string>(['cage-last', 'cage-combo', 'innie', 'cage-pointing', 'rule-45']);
function runFinder(f: { id: TechId; level: number; find: Finder }, k: KState): Step | null {
  // sudoku finders work on the inner LogicState
  const st = OWN.has(f.id) ? f.find(k) : (f.find as unknown as (s: LogicState) => Step | null)(k.s);
  if (st) st.level = Math.max(st.level, f.level);
  return st;
}

/** The simplest next logical step, using techniques up to maxLevel. */
export function nextStep(k: KState, maxLevel = 4): Step | null {
  for (const f of ORDER) {
    if (f.level > maxLevel) break;
    const st = runFinder(f, k);
    if (st) {
      if (!st.text.startsWith(TECH_NAME[st.tech]) && !st.text.startsWith('The 45 rule')) st.text = `${TECH_NAME[st.tech]}. ${st.text}`;
      return st;
    }
  }
  return null;
}

export interface Grade {
  solved: boolean;
  /** hardest level used (1-4); 99 if it could not be finished logically within maxLevel */
  level: number;
  steps: number;
  used: Partial<Record<TechId, number>>;
  /** the state where it stopped (for adding beginner givens) */
  state: KState;
}

export function grade(cages: Cage[], givens: ArrayLike<number>, maxLevel = 4): Grade {
  const k = new KState(cages, givens);
  let level = 1, steps = 0;
  const used: Partial<Record<TechId, number>> = {};
  while (!k.solved()) {
    if (k.broken()) return { solved: false, level: 99, steps, used, state: k };
    const st = nextStep(k, maxLevel);
    if (!st) return { solved: false, level: 99, steps, used, state: k };
    k.apply(st);
    steps++;
    used[st.tech] = (used[st.tech] ?? 0) + 1;
    if (st.level > level) level = st.level;
  }
  return { solved: true, level, steps, used, state: k };
}

// ---------- generator ----------
/** Easy puzzles may print up to this many digits so beginners have a foothold. */
export const MAX_EASY_GIVENS = 8;

/** Apply every basic (level 1) deduction at once; true if anything changed. */
function bulkBasic(k: KState): boolean | null {
  let changed = false;
  // singles
  for (let c = 0; c < 81; c++) {
    if (k.values[c]) continue;
    const m = k.cand[c];
    if (!m) return null;
    if (POP[m] === 1) { k.place(c, DIGIT[m]); changed = true; }
  }
  for (const u of UNITS) {
    let once = 0, twice = 0, placed = 0;
    for (const c of u) {
      if (k.values[c]) { placed |= bit(k.values[c]); continue; }
      twice |= once & k.cand[c];
      once |= k.cand[c];
    }
    if ((once | placed) !== 511) return null;
    let single = once & ~twice & ~placed;
    while (single) {
      const b = single & -single;
      single ^= b;
      for (const c of u) if (!k.values[c] && k.cand[c] & b) { k.place(c, DIGIT[b]); changed = true; break; }
    }
  }
  // cages
  for (let i = 0; i < k.cages.length; i++) {
    const { open, used, rem } = cageRest(k, i);
    if (!open.length) { if (rem !== 0) return null; continue; }
    const f = cageFeasible(open.map((c) => k.cand[c] & ~used), rem);
    for (let j = 0; j < open.length; j++) {
      const c = open[j];
      if (!f.per[j]) return null;
      if (k.cand[c] & ~f.per[j]) { k.cand[c] &= f.per[j]; changed = true; }
    }
  }
  return changed;
}

/**
 * Fast logical solve for the generator: basic deductions in bulk, harder techniques one at a time.
 * Returns the hardest level needed (99 if stuck / contradiction). Mutates k.
 */
export function fastSolve(k: KState, maxLevel: number, startLevel = 1): { solved: boolean; level: number; top: number } {
  let level = startLevel, top = 0;
  for (;;) {
    if (k.solved()) return { solved: true, level, top };
    const b = bulkBasic(k);
    if (b === null || k.broken()) return { solved: false, level: 99, top };
    if (b) continue;
    let st: Step | null = null;
    for (const f of ORDER) {
      if (f.level === 1) continue;
      if (f.level > maxLevel) break;
      st = runFinder(f, k);
      if (st) break;
    }
    if (!st) return { solved: false, level, top };
    k.apply(st);
    if (st.level > level) { level = st.level; top = 0; }
    if (st.level === level) top++;
  }
}

/**
 * Search with full propagation (singles, hidden singles, cage combinations) at every node.
 * Much stronger than solveCount on cage-heavy grids; used by the generator to find two answers that differ.
 */
export function searchCount(k0: KState, limit = 2, nodeLimit = 20000): { count: number; solutions: number[][]; aborted: boolean } {
  const solutions: number[][] = [];
  let nodes = 0, aborted = false;
  const rec = (k: KState): boolean => {
    if (++nodes > nodeLimit) { aborted = true; return true; }
    for (;;) {
      const b = bulkBasic(k);
      if (b === null || k.broken()) return false;
      if (!b) break;
    }
    if (k.solved()) {
      if (!isSolved(k.cages, k.values)) return false;
      solutions.push(Array.from(k.values));
      return solutions.length >= limit;
    }
    let best = -1, bestN = 10;
    for (let c = 0; c < 81; c++) if (!k.values[c] && POP[k.cand[c]] < bestN) { bestN = POP[k.cand[c]]; best = c; }
    for (const d of digitsOf(k.cand[best])) {
      const t = cloneState(k, k.cages);
      t.place(best, d);
      if (rec(t)) return true;
    }
    return false;
  };
  rec(cloneState(k0, k0.cages));
  return { count: solutions.length, solutions, aborted };
}

function cloneState(k: KState, cages: Cage[]): KState {
  const n = new KState(cages, new Array(81).fill(0));
  n.s.values.set(k.s.values);
  n.s.cand.set(k.s.cand);
  return n;
}

export function tryOnce(rng: Rng, diff: DifficultyId, stats?: { level?: number; why?: string }): Omit<Puzzle, 'seed' | 'difficulty'> | null {
  const target = LEVEL_OF[diff];
  const solution = randomSolution(rng);
  let cages = makeCages(solution, rng, diff);
  const givens = new Array(81).fill(0);
  let k = new KState(cages, givens);
  // Solve as far as logic goes. Where it stalls, either the puzzle has several answers (then split a cage
  // where two answers differ) or it is merely hard. Deductions stay valid after a split, so keep going.
  for (let i = 0; ; i++) {
    const r = fastSolve(k, target);
    if (r.solved) break;
    if (r.level === 99 && k.broken()) { if (stats) stats.why = 'broken'; return null; }
    if (i > 40) { if (stats) stats.why = 'splits'; return null; }
    if (diff === 'easy') {
      // beginners get a printed digit where they are most stuck
      if (givens.filter(Boolean).length >= MAX_EASY_GIVENS) return null;
      let best = -1, bestN = 10;
      for (let c = 0; c < 81; c++) if (!k.values[c] && POP[k.cand[c]] < bestN) { bestN = POP[k.cand[c]]; best = c; }
      givens[best] = solution[best];
      k.place(best, solution[best]);
      continue;
    }
    const b = searchCount(k, 2, 300);
    if (b.count === 0 && !b.aborted) return null;
    // Two answers: split a cage where they differ. Otherwise (one answer, but beyond our logic, or too big a
    // search to tell) split a big unfinished cage: more cages = more information.
    const of = cageIndex(cages);
    const spots = b.count === 2
      ? shuffle(Array.from({ length: 81 }, (_, c) => c).filter((c) => b.solutions[0][c] !== b.solutions[1][c]), rng)
      : shuffle(Array.from({ length: 81 }, (_, c) => c).filter((c) => !k.values[c]), rng).sort((p, q) => cages[of[q]].cells.length - cages[of[p]].cells.length);
    let done = false;
    for (const c of spots) {
      const ci = of[c];
      const parts = splitCage(cages[ci], solution, rng);
      if (!parts) continue;
      cages = [...cages.slice(0, ci), ...parts, ...cages.slice(ci + 1)];
      done = true;
      break;
    }
    if (!done) { if (stats) stats.why = 'nosplit'; return null; }
    k = cloneState(k, cages);
  }
  if (stats) {
    for (let L = 1; L <= 4; L++) if (fastSolve(new KState(cages, givens), L).solved) { stats.level = L; break; }
    return null;
  }
  // grade the finished puzzle from scratch: it must need exactly the target level
  const ok = fastSolve(new KState(cages, givens), target);
  if (!ok.solved) return null;
  if (target > 1 && fastSolve(new KState(cages, givens), Math.min(target, 3) - 1).solved) return null;
  // Expert: the same tools as Hard, but needed again and again, with bigger cages
  if (diff === 'expert' && ok.top < 2) return null;
  return { cages, givens, solution, level: target };
}

/** Generate a puzzle. Deterministic in (difficulty, seed). */
export function generate(diff: DifficultyId, seed: number): Puzzle {
  const rng = mulberry32(seed ^ (LEVEL_OF[diff] * 0x2545f491));
  for (let attempt = 0; attempt < 300; attempt++) {
    const p = tryOnce(rng, diff);
    if (p) return { ...p, seed, difficulty: diff };
  }
  throw new Error('Could not generate a puzzle');
}

// ---------- hints for a game in progress ----------
export interface HintResult {
  kind: 'mistake' | 'step' | 'reveal' | 'done';
  cells: number[];
  cages?: number[];
  step?: Step;
  text: string;
}

export function hintFor(cages: Cage[], values: ArrayLike<number>, solution: ArrayLike<number>, elims: { cell: number; digit: number }[] = []): HintResult {
  const wrong: number[] = [];
  for (let c = 0; c < 81; c++) if (values[c] && values[c] !== solution[c]) wrong.push(c);
  if (wrong.length) {
    return {
      kind: 'mistake', cells: wrong,
      text: wrong.length === 1
        ? `I am afraid the ${values[wrong[0]]} in ${cellName(wrong[0])} is not right. Do clear it before going on.`
        : `A few squares are not right yet (I have marked ${wrong.length} of them). Do clear those before going on.`,
    };
  }
  const k = new KState(cages, values);
  for (const e of elims) if (!k.values[e.cell] && solution[e.cell] !== e.digit) k.s.eliminate(e.cell, e.digit);
  if (k.solved()) return { kind: 'done', cells: [], text: 'Every square is filled. Splendid!' };
  const st = nextStep(k, 4);
  if (st) return { kind: 'step', step: st, cells: st.place ? [st.place.cell] : st.cells, cages: st.cages, text: st.text };
  let c = 0;
  while (values[c]) c++;
  return {
    kind: 'reveal', cells: [c],
    step: { tech: 'naked-single', level: 4, place: { cell: c, digit: solution[c] }, cells: [c], text: '' },
    text: `Frankly, this one has defeated me too. Let me simply pencil in a square: ${cellName(c)} is ${solution[c]}.`,
  };
}

/** Is the grid filled in and correct by the rules (not just matching our solution)? */
export function isSolved(cages: Cage[], values: ArrayLike<number>): boolean {
  for (let c = 0; c < 81; c++) if (!values[c]) return false;
  for (const u of UNITS) if (new Set(u.map((c) => values[c])).size !== 9) return false;
  for (const k of cages) {
    if (new Set(k.cells.map((c) => values[c])).size !== k.cells.length) return false;
    if (k.cells.reduce((s, c) => s + values[c], 0) !== k.sum) return false;
  }
  return true;
}
