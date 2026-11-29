/**
 * Reversi opponents. Open information, so every level sees the whole board.
 * Search: negamax alpha-beta on a 10x10 mailbox board with make/unmake, iterative deepening,
 * an evaluation built from square weights, mobility, frontier discs and edge stability,
 * and an exact endgame solver (disc difference) once few squares are left.
 */
import { colourOf, counts, flipsFor, legalSquares, sqName, type Disc, type RevState } from './engine';

export type RevLevel = 'pip' | 'thimble' | 'crowe' | 'vicar' | 'oracle';
export const LEVEL_IDS: RevLevel[] = ['pip', 'thimble', 'crowe', 'vicar', 'oracle'];

interface LevelCfg {
  depth: number;
  timeMs: number;
  /** solve exactly with this many empty squares or fewer */
  exact: number;
  /** chance of playing a random legal move */
  random: number;
  /** evaluation noise (score units) */
  noise: number;
  /** pip: greedy disc counting instead of search */
  greedy: boolean;
}
const CFG: Record<RevLevel, LevelCfg> = {
  pip: { depth: 1, timeMs: 0, exact: 0, random: 0.4, noise: 0, greedy: true },
  thimble: { depth: 2, timeMs: 0, exact: 0, random: 0.1, noise: 40, greedy: false },
  crowe: { depth: 4, timeMs: 0, exact: 8, random: 0, noise: 12, greedy: false },
  vicar: { depth: 7, timeMs: 450, exact: 12, random: 0, noise: 0, greedy: false },
  oracle: { depth: 20, timeMs: 1100, exact: 16, random: 0, noise: 0, greedy: false },
};

// ---------- mailbox ----------
const TO100 = new Int8Array(64);
const TO64 = new Int8Array(100).fill(-1);
for (let r = 0; r < 8; r++) for (let c = 0; c < 8; c++) {
  TO100[r * 8 + c] = (r + 1) * 10 + c + 1;
  TO64[(r + 1) * 10 + c + 1] = r * 8 + c;
}
const D = [-11, -10, -9, -1, 1, 9, 10, 11];
const BORDER = 3;

/** Classic square weights (corners precious, X and C squares next to them dangerous). */
// prettier-ignore
export const WEIGHTS = [
  120, -20, 20, 5, 5, 20, -20, 120,
  -20, -40, -5, -5, -5, -5, -40, -20,
  20, -5, 15, 3, 3, 15, -5, 20,
  5, -5, 3, 3, 3, 3, -5, 5,
  5, -5, 3, 3, 3, 3, -5, 5,
  20, -5, 15, 3, 3, 15, -5, 20,
  -20, -40, -5, -5, -5, -5, -40, -20,
  120, -20, 20, 5, 5, 20, -20, 120,
];
const W100 = new Int16Array(100);
for (let i = 0; i < 64; i++) W100[TO100[i]] = WEIGHTS[i];
const CORNERS = [11, 18, 81, 88];
/** squares whose danger disappears once their corner is taken: [corner, X, C, C] */
const CORNER_NEIGH: number[][] = [[11, 22, 12, 21], [18, 27, 17, 28], [81, 72, 71, 82], [88, 77, 87, 78]];
/** ordering: corners first, X squares last */
const ORDER: number[] = Array.from({ length: 64 }, (_, i) => TO100[i]).sort((a, b) => W100[b] - W100[a]);
/** parity regions for the endgame: quadrant of each square */
const QUAD = new Int8Array(100);
for (let i = 0; i < 64; i++) QUAD[TO100[i]] = (Math.floor(i / 8) < 4 ? 0 : 2) + (i % 8 < 4 ? 0 : 1);

export class Abort extends Error {}

export class Searcher {
  b = new Int8Array(100);
  stack = new Int8Array(2048);
  sp = 0;
  nodes = 0;
  deadline = Infinity;
  empties = 0;

  load(board: Disc[]) {
    this.b.fill(BORDER);
    this.empties = 0;
    for (let i = 0; i < 64; i++) {
      this.b[TO100[i]] = board[i];
      if (board[i] === 0) this.empties++;
    }
  }

  /** Place for `me` at mailbox square `sq`; returns discs flipped (0 = illegal, nothing changed). */
  play(sq: number, me: number): number {
    const b = this.b;
    if (b[sq] !== 0) return 0;
    const opp = 3 - me;
    let total = 0;
    for (let k = 0; k < 8; k++) {
      const d = D[k];
      let p = sq + d;
      if (b[p] !== opp) continue;
      p += d;
      while (b[p] === opp) p += d;
      if (b[p] !== me) continue;
      p = sq + d;
      while (b[p] === opp) {
        b[p] = me;
        this.stack[this.sp++] = p;
        p += d;
        total++;
      }
    }
    if (total) {
      b[sq] = me;
      this.empties--;
    }
    return total;
  }

  undo(sq: number, n: number, me: number) {
    const opp = 3 - me;
    this.b[sq] = 0;
    this.empties++;
    for (let i = 0; i < n; i++) this.b[this.stack[--this.sp]] = opp;
  }

  canPlay(sq: number, me: number): boolean {
    const b = this.b;
    if (b[sq] !== 0) return false;
    const opp = 3 - me;
    for (let k = 0; k < 8; k++) {
      const d = D[k];
      let p = sq + d;
      if (b[p] !== opp) continue;
      p += d;
      while (b[p] === opp) p += d;
      if (b[p] === me) return true;
    }
    return false;
  }

  mobility(me: number): number {
    let n = 0;
    for (let i = 0; i < 64; i++) if (this.canPlay(ORDER[i], me)) n++;
    return n;
  }

  /** Discs of `me` that can never be flipped, counted along edges from owned corners (cheap approximation). */
  edgeStable(me: number): number {
    const b = this.b;
    let n = 0;
    const walk = (start: number, step: number) => {
      let p = start;
      for (let k = 0; k < 7 && b[p] === me; k++) { n++; p += step; }
    };
    if (b[11] === me) { walk(11, 1); walk(11, 10); n--; }
    if (b[18] === me) { walk(18, -1); walk(18, 10); n--; }
    if (b[81] === me) { walk(81, 1); walk(81, -10); n--; }
    if (b[88] === me) { walk(88, -1); walk(88, -10); n--; }
    return n;
  }

  /** Static evaluation from `me`'s point of view. */
  evaluate(me: number): number {
    const b = this.b;
    const opp = 3 - me;
    let pos = 0, f1 = 0, f2 = 0, d1 = 0, d2 = 0;
    for (let i = 0; i < 64; i++) {
      const sq = TO100[i];
      const v = b[sq];
      if (v === 0 || v === BORDER) continue;
      const w = W100[sq];
      let front = false;
      for (let k = 0; k < 8; k++) if (b[sq + D[k]] === 0) { front = true; break; }
      if (v === me) { pos += w; d1++; if (front) f1++; } else { pos -= w; d2++; if (front) f2++; }
    }
    // a taken corner makes its neighbours harmless: undo their penalties
    for (const [c, x, c1, c2] of CORNER_NEIGH) {
      if (b[c] === 0) continue;
      for (const s of [x, c1, c2]) {
        if (b[s] === me) pos -= W100[s];
        else if (b[s] === opp) pos += W100[s];
      }
    }
    const m1 = this.mobility(me), m2 = this.mobility(opp);
    const mob = Math.round((100 * (m1 - m2)) / (m1 + m2 + 2));
    const front = Math.round((-60 * (f1 - f2)) / (f1 + f2 + 1));
    const stable = 25 * (this.edgeStable(me) - this.edgeStable(opp));
    let corners = 0;
    for (const c of CORNERS) corners += b[c] === me ? 1 : b[c] === opp ? -1 : 0;
    const e = this.empties;
    const discs = e < 16 ? (16 - e) * 3 * (d1 - d2) : 0;
    return pos + mob * (e > 20 ? 3 : 2) + front + stable + corners * 30 + discs;
  }

  private tick() {
    if ((++this.nodes & 2047) === 0 && Date.now() > this.deadline) throw new Abort();
  }

  /** Mailbox squares `me` may play, corners first. */
  moves(me: number): number[] {
    const out: number[] = [];
    for (let i = 0; i < 64; i++) if (this.canPlay(ORDER[i], me)) out.push(ORDER[i]);
    return out;
  }

  negamax(depth: number, alpha: number, beta: number, me: number, passed: boolean): number {
    this.tick();
    if (depth <= 0) return this.evaluate(me);
    const opp = 3 - me;
    const ms = this.moves(me);
    if (!ms.length) {
      if (passed) return this.final(me) * 1000;
      return -this.negamax(depth - 1, -beta, -alpha, opp, true);
    }
    let best = -Infinity;
    for (const sq of ms) {
      const n = this.play(sq, me);
      const v = -this.negamax(depth - 1, -beta, -alpha, opp, false);
      this.undo(sq, n, me);
      if (v > best) best = v;
      if (v > alpha) alpha = v;
      if (alpha >= beta) break;
    }
    return best;
  }

  /** Final disc difference for `me` (empty squares go to the winner, as in tournament scoring). */
  final(me: number): number {
    let a = 0, o = 0;
    for (let i = 0; i < 64; i++) {
      const v = this.b[TO100[i]];
      if (v === me) a++;
      else if (v !== 0) o++;
    }
    const e = 64 - a - o;
    return a > o ? a - o + e : a < o ? a - o - e : 0;
  }

  /** Exact solve: returns the final disc difference for `me` under perfect play. */
  solve(alpha: number, beta: number, me: number, passed: boolean): number {
    this.tick();
    const opp = 3 - me;
    let ms: number[];
    if (this.empties > 7) {
      // fastest-first: try moves that leave the opponent fewest replies
      const scored: [number, number][] = [];
      for (const sq of this.moves(me)) {
        const n = this.play(sq, me);
        scored.push([sq, this.mobility(opp) * 16 - (W100[sq] > 50 ? 20 : 0)]);
        this.undo(sq, n, me);
      }
      scored.sort((x, y) => x[1] - y[1]);
      ms = scored.map((x) => x[0]);
    } else {
      ms = [];
      // parity: squares in regions with an odd number of empties first
      const cnt = [0, 0, 0, 0];
      for (let i = 0; i < 64; i++) if (this.b[TO100[i]] === 0) cnt[QUAD[TO100[i]]]++;
      const odd: number[] = [], even: number[] = [];
      for (let i = 0; i < 64; i++) {
        const sq = ORDER[i];
        if (this.canPlay(sq, me)) (cnt[QUAD[sq]] & 1 ? odd : even).push(sq);
      }
      ms = odd.concat(even);
    }
    if (!ms.length) {
      if (passed || this.empties === 0) return this.final(me);
      return -this.solve(-beta, -alpha, opp, true);
    }
    let best = -Infinity;
    for (const sq of ms) {
      const n = this.play(sq, me);
      const v = this.empties === 0 ? -this.final(opp) : -this.solve(-beta, -alpha, opp, false);
      this.undo(sq, n, me);
      if (v > best) best = v;
      if (v > alpha) alpha = v;
      if (alpha >= beta) break;
    }
    return best;
  }
}

export interface RevAnalysis {
  /** chosen square (0..63) */
  sq: number;
  score: number;
  /** true when the score is an exact final disc difference */
  exact: boolean;
  depth: number;
  /** every legal square scored at the deepest completed search */
  scores: { sq: number; score: number }[];
}

/** Search the position for the side to move. */
export function analyse(s: RevState, depth: number, timeMs: number, exactAt: number, noise = 0, rng: () => number = Math.random): RevAnalysis {
  const me = colourOf(s.turn);
  const S = new Searcher();
  S.load(s.board);
  const roots = S.moves(me);
  if (!roots.length) throw new Error('no legal move');
  const t0 = Date.now();
  const noiseOf = new Map<number, number>();
  for (const sq of roots) noiseOf.set(sq, noise ? (rng() * 2 - 1) * noise : 0);
  const pack = (scores: Map<number, number>, exact: boolean, d: number, seq: number[] = roots): RevAnalysis => {
    // iterate in searched order: later moves only have bounds, so a tie must keep the earlier (exact) move
    let bestSq = seq[0], best = -Infinity;
    for (const sq of seq) {
      const v = (scores.get(sq) ?? -Infinity) + (exact ? 0 : noiseOf.get(sq)!);
      if (v > best) { best = v; bestSq = sq; }
    }
    return { sq: TO64[bestSq], score: scores.get(bestSq)!, exact, depth: d, scores: roots.map((sq) => ({ sq: TO64[sq], score: scores.get(sq)! })) };
  };

  if (S.empties <= exactAt) {
    S.deadline = timeMs ? t0 + Math.max(timeMs * 3, 1500) : Infinity;
    try {
      const sc = new Map<number, number>();
      let alpha = -65;
      // exact value for the best move; the others get bounds (good enough for choosing)
      for (const sq of roots) {
        const n = S.play(sq, me);
        const v = S.empties === 0 ? -S.final(3 - me) : -S.solve(-64, -alpha + 1, 3 - me, false);
        S.undo(sq, n, me);
        sc.set(sq, v);
        if (v > alpha) alpha = v;
      }
      return pack(sc, true, S.empties);
    } catch (e) {
      if (!(e instanceof Abort)) throw e;
      S.load(s.board);
      S.sp = 0;
    }
  }

  let last: Map<number, number> | null = null;
  let lastDepth = 0;
  let order = roots.slice();
  S.deadline = timeMs ? Date.now() + timeMs : Infinity;
  for (let d = 1; d <= depth; d++) {
    try {
      const sc = new Map<number, number>();
      let alpha = -Infinity;
      for (const sq of order) {
        const n = S.play(sq, me);
        // full window for every root move so the hint can compare them; cheap at these depths
        const v = -S.negamax(d - 1, -Infinity, noise ? Infinity : -alpha + 1, 3 - me, false);
        S.undo(sq, n, me);
        sc.set(sq, v);
        if (v > alpha) alpha = v;
      }
      last = sc;
      lastDepth = d;
      order = order.slice().sort((a, b) => sc.get(b)! - sc.get(a)!);
      if (timeMs && Date.now() - S.deadline + timeMs > timeMs * 0.45) break;
      if (d >= S.empties) break;
    } catch (e) {
      if (!(e instanceof Abort)) throw e;
      S.sp = 0;
      S.load(s.board);
      break;
    }
  }
  if (!last) {
    last = new Map(roots.map((sq) => [sq, W100[sq]]));
  }
  return pack(last, false, lastDepth, order);
}

/** Pick a move for the level. Returns a square 0..63. */
export function chooseMove(s: RevState, level: RevLevel, rng: () => number): number {
  const cfg = CFG[level];
  const me = colourOf(s.turn);
  const legal = legalSquares(s.board, me);
  if (legal.length === 1) return legal[0];
  if (rng() < cfg.random) return legal[Math.floor(rng() * legal.length)];
  if (cfg.greedy) {
    // most discs now, ties broken at random: the classic beginner's mistake
    let best = -1, out: number[] = [];
    for (const sq of legal) {
      const n = flipsFor(s.board, sq, me).length;
      if (n > best) { best = n; out = [sq]; } else if (n === best) out.push(sq);
    }
    return out[Math.floor(rng() * out.length)];
  }
  return analyse(s, cfg.depth, cfg.timeMs, cfg.exact, cfg.noise, rng).sq;
}

// ---------- hints that teach ----------
const isCorner = (sq: number) => sq === 0 || sq === 7 || sq === 56 || sq === 63;
const isX = (sq: number) => sq === 9 || sq === 14 || sq === 49 || sq === 54;
const isEdge = (sq: number) => sq < 8 || sq >= 56 || sq % 8 === 0 || sq % 8 === 7;

export interface RevHint {
  sq: number;
  text: string;
}

export function suggest(s: RevState): RevHint {
  const a = analyse(s, 7, 500, 14);
  const me = colourOf(s.turn);
  const sq = a.sq;
  const name = sqName(sq);
  const flips = flipsFor(s.board, sq, me).length;
  const after = s.board.slice();
  after[sq] = me;
  for (const f of flipsFor(s.board, sq, me)) after[f] = me;
  const oppMob = legalSquares(after, (3 - me) as Disc).length;
  const nowOpp = legalSquares(s.board, (3 - me) as Disc).length;
  const [x, o] = counts(s.board);
  const empties = 64 - x - o;
  if (a.exact) {
    const v = a.score;
    if (v > 0) return { sq, text: `Play ${name}. I have counted to the end: with best play you win by ${v}. A rare certainty.` };
    if (v === 0) return { sq, text: `Play ${name}. Counted to the end, it holds a draw with best play. Draws are underrated.` };
    return { sq, text: `Play ${name}. Counted to the end, every move loses; this one loses by least (${-v}). Dignity matters.` };
  }
  if (isCorner(sq)) return { sq, text: `Take the corner at ${name}. A corner disc can never be flipped back, and it anchors the edges.` };
  if (oppMob === 0) return { sq, text: `Play ${name}. It leaves your opponent no move at all, so they must pass. Cruel, but legal.` };
  if (isEdge(sq) && !isX(sq)) return { sq, text: `Play ${name}. A safe edge square: hard to flip, and it leaves your opponent ${oppMob} replies.` };
  if (empties > 20 && flips <= 2) return { sq, text: `Play ${name}. It turns only ${flips} and keeps your opponent to ${oppMob} moves. Early on, fewer discs and more choices wins.` };
  if (oppMob < nowOpp) return { sq, text: `Play ${name}. It cuts your opponent's choices from ${nowOpp} to ${oppMob}. Squeeze them; they will make the bad move for you.` };
  return { sq, text: `Play ${name}. It keeps away from the squares beside empty corners, which hand corners to your opponent.` };
}
