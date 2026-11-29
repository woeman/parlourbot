/**
 * Minefield: pure logic. No DOM.
 *
 * Board generation is "no guess": after the first (always safe, always opening) click,
 * the solver below can clear every safe square using logic alone. The solver uses, in order:
 *   1. single-number rules (a number already satisfied, or needing every covered neighbour),
 *   2. pair reasoning between two overlapping numbers (includes the subset rule),
 *   3. exhaustive local enumeration of each frontier region combined with the global mine count.
 * Anything the solver deduces is certain, so the guarantee is sound.
 */
import type { Rng } from '@/core/rng';

export interface Level {
  id: string;
  label: string;
  w: number;
  h: number;
  mines: number;
}
export const LEVELS: Level[] = [
  { id: 'beginner', label: 'Beginner', w: 9, h: 9, mines: 10 },
  { id: 'intermediate', label: 'Intermediate', w: 16, h: 16, mines: 40 },
  { id: 'expert', label: 'Expert', w: 30, h: 16, mines: 99 },
];

/** Highest density we offer for custom boards (no-guess boards get rare above this). */
export const MAX_DENSITY = 0.22;
export function clampCustom(w: number, h: number, mines: number): { w: number; h: number; mines: number } {
  const W = Math.max(5, Math.min(30, Math.round(w) || 9));
  const H = Math.max(5, Math.min(30, Math.round(h) || 9));
  const max = Math.max(1, Math.floor(W * H * MAX_DENSITY));
  const M = Math.max(1, Math.min(max, Math.round(mines) || 1));
  return { w: W, h: H, mines: M };
}

export interface Geometry {
  w: number;
  h: number;
  n: number;
  nbrs: Int32Array[];
}
const geoCache = new Map<string, Geometry>();
export function geometry(w: number, h: number): Geometry {
  const key = `${w}x${h}`;
  let g = geoCache.get(key);
  if (g) return g;
  const nbrs: Int32Array[] = [];
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const list: number[] = [];
      for (let dy = -1; dy <= 1; dy++) {
        for (let dx = -1; dx <= 1; dx++) {
          if (!dx && !dy) continue;
          const X = x + dx;
          const Y = y + dy;
          if (X >= 0 && Y >= 0 && X < w && Y < h) list.push(Y * w + X);
        }
      }
      nbrs.push(Int32Array.from(list));
    }
  }
  g = { w, h, n: w * h, nbrs };
  geoCache.set(key, g);
  return g;
}

export interface Board {
  w: number;
  h: number;
  mines: Uint8Array; // 1 = mine
  counts: Uint8Array; // neighbouring mines
  total: number;
}

export function makeBoard(w: number, h: number, mineCells: Iterable<number>): Board {
  const g = geometry(w, h);
  const mines = new Uint8Array(g.n);
  let total = 0;
  for (const c of mineCells) {
    if (!mines[c]) total++;
    mines[c] = 1;
  }
  const counts = new Uint8Array(g.n);
  for (let i = 0; i < g.n; i++) {
    let k = 0;
    for (const j of g.nbrs[i]) k += mines[j];
    counts[i] = k;
  }
  return { w, h, mines, counts, total };
}

// ---------------------------------------------------------------- solver

export type Rule = 'single-safe' | 'single-mine' | 'pair' | 'global' | 'enumerate';

export interface Deduction {
  cell: number;
  mine: boolean;
  rule: Rule;
  /** numbered cells the reasoning is based on */
  sources: number[];
  /** for 'pair': details for the explanation */
  detail?: {
    /** the number whose own squares hold the target ('shared' if the target is in the overlap) */
    side: number | 'shared';
    other: number;
    sideNeed: number;
    otherNeed: number;
    lo: number;
    hi: number;
    /** for single rules: how many mines were already found around the number */
    known?: number;
  };
}

interface Constraint {
  src: number;
  cells: number[];
  need: number;
  count?: number;
}

/** knowledge: 0 = covered/unknown, 1 = known safe (opened), 2 = known mine */
export class Solver {
  readonly g: Geometry;
  readonly know: Uint8Array;
  opened = 0;
  constructor(readonly board: Board) {
    this.g = geometry(board.w, board.h);
    this.know = new Uint8Array(this.g.n);
  }
  get safeTotal() {
    return this.g.n - this.board.total;
  }
  get done() {
    return this.opened >= this.safeTotal;
  }
  /** open a safe cell (flood-filling zeros) */
  open(c: number) {
    const { know, board, g } = this;
    if (know[c]) return;
    const stack = [c];
    know[c] = 1;
    this.opened++;
    while (stack.length) {
      const x = stack.pop()!;
      if (board.counts[x] === 0) {
        for (const y of g.nbrs[x]) {
          if (!know[y]) {
            know[y] = 1;
            this.opened++;
            stack.push(y);
          }
        }
      }
    }
  }
  markMine(c: number) {
    if (!this.know[c]) this.know[c] = 2;
  }

  constraints(): Constraint[] {
    return this.buildConstraints();
  }
  private buildConstraints(): Constraint[] {
    const { know, board, g } = this;
    const out: Constraint[] = [];
    for (let i = 0; i < g.n; i++) {
      if (know[i] !== 1) continue;
      let need = board.counts[i];
      if (!need) continue;
      const cells: number[] = [];
      for (const j of g.nbrs[i]) {
        if (know[j] === 2) need--;
        else if (know[j] === 0) cells.push(j);
      }
      if (cells.length) out.push({ src: i, cells, need, count: board.counts[i] });
    }
    return out;
  }

  /** One round of the cheapest rule that yields anything. Returns [] when stuck. */
  step(allowEnumerate = true): Deduction[] {
    const cons = this.constraints();
    // 1) single-number rules
    const found = new Map<number, Deduction>();
    for (const k of cons) {
      if (k.need === 0) {
        for (const c of k.cells) if (!found.has(c)) found.set(c, { cell: c, mine: false, rule: 'single-safe', sources: [k.src], detail: single(k) });
      } else if (k.need === k.cells.length) {
        for (const c of k.cells) if (!found.has(c)) found.set(c, { cell: c, mine: true, rule: 'single-mine', sources: [k.src], detail: single(k) });
      }
    }
    if (found.size) return [...found.values()];
    // 2) pairs of overlapping numbers
    const byCell = new Map<number, Constraint[]>();
    for (const k of cons) for (const c of k.cells) (byCell.get(c) ?? byCell.set(c, []).get(c)!).push(k);
    const seen = new Set<string>();
    for (const A of cons) {
      const partners = new Set<Constraint>();
      for (const c of A.cells) for (const B of byCell.get(c)!) if (B !== A) partners.add(B);
      for (const B of partners) {
        const key = A.src < B.src ? `${A.src},${B.src}` : `${B.src},${A.src}`;
        if (seen.has(key)) continue;
        seen.add(key);
        const bset = new Set(B.cells);
        const aset = new Set(A.cells);
        const both = A.cells.filter((c) => bset.has(c));
        const aOnly = A.cells.filter((c) => !bset.has(c));
        const bOnly = B.cells.filter((c) => !aset.has(c));
        const lo = Math.max(0, A.need - aOnly.length, B.need - bOnly.length);
        const hi = Math.min(both.length, A.need, B.need);
        if (lo > hi) continue; // inconsistent (should not happen)
        const emit = (cells: number[], mine: boolean, X: Constraint | null) => {
          const Y = X === A ? B : A;
          const detail = { side: X ? X.src : ('shared' as const), other: X ? Y.src : B.src, sideNeed: X ? X.need : A.need, otherNeed: X ? Y.need : B.need, lo, hi };
          for (const c of cells) if (!found.has(c)) found.set(c, { cell: c, mine, rule: 'pair', sources: [A.src, B.src], detail });
        };
        // mines in aOnly = A.need - overlap, overlap in [lo, hi]
        if (aOnly.length) {
          if (A.need - lo === 0) emit(aOnly, false, A);
          else if (A.need - hi === aOnly.length) emit(aOnly, true, A);
        }
        if (bOnly.length) {
          if (B.need - lo === 0) emit(bOnly, false, B);
          else if (B.need - hi === bOnly.length) emit(bOnly, true, B);
        }
        if (both.length && lo === hi && (lo === 0 || lo === both.length)) emit(both, lo > 0, null);
        if (found.size) return [...found.values()];
      }
    }
    // 3) global mine count (simple form)
    let unknown = 0;
    let knownMines = 0;
    for (let i = 0; i < this.g.n; i++) {
      if (this.know[i] === 0) unknown++;
      else if (this.know[i] === 2) knownMines++;
    }
    const left = this.board.total - knownMines;
    if (unknown && (left === 0 || left === unknown)) {
      const out: Deduction[] = [];
      for (let i = 0; i < this.g.n; i++) if (this.know[i] === 0) out.push({ cell: i, mine: left > 0, rule: 'global', sources: [] });
      return out;
    }
    if (!allowEnumerate) return [];
    return this.enumerate(cons, left, unknown);
  }

  /** Region-by-region enumeration with the global mine count. */
  private enumerate(cons: Constraint[], left: number, unknown: number): Deduction[] {
    // components over frontier cells
    const frontier = new Map<number, number>(); // cell -> component id
    const parent: number[] = cons.map((_, i) => i);
    const find = (i: number): number => (parent[i] === i ? i : (parent[i] = find(parent[i])));
    const owner = new Map<number, number>();
    cons.forEach((k, i) => {
      for (const c of k.cells) {
        const o = owner.get(c);
        if (o === undefined) owner.set(c, i);
        else parent[find(o)] = find(i);
      }
    });
    const comps = new Map<number, { cells: number[]; cons: Constraint[] }>();
    cons.forEach((k, i) => {
      const r = find(i);
      if (!comps.has(r)) comps.set(r, { cells: [], cons: [] });
      comps.get(r)!.cons.push(k);
    });
    for (const [c, i] of owner) {
      const r = find(i);
      comps.get(r)!.cells.push(c);
      frontier.set(c, r);
    }
    const interior = unknown - frontier.size;

    interface Res {
      cells: number[];
      /** feasible mine counts */
      ks: Set<number>;
      /** per cell: mine counts k with which this cell can be a mine / be safe */
      canMine: Map<number, Set<number>>;
      canSafe: Map<number, Set<number>>;
      exact: boolean;
      sources: number[];
    }
    const results: Res[] = [];
    for (const comp of comps.values()) {
      const r = enumerateComponent(comp.cells, comp.cons);
      if (r) results.push({ ...r, cells: comp.cells, exact: true, sources: comp.cons.map((k) => k.src) });
      else {
        // too big: assume any count is possible (conservative, so still sound)
        const ks = new Set<number>();
        for (let k = 0; k <= comp.cells.length; k++) ks.add(k);
        results.push({ cells: comp.cells, ks, canMine: new Map(), canSafe: new Map(), exact: false, sources: [] });
      }
    }
    // feasible totals for every component except one: DP over sums
    const sumsExcept = (skip: number): Set<number> => {
      let s = new Set<number>([0]);
      results.forEach((r, i) => {
        if (i === skip) return;
        const next = new Set<number>();
        for (const a of s) for (const k of r.ks) if (a + k <= left) next.add(a + k);
        s = next;
      });
      return s;
    };
    const fits = (sum: number) => sum <= left && left - sum <= interior;
    const out: Deduction[] = [];
    results.forEach((r, i) => {
      if (!r.exact) return;
      const others = sumsExcept(i);
      const ok = (k: number) => {
        for (const o of others) if (fits(o + k)) return true;
        return false;
      };
      for (const c of r.cells) {
        const mineOk = [...(r.canMine.get(c) ?? [])].some(ok);
        const safeOk = [...(r.canSafe.get(c) ?? [])].some(ok);
        if (mineOk && !safeOk) out.push({ cell: c, mine: true, rule: 'enumerate', sources: r.sources });
        else if (safeOk && !mineOk) out.push({ cell: c, mine: false, rule: 'enumerate', sources: r.sources });
      }
    });
    if (out.length) return out;
    // interior cells via the global count
    if (interior > 0) {
      const all = sumsExcept(-1);
      const rems = [...all].filter(fits).map((s) => left - s);
      const allZero = rems.length > 0 && rems.every((x) => x === 0);
      const allFull = rems.length > 0 && rems.every((x) => x === interior);
      if (allZero || allFull) {
        const mine = rems[0] > 0;
        for (let i = 0; i < this.g.n; i++) {
          if (this.know[i] === 0 && !frontier.has(i)) out.push({ cell: i, mine, rule: 'global', sources: [] });
        }
      }
    }
    return out;
  }

  apply(ds: Deduction[]) {
    for (const d of ds) {
      if (d.mine) this.markMine(d.cell);
      else this.open(d.cell);
    }
  }

  /** Run to completion. Returns true if every safe square was opened by logic. */
  solve(allowEnumerate = true): boolean {
    while (!this.done) {
      const ds = this.step(allowEnumerate);
      if (!ds.length) return false;
      this.apply(ds);
    }
    return true;
  }
}

function single(k: Constraint & { count?: number }) {
  return { side: k.src, other: -1, sideNeed: k.need, otherNeed: 0, lo: 0, hi: 0, known: (k.count ?? k.need) - k.need };
}

const ENUM_LIMIT_CELLS = 48;
const ENUM_NODE_LIMIT = 200000;

function enumerateComponent(cells: number[], cons: Constraint[]) {
  if (cells.length > ENUM_LIMIT_CELLS) return null;
  // order cells so constrained neighbours come together (BFS through constraints)
  const idx = new Map<number, number>();
  const order: number[] = [];
  const consOf = new Map<number, Constraint[]>();
  for (const k of cons) for (const c of k.cells) (consOf.get(c) ?? consOf.set(c, []).get(c)!).push(k);
  const queue = [cells[0]];
  const seen = new Set([cells[0]]);
  while (queue.length) {
    const c = queue.shift()!;
    idx.set(c, order.length);
    order.push(c);
    for (const k of consOf.get(c) ?? []) for (const d of k.cells) if (!seen.has(d)) { seen.add(d); queue.push(d); }
  }
  for (const c of cells) if (!seen.has(c)) { idx.set(c, order.length); order.push(c); }
  const n = order.length;
  // constraints as index lists, with the position of their last cell
  const kc = cons.map((k) => ({ cells: k.cells.map((c) => idx.get(c)!), need: k.need }));
  const byLast: number[][] = Array.from({ length: n }, () => []);
  const touching: number[][] = Array.from({ length: n }, () => []);
  kc.forEach((k, i) => {
    byLast[Math.max(...k.cells)].push(i);
    for (const c of k.cells) touching[c].push(i);
  });
  const assigned = new Int8Array(n); // 0/1
  const placed = new Int32Array(kc.length); // mines placed so far per constraint
  const remaining = new Int32Array(kc.length); // unassigned cells per constraint
  kc.forEach((k, i) => (remaining[i] = k.cells.length));
  const ks = new Set<number>();
  const canMine = new Array<Set<number>>(n);
  const canSafe = new Array<Set<number>>(n);
  for (let i = 0; i < n; i++) {
    canMine[i] = new Set();
    canSafe[i] = new Set();
  }
  let nodes = 0;
  let aborted = false;
  let mines = 0;
  const rec = (i: number) => {
    if (aborted) return;
    if (++nodes > ENUM_NODE_LIMIT) {
      aborted = true;
      return;
    }
    if (i === n) {
      ks.add(mines);
      for (let j = 0; j < n; j++) (assigned[j] ? canMine[j] : canSafe[j]).add(mines);
      return;
    }
    for (const v of [0, 1]) {
      let ok = true;
      for (const t of touching[i]) {
        const p = placed[t] + v;
        const r = remaining[t] - 1;
        if (p > kc[t].need || p + r < kc[t].need) {
          ok = false;
          break;
        }
      }
      if (!ok) continue;
      assigned[i] = v;
      mines += v;
      for (const t of touching[i]) {
        placed[t] += v;
        remaining[t]--;
      }
      rec(i + 1);
      for (const t of touching[i]) {
        placed[t] -= v;
        remaining[t]++;
      }
      mines -= v;
    }
  };
  rec(0);
  if (aborted) return null;
  const cm = new Map<number, Set<number>>();
  const cs = new Map<number, Set<number>>();
  order.forEach((c, i) => {
    cm.set(c, canMine[i]);
    cs.set(c, canSafe[i]);
  });
  return { ks, canMine: cm, canSafe: cs };
}

// ---------------------------------------------------------------- generation

export interface GenResult {
  mines: number[];
  attempts: number;
  ms: number;
}

/**
 * Make a no-guess board for a first click at `first`. The 3x3 block around the first click is
 * kept clear so it opens an area. Strategy: random placement, solve; when the solver gets stuck,
 * nudge one mine from the stuck frontier to a random covered spot far away and try again
 * (local repair), restarting from a fresh random placement every so often.
 */
export function generate(w: number, h: number, count: number, first: number, rng: Rng, opts: { maxMs?: number } = {}): GenResult {
  const t0 = Date.now();
  const g = geometry(w, h);
  const keepClear = new Set<number>([first, ...g.nbrs[first]]);
  const pool: number[] = [];
  for (let i = 0; i < g.n; i++) if (!keepClear.has(i)) pool.push(i);
  // tiny boards: if the clear zone leaves too little room, only keep the first cell clear
  if (pool.length < count + 1) {
    keepClear.clear();
    keepClear.add(first);
    pool.length = 0;
    for (let i = 0; i < g.n; i++) if (i !== first) pool.push(i);
  }
  const maxMs = opts.maxMs ?? 20000;
  let attempts = 0;
  let best: number[] | null = null;
  while (true) {
    // fresh placement
    const arr = pool.slice();
    for (let i = arr.length - 1; i > 0; i--) {
      const j = Math.floor(rng() * (i + 1));
      [arr[i], arr[j]] = [arr[j], arr[i]];
    }
    const mineSet = new Set(arr.slice(0, count));
    best = [...mineSet];
    for (let repair = 0; repair < 60; repair++) {
      attempts++;
      const board = makeBoard(w, h, mineSet);
      const s = new Solver(board);
      s.open(first);
      if (s.solve()) return { mines: [...mineSet].sort((a, b) => a - b), attempts, ms: Date.now() - t0 };
      if (Date.now() - t0 > maxMs) return { mines: best, attempts, ms: Date.now() - t0 };
      // repair: move a mine that sits on the stuck frontier to a covered non-frontier spot
      const frontierMines: number[] = [];
      const elsewhere: number[] = [];
      for (let i = 0; i < g.n; i++) {
        if (s.know[i] !== 0 || keepClear.has(i)) continue;
        let touchesOpen = false;
        for (const j of g.nbrs[i]) if (s.know[j] === 1) { touchesOpen = true; break; }
        if (touchesOpen && mineSet.has(i)) frontierMines.push(i);
        else if (!touchesOpen && !mineSet.has(i)) elsewhere.push(i);
      }
      if (!frontierMines.length || !elsewhere.length) break;
      const from = frontierMines[Math.floor(rng() * frontierMines.length)];
      const to = elsewhere[Math.floor(rng() * elsewhere.length)];
      mineSet.delete(from);
      mineSet.add(to);
    }
  }
}

export function isSolvableFrom(w: number, h: number, mines: number[], first: number): boolean {
  const s = new Solver(makeBoard(w, h, mines));
  if (s.board.mines[first]) return false;
  s.open(first);
  return s.solve();
}

// ---------------------------------------------------------------- play state helpers

export const COVERED = 0;
export const OPEN = 1;
export const FLAG = 2;

/** Cells opened by clicking `c` (flood fill through zeros), in BFS order with distance. */
export function floodOpen(board: Board, state: Uint8Array, c: number): { cell: number; d: number }[] {
  const g = geometry(board.w, board.h);
  if (state[c] !== COVERED) return [];
  const out: { cell: number; d: number }[] = [];
  const dist = new Map<number, number>([[c, 0]]);
  const q = [c];
  state[c] = OPEN;
  while (q.length) {
    const x = q.shift()!;
    const d = dist.get(x)!;
    out.push({ cell: x, d });
    if (board.mines[x] || board.counts[x] !== 0) continue;
    for (const y of g.nbrs[x]) {
      if (state[y] === COVERED) {
        state[y] = OPEN;
        dist.set(y, d + 1);
        q.push(y);
      }
    }
  }
  return out;
}

/** The cells a chord on `c` would open, or null if the number is not satisfied by flags. */
export function chordTargets(board: Board, state: Uint8Array, c: number): number[] | null {
  const g = geometry(board.w, board.h);
  if (state[c] !== OPEN || board.counts[c] === 0) return null;
  let flags = 0;
  const covered: number[] = [];
  for (const j of g.nbrs[c]) {
    if (state[j] === FLAG) flags++;
    else if (state[j] === COVERED) covered.push(j);
  }
  if (flags !== board.counts[c] || !covered.length) return null;
  return covered;
}

export function isWon(board: Board, state: Uint8Array): boolean {
  for (let i = 0; i < state.length; i++) if (!board.mines[i] && state[i] !== OPEN) return false;
  return true;
}

// ---------------------------------------------------------------- hints

export interface Hint {
  kind: 'wrong-flag' | 'safe' | 'mine' | 'none' | 'start';
  cell?: number;
  sources: number[];
  text: string;
}

const s = (n: number, one: string, many: string) => (n === 1 ? one : many);

/**
 * Hint from the player's current view. Uses only opened squares (never peeks at the mines,
 * except to catch a mistaken flag, which Podrick points out first).
 */
export function findHint(board: Board, state: Uint8Array): Hint {
  const g = geometry(board.w, board.h);
  let anyOpen = false;
  for (let i = 0; i < g.n; i++) if (state[i] === OPEN) anyOpen = true;
  if (!anyOpen) return { kind: 'start', sources: [], text: 'Tap any square to begin. The first is always safe. My only reliable promise.' };
  for (let i = 0; i < g.n; i++) {
    if (state[i] === FLAG && !board.mines[i]) {
      return { kind: 'wrong-flag', cell: i, sources: [], text: 'This flag is wrong: nothing needs a mine there. Long-press or right-click to remove it. We all err; some make careers of it.' };
    }
  }
  const solver = new Solver(board);
  for (let i = 0; i < g.n; i++) if (state[i] === OPEN) solver.know[i] = 1;
  // count opened for the solver's 'done' bookkeeping
  solver.opened = [...state].filter((v) => v === OPEN).length;
  for (let round = 0; round < 10000 && !solver.done; round++) {
    const ds = solver.step();
    if (!ds.length) break;
    // prefer a deduction the player has not acted on yet; safe squares before mines
    const fresh = ds.filter((d) => (d.mine ? state[d.cell] !== FLAG : state[d.cell] !== OPEN));
    fresh.sort((a, b) => Number(a.mine) - Number(b.mine));
    if (fresh.length) return explain(board, fresh[0]);
    solver.apply(ds);
  }
  return { kind: 'none', sources: [], text: 'Nothing left to deduce. Carry on; I shall stand here and brood.' };
}

const NUMW = ['no', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight'];
const mines = (n: number) => `${NUMW[n] ?? n} ${n === 1 ? 'mine' : 'mines'}`;

function explain(board: Board, d: Deduction): Hint {
  const kind = d.mine ? 'mine' : 'safe';
  const verdict = d.mine ? 'So the glowing square is a mine. Flag it.' : 'So the glowing square is safe. Open it.';
  const n = (c: number) => board.counts[c];
  const det = d.detail;
  let text: string;
  switch (d.rule) {
    case 'single-safe':
      text = `This ${n(d.sources[0])} already has all its mines flagged. ${verdict}`;
      break;
    case 'single-mine': {
      const need = det?.sideNeed ?? n(d.sources[0]);
      text =
        need === 1 && !det?.known
          ? `This 1 touches only one covered square. ${verdict}`
          : `This ${n(d.sources[0])} needs ${mines(need)} more and has exactly ${NUMW[need]} covered ${need === 1 ? 'square' : 'squares'} left. ${verdict}`;
      break;
    }
    case 'pair': {
      const { side, other, lo, hi } = det!;
      if (side === 'shared') text = `Compare the two marked numbers: their shared squares must ${lo > 0 ? 'all be mines' : 'be empty'}. ${verdict}`;
      else if (!d.mine) text = `The ${n(other)} forces ${mines(lo)} into the squares it shares with the ${n(side)}. That is all the ${n(side)} needs. ${verdict}`;
      else text = `Only ${mines(hi)} fit in the squares shared with the ${n(other)}. The ${n(side)} must put the rest in its own squares. ${verdict}`;
      break;
    }
    case 'global':
      text = d.mine ? 'Count the mines: every covered square left must be one.' : 'Count the mines: they are all accounted for, so every covered square left is safe.';
      break;
    default:
      text = `Try every way the mines could sit around the marked numbers. It always comes out the same. ${verdict}`;
  }
  return { kind, cell: d.cell, sources: d.sources, text: `${text} ${ASIDES[(d.cell * 7 + d.sources.length) % ASIDES.length]}` };
}

/** Podrick's mournful asides, appended after the (clear) reasoning. */
const ASIDES = [
  'Logic: the only thing here that never lets me down.',
  'Certainty. Enjoy it; it will not last.',
  'A small mercy, in a life short of them.',
  'Do keep your fingers. You will need them later.',
  'One fewer worry. Several thousand to go.',
  'I would cheer, but it upsets the moths.',
  'Elementary, as someone cheerier once said.',
]
