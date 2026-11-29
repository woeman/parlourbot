/**
 * Tea Tiles: pure logic. No DOM.
 *
 * 144 faces: three suits (teacups, keys, quills) numbered 1-9, four of each; four weathervanes (N, E, S, W)
 * and three honours (candle, crow, moon), four of each; four flowers and four seasons, one of each, where any
 * flower matches any flower and any season any season.
 */
import { mulberry32, shuffle, type Rng } from '@/core/rng';
import { layoutById, type Layout, type Pos } from './layouts';

export const SUITS = ['teacup', 'key', 'quill'] as const;
export const WINDS = ['N', 'E', 'S', 'W'] as const;
export const HONOURS = ['candle', 'crow', 'moon'] as const;
export const FLOWERS = ['rose', 'lily', 'thistle', 'poppy'] as const;
export const SEASONS = ['spring', 'summer', 'autumn', 'winter'] as const;

export const FLOWER0 = 34;
export const SEASON0 = 38;
export const FACE_COUNT = 42;

export function faceInfo(f: number): { group: string; label: string; rank?: number; name: string } {
  if (f < 27) {
    const suit = SUITS[Math.floor(f / 9)];
    const rank = (f % 9) + 1;
    const nice = { teacup: 'Teacups', key: 'Keys', quill: 'Quills' }[suit];
    return { group: suit, rank, label: String(rank), name: `${rank} of ${nice}` };
  }
  if (f < 31) {
    const w = WINDS[f - 27];
    const nm = { N: 'North', E: 'East', S: 'South', W: 'West' }[w];
    return { group: 'wind', label: w, name: `${nm} weathervane` };
  }
  if (f < 34) {
    const h = HONOURS[f - 31];
    return { group: 'honour', label: h, name: { candle: 'Candle', crow: 'Crow', moon: 'Moon' }[h] };
  }
  if (f < 38) {
    const fl = FLOWERS[f - FLOWER0];
    return { group: 'flower', label: fl, name: `${fl[0].toUpperCase()}${fl.slice(1)} (a flower)` };
  }
  const s = SEASONS[f - SEASON0];
  return { group: 'season', label: s, name: `${s[0].toUpperCase()}${s.slice(1)} (a season)` };
}

/** Faces with the same key match. */
export const matchKey = (f: number) => (f >= SEASON0 ? SEASON0 : f >= FLOWER0 ? FLOWER0 : f);
export const matches = (a: number, b: number) => matchKey(a) === matchKey(b);

// ---------------- geometry ----------------

export interface Geometry {
  n: number;
  pos: Pos[];
  above: number[][];
  below: number[][];
  left: number[][];
  right: number[][];
  width: number;
  height: number;
  depth: number;
}

const overlaps = (a: Pos, b: Pos) => Math.abs(a.x - b.x) < 2 && Math.abs(a.y - b.y) < 2;

const geoCache = new Map<string, Geometry>();
export function geometryOf(layout: Layout | string): Geometry {
  const L = typeof layout === 'string' ? layoutById(layout) : layout;
  const hit = geoCache.get(L.id);
  if (hit) return hit;
  const pos = L.positions;
  const n = pos.length;
  const above: number[][] = [];
  const below: number[][] = [];
  const left: number[][] = [];
  const right: number[][] = [];
  for (let i = 0; i < n; i++) {
    above.push([]);
    below.push([]);
    left.push([]);
    right.push([]);
  }
  for (let i = 0; i < n; i++) {
    for (let j = 0; j < n; j++) {
      if (i === j) continue;
      const a = pos[i];
      const b = pos[j];
      if (b.z > a.z && overlaps(a, b)) above[i].push(j);
      if (b.z < a.z && overlaps(a, b)) below[i].push(j);
      if (b.z === a.z && Math.abs(a.y - b.y) < 2) {
        if (b.x === a.x - 2) left[i].push(j);
        if (b.x === a.x + 2) right[i].push(j);
      }
    }
  }
  const g: Geometry = {
    n, pos, above, below, left, right,
    width: Math.max(...pos.map((p) => p.x)) + 2,
    height: Math.max(...pos.map((p) => p.y)) + 2,
    depth: Math.max(...pos.map((p) => p.z)) + 1,
  };
  geoCache.set(L.id, g);
  return g;
}

/** present[i] = true while the tile at position i is on the table */
export function isFree(g: Geometry, present: ArrayLike<boolean | number>, i: number): boolean {
  if (!present[i]) return false;
  for (const j of g.above[i]) if (present[j]) return false;
  let l = true;
  for (const j of g.left[i]) if (present[j]) { l = false; break; }
  if (l) return true;
  for (const j of g.right[i]) if (present[j]) return false;
  return true;
}

export function freeTiles(g: Geometry, present: ArrayLike<boolean | number>): number[] {
  const out: number[] = [];
  for (let i = 0; i < g.n; i++) if (isFree(g, present, i)) out.push(i);
  return out;
}

/** All free matching pairs [a, b] with a < b. */
export function freePairs(g: Geometry, present: ArrayLike<boolean | number>, faces: readonly number[]): [number, number][] {
  const free = freeTiles(g, present);
  const out: [number, number][] = [];
  for (let a = 0; a < free.length; a++)
    for (let b = a + 1; b < free.length; b++) if (matches(faces[free[a]], faces[free[b]])) out.push([free[a], free[b]]);
  return out;
}

// ---------------- the tile set ----------------

/** The 72 matching pairs of the full set (each a pair of faces). */
export function fullPairs(): [number, number][] {
  const out: [number, number][] = [];
  for (let f = 0; f < FLOWER0; f++) out.push([f, f], [f, f]);
  out.push([FLOWER0, FLOWER0 + 1], [FLOWER0 + 2, FLOWER0 + 3]);
  out.push([SEASON0, SEASON0 + 1], [SEASON0 + 2, SEASON0 + 3]);
  return out;
}

/** Pairs for a layout of n tiles: the full set for 144, otherwise a random selection of whole pairs. */
export function pairsFor(n: number, rng: Rng): [number, number][] {
  const all = fullPairs();
  if (n >= 144) return all;
  return shuffle(all, rng).slice(0, n / 2);
}

// ---------------- solvable dealing (reverse construction) ----------------

/**
 * Builds a removal order for the given positions by "playing backwards": pairs are placed onto an empty table so
 * that, at the moment each pair is placed, both tiles would be free. Removing the pairs in reverse placement order
 * then always works, so any faces assigned pair-by-pair along that order give a solvable deal.
 * Returns pairs in REMOVAL order, or null if this attempt got stuck.
 */
export function buildOrder(g: Geometry, subset: readonly number[], rng: Rng): [number, number][] | null {
  const inS = new Uint8Array(g.n);
  for (const i of subset) inS[i] = 1;
  const placed = new Uint8Array(g.n);
  let left = subset.length;
  const order: [number, number][] = [];

  const supported = (i: number) => g.below[i].every((j) => !inS[j] || placed[j]);
  const sideBlocked = (side: number[]) => side.some((j) => placed[j]);
  const freeNow = (i: number) => !g.above[i].some((j) => placed[j]) && (!sideBlocked(g.left[i]) || !sideBlocked(g.right[i]));
  // A tile on the edge of its row (nothing from the deal on one side) can always be the last of its group placed.
  const isEdge = (i: number) => !g.left[i].some((j) => inS[j]) || !g.right[i].some((j) => inS[j]);
  /**
   * Would placing i strand an unplaced neighbour? The unplaced tiles joined side by side to it form a group;
   * the last of that group to be placed needs an empty side, so the group must contain a row edge.
   */
  const killsNeighbour = (i: number) => {
    for (const q of [...g.left[i], ...g.right[i]]) {
      if (!inS[q] || placed[q]) continue;
      const seen = new Set([q]);
      const stack = [q];
      let edge = false;
      while (stack.length && !edge) {
        const t = stack.pop()!;
        if (isEdge(t)) edge = true;
        for (const j of [...g.left[t], ...g.right[t]]) if (inS[j] && !placed[j] && !seen.has(j)) { seen.add(j); stack.push(j); }
      }
      if (!edge) return true;
    }
    return false;
  };
  // Rows (tiles joined side by side) must grow outward from a single seed: two separate seeds in one row would
  // eventually trap the tiles between them.
  const comp = rowComponents(g, inS);
  const compPlaced = new Int32Array(g.n);
  const touchesPlaced = (i: number) => sideBlocked(g.left[i]) || sideBlocked(g.right[i]);
  const candidates = () => {
    const c: number[] = [];
    for (const i of subset) if (!placed[i] && supported(i) && freeNow(i) && (compPlaced[comp[i]] === 0 || touchesPlaced(i))) c.push(i);
    return c;
  };
  // tall stacks must be started early or they get stranded at the end: weight by the height of tiles still to go above
  const tower = new Int32Array(g.n);
  const byZ = subset.slice().sort((p, q) => g.pos[q].z - g.pos[p].z);
  for (const i of byZ) {
    let m = 0;
    for (const j of g.above[i]) if (inS[j] && g.pos[j].z === g.pos[i].z + 1) m = Math.max(m, tower[j]);
    tower[i] = m + 1;
  }
  const weight = (i: number) => tower[i] * tower[i] * 2 - 1;
  const weightedOrder = (c: number[]) => c.map((i) => ({ i, k: Math.pow(rng(), 1 / weight(i)) })).sort((p, q) => q.k - p.k).map((o) => o.i);

  // randomised depth-first search with a small branching limit and a work budget
  let budget = 4000;
  const BR = 4;
  const rec = (): boolean => {
    if (left === 0) return true;
    if (--budget < 0) return false;
    const c1 = weightedOrder(candidates()).slice(0, BR * 2);
    let tried = 0;
    for (const a of c1) {
      placed[a] = 1;
      if (killsNeighbour(a)) { placed[a] = 0; continue; }
      compPlaced[comp[a]]++;
      const c2 = weightedOrder(candidates()).filter((x) => !g.below[x].includes(a));
      let triedB = 0;
      for (const bb of c2) {
        placed[bb] = 1;
        if (freeNow(a) && freeNow(bb) && !killsNeighbour(bb) && !killsNeighbour(a)) {
          compPlaced[comp[bb]]++;
          order.push([a, bb]);
          left -= 2;
          if (rec()) return true;
          left += 2;
          order.pop();
          compPlaced[comp[bb]]--;
          if (budget < 0 || ++triedB >= BR) { placed[bb] = 0; break; }
        }
        placed[bb] = 0;
      }
      placed[a] = 0;
      compPlaced[comp[a]]--;
      if (budget < 0 || ++tried >= BR) return false;
    }
    return false;
  };
  if (!rec()) return null;
  return order.slice().reverse();
}

/** connected groups of tiles joined left-right on the same layer (within the subset) */
function rowComponents(g: Geometry, inS: Uint8Array): Int32Array {
  const comp = new Int32Array(g.n).fill(-1);
  let id = 0;
  for (let s = 0; s < g.n; s++) {
    if (!inS[s] || comp[s] >= 0) continue;
    const stack = [s];
    comp[s] = id;
    while (stack.length) {
      const i = stack.pop()!;
      for (const j of [...g.left[i], ...g.right[i]]) if (inS[j] && comp[j] < 0) { comp[j] = id; stack.push(j); }
    }
    id++;
  }
  return comp;
}

export interface Deal {
  layout: string;
  /** face per position, -1 where empty */
  faces: number[];
  /** a known solution: pairs in removal order (from construction) */
  solution: [number, number][];
}

export function deal(layoutId: string, seed: number): Deal {
  const g = geometryOf(layoutId);
  const rng = mulberry32(seed);
  const all = Array.from({ length: g.n }, (_, i) => i);
  for (let attempt = 0; attempt < 500; attempt++) {
    const order = buildOrder(g, all, rng);
    if (!order) continue;
    const pairs = shuffle(pairsFor(g.n, rng), rng);
    const faces = new Array(g.n).fill(-1);
    order.forEach(([a, b], k) => {
      const [fa, fb] = rng() < 0.5 ? pairs[k] : [pairs[k][1], pairs[k][0]];
      faces[a] = fa;
      faces[b] = fb;
    });
    return { layout: layoutId, faces, solution: order };
  }
  throw new Error('could not deal ' + layoutId);
}

/**
 * Re-deals the faces still on the table so that the position can be won again.
 * Tiles stay where they are; only faces move. Returns null if no arrangement was found (only when <2 tiles remain).
 */
export function reshuffle(g: Geometry, present: ArrayLike<boolean | number>, faces: readonly number[], rng: Rng): { faces: number[]; solution: [number, number][] } | null {
  const subset: number[] = [];
  for (let i = 0; i < g.n; i++) if (present[i]) subset.push(i);
  if (subset.length < 2) return null;
  // pair up the remaining faces within their match groups
  const groups = new Map<number, number[]>();
  for (const i of subset) {
    const k = matchKey(faces[i]);
    (groups.get(k) ?? groups.set(k, []).get(k)!).push(faces[i]);
  }
  const pairs: [number, number][] = [];
  for (const fs of groups.values()) for (let k = 0; k + 1 < fs.length; k += 2) pairs.push([fs[k], fs[k + 1]]);
  for (let attempt = 0; attempt < 400; attempt++) {
    const order = buildOrder(g, subset, rng);
    if (!order) continue;
    const ps = shuffle(pairs, rng);
    const out = faces.slice();
    order.forEach(([a, b], k) => {
      out[a] = ps[k][0];
      out[b] = ps[k][1];
    });
    // avoid handing back exactly the same table
    return { faces: out, solution: order };
  }
  return null;
}

// ---------------- solver ----------------

export interface SolveResult {
  /** true = solved (path given), false = proven impossible, null = gave up (node limit) */
  solved: boolean | null;
  path: [number, number][];
  nodes: number;
}

/**
 * Depth-first search with memo of dead positions and two standard safe moves:
 * when every remaining tile of a match group is free, removing them cannot hurt.
 */
export function solve(g: Geometry, present0: ArrayLike<boolean | number>, faces: readonly number[], maxNodes = 200_000): SolveResult {
  // randomised restarts beat one long search (search times are heavy-tailed); dead positions are shared
  const dead = new Set<string>();
  let used = 0;
  let per = Math.max(2000, Math.floor(maxNodes / 8));
  for (let t = 0; used < maxNodes; t++) {
    const r = solveOnce(g, present0, faces, Math.min(per, maxNodes - used), t === 0 ? null : mulberry32(t * 7919), dead);
    used += r.nodes;
    if (r.solved !== null) return { ...r, nodes: used };
    per = Math.floor(per * 1.3);
  }
  return { solved: null, path: [], nodes: used };
}

function solveOnce(g: Geometry, present0: ArrayLike<boolean | number>, faces: readonly number[], maxNodes: number, jitter: Rng | null, dead: Set<string>): SolveResult {
  const present = new Uint8Array(g.n);
  for (let i = 0; i < g.n; i++) present[i] = present0[i] ? 1 : 0;
  const path: [number, number][] = [];
  let nodes = 0;
  let gaveUp = false;
  const key = () => {
    let s = '';
    for (let i = 0; i < g.n; i += 30) {
      let v = 0;
      for (let k = i; k < Math.min(g.n, i + 30); k++) v = v * 2 + present[k];
      s += v.toString(36) + '.';
    }
    return s;
  };
  let remaining = 0;
  for (let i = 0; i < g.n; i++) remaining += present[i];

  // tiles sitting on tall stacks or blocking long rows are worth clearing first
  const lift = new Int32Array(g.n);
  for (let i = 0; i < g.n; i++) lift[i] = g.below[i].length ? g.pos[i].z * 3 : 0;
  const unblockScore = (i: number) => {
    let s = lift[i] + g.pos[i].z * 2;
    for (const j of g.below[i]) if (present[j]) s += 2;
    for (const j of g.left[i]) if (present[j]) s += 1;
    for (const j of g.right[i]) if (present[j]) s += 1;
    return s;
  };

  const rec = (): boolean => {
    if (remaining === 0) return true;
    if (++nodes > maxNodes) {
      gaveUp = true;
      return false;
    }
    const k = key();
    if (dead.has(k)) return false;
    // group free tiles by match key, and count remaining per key
    const free = new Map<number, number[]>();
    const total = new Map<number, number>();
    for (let i = 0; i < g.n; i++) {
      if (!present[i]) continue;
      const m = matchKey(faces[i]);
      total.set(m, (total.get(m) ?? 0) + 1);
      if (isFree(g, present, i)) (free.get(m) ?? free.set(m, []).get(m)!).push(i);
    }
    let moves: [number, number][] = [];
    // safe move: all remaining tiles of a group are free
    for (const [m, fs] of free) {
      if (fs.length >= 2 && fs.length === total.get(m)) {
        moves = [[fs[0], fs[1]]];
        break;
      }
    }
    if (!moves.length) {
      for (const fs of free.values()) {
        if (fs.length < 2) continue;
        for (let a = 0; a < fs.length; a++) for (let b = a + 1; b < fs.length; b++) moves.push([fs[a], fs[b]]);
      }
      const sc = (m: [number, number]) => unblockScore(m[0]) + unblockScore(m[1]) + (jitter ? jitter() * 6 : 0);
      const scored = moves.map((m) => ({ m, s: sc(m) }));
      scored.sort((p, q) => q.s - p.s);
      moves = scored.map((o) => o.m);
    }
    for (const [a, b] of moves) {
      present[a] = 0;
      present[b] = 0;
      remaining -= 2;
      path.push([a, b]);
      if (rec()) return true;
      path.pop();
      present[a] = 1;
      present[b] = 1;
      remaining += 2;
      if (gaveUp) return false;
    }
    dead.add(k);
    return false;
  };
  const ok = rec();
  return { solved: ok ? true : gaveUp ? null : false, path: ok ? path.slice() : [], nodes };
}

/** Replays a list of pair removals, checking every pair is free and matching at its turn. */
export function validSolution(g: Geometry, faces: readonly number[], pairs: readonly [number, number][]): boolean {
  const present = faces.map((f) => (f >= 0 ? 1 : 0));
  for (const [a, b] of pairs) {
    if (a === b || !isFree(g, present, a) || !isFree(g, present, b) || !matches(faces[a], faces[b])) return false;
    present[a] = 0;
    present[b] = 0;
  }
  return present.every((p) => p === 0);
}

/**
 * The known plan, repaired for the player's own choices (taking a different tile of the same kind re-pairs the
 * leftovers in plan order), if it still clears the table from here.
 */
export function repairPlan(g: Geometry, plan: readonly [number, number][], present: ArrayLike<number>, faces: readonly number[]): [number, number][] | null {
  const out: [number, number][] = [];
  const waiting = new Map<number, number>();
  const seen = new Set<number>();
  for (const [a, b] of plan) {
    for (const t of [a, b]) seen.add(t);
    if (present[a] && present[b]) {
      out.push([a, b]);
      continue;
    }
    for (const t of [a, b]) {
      if (!present[t]) continue;
      const k = matchKey(faces[t]);
      const w = waiting.get(k);
      if (w === undefined) waiting.set(k, t);
      else {
        out.push([w, t]);
        waiting.delete(k);
      }
    }
  }
  if (waiting.size) return null;
  for (let i = 0; i < g.n; i++) if (present[i] && !seen.has(i)) return null;
  const sub = faces.map((f, i) => (present[i] ? f : -1));
  return out.length && validSolution(g, sub, out) ? out : null;
}

