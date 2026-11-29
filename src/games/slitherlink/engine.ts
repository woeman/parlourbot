/**
 * Slitherlink engine: pure logic, no DOM.
 *  - the grid: w x h cells, (w+1) x (h+1) dots, edges between neighbouring dots
 *  - generator: grows a random blob of cells (connected, no holes, no pinch points) whose outline is one loop,
 *    writes every clue, then removes clues while the logical solver can still finish it
 *  - logical solver (sound deductions only, so finishing proves the answer is unique) for grading and hints
 *  - brute-force solver that counts loops, to double-check uniqueness in tests
 *
 * Edge states: 0 unknown, 1 line, -1 cross (no line).
 */
import { mulberry32, shuffle, type Rng } from '@/core/rng';

export type DifficultyId = 'easy' | 'medium' | 'hard' | 'expert';
export const DIFFICULTIES: DifficultyId[] = ['easy', 'medium', 'hard', 'expert'];
export const SIZE_OF: Record<DifficultyId, [number, number]> = { easy: [5, 5], medium: [7, 7], hard: [8, 8], expert: [10, 10] };
/** deduction depth: 1 counting at a number or a dot, 2 corners and early loops, 3 pairs of numbers, 4 trial */
export const LEVEL_OF: Record<DifficultyId, number> = { easy: 2, medium: 2, hard: 3, expert: 4 };

export interface Puzzle {
  seed: number;
  difficulty: DifficultyId;
  w: number;
  h: number;
  /** clue per cell, -1 = blank */
  clues: number[];
  /** 1 = line, -1 = no line, per edge */
  solution: number[];
  level: number;
}

// ---------- geometry ----------
export interface Geo {
  w: number;
  h: number;
  nE: number;
  nV: number;
  /** cell -> its 4 edges: top, bottom, left, right */
  cellEdges: number[][];
  /** vertex -> its edges */
  vertEdges: number[][];
  /** edge -> its two vertices */
  edgeVerts: [number, number][];
  /** edge -> neighbouring cells (1 or 2) */
  edgeCells: number[][];
  /** edge is horizontal */
  horiz: boolean[];
}
const GEO = new Map<string, Geo>();
export function geo(w: number, h: number): Geo {
  const key = `${w}x${h}`;
  const hit = GEO.get(key);
  if (hit) return hit;
  const nH = (h + 1) * w, nV2 = h * (w + 1);
  const nE = nH + nV2;
  const H = (r: number, c: number) => r * w + c;
  const V = (r: number, c: number) => nH + r * (w + 1) + c;
  const vid = (r: number, c: number) => r * (w + 1) + c;
  const cellEdges: number[][] = [];
  for (let r = 0; r < h; r++) for (let c = 0; c < w; c++) cellEdges.push([H(r, c), H(r + 1, c), V(r, c), V(r, c + 1)]);
  const nV = (w + 1) * (h + 1);
  const vertEdges: number[][] = Array.from({ length: nV }, () => []);
  const edgeVerts: [number, number][] = new Array(nE);
  const edgeCells: number[][] = Array.from({ length: nE }, () => []);
  const horiz: boolean[] = new Array(nE).fill(false);
  for (let r = 0; r <= h; r++) for (let c = 0; c < w; c++) {
    const e = H(r, c);
    horiz[e] = true;
    edgeVerts[e] = [vid(r, c), vid(r, c + 1)];
  }
  for (let r = 0; r < h; r++) for (let c = 0; c <= w; c++) edgeVerts[V(r, c)] = [vid(r, c), vid(r + 1, c)];
  for (let e = 0; e < nE; e++) for (const v of edgeVerts[e]) vertEdges[v].push(e);
  cellEdges.forEach((es, cell) => es.forEach((e) => edgeCells[e].push(cell)));
  const g = { w, h, nE, nV, cellEdges, vertEdges, edgeVerts, edgeCells, horiz };
  GEO.set(key, g);
  return g;
}

const cellName = (g: Geo, cell: number) => `row ${((cell / g.w) | 0) + 1}, column ${(cell % g.w) + 1}`;
const NUM = ['0', '1', '2', '3'];

// ---------- region → loop ----------
/** outline of a set of cells, as edge states */
export function outline(g: Geo, inside: ArrayLike<number>): number[] {
  const out = new Array(g.nE).fill(-1);
  for (let e = 0; e < g.nE; e++) {
    const cs = g.edgeCells[e];
    const a = cs[0] != null ? inside[cs[0]] : 0;
    const b = cs.length > 1 ? inside[cs[1]] : 0;
    if (cs.length === 1 ? a === 1 : a !== b) out[e] = 1;
  }
  return out;
}

function growRegion(g: Geo, rng: Rng, frac: number): Uint8Array {
  const { w, h } = g;
  const N = w * h;
  const inside = new Uint8Array(N);
  const at = (r: number, c: number) => (r < 0 || c < 0 || r >= h || c >= w ? 0 : inside[r * w + c]);
  const start = Math.floor(rng() * N);
  inside[start] = 1;
  let size = 1;
  const target = Math.round(N * frac);
  const pinch = (cell: number) => {
    // any dot around the cell with an in/out diagonal pattern?
    const r0 = (cell / w) | 0, c0 = cell % w;
    for (const [vr, vc] of [[r0, c0], [r0, c0 + 1], [r0 + 1, c0], [r0 + 1, c0 + 1]]) {
      const a = at(vr - 1, vc - 1), b = at(vr - 1, vc), c = at(vr, vc - 1), d = at(vr, vc);
      if (a === d && b === c && a !== b) return true;
    }
    return false;
  };
  const holes = () => {
    // every outside cell must reach the border through outside cells
    const seen = new Uint8Array(N);
    const st: number[] = [];
    for (let r = 0; r < h; r++) for (let c = 0; c < w; c++) {
      if ((r === 0 || c === 0 || r === h - 1 || c === w - 1) && !inside[r * w + c]) { seen[r * w + c] = 1; st.push(r * w + c); }
    }
    while (st.length) {
      const x = st.pop()!;
      const r = (x / w) | 0, c = x % w;
      for (const [dr, dc] of [[0, 1], [1, 0], [0, -1], [-1, 0]]) {
        const y = r + dr, z = c + dc;
        if (y < 0 || z < 0 || y >= h || z >= w) continue;
        const n = y * w + z;
        if (!inside[n] && !seen[n]) { seen[n] = 1; st.push(n); }
      }
    }
    for (let i = 0; i < N; i++) if (!inside[i] && !seen[i]) return true;
    return false;
  };
  let fails = 0;
  while (size < target && fails < 400) {
    const front: number[] = [];
    for (let i = 0; i < N; i++) {
      if (inside[i]) continue;
      const r = (i / w) | 0, c = i % w;
      const n = at(r - 1, c) + at(r + 1, c) + at(r, c - 1) + at(r, c + 1);
      // a cell with one inside neighbour makes wiggly shapes; weight those up
      if (n === 1) front.push(i, i, i);
      else if (n === 2) front.push(i);
    }
    if (!front.length) break;
    const cell = front[Math.floor(rng() * front.length)];
    inside[cell] = 1;
    if (pinch(cell) || holes()) { inside[cell] = 0; fails++; continue; }
    size++;
  }
  return inside;
}

// ---------- solver state ----------
export class SState {
  e: Int8Array;
  constructor(public g: Geo, public clues: ArrayLike<number>, e?: ArrayLike<number>) {
    this.e = new Int8Array(g.nE);
    if (e) this.e.set(e);
  }
  clone() { return new SState(this.g, this.clues, this.e); }
  unknown() { for (let i = 0; i < this.e.length; i++) if (!this.e[i]) return true; return false; }
}

export type TechId =
  | 'zero' | 'number-full' | 'number-needs' | 'three-by-zero'
  | 'dead-end' | 'no-branch' | 'continue'
  | 'early-loop' | 'corner' | 'pair' | 'trial';
export const TECH_NAME: Record<TechId, string> = {
  zero: 'Nothing round a 0',
  'number-full': 'Number satisfied',
  'number-needs': 'Number needs every edge left',
  'three-by-zero': '3 next to 0',
  'dead-end': 'No dead ends',
  'no-branch': 'No branches',
  continue: 'The line must go on',
  'early-loop': "Loop can't close early",
  corner: 'Corner rule',
  pair: 'Neighbouring numbers',
  trial: 'Try it and see',
};

export interface Step {
  tech: TechId;
  level: number;
  /** pattern name for the hint, e.g. "Corner 3" */
  name: string;
  set: { edge: number; v: 1 | -1 }[];
  cells: number[];
  text: string;
}

/** counting contradictions only (cheap) */
function broken(s: SState): boolean {
  const { g, e, clues } = s;
  for (let c = 0; c < clues.length; c++) {
    const k = clues[c];
    if (k < 0) continue;
    let on = 0, unk = 0;
    for (const x of g.cellEdges[c]) { if (e[x] === 1) on++; else if (!e[x]) unk++; }
    if (on > k || on + unk < k) return true;
  }
  for (let v = 0; v < g.nV; v++) {
    let on = 0, unk = 0;
    for (const x of g.vertEdges[v]) { if (e[x] === 1) on++; else if (!e[x]) unk++; }
    if (on > 2 || (on === 1 && unk === 0)) return true;
  }
  return false;
}

/** ends of every partial path: vertex -> vertex at the other end (only for degree-1 dots) */
function pathEnds(s: SState): { end: Int32Array; len: Int32Array; closed: number } {
  const { g, e } = s;
  const end = new Int32Array(g.nV).fill(-1);
  const len = new Int32Array(g.nV);
  const deg = new Uint8Array(g.nV);
  for (let x = 0; x < g.nE; x++) if (e[x] === 1) { deg[g.edgeVerts[x][0]]++; deg[g.edgeVerts[x][1]]++; }
  const seenE = new Uint8Array(g.nE);
  for (let v = 0; v < g.nV; v++) {
    if (deg[v] !== 1 || end[v] >= 0) continue;
    let cur = v, prev = -1, n = 0;
    for (;;) {
      let next = -1;
      for (const x of g.vertEdges[cur]) if (e[x] === 1 && x !== prev && !seenE[x]) { next = x; break; }
      if (next < 0) break;
      seenE[next] = 1;
      n++;
      prev = next;
      const [a, b] = g.edgeVerts[next];
      cur = a === cur ? b : a;
    }
    end[v] = cur; end[cur] = v; len[v] = n; len[cur] = n;
  }
  // any loop already closed? (edges on but not walked)
  let closed = 0;
  for (let x = 0; x < g.nE; x++) if (e[x] === 1 && !seenE[x]) { closed = 1; break; }
  return { end, len, closed };
}

/** is there a closed loop that is not the whole answer? */
function badLoop(s: SState): boolean {
  const { g, e, clues } = s;
  const pe = pathEnds(s);
  if (!pe.closed) return false;
  // a closed loop is fine only if it is the only line and every number is satisfied
  let open = 0;
  for (let v = 0; v < g.nV; v++) if (pe.end[v] >= 0) open++;
  if (open) return true;
  // count loops: walk from one on-edge
  const total = e.reduce((n, x) => n + (x === 1 ? 1 : 0), 0);
  let start = -1;
  for (let x = 0; x < g.nE; x++) if (e[x] === 1) { start = x; break; }
  let cur = g.edgeVerts[start][1], prev = start, n = 1;
  while (cur !== g.edgeVerts[start][0]) {
    let next = -1;
    for (const x of g.vertEdges[cur]) if (e[x] === 1 && x !== prev) { next = x; break; }
    if (next < 0) return true;
    n++;
    prev = next;
    const [a, b] = g.edgeVerts[next];
    cur = a === cur ? b : a;
  }
  if (n !== total) return true;
  for (let c = 0; c < clues.length; c++) {
    if (clues[c] < 0) continue;
    let on = 0;
    for (const x of g.cellEdges[c]) if (e[x] === 1) on++;
    if (on !== clues[c]) return true;
  }
  return false;
}

export function contradiction(s: SState): boolean {
  return broken(s) || badLoop(s);
}

// ---------- level 1: counting ----------
function numberStep(s: SState, c: number): Step | null {
  const { g, e, clues } = s;
  const k = clues[c];
  if (k < 0) return null;
  let on = 0;
  const unk: number[] = [];
  for (const x of g.cellEdges[c]) { if (e[x] === 1) on++; else if (!e[x]) unk.push(x); }
  if (!unk.length) return null;
  if (on === k) {
    return {
      tech: k === 0 ? 'zero' : 'number-full', level: 1, name: k === 0 ? 'A 0' : `A finished ${k}`,
      set: unk.map((edge) => ({ edge, v: -1 as const })), cells: [c],
      text: k === 0
        ? `The 0 at ${cellName(g, c)} has no lines around it at all. Cross off all its edges.`
        : `The ${k} at ${cellName(g, c)} already has its ${k} line${k > 1 ? 's' : ''}. Cross off its other edges.`,
    };
  }
  if (on + unk.length === k) {
    // is this the classic 3 beside a 0?
    const zeroNb = k === 3 && g.cellEdges[c].some((x) => e[x] === -1 && g.edgeCells[x].some((d) => d !== c && clues[d] === 0));
    return {
      tech: zeroNb ? 'three-by-zero' : 'number-needs', level: 1, name: zeroNb ? '3 next to 0' : `A ${k} with no spare edges`,
      set: unk.map((edge) => ({ edge, v: 1 as const })), cells: [c],
      text: zeroNb
        ? `3 next to 0: the edge they share can't be used, so the 3 at ${cellName(g, c)} needs its other three edges.`
        : `The ${k} at ${cellName(g, c)} needs ${k} line${k > 1 ? 's' : ''}, and only ${k} of its edges are still possible. Draw them all.`,
    };
  }
  return null;
}

function dotStep(s: SState, v: number): Step | null {
  const { g, e } = s;
  let on = 0;
  const unk: number[] = [];
  for (const x of g.vertEdges[v]) { if (e[x] === 1) on++; else if (!e[x]) unk.push(x); }
  if (!unk.length) return null;
  const cells = [...new Set(unk.flatMap((x) => g.edgeCells[x]))];
  if (on === 2) return { tech: 'no-branch', level: 1, name: 'No branches', set: unk.map((edge) => ({ edge, v: -1 as const })), cells, text: 'No branches: this dot already has two lines through it, so its other edges get crosses.' };
  if (on === 1 && unk.length === 1) return { tech: 'continue', level: 1, name: 'The line goes on', set: [{ edge: unk[0], v: 1 }], cells, text: 'The line must go on: it reaches this dot and there is only one way out of it.' };
  if (on === 0 && unk.length === 1) return { tech: 'dead-end', level: 1, name: 'No dead ends', set: [{ edge: unk[0], v: -1 }], cells, text: 'No dead ends: this dot has only one edge left open, and a line can\'t enter a dot without leaving it. Cross it off.' };
  return null;
}

// ---------- level 2: early loops, corner windows ----------
function earlyLoopStep(s: SState): Step | null {
  const { g, e } = s;
  const pe = pathEnds(s);
  if (pe.closed) return null;
  const total = e.reduce((n, x) => n + (x === 1 ? 1 : 0), 0);
  for (let x = 0; x < g.nE; x++) {
    if (e[x]) continue;
    const [a, b] = g.edgeVerts[x];
    if (pe.end[a] !== b) continue;
    // closing here: fine only if it would finish the whole puzzle
    const t = s.clone();
    t.e[x] = 1;
    for (let y = 0; y < g.nE; y++) if (!t.e[y]) t.e[y] = -1;
    if (pe.len[a] + 1 === total + 1 && !contradiction(t)) continue;
    return {
      tech: 'early-loop', level: 2, name: "Loop can't close early", set: [{ edge: x, v: -1 }], cells: [...g.edgeCells[x]],
      text: "Loop can't close early: drawing this edge would join the two ends of one line into a small loop, leaving the rest of the puzzle out. Cross it off.",
    };
  }
  return null;
}

/**
 * Exhaustive check of a small window: every assignment of its unknown edges that keeps the window's numbers and
 * dots legal. Returns edges that are the same in every assignment, or null if no assignment works.
 */
function windowForced(s: SState, edges: number[], cells: number[], verts: number[]): { edge: number; v: 1 | -1 }[] | null {
  const { g, e, clues } = s;
  const unk = edges.filter((x) => !e[x]);
  const n = unk.length;
  if (!n) return [];
  const idx = new Map<number, number>();
  unk.forEach((x, i) => idx.set(x, i));
  // constraints: cells (exact count) and dots (0 or 2), with running counts
  const kind: number[] = [], K: number[] = [], on: number[] = [], open: number[] = [];
  const touch: number[][] = unk.map(() => []);
  const addCon = (es: number[], isCell: boolean, k: number) => {
    const ci = kind.length;
    let o = 0, u = 0;
    for (const x of es) {
      if (e[x] === 1) o++;
      else if (!e[x]) { const j = idx.get(x); if (j == null) return; u++; touch[j].push(ci); }
    }
    kind.push(isCell ? 1 : 0); K.push(k); on.push(o); open.push(u);
  };
  for (const c of cells) if (clues[c] >= 0) addCon(g.cellEdges[c], true, clues[c]);
  for (const v of verts) addCon(g.vertEdges[v], false, 0);
  const okCon = (ci: number) => {
    const o = on[ci], u = open[ci];
    if (kind[ci]) return o <= K[ci] && o + u >= K[ci];
    return o <= 2 && (u > 0 || o === 0 || o === 2);
  };
  const val = new Int8Array(n);
  const can = new Uint8Array(n); // bit0 = can be off, bit1 = can be on
  let any = false, nodes = 0, budget = false;
  const rec = (i: number) => {
    if (++nodes > 40000) { budget = true; return; }
    if (i === n) {
      any = true;
      for (let j = 0; j < n; j++) can[j] |= val[j] === 1 ? 2 : 1;
      return;
    }
    // skip branches that can't teach us anything new
    for (const v of [1, -1]) {
      val[i] = v;
      const t = touch[i];
      let good = true;
      for (const ci of t) { open[ci]--; if (v === 1) on[ci]++; if (!okCon(ci)) good = false; }
      if (good) rec(i + 1);
      for (const ci of t) { open[ci]++; if (v === 1) on[ci]--; }
      if (budget) return;
    }
  };
  rec(0);
  if (budget) return [];
  if (!any) return null;
  const out: { edge: number; v: 1 | -1 }[] = [];
  unk.forEach((x, j) => { if (can[j] === 1) out.push({ edge: x, v: -1 }); else if (can[j] === 2) out.push({ edge: x, v: 1 }); });
  return out;
}

function cellWindow(g: Geo, c: number) {
  const r = (c / g.w) | 0, k = c % g.w;
  const verts = [r * (g.w + 1) + k, r * (g.w + 1) + k + 1, (r + 1) * (g.w + 1) + k, (r + 1) * (g.w + 1) + k + 1];
  const edges = [...new Set(verts.flatMap((v) => g.vertEdges[v]))];
  return { verts, edges };
}

function cornerName(s: SState, c: number): string {
  const { g, e, clues } = s;
  const k = clues[c];
  const r = (c / g.w) | 0, col = c % g.w;
  if ((r === 0 || r === g.h - 1) && (col === 0 || col === g.w - 1)) return `Corner ${k}`;
  const { edges } = cellWindow(g, c);
  const outer = edges.filter((x) => !g.cellEdges[c].includes(x));
  if (outer.some((x) => e[x] === 1)) return `A line running into a ${k}`;
  if (k === 1) return 'A 1 in a blocked corner';
  if (k === 3) return 'A 3 against a blocked corner';
  return `Corners of a ${k}`;
}

function windowStep(s: SState, c: number): Step | null {
  const { g, clues } = s;
  if (clues[c] < 0) return null;
  const { verts, edges } = cellWindow(g, c);
  const f = windowForced(s, edges, [c], verts);
  if (!f || !f.length) return null;
  const name = cornerName(s, c);
  const k = clues[c];
  const lines = f.filter((x) => x.v === 1).length, crosses = f.length - lines;
  const what = [lines ? `${lines} line${lines > 1 ? 's' : ''}` : '', crosses ? `${crosses} cross${crosses > 1 ? 'es' : ''}` : ''].filter(Boolean).join(' and ');
  const why = name.startsWith('Corner')
    ? `A line that reaches a corner of the grid must turn back along it, so the ${k} in the corner fixes its corner edges.`
    : name.startsWith('A line running')
      ? `A line arriving at a corner of this ${k} must carry on along one of its edges, and the ${k} can only afford that one way.`
      : `Each dot needs 0 or 2 lines, and the ${k} needs exactly ${k}: only one arrangement of these corners works.`;
  return { tech: 'corner', level: 2, name, set: f, cells: [c], text: `${name}. ${why} That gives ${what} round ${cellName(g, c)}.` };
}

// ---------- level 3: two numbers together ----------
function pairStep(s: SState, a: number, b: number): Step | null {
  const { g, clues } = s;
  if (clues[a] < 0 || clues[b] < 0) return null;
  const wa = cellWindow(g, a), wb = cellWindow(g, b);
  const verts = [...new Set([...wa.verts, ...wb.verts])];
  const edges = [...new Set([...wa.edges, ...wb.edges])];
  const f = windowForced(s, edges, [a, b], verts);
  if (!f || !f.length) return null;
  const ka = clues[a], kb = clues[b];
  const diag = (a / g.w | 0) !== (b / g.w | 0) && a % g.w !== b % g.w;
  const name = ka === 3 && kb === 3 ? (diag ? 'Diagonal 3s' : 'Two 3s side by side') : `A ${ka} and a ${kb} together`;
  const text = ka === 3 && kb === 3 && !diag
    ? 'Two 3s side by side: the edge between them and their two outer edges must all be drawn (any other way leaves one of them short or branches).'
    : `${name}. Looked at together, the ${ka} at ${cellName(g, a)} and the ${kb} at ${cellName(g, b)} only work one way here.`;
  return { tech: 'pair', level: 3, name, set: f, cells: [a, b], text };
}

function pairs(g: Geo): [number, number][] {
  const out: [number, number][] = [];
  for (let r = 0; r < g.h; r++) for (let c = 0; c < g.w; c++) {
    const i = r * g.w + c;
    if (c + 1 < g.w) out.push([i, i + 1]);
    if (r + 1 < g.h) out.push([i, i + g.w]);
    if (r + 1 < g.h && c + 1 < g.w) out.push([i, i + g.w + 1]);
    if (r + 1 < g.h && c > 0) out.push([i, i + g.w - 1]);
  }
  return out;
}

// ---------- settling (bulk) ----------
function apply(s: SState, set: { edge: number; v: 1 | -1 }[]): boolean {
  for (const { edge, v } of set) {
    if (s.e[edge] && s.e[edge] !== v) return false;
    s.e[edge] = v;
  }
  return true;
}

/** level 1 deductions until nothing changes. false = contradiction */
function settle1(s: SState): boolean {
  const { g } = s;
  let changed = true;
  while (changed) {
    changed = false;
    for (let c = 0; c < g.w * g.h; c++) {
      const st = numberStep(s, c);
      if (st) { if (!apply(s, st.set)) return false; changed = true; }
    }
    for (let v = 0; v < g.nV; v++) {
      const st = dotStep(s, v);
      if (st) { if (!apply(s, st.set)) return false; changed = true; }
    }
    if (broken(s)) return false;
  }
  return true;
}

/** what a person can follow in their head: counting, dots and early loops (false = contradiction) */
function settleTrial(s: SState): boolean {
  for (let i = 0; i < 400; i++) {
    if (!settle1(s) || badLoop(s)) return false;
    const st = earlyLoopStep(s);
    if (!st) return true;
    apply(s, st.set);
  }
  return true;
}

function trialStep(s: SState): Step | null {
  const { g } = s;
  // try edges next to lines and numbers first: that's where people look
  const order: number[] = [];
  for (let x = 0; x < g.nE; x++) if (!s.e[x]) order.push(x);
  for (const x of order) {
    for (const v of [1, -1] as const) {
      const t = s.clone();
      t.e[x] = v;
      if (settleTrial(t)) continue;
      const opp = (v === 1 ? -1 : 1) as 1 | -1;
      return {
        tech: 'trial', level: 4, name: 'Try it and see', set: [{ edge: x, v: opp }], cells: [...g.edgeCells[x]],
        text: v === 1
          ? 'Try it and see: suppose this edge were drawn. Follow the line along and it soon breaks a rule (a number goes wrong, a branch, or a loop closes early). So it must be crossed off.'
          : 'Try it and see: suppose this edge were crossed off. Follow it through and something breaks (a number goes short, or the line hits a dead end). So it must be drawn.',
      };
    }
  }
  return null;
}

/**
 * Solve by logic up to maxLevel, in bulk. Every deduction is sound, so reaching the end proves uniqueness.
 * Mutates s. Returns the hardest level used (99 on contradiction).
 */
export function solveLogic(s: SState, maxLevel: number): { solved: boolean; level: number } {
  const { g } = s;
  let level = 1;
  const P = maxLevel >= 3 ? pairs(g) : [];
  // windows only need re-checking when one of their edges changed
  const W = Array.from({ length: g.w * g.h }, (_, c) => cellWindow(g, c));
  const seenW = new Array<string>(g.w * g.h).fill('');
  const seenP = new Array<string>(P.length).fill('');
  const sig = (edges: number[]) => { let t = ''; for (const x of edges) t += s.e[x] + 1; return t; };
  for (;;) {
    if (!settle1(s) || badLoop(s)) return { solved: false, level: 99 };
    if (!s.unknown()) return { solved: !contradiction(s), level };
    if (maxLevel < 2) return { solved: false, level };
    const el = earlyLoopStep(s);
    if (el) { apply(s, el.set); level = Math.max(level, 2); continue; }
    let any = false;
    for (let c = 0; c < g.w * g.h; c++) {
      if (s.clues[c] < 0) continue;
      const { verts, edges } = W[c];
      const sg = sig(edges);
      if (sg === seenW[c]) continue;
      seenW[c] = sg;
      const f = windowForced(s, edges, [c], verts);
      if (f === null) return { solved: false, level: 99 };
      if (f.length) { if (!apply(s, f)) return { solved: false, level: 99 }; any = true; }
    }
    if (any) { level = Math.max(level, 2); continue; }
    if (maxLevel < 3) return { solved: false, level };
    for (let pi = 0; pi < P.length; pi++) {
      const [a, b] = P[pi];
      if (s.clues[a] < 0 || s.clues[b] < 0) continue;
      const sg = sig(W[a].edges) + sig(W[b].edges);
      if (sg === seenP[pi]) continue;
      seenP[pi] = sg;
      const st = pairStep(s, a, b);
      if (st) { if (!apply(s, st.set)) return { solved: false, level: 99 }; any = true; }
    }
    if (any) { level = Math.max(level, 3); continue; }
    if (maxLevel < 4) return { solved: false, level };
    const tr = trialStep(s);
    if (!tr) return { solved: false, level };
    apply(s, tr.set);
    level = 4;
  }
}

/** The simplest next deduction (one step), for hints. */
export function nextStep(s: SState, maxLevel = 4): Step | null {
  const { g } = s;
  const N = g.w * g.h;
  // zeros first, then other numbers, then dots
  for (let c = 0; c < N; c++) if (s.clues[c] === 0) { const st = numberStep(s, c); if (st) return st; }
  for (let c = 0; c < N; c++) { const st = numberStep(s, c); if (st) return st; }
  for (let v = 0; v < g.nV; v++) { const st = dotStep(s, v); if (st) return st; }
  if (maxLevel < 2) return null;
  const el = earlyLoopStep(s);
  if (el) return el;
  for (let c = 0; c < N; c++) { const st = windowStep(s, c); if (st) return st; }
  if (maxLevel < 3) return null;
  for (const [a, b] of pairs(g)) { const st = pairStep(s, a, b); if (st) return st; }
  if (maxLevel < 4) return null;
  return trialStep(s);
}

// ---------- brute force (for tests) ----------
/** Count loops matching the clues, up to `limit`. Plain backtracking with counting checks. */
export function solveCount(w: number, h: number, clues: ArrayLike<number>, limit = 2, nodeLimit = 5e6): { count: number; aborted: boolean; solutions: number[][] } {
  const g = geo(w, h);
  const sols: number[][] = [];
  let nodes = 0, aborted = false;
  const rec = (s: SState): boolean => {
    if (++nodes > nodeLimit) { aborted = true; return true; }
    if (!settle1(s) || badLoop(s)) return false;
    let x = -1;
    // branch on an unknown edge touching a line end, else any
    const deg = new Uint8Array(g.nV);
    for (let y = 0; y < g.nE; y++) if (s.e[y] === 1) { deg[g.edgeVerts[y][0]]++; deg[g.edgeVerts[y][1]]++; }
    for (let y = 0; y < g.nE && x < 0; y++) if (!s.e[y] && (deg[g.edgeVerts[y][0]] === 1 || deg[g.edgeVerts[y][1]] === 1)) x = y;
    for (let y = 0; y < g.nE && x < 0; y++) if (!s.e[y]) x = y;
    if (x < 0) {
      if (contradiction(s)) return false;
      if (!s.e.some((v) => v === 1)) return false;
      sols.push(Array.from(s.e));
      return sols.length >= limit;
    }
    for (const v of [1, -1] as const) {
      const t = s.clone();
      t.e[x] = v;
      if (rec(t)) return true;
    }
    return false;
  };
  rec(new SState(g, clues));
  return { count: sols.length, aborted, solutions: sols };
}

// ---------- generator ----------
function tryOnce(rng: Rng, diff: DifficultyId): Omit<Puzzle, 'seed' | 'difficulty'> | null {
  const [w, h] = SIZE_OF[diff];
  const g = geo(w, h);
  const inside = growRegion(g, rng, 0.42 + rng() * 0.16);
  const solution = outline(g, inside);
  const clues = g.cellEdges.map((es) => es.filter((x) => solution[x] === 1).length);
  const target = LEVEL_OF[diff];
  // keep more numbers on the easy grids
  const keepFrac = diff === 'easy' ? 0.5 : diff === 'medium' ? 0.42 : 0.3;
  const minClues = Math.round(w * h * keepFrac);
  let count = w * h;
  const order = shuffle(Array.from({ length: w * h }, (_, i) => i), rng);
  // remove numbers while the puzzle stays solvable with tools up to level 3 (cheap to check)
  for (const c of order) {
    if (count <= minClues) break;
    const k = clues[c];
    clues[c] = -1;
    if (!solveLogic(new SState(g, clues), Math.min(target, 3)).solved) { clues[c] = k; continue; }
    count--;
  }
  if (target === 4) {
    // then a few more, allowing trials: these are what make an Expert grid
    let tried = 0, removed = 0;
    for (const c of order) {
      if (clues[c] < 0) continue;
      if (++tried > 14 || removed >= 4) break;
      const k = clues[c];
      clues[c] = -1;
      if (!solveLogic(new SState(g, clues), 4).solved) { clues[c] = k; continue; }
      removed++;
    }
    if (!removed) return null;
  }
  const s = new SState(g, clues);
  const r = solveLogic(s, target);
  if (!r.solved) return null;
  if (target > 2 && solveLogic(new SState(g, clues), target - 1).solved) return null;
  return { w, h, clues, solution, level: Math.max(r.level, 1) };
}

/** Generate a puzzle. Deterministic in (difficulty, seed). */
export function generate(diff: DifficultyId, seed: number): Puzzle {
  const rng = mulberry32(seed ^ ((DIFFICULTIES.indexOf(diff) + 3) * 0x3c6ef372));
  for (let attempt = 0; attempt < 200; attempt++) {
    const p = tryOnce(rng, diff);
    if (p) return { ...p, seed, difficulty: diff };
  }
  throw new Error('Could not generate a puzzle');
}

// ---------- play helpers ----------
export function isSolved(w: number, h: number, clues: ArrayLike<number>, edges: ArrayLike<number>): boolean {
  const g = geo(w, h);
  const s = new SState(g, clues, Array.from(edges, (x) => (x === 1 ? 1 : -1)));
  if (!s.e.some((x) => x === 1)) return false;
  return !contradiction(s);
}

export interface HintResult {
  kind: 'mistake' | 'step' | 'reveal' | 'done';
  edges: { edge: number; v: 1 | -1 }[];
  cells: number[];
  step?: Step;
  text: string;
}

export function hintFor(w: number, h: number, clues: ArrayLike<number>, edges: ArrayLike<number>, solution: ArrayLike<number>): HintResult {
  const g = geo(w, h);
  const wrong: number[] = [];
  for (let x = 0; x < g.nE; x++) if (edges[x] && edges[x] !== solution[x]) wrong.push(x);
  if (wrong.length) {
    const lines = wrong.filter((x) => edges[x] === 1).length;
    return {
      kind: 'mistake', edges: wrong.map((edge) => ({ edge, v: solution[edge] as 1 | -1 })), cells: [],
      text: wrong.length === 1
        ? (lines ? 'I am afraid that marked line is not part of the loop. Tap it to change it.' : 'I am afraid that marked cross sits where the loop must go. Tap it to change it.')
        : `${wrong.length} of your marks disagree with the answer. I have marked them. Do fix those before going on.`,
    };
  }
  if (isSolved(w, h, clues, edges)) return { kind: 'done', edges: [], cells: [], text: 'The loop is complete. Splendid!' };
  const s = new SState(g, clues, edges);
  const st = nextStep(s, 4);
  if (st) return { kind: 'step', step: st, edges: st.set, cells: st.cells, text: st.text };
  const x = Array.from(edges).findIndex((v, i) => !v && solution[i] === 1);
  const y = x >= 0 ? x : Array.from(edges).findIndex((v) => !v);
  return { kind: 'reveal', edges: [{ edge: y, v: solution[y] as 1 | -1 }], cells: [...g.edgeCells[y]], text: 'This one has defeated me too. I have marked one edge from the answer for you.' };
}
