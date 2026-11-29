/**
 * FreeCell solver: weighted best-first search over whole moves (single cards and supermoves), with the same
 * automatic safe foundation moves the game makes after every move, and a transposition table keyed on a
 * canonical position (free cells and columns sorted, since their order doesn't matter).
 *
 * It returns the player's moves (in the game's own Loc terms) from the given state to a win. Any returned
 * solution is replayed through the real rules engine in the tests, so "solved" means proven winnable.
 */
import { FOUND_SUITS, settle, apply, isLegal, type FState, type Loc, type Move } from './engine';
import type { Card } from '@/cards/types';

interface N {
  cols: number[][];
  cells: number[]; // -1 = empty
  home: number[]; // cards home per FOUND_SUITS index
}

const enc = (c: Card) => (c.rank - 1) * 4 + FOUND_SUITS.indexOf(c.suit as 'S');
const rk = (x: number) => (x >> 2) + 1;
const st = (x: number) => x & 3;
const red = (x: number) => (x & 3) === 1 || (x & 3) === 2;
const fits = (c: number, onto: number) => rk(onto) === rk(c) + 1 && red(onto) !== red(c);

function fromState(s: FState): N {
  return {
    cols: s.cols.map((c) => c.map(enc)),
    cells: s.cells.map((c) => (c ? enc(c) : -1)),
    home: s.found.map((f) => f.length),
  };
}

function safe(x: number, home: number[]): boolean {
  const r = rk(x);
  if (home[st(x)] !== r - 1) return false;
  if (r <= 2) return true;
  const rd = red(x);
  for (let i = 0; i < 4; i++) if (((i === 1 || i === 2) !== rd) && home[i] < r - 1) return false;
  return true;
}

/** in-place: apply safe automatic moves (cells first, then columns, repeatedly) like engine.settle */
function settleN(n: N) {
  let moved = true;
  while (moved) {
    moved = false;
    for (let i = 0; i < 4; i++) {
      const x = n.cells[i];
      if (x >= 0 && safe(x, n.home)) { n.home[st(x)]++; n.cells[i] = -1; moved = true; break; }
    }
    if (moved) continue;
    for (let i = 0; i < 8; i++) {
      const col = n.cols[i];
      const x = col[col.length - 1];
      if (x !== undefined && safe(x, n.home)) { n.home[st(x)]++; col.pop(); moved = true; break; }
    }
  }
}

function key(n: N): string {
  const cells = n.cells.filter((x) => x >= 0).sort((a, b) => a - b);
  const cols = n.cols.map((c) => String.fromCharCode(...c.map((x) => x + 48))).sort();
  return n.home.join(',') + '|' + String.fromCharCode(...cells.map((x) => x + 48)) + '|' + cols.join('/');
}

function clone(n: N): N {
  return { cols: n.cols.map((c) => c.slice()), cells: n.cells.slice(), home: n.home.slice() };
}

function runLen(col: number[]): number {
  if (!col.length) return 0;
  let k = 1;
  for (let i = col.length - 1; i > 0; i--) { if (fits(col[i], col[i - 1])) k++; else break; }
  return k;
}

/** weight on an occupied free cell: high, so plans (and hints) don't hoard cells. Tuned on 1,000 deals. */
const CELLW = 3;
function heuristic(n: N): number {
  let h = 0;
  const homeCount = n.home[0] + n.home[1] + n.home[2] + n.home[3];
  h += (52 - homeCount) * 1.6;
  for (const col of n.cols) {
    // cards sitting above a lower card of the column (they must move before it can get home)
    let minBelow = 99;
    for (let i = 0; i < col.length; i++) {
      const r = rk(col[i]);
      if (r > minBelow) h += 1;
      // being out of sequence is worse than lying on a natural run
      if (i > 0 && !fits(col[i], col[i - 1])) h += 0.5;
      if (r < minBelow) minBelow = r;
    }
    // how deep is the next card each foundation needs?
  }
  for (let s = 0; s < 4; s++) {
    const need = n.home[s] * 4 + s; // code of the next card for this suit
    if (n.home[s] >= 13) continue;
    for (const col of n.cols) {
      const at = col.indexOf(need);
      if (at >= 0) { h += (col.length - 1 - at) * 0.7; break; }
    }
  }
  let free = 0;
  for (const c of n.cells) if (c < 0) free++;
  let empty = 0;
  for (const c of n.cols) if (!c.length) empty++;
  h -= free * CELLW + empty * 1.4;
  return h;
}

interface Edge { from: Loc; to: Loc; n: number }

function genMoves(n: N): Edge[] {
  const out: Edge[] = [];
  let free = 0;
  let firstCell = -1;
  for (let i = 0; i < 4; i++) if (n.cells[i] < 0) { free++; if (firstCell < 0) firstCell = i; }
  let empty = 0;
  let firstEmpty = -1;
  for (let i = 0; i < 8; i++) if (!n.cols[i].length) { empty++; if (firstEmpty < 0) firstEmpty = i; }
  const cap = (toEmpty: boolean) => (free + 1) * 2 ** Math.max(0, empty - (toEmpty ? 1 : 0));
  // to foundations (non-safe ones; safe ones are automatic)
  for (let i = 0; i < 4; i++) {
    const x = n.cells[i];
    if (x >= 0 && n.home[st(x)] === rk(x) - 1) out.push({ from: { k: 'f', i }, to: { k: 'h', i: st(x) }, n: 1 });
  }
  for (let i = 0; i < 8; i++) {
    const col = n.cols[i];
    const x = col[col.length - 1];
    if (x !== undefined && n.home[st(x)] === rk(x) - 1) out.push({ from: { k: 'c', i }, to: { k: 'h', i: st(x) }, n: 1 });
  }
  // column to column (supermoves)
  for (let i = 0; i < 8; i++) {
    const col = n.cols[i];
    if (!col.length) continue;
    const run = runLen(col);
    for (let j = 0; j < 8; j++) {
      if (j === i) continue;
      const dest = n.cols[j];
      if (dest.length) {
        const top = dest[dest.length - 1];
        const k = rk(top) - rk(col[col.length - 1]);
        if (k >= 1 && k <= run && k <= cap(false) && fits(col[col.length - k], top)) out.push({ from: { k: 'c', i }, to: { k: 'c', i: j }, n: k });
      }
    }
    if (firstEmpty >= 0) {
      const max = Math.min(run, cap(true), col.length === run ? run - 1 : run);
      for (let k = max; k >= 1; k--) out.push({ from: { k: 'c', i }, to: { k: 'c', i: firstEmpty }, n: k });
    }
  }
  // free cell to column
  for (let i = 0; i < 4; i++) {
    const x = n.cells[i];
    if (x < 0) continue;
    for (let j = 0; j < 8; j++) {
      const dest = n.cols[j];
      if (dest.length && fits(x, dest[dest.length - 1])) out.push({ from: { k: 'f', i }, to: { k: 'c', i: j }, n: 1 });
    }
    if (firstEmpty >= 0) out.push({ from: { k: 'f', i }, to: { k: 'c', i: firstEmpty }, n: 1 });
  }
  // column to free cell
  if (firstCell >= 0) {
    for (let i = 0; i < 8; i++) if (n.cols[i].length) out.push({ from: { k: 'c', i }, to: { k: 'f', i: firstCell }, n: 1 });
  }
  return out;
}

function applyN(n: N, m: Edge): N {
  const o = clone(n);
  let moving: number[];
  if (m.from.k === 'f') { moving = [o.cells[m.from.i]]; o.cells[m.from.i] = -1; }
  else moving = o.cols[m.from.i].splice(o.cols[m.from.i].length - m.n, m.n);
  if (m.to.k === 'f') o.cells[m.to.i] = moving[0];
  else if (m.to.k === 'h') o.home[m.to.i]++;
  else o.cols[m.to.i].push(...moving);
  settleN(o);
  return o;
}

// ---- tiny binary heap ----
class Heap {
  private a: { p: number; i: number }[] = [];
  get size() { return this.a.length; }
  push(p: number, i: number) {
    const a = this.a;
    a.push({ p, i });
    let k = a.length - 1;
    while (k > 0) {
      const up = (k - 1) >> 1;
      if (a[up].p <= a[k].p) break;
      [a[up], a[k]] = [a[k], a[up]];
      k = up;
    }
  }
  pop(): number {
    const a = this.a;
    const top = a[0];
    const last = a.pop()!;
    if (a.length) {
      a[0] = last;
      let k = 0;
      for (;;) {
        const l = 2 * k + 1, r = l + 1;
        let m = k;
        if (l < a.length && a[l].p < a[m].p) m = l;
        if (r < a.length && a[r].p < a[m].p) m = r;
        if (m === k) break;
        [a[m], a[k]] = [a[k], a[m]];
        k = m;
      }
    }
    return top.i;
  }
}

export interface SolveResult {
  /** 'solved' with moves, 'impossible' when the whole space was exhausted, 'gaveup' at the node cap */
  status: 'solved' | 'impossible' | 'gaveup';
  moves: Move[];
  nodes: number;
}

export interface SolveOpts { maxNodes?: number; gWeight?: number }

/** Solve from a game state (it is settled first, as the game does). */
export function solve(s0: FState, opts: SolveOpts = {}): SolveResult {
  const { maxNodes = 120_000, gWeight = 0.35 } = opts;
  const start = fromState(settle(s0).state);
  const nodes: { n: N; parent: number; move: Edge | null; g: number }[] = [{ n: start, parent: -1, move: null, g: 0 }];
  const seen = new Set<string>([key(start)]);
  const heap = new Heap();
  heap.push(0, 0);
  const done = (n: N) => n.home[0] + n.home[1] + n.home[2] + n.home[3] === 52;
  if (done(start)) return { status: 'solved', moves: [], nodes: 1 };
  while (heap.size) {
    if (nodes.length > maxNodes) return { status: 'gaveup', moves: [], nodes: nodes.length };
    const idx = heap.pop();
    const cur = nodes[idx];
    for (const m of genMoves(cur.n)) {
      const nx = applyN(cur.n, m);
      const k = key(nx);
      if (seen.has(k)) continue;
      seen.add(k);
      const ni = nodes.length;
      nodes.push({ n: nx, parent: idx, move: m, g: cur.g + 1 });
      if (done(nx)) {
        const path: Edge[] = [];
        for (let i = ni; nodes[i].move; i = nodes[i].parent) path.push(nodes[i].move!);
        path.reverse();
        return { status: 'solved', moves: path.map((e) => ({ from: e.from, to: e.to, n: e.n })), nodes: nodes.length };
      }
      heap.push(heuristic(nx) + gWeight * (cur.g + 1), ni);
    }
  }
  return { status: 'impossible', moves: [], nodes: nodes.length };
}

/** Replay a solution through the real engine (with settling). True if it ends in a win. */
export function verifySolution(s0: FState, moves: Move[]): boolean {
  let s = settle(s0).state;
  for (const m of moves) {
    if (!isLegal(s, m)) return false;
    s = settle(apply(s, m)).state;
  }
  return s.found.every((f) => f.length === 13);
}

/**
 * A small portfolio: different weightings get stuck on different deals, so try a few in turn.
 * Total work is bounded by the sum of the caps. 'impossible' from any run is a proof (the space was exhausted).
 */
export function solveRobust(s0: FState, scale = 1): SolveResult {
  const tries: SolveOpts[] = [
    { gWeight: 0.2, maxNodes: 30_000 * scale },
    { gWeight: 0, maxNodes: 60_000 * scale },
    { gWeight: 0.4, maxNodes: 120_000 * scale },
  ];
  let nodes = 0;
  for (const t of tries) {
    const r = solve(s0, t);
    nodes += r.nodes;
    if (r.status !== 'gaveup') return { ...r, nodes };
  }
  return { status: 'gaveup', moves: [], nodes };
}
