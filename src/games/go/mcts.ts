/**
 * Monte Carlo tree search for Go: UCT with RAVE (all-moves-as-first) and light playouts
 * (random moves, no filling own eyes, capture/escape near the last move, avoid big self-ataris),
 * plus a few cheap priors at expansion.
 */
import { FastBoard, PASS, BLACK, WHITE } from './fast';

interface Node {
  move: number;
  color: number;
  parent: Node | null;
  children: Node[] | null;
  n: number;
  w: number;
  rn: number;
  rw: number;
  visits: number;
}

export interface SearchResult {
  /** fast-board index, or PASS */
  best: number;
  /** win rate for the side to move after the best move */
  winrate: number;
  /** per root move: fast index, visits, win rate */
  stats: { move: number; visits: number; winrate: number }[];
  playouts: number;
  /** ownership per engine index, from +1 (black) to -1 (white) */
  ownership: number[];
}

const RAVE_K = 600;
const EXPLORE = 0.12;

function newNode(move: number, color: number, parent: Node | null, pn: number, pw: number): Node {
  return { move, color, parent, children: null, n: pn, w: pw, rn: 0, rw: 0, visits: 0 };
}

function expand(node: Node, b: FastBoard, banned?: Set<number>) {
  const c = b.toPlay;
  const kids: Node[] = [];
  const lib: number[] = [0, 0];
  const N = b.N;
  const early = b.nEmpty > N * N * 0.75;
  for (let i = 0; i < b.nEmpty; i++) {
    const p = b.empties[i];
    if (banned?.has(p)) continue;
    if (!b.isLegal(p, c) || b.isEyeish(p, c)) continue;
    // priors as virtual experience: 10 visits, 5 wins = neutral
    let pw = 5;
    const sa = b.selfAtari(p, c);
    if (sa > 1) pw = 1;
    else if (sa === 1) pw = 3;
    for (const d of b.dirs) {
      const q = p + d;
      const cq = b.color[q];
      if (cq !== BLACK && cq !== WHITE) continue;
      if (b.libs(b.head[q], 2, lib) === 1) pw = cq === c ? Math.max(pw, sa ? pw : 7.5) : 8.5; // save own / capture
    }
    if (early && N >= 9) {
      const x = (p % b.W) - 1;
      const y = Math.floor(p / b.W) - 1;
      const line = Math.min(x, y, N - 1 - x, N - 1 - y);
      if (line === 0) pw = Math.min(pw, 2.5);
      else if (line === 1 && N >= 13) pw = Math.min(pw, 4);
      else if (line >= 2) pw = Math.max(pw, 5.5);
    }
    kids.push(newNode(p, c, node, 10, pw));
  }
  node.children = kids;
}

function select(node: Node): Node {
  const kids = node.children!;
  const lnN = Math.log(node.visits + 1);
  let best = kids[0];
  let bv = -Infinity;
  for (const ch of kids) {
    const q = ch.w / ch.n;
    const rq = ch.rn ? ch.rw / ch.rn : 0.5;
    const beta = Math.sqrt(RAVE_K / (3 * ch.n + RAVE_K));
    const v = (1 - beta) * q + beta * rq + EXPLORE * Math.sqrt(lnN / (ch.visits + 1));
    if (v > bv) { bv = v; best = ch; }
  }
  return best;
}

export interface SearchOpts {
  playouts: number;
  komi: number;
  rng: () => number;
  /** fast indices that are illegal at the root (positional superko) */
  banned?: Set<number>;
  /** stop early (ms) */
  timeLimitMs?: number;
}

export function search(root: FastBoard, o: SearchOpts): SearchResult {
  const N = root.N;
  const rootNode = newNode(root.last, 3 - root.toPlay, null, 0, 0);
  expand(rootNode, root, o.banned);
  const b = new FastBoard(N);
  const seq: number[] = [];
  const cols: number[] = [];
  const firstCol = new Uint8Array(root.W * root.W);
  const own = new Float64Array(N * N);
  const maxMoves = N * N * 3;
  const t0 = Date.now();
  let done = 0;
  if (!rootNode.children!.length) {
    return { best: PASS, winrate: 0.5, stats: [], playouts: 0, ownership: Array(N * N).fill(0) };
  }
  for (let it = 0; it < o.playouts; it++) {
    if (o.timeLimitMs && (it & 63) === 0 && Date.now() - t0 > o.timeLimitMs) break;
    b.copyFrom(root);
    seq.length = 0;
    cols.length = 0;
    const path: Node[] = [rootNode];
    let node = rootNode;
    // descend
    while (node.children && node.children.length) {
      node = select(node);
      b.play(node.move, node.color);
      seq.push(node.move);
      cols.push(node.color);
      path.push(node);
    }
    // expand once visited
    if (node.visits >= 1 && b.passes < 2) {
      expand(node, b);
      if (node.children!.length) {
        node = select(node);
        b.play(node.move, node.color);
        seq.push(node.move);
        cols.push(node.color);
        path.push(node);
      }
    }
    b.playout(o.rng, maxMoves, seq, cols);
    const score = b.scoreSimple() - o.komi;
    const winner = score > 0 ? BLACK : score < 0 ? WHITE : 0;
    // ownership
    for (let i = 0; i < N * N; i++) {
      const ow = b.ownerAt((Math.floor(i / N) + 1) * b.W + (i % N) + 1);
      if (ow === BLACK) own[i]++;
      else if (ow === WHITE) own[i]--;
    }
    // backup with AMAF
    const L = path.length - 1;
    for (let i = seq.length - 1; i > L; i--) firstCol[seq[i]] = cols[i];
    for (let k = L; k >= 0; k--) {
      if (k < seq.length) firstCol[seq[k]] = cols[k];
      const nd = path[k];
      nd.visits++;
      nd.n++;
      if (winner === nd.color) nd.w++;
      else if (winner === 0) nd.w += 0.5;
      if (nd.children) {
        for (const ch of nd.children) {
          if (firstCol[ch.move] === ch.color) {
            ch.rn++;
            if (winner === ch.color) ch.rw++;
            else if (winner === 0) ch.rw += 0.5;
          }
        }
      }
    }
    for (let i = 0; i < seq.length; i++) firstCol[seq[i]] = 0;
    done++;
  }
  const kids = rootNode.children!;
  let best = kids[0];
  for (const ch of kids) if (ch.visits > best.visits || (ch.visits === best.visits && ch.w / ch.n > best.w / best.n)) best = ch;
  const stats = kids
    .map((ch) => ({ move: ch.move, visits: ch.visits, winrate: (ch.w - (ch.n - ch.visits) * 0) / ch.n }))
    .sort((a, z) => z.visits - a.visits);
  return {
    best: best.move,
    winrate: best.w / best.n,
    stats,
    playouts: done,
    ownership: Array.from(own, (v) => (done ? v / done : 0)),
  };
}

/** Ownership by plain playouts from a position (both sides), from +1 (black) to -1 (white). */
export function ownership(root: FastBoard, playouts: number, rng: () => number): number[] {
  const N = root.N;
  const b = new FastBoard(N);
  const own = new Float64Array(N * N);
  for (let it = 0; it < playouts; it++) {
    b.copyFrom(root);
    b.passes = 0;
    b.playout(rng, N * N * 3);
    for (let i = 0; i < N * N; i++) {
      const ow = b.ownerAt((Math.floor(i / N) + 1) * b.W + (i % N) + 1);
      if (ow === BLACK) own[i]++;
      else if (ow === WHITE) own[i]--;
    }
  }
  return Array.from(own, (v) => v / playouts);
}
