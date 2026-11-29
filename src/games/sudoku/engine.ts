/**
 * Sudoku engine: pure logic, no DOM.
 *  - bitmask backtracking solver (counts up to N solutions) for uniqueness
 *  - human-style logical solver used for grading and for hints
 *  - seeded generator for four difficulty levels
 *
 * Cells are indexed 0..80, row-major. Values 1..9, 0 = empty.
 * Candidate masks use bit (d-1) for digit d.
 */
import { mulberry32, shuffle, type Rng } from '@/core/rng';

export type DifficultyId = 'easy' | 'medium' | 'hard' | 'expert';
export const DIFFICULTIES: DifficultyId[] = ['easy', 'medium', 'hard', 'expert'];
export const LEVEL_OF: Record<DifficultyId, 1 | 2 | 3 | 4> = { easy: 1, medium: 2, hard: 3, expert: 4 };

// ---------- geometry ----------
export const rowOf = (c: number) => (c / 9) | 0;
export const colOf = (c: number) => c % 9;
export const boxOf = (c: number) => ((rowOf(c) / 3) | 0) * 3 + ((colOf(c) / 3) | 0);

/** 27 units: rows 0-8, columns 9-17, boxes 18-26 */
export const UNITS: number[][] = [];
for (let r = 0; r < 9; r++) UNITS.push(Array.from({ length: 9 }, (_, c) => r * 9 + c));
for (let c = 0; c < 9; c++) UNITS.push(Array.from({ length: 9 }, (_, r) => r * 9 + c));
for (let b = 0; b < 9; b++) {
  const r0 = ((b / 3) | 0) * 3;
  const c0 = (b % 3) * 3;
  const u: number[] = [];
  for (let i = 0; i < 9; i++) u.push((r0 + ((i / 3) | 0)) * 9 + c0 + (i % 3));
  UNITS.push(u);
}
export const PEERS: number[][] = [];
const PEER_SET: Uint8Array[] = [];
for (let c = 0; c < 81; c++) {
  const s = new Set<number>();
  for (const u of [rowOf(c), 9 + colOf(c), 18 + boxOf(c)]) for (const x of UNITS[u]) if (x !== c) s.add(x);
  PEERS.push([...s]);
  const m = new Uint8Array(81);
  s.forEach((x) => (m[x] = 1));
  PEER_SET.push(m);
}
export const sees = (a: number, b: number) => a !== b && PEER_SET[a][b] === 1;

export const POP = new Uint8Array(512);
for (let m = 1; m < 512; m++) POP[m] = POP[m >> 1] + (m & 1);
/** digit for a single-bit mask */
const DIGIT = new Uint8Array(512);
for (let d = 1; d <= 9; d++) DIGIT[1 << (d - 1)] = d;
export const digitsOf = (m: number) => {
  const out: number[] = [];
  for (let d = 1; d <= 9; d++) if (m & (1 << (d - 1))) out.push(d);
  return out;
};
const bit = (d: number) => 1 << (d - 1);

// ---------- names in plain English ----------
const BOX_NAMES = ['top-left', 'top-middle', 'top-right', 'middle-left', 'centre', 'middle-right', 'bottom-left', 'bottom-middle', 'bottom-right'];
export function unitName(u: number): string {
  if (u < 9) return `row ${u + 1}`;
  if (u < 18) return `column ${u - 8}`;
  return `the ${BOX_NAMES[u - 18]} box`;
}
export const cellName = (c: number) => `row ${rowOf(c) + 1}, column ${colOf(c) + 1}`;
const andList = (xs: (string | number)[]) =>
  xs.length <= 1 ? String(xs[0] ?? '') : xs.slice(0, -1).join(', ') + ' and ' + xs[xs.length - 1];
const orList = (xs: (string | number)[]) =>
  xs.length <= 1 ? String(xs[0] ?? '') : xs.slice(0, -1).join(', ') + ' or ' + xs[xs.length - 1];
const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

// ---------- brute-force solver ----------
/**
 * Count solutions up to `limit`. Returns count and the first solution found.
 */
export function solveCount(grid: ArrayLike<number>, limit = 2): { count: number; solution: number[] | null } {
  const g = new Int8Array(81);
  const rows = new Int32Array(9), cols = new Int32Array(9), boxes = new Int32Array(9);
  for (let c = 0; c < 81; c++) {
    const v = grid[c];
    if (!v) continue;
    const b = bit(v), r = rowOf(c), k = colOf(c), x = boxOf(c);
    if (rows[r] & b || cols[k] & b || boxes[x] & b) return { count: 0, solution: null };
    rows[r] |= b; cols[k] |= b; boxes[x] |= b; g[c] = v;
  }
  const empties: number[] = [];
  for (let c = 0; c < 81; c++) if (!g[c]) empties.push(c);
  const R = empties.map(rowOf), C = empties.map(colOf), B = empties.map(boxOf);
  let count = 0;
  let solution: number[] | null = null;
  const n = empties.length;
  const rec = (filled: number): boolean => {
    if (filled === n) {
      count++;
      if (!solution) solution = Array.from(g);
      return count >= limit;
    }
    let best = -1, bestMask = 0, bestN = 10;
    for (let i = 0; i < n; i++) {
      if (g[empties[i]]) continue;
      const m = ~(rows[R[i]] | cols[C[i]] | boxes[B[i]]) & 511;
      const p = POP[m];
      if (p < bestN) {
        bestN = p; best = i; bestMask = m;
        if (p <= 1) break;
      }
    }
    if (bestN === 0) return false;
    const cell = empties[best], r = R[best], k = C[best], x = B[best];
    let m = bestMask;
    while (m) {
      const b = m & -m;
      m ^= b;
      g[cell] = DIGIT[b];
      rows[r] |= b; cols[k] |= b; boxes[x] |= b;
      const stop = rec(filled + 1);
      rows[r] ^= b; cols[k] ^= b; boxes[x] ^= b;
      g[cell] = 0;
      if (stop) return true;
    }
    return false;
  };
  rec(0);
  return { count, solution };
}

export const isUnique = (grid: ArrayLike<number>) => solveCount(grid, 2).count === 1;

/** A random complete, valid grid. */
export function randomSolution(rng: Rng): number[] {
  const g = new Array(81).fill(0);
  const rows = new Int32Array(9), cols = new Int32Array(9), boxes = new Int32Array(9);
  const order = shuffle(Array.from({ length: 81 }, (_, i) => i), rng);
  const rec = (): boolean => {
    let best = -1, bestMask = 0, bestN = 10;
    for (const c of order) {
      if (g[c]) continue;
      const m = ~(rows[rowOf(c)] | cols[colOf(c)] | boxes[boxOf(c)]) & 511;
      if (POP[m] < bestN) { bestN = POP[m]; best = c; bestMask = m; if (bestN <= 1) break; }
    }
    if (best < 0) return true;
    if (bestN === 0) return false;
    const ds = shuffle(digitsOf(bestMask), rng);
    for (const d of ds) {
      const b = bit(d);
      g[best] = d; rows[rowOf(best)] |= b; cols[colOf(best)] |= b; boxes[boxOf(best)] |= b;
      if (rec()) return true;
      g[best] = 0; rows[rowOf(best)] ^= b; cols[colOf(best)] ^= b; boxes[boxOf(best)] ^= b;
    }
    return false;
  };
  rec();
  return g;
}

// ---------- logical solver ----------
export type TechId =
  | 'full-house' | 'hidden-single' | 'naked-single'
  | 'pointing' | 'claiming' | 'naked-pair' | 'hidden-pair'
  | 'naked-triple' | 'hidden-triple' | 'x-wing' | 'xy-wing' | 'naked-quad' | 'hidden-quad'
  | 'swordfish' | 'xyz-wing' | 'colouring' | 'xy-chain' | 'jellyfish';

export const TECHNIQUES: { id: TechId; name: string; level: 1 | 2 | 3 | 4 }[] = [
  { id: 'full-house', name: 'Last square', level: 1 },
  { id: 'hidden-single', name: 'Hidden single', level: 1 },
  { id: 'naked-single', name: 'Naked single', level: 1 },
  { id: 'pointing', name: 'Pointing pair', level: 2 },
  { id: 'claiming', name: 'Box-line reduction', level: 2 },
  { id: 'naked-pair', name: 'Naked pair', level: 2 },
  { id: 'hidden-pair', name: 'Hidden pair', level: 2 },
  { id: 'naked-triple', name: 'Naked triple', level: 3 },
  { id: 'hidden-triple', name: 'Hidden triple', level: 3 },
  { id: 'x-wing', name: 'X-Wing', level: 3 },
  { id: 'xy-wing', name: 'XY-Wing', level: 3 },
  { id: 'naked-quad', name: 'Naked quad', level: 3 },
  { id: 'hidden-quad', name: 'Hidden quad', level: 3 },
  { id: 'swordfish', name: 'Swordfish', level: 4 },
  { id: 'xyz-wing', name: 'XYZ-Wing', level: 4 },
  { id: 'colouring', name: 'Simple colouring', level: 4 },
  { id: 'xy-chain', name: 'XY-Chain', level: 4 },
  { id: 'jellyfish', name: 'Jellyfish', level: 4 },
];
const TECH_LEVEL = Object.fromEntries(TECHNIQUES.map((t) => [t.id, t.level])) as Record<TechId, number>;
export const techName = (t: TechId) => TECHNIQUES.find((x) => x.id === t)!.name;

export interface Step {
  tech: TechId;
  level: number;
  /** a placement */
  place?: { cell: number; digit: number };
  /** candidate eliminations */
  elim?: { cell: number; digit: number }[];
  /** cells that make the pattern (highlight) */
  cells: number[];
  /** the unit(s) involved, for highlighting */
  units?: number[];
  text: string;
}

export class LogicState {
  values: Int8Array;
  cand: Uint16Array;
  constructor(grid: ArrayLike<number>) {
    this.values = new Int8Array(81);
    this.cand = new Uint16Array(81).fill(511);
    for (let c = 0; c < 81; c++) if (grid[c]) this.place(c, grid[c]);
  }
  place(c: number, d: number) {
    this.values[c] = d;
    this.cand[c] = 0;
    const b = ~bit(d);
    for (const p of PEERS[c]) this.cand[p] &= b;
  }
  eliminate(c: number, d: number) {
    this.cand[c] &= ~bit(d);
  }
  apply(s: Step) {
    if (s.place) this.place(s.place.cell, s.place.digit);
    if (s.elim) for (const e of s.elim) this.eliminate(e.cell, e.digit);
  }
  solved() {
    for (let c = 0; c < 81; c++) if (!this.values[c]) return false;
    return true;
  }
  /** true if some empty cell has no candidates, or a unit lost a digit */
  broken() {
    for (let c = 0; c < 81; c++) if (!this.values[c] && !this.cand[c]) return true;
    return false;
  }
  /** cells of unit u that can hold d */
  where(u: number, d: number): number[] {
    const b = bit(d);
    return UNITS[u].filter((c) => this.cand[c] & b);
  }
  hasValue(u: number, d: number) {
    return UNITS[u].some((c) => this.values[c] === d);
  }
}

function combos<T>(arr: T[], k: number): T[][] {
  const out: T[][] = [];
  const cur: T[] = [];
  const rec = (i: number) => {
    if (cur.length === k) { out.push(cur.slice()); return; }
    for (let j = i; j <= arr.length - (k - cur.length); j++) { cur.push(arr[j]); rec(j + 1); cur.pop(); }
  };
  rec(0);
  return out;
}

// unit order for searches: boxes first (people scan boxes), then rows, then columns
const UNIT_ORDER = [...Array.from({ length: 9 }, (_, i) => 18 + i), ...Array.from({ length: 18 }, (_, i) => i)];

type Finder = (s: LogicState) => Step | null;

const fullHouse: Finder = (s) => {
  for (const u of UNIT_ORDER) {
    const empty = UNITS[u].filter((c) => !s.values[c]);
    if (empty.length !== 1) continue;
    const c = empty[0];
    let used = 0;
    for (const x of UNITS[u]) if (s.values[x]) used |= bit(s.values[x]);
    const m = ~used & 511;
    if (POP[m] !== 1) continue;
    const d = DIGIT[m];
    return {
      tech: 'full-house', level: 1, place: { cell: c, digit: d }, cells: [c], units: [u],
      text: `${cap(unitName(u))} has just one empty square left, and the only digit it is missing is ${d}. So that square is ${d}.`,
    };
  }
  return null;
};

const hiddenSingle: Finder = (s) => {
  for (const u of UNIT_ORDER) {
    for (let d = 1; d <= 9; d++) {
      if (s.hasValue(u, d)) continue;
      const w = s.where(u, d);
      if (w.length !== 1) continue;
      const c = w[0];
      const plain = UNITS[u].every((x) => x === c || s.values[x] || PEERS[x].some((p) => s.values[p] === d));
      return {
        tech: 'hidden-single', level: 1, place: { cell: c, digit: d }, cells: [c], units: [u],
        text: plain
          ? `Look at ${unitName(u)}: ${d} can only go in one square. Every other gap there already sees a ${d}. So ${d} goes in ${cellName(c)}.`
          : `Look at ${unitName(u)}: ${d} can only go in one square, once the earlier eliminations are counted. So ${d} goes in ${cellName(c)}.`,
      };
    }
  }
  return null;
};

const nakedSingle: Finder = (s) => {
  for (let c = 0; c < 81; c++) {
    if (s.values[c] || POP[s.cand[c]] !== 1) continue;
    const d = DIGIT[s.cand[c]];
    let seen = 0;
    for (const p of PEERS[c]) if (s.values[p]) seen |= bit(s.values[p]);
    const plain = POP[~seen & 511] === 1;
    return {
      tech: 'naked-single', level: 1, place: { cell: c, digit: d }, cells: [c],
      units: [rowOf(c), 9 + colOf(c), 18 + boxOf(c)],
      text: plain
        ? `Look at the square in ${cellName(c)}. Its row, column and box already use every digit except ${d}, so it must be ${d}.`
        : `Look at the square in ${cellName(c)}. Once the digits it can see are crossed off, along with the ones ruled out so far, only ${d} is left. So it must be ${d}.`,
    };
  }
  return null;
};

const pointing: Finder = (s) => {
  for (let b = 0; b < 9; b++) {
    const u = 18 + b;
    for (let d = 1; d <= 9; d++) {
      const w = s.where(u, d);
      if (w.length < 2 || w.length > 3) continue;
      for (const lineOf of [rowOf, colOf]) {
        const line = lineOf(w[0]);
        if (!w.every((c) => lineOf(c) === line)) continue;
        const lu = lineOf === rowOf ? line : 9 + line;
        const elim = UNITS[lu].filter((c) => boxOf(c) !== b && s.cand[c] & bit(d)).map((cell) => ({ cell, digit: d }));
        if (!elim.length) continue;
        return {
          tech: 'pointing', level: 2, elim, cells: w, units: [u, lu],
          text: `In ${unitName(u)}, the ${d} has to go in ${unitName(lu)} (those are the only spots for it). So ${d} can't go anywhere else in ${unitName(lu)}, and you can cross it off there.`,
        };
      }
    }
  }
  return null;
};

const claiming: Finder = (s) => {
  for (let lu = 0; lu < 18; lu++) {
    for (let d = 1; d <= 9; d++) {
      const w = s.where(lu, d);
      if (w.length < 2 || w.length > 3) continue;
      const b = boxOf(w[0]);
      if (!w.every((c) => boxOf(c) === b)) continue;
      const lineOf = lu < 9 ? rowOf : colOf;
      const line = lu < 9 ? lu : lu - 9;
      const elim = UNITS[18 + b].filter((c) => lineOf(c) !== line && s.cand[c] & bit(d)).map((cell) => ({ cell, digit: d }));
      if (!elim.length) continue;
      return {
        tech: 'claiming', level: 2, elim, cells: w, units: [lu, 18 + b],
        text: `In ${unitName(lu)}, the ${d} can only go inside ${unitName(18 + b)}. So the ${d} for that box is somewhere in ${unitName(lu)}, and no other square in the box can be ${d}.`,
      };
    }
  }
  return null;
};

function nakedSubset(k: number, tech: TechId, word: string): Finder {
  return (s) => {
    for (const u of UNIT_ORDER) {
      const empty = UNITS[u].filter((c) => !s.values[c]);
      if (empty.length <= k) continue;
      const small = empty.filter((c) => POP[s.cand[c]] >= 2 && POP[s.cand[c]] <= k);
      if (small.length < k) continue;
      for (const set of combos(small, k)) {
        let m = 0;
        for (const c of set) m |= s.cand[c];
        if (POP[m] !== k) continue;
        const elim: { cell: number; digit: number }[] = [];
        for (const c of empty) {
          if (set.includes(c)) continue;
          const hit = s.cand[c] & m;
          for (const d of digitsOf(hit)) elim.push({ cell: c, digit: d });
        }
        if (!elim.length) continue;
        const ds = digitsOf(m);
        return {
          tech, level: TECH_LEVEL[tech], elim, cells: set, units: [u],
          text: `${cap(word)} in ${unitName(u)}: these ${k} squares can only hold ${orList(ds)}. Between them they must use up ${andList(ds)}, so no other square in ${unitName(u)} can be ${orList(ds)}.`,
        };
      }
    }
    return null;
  };
}

function hiddenSubset(k: number, tech: TechId, word: string): Finder {
  return (s) => {
    for (const u of UNIT_ORDER) {
      const free: number[] = [];
      for (let d = 1; d <= 9; d++) if (!s.hasValue(u, d)) free.push(d);
      if (free.length <= k) continue;
      const cand = free.filter((d) => { const n = s.where(u, d).length; return n >= 2 && n <= k; });
      if (cand.length < k) continue;
      for (const ds of combos(cand, k)) {
        const cells = new Set<number>();
        for (const d of ds) for (const c of s.where(u, d)) cells.add(c);
        if (cells.size !== k) continue;
        let m = 0;
        for (const d of ds) m |= bit(d);
        const elim: { cell: number; digit: number }[] = [];
        for (const c of cells) for (const d of digitsOf(s.cand[c] & ~m)) elim.push({ cell: c, digit: d });
        if (!elim.length) continue;
        return {
          tech, level: TECH_LEVEL[tech], elim, cells: [...cells], units: [u],
          text: `${cap(word)} in ${unitName(u)}: ${andList(ds)} can only go in these ${k} squares. So these squares must hold ${andList(ds)}, and any other pencil marks in them can be crossed off.`,
        };
      }
    }
    return null;
  };
}

function fish(k: number, tech: TechId, word: string): Finder {
  return (s) => {
    for (let d = 1; d <= 9; d++) {
      for (const byRow of [true, false]) {
        const base: { line: number; covers: number }[] = [];
        for (let i = 0; i < 9; i++) {
          const u = byRow ? i : 9 + i;
          if (s.hasValue(u, d)) continue;
          const w = s.where(u, d);
          if (w.length < 2 || w.length > k) continue;
          let m = 0;
          for (const c of w) m |= 1 << (byRow ? colOf(c) : rowOf(c));
          base.push({ line: i, covers: m });
        }
        if (base.length < k) continue;
        for (const set of combos(base, k)) {
          let m = 0;
          for (const b of set) m |= b.covers;
          if (POP[m] !== k) continue;
          const lines = set.map((b) => b.line);
          const coverLines = digitsOf(m).map((x) => x - 1);
          const elim: { cell: number; digit: number }[] = [];
          const cells: number[] = [];
          for (const cl of coverLines) {
            for (const c of UNITS[byRow ? 9 + cl : cl]) {
              if (!(s.cand[c] & bit(d))) continue;
              const li = byRow ? rowOf(c) : colOf(c);
              if (lines.includes(li)) cells.push(c);
              else elim.push({ cell: c, digit: d });
            }
          }
          if (!elim.length) continue;
          const L = byRow ? 'rows' : 'columns';
          const C = byRow ? 'columns' : 'rows';
          const ln = lines.map((x) => x + 1), cn = coverLines.map((x) => x + 1);
          return {
            tech, level: TECH_LEVEL[tech], elim, cells,
            units: lines.map((x) => (byRow ? x : 9 + x)),
            text: `${word} on ${d}: in ${L} ${andList(ln)}, the ${d} can only go in ${C} ${andList(cn)}. Those ${L} need ${k} ${d}s between them, and they will fill ${C} ${andList(cn)}. So ${d} can be crossed off everywhere else in ${C} ${andList(cn)}.`,
          };
        }
      }
    }
    return null;
  };
}

const xyWing: Finder = (s) => {
  const bi: number[] = [];
  for (let c = 0; c < 81; c++) if (!s.values[c] && POP[s.cand[c]] === 2) bi.push(c);
  for (const p of bi) {
    const [a, b] = digitsOf(s.cand[p]);
    const wings = bi.filter((x) => sees(p, x));
    for (const w1 of wings) {
      const m1 = s.cand[w1];
      if (!(m1 & bit(a)) || m1 & bit(b)) continue;
      const z = DIGIT[m1 & ~bit(a)];
      for (const w2 of wings) {
        if (w2 === w1 || s.cand[w2] !== (bit(b) | bit(z))) continue;
        const elim = PEERS[w1].filter((c) => c !== p && sees(c, w2) && s.cand[c] & bit(z)).map((cell) => ({ cell, digit: z }));
        if (!elim.length) continue;
        return {
          tech: 'xy-wing', level: 3, elim, cells: [p, w1, w2],
          text: `XY-Wing: the square in ${cellName(p)} is ${a} or ${b}. If it is ${a}, then ${cellName(w1)} must be ${z}; if it is ${b}, then ${cellName(w2)} must be ${z}. Either way one of those two is ${z}, so any square that sees both of them can't be ${z}.`,
        };
      }
    }
  }
  return null;
};

const xyzWing: Finder = (s) => {
  for (let p = 0; p < 81; p++) {
    if (s.values[p] || POP[s.cand[p]] !== 3) continue;
    const pm = s.cand[p];
    const wings = PEERS[p].filter((x) => !s.values[x] && POP[s.cand[x]] === 2 && (s.cand[x] & pm) === s.cand[x]);
    for (let i = 0; i < wings.length; i++) {
      for (let j = i + 1; j < wings.length; j++) {
        const w1 = wings[i], w2 = wings[j];
        if (s.cand[w1] === s.cand[w2]) continue;
        const zm = s.cand[w1] & s.cand[w2];
        if (POP[zm] !== 1) continue;
        const z = DIGIT[zm];
        const elim = PEERS[p].filter((c) => c !== w1 && c !== w2 && sees(c, w1) && sees(c, w2) && s.cand[c] & zm).map((cell) => ({ cell, digit: z }));
        if (!elim.length) continue;
        return {
          tech: 'xyz-wing', level: 4, elim, cells: [p, w1, w2],
          text: `XYZ-Wing: ${cellName(p)} can be ${orList(digitsOf(pm))}, and the two squares it sees can be ${andList(digitsOf(s.cand[w1]))}, and ${andList(digitsOf(s.cand[w2]))}. However they work out, one of these three squares must be ${z}. So any square that sees all three can't be ${z}.`,
        };
      }
    }
  }
  return null;
};

/** Simple colouring on one digit (colour wrap and colour trap). */
const colouring: Finder = (s) => {
  for (let d = 1; d <= 9; d++) {
    const b = bit(d);
    const adj = new Map<number, number[]>();
    for (let u = 0; u < 27; u++) {
      const w = s.where(u, d);
      if (w.length !== 2) continue;
      const [x, y] = w;
      if (!adj.has(x)) adj.set(x, []);
      if (!adj.has(y)) adj.set(y, []);
      adj.get(x)!.push(y);
      adj.get(y)!.push(x);
    }
    const colour = new Map<number, number>();
    for (const start of adj.keys()) {
      if (colour.has(start)) continue;
      const comp: number[] = [];
      colour.set(start, 0);
      const q = [start];
      while (q.length) {
        const x = q.shift()!;
        comp.push(x);
        for (const y of adj.get(x)!) if (!colour.has(y)) { colour.set(y, 1 - colour.get(x)!); q.push(y); }
      }
      if (comp.length < 4) continue;
      const A = comp.filter((x) => colour.get(x) === 0), B = comp.filter((x) => colour.get(x) === 1);
      // colour wrap: two cells of one colour see each other -> that colour is false
      for (const [same, other] of [[A, B], [B, A]] as const) {
        let clash = false;
        for (let i = 0; i < same.length && !clash; i++) for (let j = i + 1; j < same.length; j++) if (sees(same[i], same[j])) { clash = true; break; }
        if (clash) {
          return {
            tech: 'colouring', level: 4, elim: same.map((cell) => ({ cell, digit: d })), cells: comp,
            text: `Simple colouring on ${d}: follow the chain of squares where ${d} has only two places in a row, column or box, and colour them alternately. Two squares of the same colour see each other, so that colour can't be ${d}. The ${d} must sit in the other colour: ${andList(other.map(cellName))}.`,
          };
        }
      }
      // colour trap: a cell that sees both colours
      const elim: { cell: number; digit: number }[] = [];
      for (let c = 0; c < 81; c++) {
        if (!(s.cand[c] & b) || colour.has(c) && comp.includes(c)) continue;
        if (A.some((x) => sees(x, c)) && B.some((x) => sees(x, c))) elim.push({ cell: c, digit: d });
      }
      if (elim.length) {
        return {
          tech: 'colouring', level: 4, elim, cells: comp,
          text: `Simple colouring on ${d}: these squares form a chain where ${d} has only two places in each link, so the ${d}s alternate along it. Either every "odd" square or every "even" square is ${d}. A square that sees one of each can't be ${d}.`,
        };
      }
    }
  }
  return null;
};

/** XY-Chain: a chain of two-candidate squares. */
const xyChain: Finder = (s) => {
  const bi: number[] = [];
  for (let c = 0; c < 81; c++) if (!s.values[c] && POP[s.cand[c]] === 2) bi.push(c);
  if (bi.length < 4) return null;
  const MAX = 9;
  const path: number[] = [];
  const onPath = new Uint8Array(81);
  let found: Step | null = null;
  let budget = 30000;
  // in cell `c`, `inD` is the digit forced OFF entering; the other digit is forced ON
  const rec = (c: number, inD: number, x: number): void => {
    if (found) return;
    const out = DIGIT[s.cand[c] & ~bit(inD)];
    if (path.length >= 3 && out === x) {
      const start = path[0];
      const elim: { cell: number; digit: number }[] = [];
      for (const t of PEERS[start]) if (!onPath[t] && sees(t, c) && s.cand[t] & bit(x)) elim.push({ cell: t, digit: x });
      if (elim.length) {
        found = {
          tech: 'xy-chain', level: 4, elim, cells: path.slice(),
          text: `XY-Chain on ${x}: these squares each have only two choices and they link one to the next. If the first one (${cellName(start)}) is not ${x}, the choices pass along the chain until the last one (${cellName(c)}) is ${x}. So one end or the other is ${x}, and any square that sees both ends can't be ${x}.`,
        };
        return;
      }
    }
    if (path.length >= MAX || --budget <= 0) return;
    for (const n of bi) {
      if (onPath[n] || !sees(c, n) || !(s.cand[n] & bit(out))) continue;
      path.push(n); onPath[n] = 1;
      rec(n, out, x);
      path.pop(); onPath[n] = 0;
      if (found) return;
    }
  };
  for (const start of bi) {
    for (const x of digitsOf(s.cand[start])) {
      path.push(start); onPath[start] = 1;
      rec(start, x, x);
      path.pop(); onPath[start] = 0;
      if (found) return found;
    }
  }
  return null;
};

export const FINDERS: { id: TechId; find: Finder }[] = [
  { id: 'full-house', find: fullHouse },
  { id: 'hidden-single', find: hiddenSingle },
  { id: 'naked-single', find: nakedSingle },
  { id: 'pointing', find: pointing },
  { id: 'claiming', find: claiming },
  { id: 'naked-pair', find: nakedSubset(2, 'naked-pair', 'naked pair') },
  { id: 'hidden-pair', find: hiddenSubset(2, 'hidden-pair', 'hidden pair') },
  { id: 'naked-triple', find: nakedSubset(3, 'naked-triple', 'naked triple') },
  { id: 'hidden-triple', find: hiddenSubset(3, 'hidden-triple', 'hidden triple') },
  { id: 'x-wing', find: fish(2, 'x-wing', 'X-Wing') },
  { id: 'xy-wing', find: xyWing },
  { id: 'naked-quad', find: nakedSubset(4, 'naked-quad', 'naked quad') },
  { id: 'hidden-quad', find: hiddenSubset(4, 'hidden-quad', 'hidden quad') },
  { id: 'swordfish', find: fish(3, 'swordfish', 'Swordfish') },
  { id: 'xyz-wing', find: xyzWing },
  { id: 'colouring', find: colouring },
  { id: 'xy-chain', find: xyChain },
  { id: 'jellyfish', find: fish(4, 'jellyfish', 'Jellyfish') },
];

/** The simplest next logical step, using techniques up to maxLevel. */
export function nextStep(s: LogicState, maxLevel = 4): Step | null {
  for (const f of FINDERS) {
    if (TECH_LEVEL[f.id] > maxLevel) break;
    const st = f.find(s);
    if (st) return st;
  }
  return null;
}

export interface Grade {
  solved: boolean;
  /** hardest level used (1-4); 99 if it could not be solved logically within maxLevel */
  level: number;
  steps: number;
  used: Partial<Record<TechId, number>>;
}

export function grade(grid: ArrayLike<number>, maxLevel = 4): Grade {
  const s = new LogicState(grid);
  let level = 1, steps = 0;
  const used: Partial<Record<TechId, number>> = {};
  while (!s.solved()) {
    if (s.broken()) return { solved: false, level: 99, steps, used };
    const st = nextStep(s, maxLevel);
    if (!st) return { solved: false, level: 99, steps, used };
    s.apply(st);
    steps++;
    used[st.tech] = (used[st.tech] ?? 0) + 1;
    if (st.level > level) level = st.level;
  }
  return { solved: true, level, steps, used };
}

// ---------- generator ----------
export interface Puzzle {
  seed: number;
  difficulty: DifficultyId;
  givens: number[];
  solution: number[];
  clues: number;
  level: number;
}

/** inclusive clue-count ranges we aim for */
export const CLUE_TARGET: Record<DifficultyId, [number, number]> = {
  easy: [36, 42],
  medium: [30, 35],
  hard: [26, 31],
  expert: [22, 28],
};

function tryOnce(rng: Rng, diff: DifficultyId): Omit<Puzzle, 'seed' | 'difficulty'> | null {
  const target = LEVEL_OF[diff];
  const [lo, hi] = CLUE_TARGET[diff];
  const floor = lo + Math.floor(rng() * (Math.min(hi, lo + 3) - lo + 1));
  const solution = randomSolution(rng);
  const g = solution.slice();
  let clues = 81;
  // symmetric pairs (180-degree rotation) give the classic look
  const order = shuffle(Array.from({ length: 41 }, (_, i) => i), rng);
  for (const i of order) {
    if (clues <= floor) break;
    const j = 80 - i;
    const a = g[i], b = g[j];
    g[i] = 0; g[j] = 0;
    const removed = i === j ? 1 : 2;
    if (clues - removed < lo || !isUnique(g) || grade(g, target).level > target) {
      g[i] = a; g[j] = b;
      continue;
    }
    clues -= removed;
  }
  if (clues > hi) return null;
  const gr = grade(g, 4);
  if (!gr.solved || gr.level !== target) return null;
  return { givens: g, solution, clues, level: gr.level };
}

/** Generate a puzzle. Deterministic in (difficulty, seed). */
export function generate(diff: DifficultyId, seed: number): Puzzle {
  const rng = mulberry32(seed ^ (LEVEL_OF[diff] * 0x9e3779b1));
  for (let attempt = 0; attempt < 400; attempt++) {
    const p = tryOnce(rng, diff);
    if (p) return { ...p, seed, difficulty: diff };
  }
  throw new Error('Could not generate a puzzle');
}

// ---------- hints for a game in progress ----------
export interface HintResult {
  kind: 'mistake' | 'step' | 'reveal' | 'done';
  step?: Step;
  cells: number[];
  text: string;
}

/**
 * The next step for the player: first point out wrong entries, then the simplest logical step.
 * `elims` are eliminations from earlier hints, so the explanation continues where it left off.
 */
export function hintFor(values: ArrayLike<number>, solution: ArrayLike<number>, elims: { cell: number; digit: number }[] = []): HintResult {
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
  const s = new LogicState(values);
  for (const e of elims) if (!s.values[e.cell] && solution[e.cell] !== e.digit) s.eliminate(e.cell, e.digit);
  if (s.solved()) return { kind: 'done', cells: [], text: 'Every square is filled. Splendid!' };
  const st = nextStep(s, 4);
  if (st) {
    const cells = st.place ? [st.place.cell] : st.cells;
    const name = techName(st.tech);
    const text = st.text.toLowerCase().startsWith(name.toLowerCase()) ? st.text : `${name}. ${st.text}`;
    return { kind: 'step', step: st, cells, text };
  }
  // fall back: reveal one square
  let c = 0;
  while (values[c]) c++;
  return {
    kind: 'reveal', cells: [c],
    step: { tech: 'naked-single', level: 4, place: { cell: c, digit: solution[c] }, cells: [c], text: '' },
    text: `Frankly, this one has defeated me too. Let me simply pencil in a square: ${cellName(c)} is ${solution[c]}.`,
  };
}
