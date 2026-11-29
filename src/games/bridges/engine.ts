/**
 * Bridges (Hashiwokakero) engine: pure logic, no DOM.
 *  - islands on a w x h grid; an "edge" is a pair of islands that can see each other along a row or column
 *  - brute-force solver that counts solutions (bounds propagation, crossings, connectivity)
 *  - human-style logical solver (counting, isolation, one-step trial) for grading and hints
 *  - seeded generator: grows a connected network of islands, then keeps it only if logic alone solves it
 */
import { mulberry32, shuffle, type Rng } from '@/core/rng';

export type DifficultyId = 'easy' | 'medium' | 'hard' | 'expert';
export const DIFFICULTIES: DifficultyId[] = ['easy', 'medium', 'hard', 'expert'];
export const LEVEL_OF: Record<DifficultyId, 1 | 2 | 3> = { easy: 1, medium: 2, hard: 2, expert: 3 };
export const SIZE_OF: Record<DifficultyId, number> = { easy: 7, medium: 9, hard: 12, expert: 15 };

export interface Island {
  r: number;
  c: number;
  n: number;
}
export interface Edge {
  a: number;
  b: number;
  /** true: a is left of b on one row; false: a is above b in one column */
  horiz: boolean;
  /** grid squares the bridge passes over */
  cells: number[];
}
export interface Puzzle {
  seed: number;
  difficulty: DifficultyId;
  w: number;
  h: number;
  islands: Island[];
  /** bridges per edge in the answer, aligned with edgesOf(puzzle) */
  solution: number[];
  level: number;
}

export interface Graph {
  w: number;
  h: number;
  islands: Island[];
  edges: Edge[];
  /** edges at each island */
  at: number[][];
  /** edges that cross each edge */
  crosses: number[][];
}

/** Every pair of islands that can see each other, and which of those pairs cross. */
export function buildGraph(w: number, h: number, islands: Island[]): Graph {
  const grid = new Int32Array(w * h).fill(-1);
  islands.forEach((p, i) => (grid[p.r * w + p.c] = i));
  const edges: Edge[] = [];
  islands.forEach((p, i) => {
    for (const horiz of [true, false]) {
      const cells: number[] = [];
      let r = p.r, c = p.c;
      for (;;) {
        if (horiz) c++; else r++;
        if (r >= h || c >= w) break;
        const j = grid[r * w + c];
        if (j >= 0) { edges.push({ a: i, b: j, horiz, cells }); break; }
        cells.push(r * w + c);
      }
    }
  });
  const at: number[][] = islands.map(() => []);
  edges.forEach((e, i) => { at[e.a].push(i); at[e.b].push(i); });
  const crosses: number[][] = edges.map(() => []);
  const hOn = new Map<number, number[]>();
  edges.forEach((e, i) => { if (e.horiz) for (const x of e.cells) hOn.set(x, [...(hOn.get(x) ?? []), i]); });
  edges.forEach((e, i) => {
    if (e.horiz) return;
    for (const x of e.cells) for (const j of hOn.get(x) ?? []) { crosses[i].push(j); crosses[j].push(i); }
  });
  return { w, h, islands, edges, at, crosses };
}

const names = ['', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight'];
const word = (n: number) => names[n] ?? String(n);
const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);
export function islandName(g: Graph, i: number): string {
  const p = g.islands[i];
  return `the ${p.n} at row ${p.r + 1}, column ${p.c + 1}`;
}
const dirOf = (g: Graph, i: number, e: number) => {
  const E = g.edges[e];
  if (E.horiz) return E.a === i ? 'right' : 'left';
  return E.a === i ? 'down' : 'up';
};
const other = (g: Graph, e: number, i: number) => (g.edges[e].a === i ? g.edges[e].b : g.edges[e].a);

// ---------- bounds state shared by both solvers ----------
export class BState {
  lo: Int8Array;
  hi: Int8Array;
  constructor(public g: Graph, lo?: ArrayLike<number>, hi?: ArrayLike<number>) {
    this.lo = new Int8Array(g.edges.length);
    this.hi = new Int8Array(g.edges.length).fill(2);
    if (lo) this.lo.set(lo);
    if (hi) this.hi.set(hi);
  }
  clone() { return new BState(this.g, this.lo, this.hi); }
  sumLo(i: number) { let s = 0; for (const e of this.g.at[i]) s += this.lo[e]; return s; }
  sumHi(i: number) { let s = 0; for (const e of this.g.at[i]) s += this.hi[e]; return s; }
  decided() { for (let e = 0; e < this.lo.length; e++) if (this.lo[e] !== this.hi[e]) return false; return true; }
}

/** components using edges with at least one bridge; returns component id per island */
function components(s: BState): Int32Array {
  const n = s.g.islands.length;
  const comp = new Int32Array(n).fill(-1);
  let id = 0;
  for (let i = 0; i < n; i++) {
    if (comp[i] >= 0) continue;
    comp[i] = id;
    const st = [i];
    while (st.length) {
      const x = st.pop()!;
      for (const e of s.g.at[x]) if (s.lo[e] > 0) { const y = other(s.g, e, x); if (comp[y] < 0) { comp[y] = id; st.push(y); } }
    }
    id++;
  }
  return comp;
}

/** Tighten bounds from counting and crossings until nothing changes. false = contradiction. */
function propagate(s: BState): boolean {
  const g = s.g;
  let changed = true;
  while (changed) {
    changed = false;
    for (let i = 0; i < g.islands.length; i++) {
      const need = g.islands[i].n;
      const sl = s.sumLo(i), sh = s.sumHi(i);
      if (sl > need || sh < need) return false;
      for (const e of g.at[i]) {
        const lo = Math.max(s.lo[e], need - (sh - s.hi[e]));
        const hi = Math.min(s.hi[e], need - (sl - s.lo[e]));
        if (lo > hi) return false;
        if (lo !== s.lo[e] || hi !== s.hi[e]) { s.lo[e] = lo; s.hi[e] = hi; changed = true; }
      }
    }
    for (let e = 0; e < g.edges.length; e++) {
      if (s.lo[e] === 0) continue;
      for (const x of g.crosses[e]) {
        if (s.lo[x] > 0) return false;
        if (s.hi[x] > 0) { s.hi[x] = 0; changed = true; }
      }
    }
  }
  return true;
}

/** a group of islands that is complete but not everything (cut off for good) = contradiction */
function closedGroup(s: BState): boolean {
  const g = s.g;
  const n = g.islands.length;
  const comp = components(s);
  const open = new Uint8Array(n);
  let groups = 0;
  for (let i = 0; i < n; i++) groups = Math.max(groups, comp[i] + 1);
  if (groups <= 1) return false;
  for (let i = 0; i < n; i++) {
    for (const e of g.at[i]) if (s.hi[e] > s.lo[e] && comp[other(g, e, i)] !== comp[i]) open[comp[i]] = 1;
  }
  for (let c = 0; c < groups; c++) if (!open[c]) return true;
  return false;
}

// ---------- brute-force solver ----------
/** Count solutions up to `limit` (bridges per edge). */
export function solveCount(g: Graph, limit = 2, nodeLimit = 2e6): { count: number; solutions: number[][]; aborted: boolean } {
  const solutions: number[][] = [];
  let nodes = 0, aborted = false;
  const rec = (s: BState): boolean => {
    if (++nodes > nodeLimit) { aborted = true; return true; }
    if (!propagate(s) || closedGroup(s)) return false;
    // pick an undecided edge at the most constrained island
    let best = -1, bestScore = 1e9;
    for (let e = 0; e < g.edges.length; e++) {
      if (s.lo[e] === s.hi[e]) continue;
      const E = g.edges[e];
      const score = (s.hi[e] - s.lo[e]) * 10 + Math.min(g.at[E.a].length, g.at[E.b].length);
      if (score < bestScore) { bestScore = score; best = e; }
    }
    if (best < 0) {
      const comp = components(s);
      if (comp.some((x) => x !== 0)) return false;
      solutions.push(Array.from(s.lo));
      return solutions.length >= limit;
    }
    for (let v = s.hi[best]; v >= s.lo[best]; v--) {
      const t = s.clone();
      t.lo[best] = v; t.hi[best] = v;
      if (rec(t)) return true;
    }
    return false;
  };
  rec(new BState(g));
  return { count: solutions.length, solutions, aborted };
}

// ---------- logical solver ----------
export type TechId = 'all-bridges' | 'at-least-one' | 'full' | 'small-partner' | 'crossing' | 'isolation' | 'one-exit' | 'trial';
export const TECH_NAME: Record<TechId, string> = {
  'all-bridges': 'Every bridge it can take',
  'at-least-one': 'At least one each way',
  full: 'Island complete',
  'small-partner': 'A small neighbour',
  crossing: 'No crossing',
  isolation: 'No cut-off groups',
  'one-exit': 'Only one way out',
  trial: 'Try it and see',
};
export interface Change { edge: number; lo?: number; hi?: number }
export interface Step {
  tech: TechId;
  level: number;
  changes: Change[];
  /** islands and edges to highlight */
  islands: number[];
  edges: number[];
  text: string;
}

function applyChanges(s: BState, ch: Change[]) {
  for (const c of ch) {
    if (c.lo != null) s.lo[c.edge] = Math.max(s.lo[c.edge], c.lo);
    if (c.hi != null) s.hi[c.edge] = Math.min(s.hi[c.edge], c.hi);
  }
}

/** level 1: counting at one island */
function countingStep(s: BState): Step | null {
  const g = s.g;
  // more bridges first: those are the satisfying ones to be told about
  for (let i = 0; i < g.islands.length; i++) {
    const need = g.islands[i].n;
    const sl = s.sumLo(i), sh = s.sumHi(i);
    const raise: Change[] = [];
    for (const e of g.at[i]) {
      const lo = need - (sh - s.hi[e]);
      if (lo > s.lo[e]) raise.push({ edge: e, lo });
    }
    if (!raise.length) continue;
    const ways = g.at[i].filter((e) => s.hi[e] > 0);
    const dirs = ways.map((e) => dirOf(g, i, e));
    const corner = (() => {
      const p = g.islands[i];
      const edgeR = p.r === 0 || p.r === g.h - 1, edgeC = p.c === 0 || p.c === g.w - 1;
      return edgeR && edgeC ? ' (in a corner)' : edgeR || edgeC ? ' (on the edge)' : '';
    })();
    if (sh === need) {
      const text = ways.length === 1
        ? `${cap(islandName(g, i))} can only reach one island (${dirs[0]}), so all ${word(need)} of its bridges must go that way.`
        : `${cap(islandName(g, i))}${corner} can reach ${word(ways.length)} island${ways.length > 1 ? 's' : ''} and can take at most ${sh} bridges. It needs ${need}, so every possible bridge must be built: ${ways.map((e) => `${s.hi[e] === 2 ? 'two' : 'one'} ${dirOf(g, i, e)}`).join(', ')}.`;
      return { tech: 'all-bridges', level: 1, changes: raise, islands: [i], edges: raise.map((c) => c.edge), text };
    }
    const r0 = raise[0];
    const spare = sh - need;
    const text = `${cap(islandName(g, i))}${corner} can take at most ${sh} bridges${ways.length ? ` (${ways.map((e) => `${s.hi[e]} ${dirOf(g, i, e)}`).join(', ')})` : ''}. It needs ${need}, so it can leave out only ${word(spare)}${spare === 1 ? '' : ''}. That means at least ${word(r0.lo!)} bridge${r0.lo === 1 ? '' : 's'} must go ${dirOf(g, i, r0.edge)}${raise.length > 1 ? ` and the same goes for ${raise.slice(1).map((c) => dirOf(g, i, c.edge)).join(' and ')}` : ''}.`;
    return { tech: 'at-least-one', level: 1, changes: raise, islands: [i], edges: raise.map((c) => c.edge), text };
  }
  // fewer bridges: full islands, small partners, crossings
  for (let i = 0; i < g.islands.length; i++) {
    const need = g.islands[i].n;
    const sl = s.sumLo(i);
    const lower: Change[] = [];
    for (const e of g.at[i]) {
      const hi = need - (sl - s.lo[e]);
      if (hi < s.hi[e]) lower.push({ edge: e, hi });
    }
    if (!lower.length) continue;
    if (sl === need) {
      return {
        tech: 'full', level: 1, changes: lower, islands: [i], edges: lower.map((c) => c.edge),
        text: `${cap(islandName(g, i))} already has all ${word(need)} of its bridges, so no more can be built from it.`,
      };
    }
    const c0 = lower[0];
    const j = other(g, c0.edge, i);
    return {
      tech: 'small-partner', level: 1, changes: [c0], islands: [i, j], edges: [c0.edge],
      text: c0.hi === 0
        ? `${cap(islandName(g, i))} has no room for a bridge to ${islandName(g, j)}.`
        : `${cap(islandName(g, i))} only has room for one more bridge, so it can't take a double bridge ${dirOf(g, i, c0.edge)}.`,
    };
  }
  for (let e = 0; e < g.edges.length; e++) {
    if (s.lo[e] === 0) continue;
    const blocked = g.crosses[e].filter((x) => s.hi[x] > 0);
    if (!blocked.length) continue;
    return {
      tech: 'crossing', level: 1, changes: blocked.map((x) => ({ edge: x, hi: 0 })), islands: [], edges: [e, ...blocked],
      text: `Bridges can't cross. A bridge runs between ${islandName(g, g.edges[e].a)} and ${islandName(g, g.edges[e].b)}, so nothing can cross it.`,
    };
  }
  return null;
}

/** level 2: connectivity reasoning */
function connectivityStep(s: BState): Step | null {
  const g = s.g;
  const n = g.islands.length;
  // isolation: building to the max would seal a group off from the rest
  for (let e = 0; e < g.edges.length; e++) {
    if (s.hi[e] <= s.lo[e]) continue;
    const t = s.clone();
    t.lo[e] = t.hi[e];
    // which islands would that group contain, and are they all complete?
    const comp = components(t);
    const grp: number[] = [];
    for (let i = 0; i < n; i++) if (comp[i] === comp[g.edges[e].a]) grp.push(i);
    if (grp.length === n) continue;
    if (!grp.every((i) => t.sumLo(i) === g.islands[i].n)) continue;
    const E = g.edges[e];
    const a = g.islands[E.a].n, b = g.islands[E.b].n;
    const v = s.hi[e];
    let text: string;
    if (grp.length === 2 && v === 1) text = `Two 1s can't be joined to each other: they would be cut off from every other island. So no bridge between ${islandName(g, E.a)} and ${islandName(g, E.b)}.`;
    else if (grp.length === 2 && v === 2) text = `Two 2s can't be joined by a double bridge: they would be sealed off together. So at most one bridge between ${islandName(g, E.a)} and ${islandName(g, E.b)}.`;
    else text = `If ${islandName(g, E.a)} and ${islandName(g, E.b)} were joined with ${word(v)} bridge${v > 1 ? 's' : ''}, that group of ${grp.length} islands would be finished and cut off from the rest. So ${v === 1 ? 'no bridge there' : 'at most one bridge there'}.`;
    void a; void b;
    return { tech: 'isolation', level: 2, changes: [{ edge: e, hi: v - 1 }], islands: grp, edges: [e], text };
  }
  // a group with only one way out must use it
  const comp = components(s);
  const groups = Math.max(...Array.from(comp)) + 1;
  if (groups > 1) {
    for (let c = 0; c < groups; c++) {
      const members: number[] = [];
      for (let i = 0; i < n; i++) if (comp[i] === c) members.push(i);
      const exits: number[] = [];
      for (const i of members) for (const e of g.at[i]) if (s.hi[e] > 0 && comp[other(g, e, i)] !== c && !exits.includes(e)) exits.push(e);
      if (exits.length !== 1 || s.lo[exits[0]] > 0) continue;
      const e = exits[0];
      return {
        tech: 'one-exit', level: 2, changes: [{ edge: e, lo: 1 }], islands: members, edges: [e],
        text: members.length === 1
          ? `${cap(islandName(g, members[0]))} has only one island left to reach, so a bridge must go ${dirOf(g, members[0], e)}.`
          : `These ${members.length} islands are joined up but have only one way out to the rest, so that bridge must be built (every island has to connect).`,
      };
    }
  }
  return null;
}

/** propagate with levels 1-2 only (for trials); false = contradiction */
function quickSettle(s: BState): boolean {
  for (let i = 0; i < 200; i++) {
    if (!propagate(s)) return false;
    if (closedGroup(s)) return false;
    const st = connectivityStep(s);
    if (!st) return true;
    applyChanges(s, st.changes);
  }
  return true;
}

/** level 3: assume one more / one fewer bridge and watch it fall apart */
function trialStep(s: BState): Step | null {
  const g = s.g;
  for (let e = 0; e < g.edges.length; e++) {
    if (s.hi[e] <= s.lo[e]) continue;
    const E = g.edges[e];
    // try "fewer": at most lo bridges here
    const t1 = s.clone();
    t1.hi[e] = t1.lo[e];
    if (!quickSettle(t1)) {
      return {
        tech: 'trial', level: 3, changes: [{ edge: e, lo: s.lo[e] + 1 }], islands: [E.a, E.b], edges: [e],
        text: `Suppose ${s.lo[e] ? 'no more bridges were built' : 'no bridge were built'} between ${islandName(g, E.a)} and ${islandName(g, E.b)}. Follow it through and some island can no longer get its bridges, or a group gets cut off. So ${s.lo[e] ? 'another' : 'a'} bridge must go there.`,
      };
    }
    const t2 = s.clone();
    t2.lo[e] = t2.hi[e];
    if (!quickSettle(t2)) {
      const v = s.hi[e];
      return {
        tech: 'trial', level: 3, changes: [{ edge: e, hi: v - 1 }], islands: [E.a, E.b], edges: [e],
        text: `Suppose ${islandName(g, E.a)} and ${islandName(g, E.b)} were joined with ${word(v)} bridge${v > 1 ? 's' : ''}. Follow it through and something breaks: an island runs short or a group is cut off. So ${v === 1 ? 'no bridge goes there' : 'at most one bridge goes there'}.`,
      };
    }
  }
  return null;
}

export function nextStep(s: BState, maxLevel = 3): Step | null {
  const a = countingStep(s);
  if (a) return a;
  if (maxLevel < 2) return null;
  const b = connectivityStep(s);
  if (b) return b;
  if (maxLevel < 3) return null;
  return trialStep(s);
}

export interface Grade { solved: boolean; level: number; steps: number }
/** Solve by logic alone. Every deduction is sound, so finishing proves the answer is unique. */
export function grade(g: Graph, maxLevel = 3, start?: BState): Grade & { state: BState } {
  const s = start ?? new BState(g);
  let level = 1, steps = 0;
  for (;;) {
    if (s.decided()) {
      const ok = propagate(s) && components(s).every((x) => x === 0);
      return { solved: ok, level: ok ? level : 99, steps, state: s };
    }
    // fast path: bulk propagation is level 1
    const before = s.lo.join() + s.hi.join();
    if (!propagate(s)) return { solved: false, level: 99, steps, state: s };
    if (s.lo.join() + s.hi.join() !== before) { steps++; continue; }
    const st = nextStep(s, maxLevel);
    if (!st) return { solved: false, level, steps, state: s };
    applyChanges(s, st.changes);
    level = Math.max(level, st.level);
    steps++;
  }
}

// ---------- generator ----------
const DENSITY: Record<DifficultyId, number> = { easy: 0.26, medium: 0.25, hard: 0.24, expert: 0.23 };
const MAX_LEN: Record<DifficultyId, number> = { easy: 4, medium: 5, hard: 6, expert: 7 };

function growNetwork(rng: Rng, diff: DifficultyId): { w: number; h: number; islands: Island[] } | null {
  const w = SIZE_OF[diff], h = w;
  const target = Math.round(w * h * DENSITY[diff]);
  const isl = new Int32Array(w * h).fill(-1);
  const bridge = new Uint8Array(w * h); // 1 = a bridge passes over
  const pts: { r: number; c: number }[] = [];
  const bridges: { a: number; b: number; n: number; cells: number[] }[] = [];
  const add = (r: number, c: number) => { isl[r * w + c] = pts.length; pts.push({ r, c }); };
  const nearIsland = (r: number, c: number) =>
    [[0, 1], [1, 0], [0, -1], [-1, 0]].some(([dr, dc]) => { const y = r + dr, x = c + dc; return y >= 0 && y < h && x >= 0 && x < w && isl[y * w + x] >= 0; });
  add(Math.floor(rng() * h), Math.floor(rng() * w));
  let fails = 0;
  while (pts.length < target && fails < 600) {
    const a = Math.floor(rng() * pts.length);
    const [dr, dc] = [[0, 1], [1, 0], [0, -1], [-1, 0]][Math.floor(rng() * 4)];
    const len = 2 + Math.floor(Math.pow(rng(), 1.6) * (MAX_LEN[diff] - 1));
    const { r, c } = pts[a];
    const nr = r + dr * len, nc = c + dc * len;
    if (nr < 0 || nr >= h || nc < 0 || nc >= w) { fails++; continue; }
    let ok = isl[nr * w + nc] < 0 && !bridge[nr * w + nc] && !nearIsland(nr, nc);
    const cells: number[] = [];
    for (let k = 1; ok && k < len; k++) {
      const x = (r + dr * k) * w + c + dc * k;
      if (isl[x] >= 0 || bridge[x]) ok = false;
      cells.push(x);
    }
    if (!ok) { fails++; continue; }
    add(nr, nc);
    for (const x of cells) bridge[x] = 1;
    bridges.push({ a, b: pts.length - 1, n: rng() < 0.45 ? 2 : 1, cells });
  }
  if (pts.length < target * 0.85) return null;
  // a few extra bridges between islands that can already see each other make loops and bigger numbers
  const g0 = buildGraph(w, h, pts.map((p) => ({ ...p, n: 0 })));
  const used = new Set(bridges.map((b) => `${Math.min(b.a, b.b)}-${Math.max(b.a, b.b)}`));
  for (const e of shuffle(g0.edges.map((_, i) => i), rng)) {
    const E = g0.edges[e];
    if (used.has(`${Math.min(E.a, E.b)}-${Math.max(E.a, E.b)}`) || rng() > 0.35) continue;
    if (E.cells.some((x) => bridge[x])) continue;
    for (const x of E.cells) bridge[x] = 1;
    used.add(`${Math.min(E.a, E.b)}-${Math.max(E.a, E.b)}`);
    bridges.push({ a: E.a, b: E.b, n: rng() < 0.4 ? 2 : 1, cells: E.cells });
  }
  const count = new Array(pts.length).fill(0);
  for (const b of bridges) { count[b.a] += b.n; count[b.b] += b.n; }
  return { w, h, islands: pts.map((p, i) => ({ ...p, n: count[i] })) };
}

function tryOnce(rng: Rng, diff: DifficultyId): Omit<Puzzle, 'seed' | 'difficulty'> | null {
  const net = growNetwork(rng, diff);
  if (!net) return null;
  const g = buildGraph(net.w, net.h, net.islands);
  const target = LEVEL_OF[diff];
  const gr = grade(g, target);
  if (!gr.solved) return null;
  if (target > 1 && grade(g, target - 1).solved) return null;
  return { ...net, solution: Array.from(gr.state.lo), level: gr.level };
}

/** Generate a puzzle. Deterministic in (difficulty, seed). */
export function generate(diff: DifficultyId, seed: number): Puzzle {
  const rng = mulberry32(seed ^ (DIFFICULTIES.indexOf(diff) + 1) * 0x51ed27);
  for (let attempt = 0; attempt < 1500; attempt++) {
    const p = tryOnce(rng, diff);
    if (p) return { ...p, seed, difficulty: diff };
  }
  // very unlucky seed: accept any logically solvable layout of the right size
  for (let attempt = 0; attempt < 500; attempt++) {
    const net = growNetwork(rng, diff);
    if (!net) continue;
    const gr = grade(buildGraph(net.w, net.h, net.islands), 3);
    if (gr.solved) return { ...net, solution: Array.from(gr.state.lo), level: gr.level, seed, difficulty: diff };
  }
  throw new Error('Could not generate a puzzle');
}

// ---------- play helpers ----------
/** islands whose bridge count is reached / exceeded */
export function islandCounts(g: Graph, bridges: ArrayLike<number>): number[] {
  const out = new Array(g.islands.length).fill(0);
  g.edges.forEach((e, i) => { out[e.a] += bridges[i]; out[e.b] += bridges[i]; });
  return out;
}
/** groups of islands joined by the player's bridges */
export function groupsOf(g: Graph, bridges: ArrayLike<number>): number[] {
  const s = new BState(g, bridges, bridges);
  return Array.from(components(s));
}
/** true if the bridges follow every rule (counts, no crossing, all connected) */
export function isSolved(g: Graph, bridges: ArrayLike<number>): boolean {
  const cnt = islandCounts(g, bridges);
  if (cnt.some((n, i) => n !== g.islands[i].n)) return false;
  for (let e = 0; e < g.edges.length; e++) if (bridges[e] && g.crosses[e].some((x) => bridges[x])) return false;
  return groupsOf(g, bridges).every((x) => x === 0);
}

export interface HintResult {
  kind: 'mistake' | 'step' | 'reveal' | 'done';
  islands: number[];
  edges: number[];
  step?: Step;
  text: string;
}

/**
 * The next hint for a game in progress. `hiMemo` holds "no more bridges here" facts from earlier hints.
 */
export function hintFor(g: Graph, bridges: ArrayLike<number>, solution: ArrayLike<number>, hiMemo: ArrayLike<number> | null = null): HintResult {
  const wrong: number[] = [];
  for (let e = 0; e < g.edges.length; e++) if (bridges[e] > solution[e]) wrong.push(e);
  if (wrong.length) {
    const E = g.edges[wrong[0]];
    return {
      kind: 'mistake', islands: [E.a, E.b], edges: wrong,
      text: wrong.length === 1
        ? `I am afraid the ${bridges[wrong[0]] === 2 ? 'double bridge' : 'bridge'} between ${islandName(g, E.a)} and ${islandName(g, E.b)} is not in the answer. Tap it to take it away.`
        : `${cap(word(wrong.length))} of your bridges are not in the answer. I have marked them. Do take them away before going on.`,
    };
  }
  if (isSolved(g, bridges)) return { kind: 'done', islands: [], edges: [], text: 'Every island is joined up. Splendid!' };
  const hi = new Int8Array(g.edges.length).fill(2);
  if (hiMemo) for (let e = 0; e < hi.length; e++) hi[e] = Math.max(Math.min(hiMemo[e], 2), solution[e]);
  const s = new BState(g, bridges, hi);
  const st = nextStep(s, 3);
  if (st) return { kind: 'step', step: st, islands: st.islands, edges: st.edges, text: st.text };
  // fall back: build one missing bridge from the answer
  const e = g.edges.findIndex((_, i) => bridges[i] < solution[i]);
  const E = g.edges[e];
  return {
    kind: 'reveal', islands: [E.a, E.b], edges: [e],
    step: { tech: 'trial', level: 3, changes: [{ edge: e, lo: bridges[e] + 1 }], islands: [E.a, E.b], edges: [e], text: '' },
    text: `This one is stubborn. I shall simply build it for you: a bridge between ${islandName(g, E.a)} and ${islandName(g, E.b)}.`,
  };
}
