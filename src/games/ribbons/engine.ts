/**
 * Ribbons engine: puzzle generation, uniqueness solver and player-move rules.
 * Pure logic, no DOM. Deterministic given a seed.
 *
 * A puzzle is a square grid with pairs of coloured dots. The player joins each pair with a
 * ribbon (an orthogonal path); ribbons may not cross or branch, and every square must be used.
 */
import { mulberry32, type Rng } from '@/core/rng';

export type DifficultyId = 'easy' | 'medium' | 'hard' | 'expert';

export interface Puzzle {
  size: number;
  /** dots[k] = [cellA, cellB] for colour k (cell = r * size + c) */
  dots: [number, number][];
  /** solution[k] = the ribbon for colour k, from dots[k][0] to dots[k][1] */
  solution: number[][];
  seed: number;
  difficulty: string;
}

export const DIFFICULTY: Record<DifficultyId, { size: number; minLen: number; maxLen: number; minPaths: number; maxPaths: number }> = {
  easy: { size: 5, minLen: 3, maxLen: 8, minPaths: 4, maxPaths: 6 },
  medium: { size: 7, minLen: 3, maxLen: 11, minPaths: 6, maxPaths: 9 },
  hard: { size: 9, minLen: 3, maxLen: 14, minPaths: 8, maxPaths: 12 },
  expert: { size: 11, minLen: 3, maxLen: 16, minPaths: 10, maxPaths: 14 },
};

// ---------- grid helpers ----------

const nbCache = new Map<number, number[][]>();
export function neighbours(size: number): number[][] {
  let nb = nbCache.get(size);
  if (nb) return nb;
  nb = [];
  for (let i = 0; i < size * size; i++) {
    const r = Math.floor(i / size), c = i % size;
    const l: number[] = [];
    if (r > 0) l.push(i - size);
    if (c < size - 1) l.push(i + 1);
    if (r < size - 1) l.push(i + size);
    if (c > 0) l.push(i - 1);
    nb.push(l);
  }
  nbCache.set(size, nb);
  return nb;
}

export function adjacent(size: number, a: number, b: number): boolean {
  const ra = Math.floor(a / size), ca = a % size, rb = Math.floor(b / size), cb = b % size;
  return Math.abs(ra - rb) + Math.abs(ca - cb) === 1;
}

/** Colour grid from a set of ribbons (-1 = empty). */
export function colourGrid(size: number, paths: number[][]): Int8Array {
  const g = new Int8Array(size * size).fill(-1);
  paths.forEach((p, k) => p.forEach((c) => (g[c] = k)));
  return g;
}

/** True if any 2x2 block is entirely one colour. */
export function hasSelfHug(size: number, paths: number[][]): boolean {
  const g = colourGrid(size, paths);
  for (let r = 0; r + 1 < size; r++)
    for (let c = 0; c + 1 < size; c++) {
      const i = r * size + c;
      const v = g[i];
      if (v >= 0 && g[i + 1] === v && g[i + size] === v && g[i + size + 1] === v) return true;
    }
  return false;
}

/** Number of places where a ribbon touches itself other than along its own run. */
export function selfTouches(size: number, path: number[]): number {
  const pos = new Map<number, number>();
  path.forEach((c, i) => pos.set(c, i));
  const nb = neighbours(size);
  let n = 0;
  path.forEach((c, i) => {
    for (const m of nb[c]) {
      const j = pos.get(m);
      if (j !== undefined && j > i + 1) n++;
    }
  });
  return n;
}

// ---------- solver ----------

export interface SolveResult {
  /** number of solutions found, capped at `limit` */
  count: number;
  /** the first solution found, as a colour grid */
  first?: Int8Array;
  /** a second, different solution if one was found */
  second?: Int8Array;
  nodes: number;
  /** true if the node budget ran out before the search finished */
  aborted: boolean;
}

/**
 * Counts solutions (up to `limit`) by depth-first search with propagation:
 * forced moves, dead-end cells, and region reachability. Both ends of each ribbon grow.
 */
export function solve(size: number, dots: [number, number][], limit = 2, nodeBudget = 400000): SolveResult {
  const N = size * size;
  const K = dots.length;
  const nb = neighbours(size);
  const res: SolveResult = { count: 0, nodes: 0, aborted: false };
  const cells0 = new Int8Array(N).fill(-1);
  const heads0 = new Int16Array(K * 2);
  const done0 = new Uint8Array(K);
  dots.forEach(([a, b], k) => {
    cells0[a] = k;
    cells0[b] = k;
    heads0[2 * k] = a;
    heads0[2 * k + 1] = b;
  });
  // per-cell: which head slot sits here (-1 none)
  const comp = new Int16Array(N);
  const stack = new Int16Array(N);

  function options(cells: Int8Array, heads: Int16Array, slot: number, out: number[]): number {
    const h = heads[slot];
    const other = heads[slot ^ 1];
    let n = 0;
    for (const m of nb[h]) {
      if (cells[m] === -1) out[n++] = m;
      else if (m === other) out[n++] = m;
    }
    return n;
  }

  function apply(cells: Int8Array, heads: Int16Array, done: Uint8Array, slot: number, to: number) {
    const k = slot >> 1;
    if (to === heads[slot ^ 1]) {
      done[k] = 1;
      return;
    }
    cells[to] = k;
    heads[slot] = to;
  }

  const buf = [0, 0, 0, 0];
  /** returns false if contradiction */
  function propagate(cells: Int8Array, heads: Int16Array, done: Uint8Array): boolean {
    let changed = true;
    while (changed) {
      changed = false;
      for (let s = 0; s < 2 * K; s++) {
        if (done[s >> 1]) continue;
        const n = options(cells, heads, s, buf);
        if (n === 0) return false;
        if (n === 1) {
          apply(cells, heads, done, s, buf[0]);
          changed = true;
        }
      }
    }
    return true;
  }

  function isHeadCell(cells: Int8Array, heads: Int16Array, done: Uint8Array, m: number): boolean {
    const k = cells[m];
    return k >= 0 && !done[k] && (heads[2 * k] === m || heads[2 * k + 1] === m);
  }

  function check(cells: Int8Array, heads: Int16Array, done: Uint8Array): boolean {
    // dead ends
    let empty = 0;
    for (let i = 0; i < N; i++) {
      if (cells[i] !== -1) continue;
      empty++;
      let free = 0;
      for (const m of nb[i]) if (cells[m] === -1 || isHeadCell(cells, heads, done, m)) free++;
      if (free < 2) return false;
    }
    if (empty === 0) {
      for (let k = 0; k < K; k++) if (!done[k]) return false;
      return true;
    }
    // components of empty cells
    comp.fill(-1);
    let nc = 0;
    for (let i = 0; i < N; i++) {
      if (cells[i] !== -1 || comp[i] !== -1) continue;
      let sp = 0;
      stack[sp++] = i;
      comp[i] = nc;
      while (sp) {
        const x = stack[--sp];
        for (const m of nb[x]) if (cells[m] === -1 && comp[m] === -1) {
          comp[m] = nc;
          stack[sp++] = m;
        }
      }
      nc++;
    }
    const served = new Uint8Array(nc);
    for (let k = 0; k < K; k++) {
      if (done[k]) continue;
      const a = heads[2 * k], b = heads[2 * k + 1];
      let ok = false;
      for (const m of nb[a]) if (m === b) ok = true;
      for (const m of nb[a]) {
        if (cells[m] !== -1) continue;
        const ci = comp[m];
        for (const q of nb[b]) if (cells[q] === -1 && comp[q] === ci) {
          ok = true;
          served[ci] = 1;
        }
      }
      if (!ok) return false;
    }
    for (let c = 0; c < nc; c++) if (!served[c]) return false;
    return true;
  }

  function rec(cells: Int8Array, heads: Int16Array, done: Uint8Array) {
    if (res.count >= limit || res.aborted) return;
    if (++res.nodes > nodeBudget) {
      res.aborted = true;
      return;
    }
    if (!propagate(cells, heads, done)) return;
    if (!check(cells, heads, done)) return;
    // choose most constrained head
    let best = -1, bestN = 99;
    for (let s = 0; s < 2 * K; s++) {
      if (done[s >> 1]) continue;
      const n = options(cells, heads, s, buf);
      if (n < bestN) {
        bestN = n;
        best = s;
      }
    }
    if (best === -1) {
      // all done and no empty cells (check() guarantees)
      res.count++;
      if (res.count === 1) res.first = cells.slice();
      else if (res.count === 2) res.second = cells.slice();
      return;
    }
    const opts: number[] = [0, 0, 0, 0];
    const n = options(cells, heads, best, opts);
    for (let i = 0; i < n; i++) {
      const c2 = cells.slice(), h2 = heads.slice(), d2 = done.slice();
      apply(c2, h2, d2, best, opts[i]);
      rec(c2, h2, d2);
      if (res.count >= limit || res.aborted) return;
    }
  }

  rec(cells0.slice(), heads0.slice(), done0.slice());
  return res;
}

// ---------- generator ----------

/** Random Hamiltonian path on the grid via backbite moves, from a serpentine start. */
export function randomHamiltonian(size: number, rng: Rng): number[] {
  const nb = neighbours(size);
  let path: number[] = [];
  for (let r = 0; r < size; r++)
    for (let c = 0; c < size; c++) path.push(r * size + (r % 2 ? size - 1 - c : c));
  if (rng() < 0.5) path = transpose(size, path);
  const N = size * size;
  const idx = new Int16Array(N);
  const reindex = () => path.forEach((c, i) => (idx[c] = i));
  reindex();
  const moves = N * 30;
  for (let t = 0; t < moves; t++) {
    if (rng() < 0.5) path.reverse(), reindex();
    const end = path[0];
    const cand = nb[end].filter((m) => idx[m] !== 1);
    if (!cand.length) continue;
    const m = cand[Math.floor(rng() * cand.length)];
    const i = idx[m];
    // reverse path[0..i-1]
    for (let a = 0, b = i - 1; a < b; a++, b--) {
      const tmp = path[a];
      path[a] = path[b];
      path[b] = tmp;
    }
    for (let a = 0; a < i; a++) idx[path[a]] = a;
  }
  return path;
}

function transpose(size: number, p: number[]): number[] {
  return p.map((c) => (c % size) * size + Math.floor(c / size));
}

export interface GenStats {
  attempts: number;
  solverCalls: number;
  solverNodes: number;
  ms: number;
}

/**
 * Fill the grid with ribbons by random walks. Each walk starts at the most cramped empty square
 * and never steps next to its own body, so ribbons never touch themselves. Leftover scraps are
 * merged into neighbouring ribbon ends. Returns null if the result is not tidy enough.
 */
export function walkFill(size: number, rng: Rng, minLen: number, maxLen: number): number[][] | null {
  const N = size * size;
  const nb = neighbours(size);
  const owner = new Int16Array(N).fill(-1);
  const paths: number[][] = [];
  const freeCount = (c: number) => nb[c].reduce((a, m) => a + (owner[m] === -1 ? 1 : 0), 0);
  let left = N;
  while (left > 0) {
    // most cramped empty cell, random tie-break
    let best: number[] = [], bestF = 9;
    for (let i = 0; i < N; i++) {
      if (owner[i] !== -1) continue;
      const f = freeCount(i);
      if (f < bestF) {
        bestF = f;
        best = [i];
      } else if (f === bestF) best.push(i);
    }
    const start = best[Math.floor(rng() * best.length)];
    const k = paths.length;
    const path = [start];
    owner[start] = k;
    left--;
    const target = minLen + Math.floor(rng() * (maxLen - minLen + 1));
    // how strongly the walk prefers cramped squares: low = hugs walls, high = wanders
    const jitter = 1.5 + rng() * 3;
    let growFront = false;
    while (path.length < target) {
      const head = growFront ? path[0] : path[path.length - 1];
      const cand: number[] = [];
      for (const m of nb[head]) {
        if (owner[m] !== -1) continue;
        // must not touch own body other than the head
        let ok = true;
        for (const q of nb[m]) if (q !== head && owner[q] === k) ok = false;
        if (ok) cand.push(m);
      }
      if (!cand.length) {
        if (!growFront && path.length > 0) {
          growFront = true;
          const h2 = path[0];
          // check the other end has room before trying it
          let room = false;
          for (const m of nb[h2]) if (owner[m] === -1) room = true;
          if (room) continue;
        }
        break;
      }
      // Warnsdorff-ish: prefer cramped cells, with randomness; sometimes go straight
      cand.sort((a, b) => freeCount(a) - freeCount(b) + (rng() - 0.5) * jitter);
      const m = cand[0];
      owner[m] = k;
      left--;
      if (growFront) path.unshift(m);
      else path.push(m);
    }
    paths.push(path);
  }
  // merge short ribbons into neighbouring ribbon ends
  const canJoin = (a: number[], b: number[]) => {
    // a's last cell adjacent to b's first cell; result must not self-touch
    if (!adjacent(size, a[a.length - 1], b[0])) return false;
    const setA = new Set(a);
    for (let i = 0; i < b.length; i++)
      for (const q of nb[b[i]]) {
        if (!setA.has(q)) continue;
        if (i === 0 && q === a[a.length - 1]) continue;
        return false;
      }
    return true;
  };
  let changed = true;
  while (changed) {
    changed = false;
    paths.sort((a, b) => a.length - b.length);
    for (let i = 0; i < paths.length && !changed; i++) {
      const p = paths[i];
      if (p.length >= minLen) break;
      const opts: number[][] = [];
      for (let j = 0; j < paths.length; j++) {
        if (j === i) continue;
        const q = paths[j];
        const variants = [
          [q, p], [q, p.slice().reverse()], [p, q], [p.slice().reverse(), q],
        ];
        for (const [a, b] of variants) if (canJoin(a, b) && a.length + b.length <= maxLen + 3) opts.push([j, ...a, -1, ...b]);
      }
      if (!opts.length) continue;
      const o = opts[Math.floor(rng() * opts.length)];
      const j = o[0];
      const merged = o.slice(1).filter((c) => c !== -1);
      const keep = paths.filter((_, x) => x !== i && x !== j);
      keep.push(merged);
      paths.length = 0;
      paths.push(...keep);
      changed = true;
    }
  }
  return paths;
}

export function isGoodPartition(size: number, paths: number[][], minLen: number): boolean {
  if (hasSelfHug(size, paths)) return false;
  let short = 0;
  for (const p of paths) {
    if (p.length < 2) return false;
    if (p.length < minLen) short++;
    if (selfTouches(size, p) > 0) return false;
  }
  return short <= 1;
}

export function generate(difficulty: DifficultyId, seed: number, stats?: GenStats): Puzzle {
  const cfg = DIFFICULTY[difficulty];
  const size = cfg.size;
  const rng = mulberry32(seed);
  const now = () => (typeof performance !== 'undefined' ? performance.now() : Date.now());
  const t0 = now();
  let attempts = 0, nodes = 0, calls = 0;
  for (;;) {
    attempts++;
    const paths = walkFill(size, rng, cfg.minLen, cfg.maxLen);
    if (!paths) continue;
    if (paths.length > PALETTE.length || paths.length < cfg.minPaths || paths.length > cfg.maxPaths) continue;
    if (!isGoodPartition(size, paths, cfg.minLen)) continue;
    const dots = paths.map((p) => [p[0], p[p.length - 1]] as [number, number]);
    calls++;
    const r = solve(size, dots, 2, 20000);
    nodes += r.nodes;
    if (r.aborted || r.count !== 1) continue;
    // order colours by reading order of first dot for a tidy look
    const order = paths.map((_, k) => k).sort((a, b) => Math.min(...dots[a]) - Math.min(...dots[b]));
    const sol = order.map((k) => {
      const p = paths[k];
      return p[0] <= p[p.length - 1] ? p : p.slice().reverse();
    });
    if (stats) {
      stats.attempts = attempts;
      stats.solverCalls = calls;
      stats.solverNodes = nodes;
      stats.ms = now() - t0;
    }
    return { size, dots: sol.map((p) => [p[0], p[p.length - 1]]), solution: sol, seed, difficulty };
  }
}

// ---------- palette ----------

/** Colour-blind-friendly palette (after Okabe & Ito, and Paul Tol), each with a distinct mark. */
export type Mark = 'circle' | 'square' | 'triangle' | 'diamond' | 'plus' | 'bar' | 'ring';
export const PALETTE: { colour: string; ink: string; mark: Mark; name: string }[] = [
  // Muted, faded-dye colours (hue spread after Okabe & Ito / Paul Tol), each with its own mark.
  { colour: '#a8503b', ink: '#62291c', mark: 'circle', name: 'red' },
  { colour: '#3e678c', ink: '#1f3a52', mark: 'square', name: 'blue' },
  { colour: '#c4933f', ink: '#6f501a', mark: 'triangle', name: 'amber' },
  { colour: '#4b8a70', ink: '#244d3c', mark: 'diamond', name: 'green' },
  { colour: '#b07a90', ink: '#5f3d4c', mark: 'plus', name: 'rose' },
  { colour: '#7ea6c0', ink: '#3b5d73', mark: 'bar', name: 'pale blue' },
  { colour: '#55426e', ink: '#2c2140', mark: 'ring', name: 'plum' },
  { colour: '#b5a457', ink: '#615627', mark: 'square', name: 'straw' },
  { colour: '#7b3148', ink: '#431626', mark: 'triangle', name: 'wine' },
  { colour: '#5b9a93', ink: '#2f5753', mark: 'circle', name: 'teal' },
  { colour: '#7f7c3c', ink: '#45431c', mark: 'plus', name: 'olive' },
  { colour: '#93618b', ink: '#51324c', mark: 'diamond', name: 'mauve' },
  { colour: '#6c5a49', ink: '#382d23', mark: 'bar', name: 'umber' },
  { colour: '#3f6343', ink: '#1f3621', mark: 'ring', name: 'moss' },
];

// ---------- player state ----------

export interface PlayState {
  /** paths[k] = cells, starting at one of colour k's dots; [] if not started */
  paths: number[][];
}

export function emptyPlay(p: Puzzle): PlayState {
  return { paths: p.dots.map(() => []) };
}

export function dotAt(p: Puzzle, cell: number): number {
  for (let k = 0; k < p.dots.length; k++) if (p.dots[k][0] === cell || p.dots[k][1] === cell) return k;
  return -1;
}

export function isComplete(p: Puzzle, path: number[], k: number): boolean {
  if (path.length < 2) return false;
  const [a, b] = p.dots[k];
  const s = path[0], e = path[path.length - 1];
  return (s === a && e === b) || (s === b && e === a);
}

export function coverage(p: Puzzle, st: PlayState): number {
  const seen = new Set<number>();
  st.paths.forEach((path) => {
    if (path.length >= 2) path.forEach((c) => seen.add(c));
  });
  return seen.size / (p.size * p.size);
}

export function isSolved(p: Puzzle, st: PlayState): boolean {
  return st.paths.every((path, k) => isComplete(p, path, k)) && coverage(p, st) === 1;
}

/**
 * The drag in progress: the ribbon being drawn plus a snapshot of every ribbon when the drag
 * began, so ribbons that were cut by the drag come back if the player backs off.
 */
export interface Drag {
  colour: number;
  path: number[];
  base: number[][];
}

/** Start a drag at `cell`. Returns null if there is nothing to grab there. */
export function startDrag(p: Puzzle, st: PlayState, cell: number): Drag | null {
  const d = dotAt(p, cell);
  const base = st.paths.map((x) => x.slice());
  if (d >= 0) {
    const cur = base[d];
    // grabbing the far dot of a complete ribbon: keep the ribbon, drag from its end
    if (cur.length && cur[cur.length - 1] === cell && isComplete(p, cur, d)) return { colour: d, path: cur.slice(), base };
    return { colour: d, path: [cell], base };
  }
  for (let k = 0; k < base.length; k++) {
    const i = base[k].indexOf(cell);
    if (i >= 0) return { colour: k, path: base[k].slice(0, i + 1), base };
  }
  return null;
}

/** Extend the drag to `cell`, one step at a time. Returns the updated drag (may be unchanged). */
export function dragTo(p: Puzzle, drag: Drag, cell: number): Drag {
  const path = drag.path;
  const head = path[path.length - 1];
  if (cell === head) return drag;
  // backing up along own ribbon
  const back = path.indexOf(cell);
  if (back >= 0) return { ...drag, path: path.slice(0, back + 1) };
  if (!adjacent(p.size, head, cell)) return drag;
  // finished ribbons do not grow further
  if (isComplete(p, path, drag.colour)) return drag;
  const d = dotAt(p, cell);
  if (d >= 0 && d !== drag.colour) return drag; // another colour's dot blocks
  if (d === drag.colour && cell === path[0]) return drag;
  return { ...drag, path: [...path, cell] };
}

/** The ribbons as they currently look, with the dragged ribbon cutting through the others. */
export function dragView(p: Puzzle, drag: Drag): number[][] {
  const used = new Set(drag.path);
  return drag.base.map((path, k) => {
    if (k === drag.colour) return drag.path;
    const i = path.findIndex((c) => used.has(c));
    return i < 0 ? path : path.slice(0, i);
  });
}

/** Cells along a straight-ish line from a to b, stepping orthogonally (for fast pointer moves). */
export function stepsBetween(size: number, a: number, b: number): number[] {
  const out: number[] = [];
  let r = Math.floor(a / size), c = a % size;
  const rb = Math.floor(b / size), cb = b % size;
  let guard = 0;
  while ((r !== rb || c !== cb) && guard++ < 4 * size) {
    const dr = rb - r, dc = cb - c;
    if (Math.abs(dr) >= Math.abs(dc)) r += Math.sign(dr);
    else c += Math.sign(dc);
    out.push(r * size + c);
  }
  return out;
}

// ---------- hints ----------

export interface Hint {
  colour: number;
  text: string;
}

/** Describe why a ribbon has to go the way it does, in plain English. */
export function explainRibbon(p: Puzzle, k: number): string {
  const path = p.solution[k];
  const size = p.size;
  const name = ribbonName(k);
  const onEdge = (c: number) => {
    const r = Math.floor(c / size), cc = c % size;
    return r === 0 || cc === 0 || r === size - 1 || cc === size - 1;
  };
  const isCorner = (c: number) => {
    const r = Math.floor(c / size), cc = c % size;
    return (r === 0 || r === size - 1) && (cc === 0 || cc === size - 1);
  };
  const edgeShare = path.filter(onEdge).length / path.length;
  const corner = path.find((c) => isCorner(c) && dotAt(p, c) < 0);
  // straight line between two dots
  const rows = new Set(path.map((c) => Math.floor(c / size))), cols = new Set(path.map((c) => c % size));
  if (rows.size === 1 || cols.size === 1)
    return `Here is the ${name}. Its dots are in line, and any detour blocks another ribbon. Straight on, then. Grimly.`;
  if (corner !== undefined)
    return `Here is the ${name}. A corner square has two neighbours, so a ribbon must turn there. Only this one reaches it. Cornered. Relatable.`;
  if (edgeShare >= 0.6)
    return `Here is the ${name}. It hugs the wall, or the edge squares would be stranded. Clinging to walls. Like me at parties.`;
  return `Here is the ${name}. It goes the long way round to fill squares nobody else can reach. Story of my life.`;
}

const MARK_WORD: Record<Mark, string> = {
  circle: 'dot', square: 'square', triangle: 'triangle', diamond: 'diamond', plus: 'cross', bar: 'bar', ring: 'ring',
};
/** e.g. "blue ribbon with the square mark" — names the mark too, for colour-blind players. */
export function ribbonName(k: number): string {
  const e = PALETTE[k % PALETTE.length];
  return `${e.name} ribbon (${MARK_WORD[e.mark]} mark)`;
}

export function hint(p: Puzzle, st: PlayState): Hint | null {
  // prefer a colour the player has not got right yet; corners and edges first, then the shortest
  const wrong: number[] = [];
  p.solution.forEach((sol, k) => {
    const cur = st.paths[k];
    const same = cur.length === sol.length && (cur.every((c, i) => c === sol[i]) || cur.every((c, i) => c === sol[sol.length - 1 - i]));
    if (!same) wrong.push(k);
  });
  if (!wrong.length) return null;
  const size = p.size;
  const score = (k: number) => {
    const path = p.solution[k];
    const edge = path.filter((c) => {
      const r = Math.floor(c / size), cc = c % size;
      return r === 0 || cc === 0 || r === size - 1 || cc === size - 1;
    }).length;
    return edge / path.length - path.length * 0.02;
  };
  wrong.sort((a, b) => score(b) - score(a));
  const k = wrong[0];
  return { colour: k, text: explainRibbon(p, k) };
}

/** Apply a hint: place the correct ribbon, removing anything in its way. */
export function applyRibbon(p: Puzzle, st: PlayState, k: number): PlayState {
  const sol = p.solution[k];
  const used = new Set(sol);
  const paths = st.paths.map((path, j) => {
    if (j === k) return sol.slice();
    const i = path.findIndex((c) => used.has(c));
    return i < 0 ? path : path.slice(0, i);
  });
  return { paths };
}

// ---------- tutorial puzzle ----------

/** A fixed tiny puzzle for the tutorial (verified unique in tests). */
export const TUTORIAL_PUZZLE: Puzzle = (() => {
  const size = 5;
  // A A A A B
  // C C C A B
  // C D C A B
  // C D D D B   <- D runs (2,1),(3,1),(3,2),(3,3)
  // C C C C B ... (see tests)
  const sol = [
    [0, 1, 2, 3, 8, 13, 18],
    [4, 9, 14, 19, 24],
    [5, 6, 7, 12, 17],
    [11, 16, 21, 22, 23],
  ];
  // remaining cells: 10, 15, 20 -> extend colour 2? keep as its own ribbon
  sol.push([10, 15, 20]);
  return { size, dots: sol.map((s) => [s[0], s[s.length - 1]] as [number, number]), solution: sol, seed: 0, difficulty: 'tutorial' };
})();
