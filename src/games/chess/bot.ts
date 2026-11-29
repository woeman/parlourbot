/**
 * Chess bot: iterative-deepening alpha-beta (PVS) with quiescence search, transposition table,
 * null-move pruning, late-move reductions, MVV-LVA / killer / history move ordering, and a tapered
 * piece-square-table evaluation. Weaker levels are made from depth/node limits, evaluation noise and
 * deliberate blunders. Pure TypeScript: runs in the worker (worker.ts) or directly in tests.
 */
import {
  Position, P, N, B, R, Q, K, mFrom, mTo, mPromo, mFlag, mk, F_EP, F_CASTLE, START_FEN, HILL, KING_TARGETS,
  type ChessGame,
} from './engine';

// ---------------------------------------------------------------- levels

export interface LevelSpec {
  id: string;
  /** approximate rating shown in the UI (see RULES.md for how it was estimated) */
  rating: number;
  /** pure random play with a taste for captures (the beginner level) */
  random?: boolean;
  /** chance of spotting a mate in one (random level only) */
  seeMate?: number;
  depth: number;
  /** node budget per move (deterministic strength cap) */
  nodes: number;
  /** wall-clock cap per move, ms (UI safety; tests use nodes only) */
  timeMs: number;
  /** std-dev of noise added to each root move score, centipawns */
  noise: number;
  /** chance per move of a deliberate random move */
  blunder: number;
  /** follow the small opening book for the first few moves */
  book: boolean;
}

export const LEVELS: LevelSpec[] = [
  { id: 'pip', rating: 400, random: true, seeMate: 0.5, depth: 0, nodes: 0, timeMs: 0, noise: 0, blunder: 0, book: false },
  { id: 'maud', rating: 800, depth: 1, nodes: 3_000, timeMs: 300, noise: 100, blunder: 0.25, book: false },
  { id: 'curate', rating: 1100, depth: 2, nodes: 10_000, timeMs: 400, noise: 40, blunder: 0.1, book: true },
  { id: 'colonel', rating: 1400, depth: 3, nodes: 30_000, timeMs: 600, noise: 25, blunder: 0.04, book: true },
  { id: 'lady', rating: 1700, depth: 4, nodes: 100_000, timeMs: 900, noise: 12, blunder: 0.01, book: true },
  { id: 'doctor', rating: 2000, depth: 64, nodes: 600_000, timeMs: 2000, noise: 0, blunder: 0, book: true },
];
/** used for hints, "explain", and draw-offer evaluation */
export const ANALYSIS: LevelSpec = { id: 'analysis', rating: 0, depth: 64, nodes: 400_000, timeMs: 700, noise: 0, blunder: 0, book: false };

export function levelSpec(id: string): LevelSpec {
  return LEVELS.find((l) => l.id === id) ?? (id === 'analysis' ? ANALYSIS : LEVELS[2]);
}

// ---------------------------------------------------------------- evaluation

const VAL = [0, 100, 320, 330, 500, 900, 0];
const PHASE_W = [0, 0, 1, 1, 2, 4, 0];

// Tables are written from White's point of view with rank 8 first (as printed), after
// Tomasz Michniewski's "Simplified Evaluation Function" (chessprogramming wiki).
const T_P = [
  0, 0, 0, 0, 0, 0, 0, 0, 50, 50, 50, 50, 50, 50, 50, 50, 10, 10, 20, 30, 30, 20, 10, 10, 5, 5, 10, 25, 25, 10, 5, 5,
  0, 0, 0, 20, 20, 0, 0, 0, 5, -5, -10, 0, 0, -10, -5, 5, 5, 10, 10, -20, -20, 10, 10, 5, 0, 0, 0, 0, 0, 0, 0, 0,
];
const T_N = [
  -50, -40, -30, -30, -30, -30, -40, -50, -40, -20, 0, 0, 0, 0, -20, -40, -30, 0, 10, 15, 15, 10, 0, -30, -30, 5, 15, 20, 20, 15, 5, -30,
  -30, 0, 15, 20, 20, 15, 0, -30, -30, 5, 10, 15, 15, 10, 5, -30, -40, -20, 0, 5, 5, 0, -20, -40, -50, -40, -30, -30, -30, -30, -40, -50,
];
const T_B = [
  -20, -10, -10, -10, -10, -10, -10, -20, -10, 0, 0, 0, 0, 0, 0, -10, -10, 0, 5, 10, 10, 5, 0, -10, -10, 5, 5, 10, 10, 5, 5, -10,
  -10, 0, 10, 10, 10, 10, 0, -10, -10, 10, 10, 10, 10, 10, 10, -10, -10, 5, 0, 0, 0, 0, 5, -10, -20, -10, -10, -10, -10, -10, -10, -20,
];
const T_R = [
  0, 0, 0, 0, 0, 0, 0, 0, 5, 10, 10, 10, 10, 10, 10, 5, -5, 0, 0, 0, 0, 0, 0, -5, -5, 0, 0, 0, 0, 0, 0, -5,
  -5, 0, 0, 0, 0, 0, 0, -5, -5, 0, 0, 0, 0, 0, 0, -5, -5, 0, 0, 0, 0, 0, 0, -5, 0, 0, 0, 5, 5, 0, 0, 0,
];
const T_Q = [
  -20, -10, -10, -5, -5, -10, -10, -20, -10, 0, 0, 0, 0, 0, 0, -10, -10, 0, 5, 5, 5, 5, 0, -10, -5, 0, 5, 5, 5, 5, 0, -5,
  0, 0, 5, 5, 5, 5, 0, -5, -10, 5, 5, 5, 5, 5, 0, -10, -10, 0, 5, 0, 0, 0, 0, -10, -20, -10, -10, -5, -5, -10, -10, -20,
];
const T_KM = [
  -30, -40, -40, -50, -50, -40, -40, -30, -30, -40, -40, -50, -50, -40, -40, -30, -30, -40, -40, -50, -50, -40, -40, -30, -30, -40, -40, -50, -50, -40, -40, -30,
  -20, -30, -30, -40, -40, -30, -30, -20, -10, -20, -20, -20, -20, -20, -20, -10, 20, 20, 0, 0, 0, 0, 20, 20, 20, 30, 10, 0, 0, 10, 30, 20,
];
const T_KE = [
  -50, -40, -30, -20, -20, -30, -40, -50, -30, -20, -10, 0, 0, -10, -20, -30, -30, -10, 20, 30, 30, 20, -10, -30, -30, -10, 30, 40, 40, 30, -10, -30,
  -30, -10, 30, 40, 40, 30, -10, -30, -30, -10, 20, 30, 30, 20, -10, -30, -30, -30, 0, 0, 0, 0, -30, -30, -50, -30, -30, -30, -30, -30, -30, -50,
];
const TABLES = [null, T_P, T_N, T_B, T_R, T_Q, T_KM];
const PASSED = [0, 5, 10, 20, 35, 60, 100, 0];
/** PST index for a white piece on s (tables are printed rank 8 first) */
const wIdx = (s: number) => (7 - (s >> 3)) * 8 + (s & 7);
const bIdx = (s: number) => s;

/** Static evaluation in centipawns from the side to move's point of view. */
export function evaluate(pos: Position): number {
  const sq = pos.sq;
  let mg = 0, eg = 0, phase = 0;
  const pawnFiles = [new Int8Array(8), new Int8Array(8)];
  const pawnMinRank = [new Int8Array(8).fill(9), new Int8Array(8).fill(9)]; // black: min rank (closest to promotion is low)
  const pawnMaxRank = [new Int8Array(8).fill(-1), new Int8Array(8).fill(-1)];
  let wb = 0, bb = 0;
  const material = [0, 0];
  for (let s = 0; s < 64; s++) {
    const p = sq[s];
    if (!p) continue;
    const a = p > 0 ? p : -p;
    const side = p > 0 ? 0 : 1;
    const sign = p > 0 ? 1 : -1;
    const idx = p > 0 ? wIdx(s) : bIdx(s);
    phase += PHASE_W[a];
    if (a !== K) material[side] += VAL[a];
    if (a === K) {
      mg += sign * T_KM[idx];
      eg += sign * T_KE[idx];
    } else {
      const v = VAL[a] + TABLES[a]![idx];
      mg += sign * v;
      eg += sign * (a === P ? VAL[a] + (TABLES[a]![idx] >> 1) : v);
    }
    if (a === P) {
      const f = s & 7, r = s >> 3;
      pawnFiles[side][f]++;
      if (r < pawnMinRank[side][f]) pawnMinRank[side][f] = r;
      if (r > pawnMaxRank[side][f]) pawnMaxRank[side][f] = r;
    } else if (a === B) { if (side === 0) wb++; else bb++; }
  }
  // pawn structure
  const horde = pos.variant === 'horde';
  for (let f = 0; f < 8; f++) {
    for (let side = horde ? 1 : 0; side < 2; side++) {
      const n = pawnFiles[side][f];
      if (!n) continue;
      const sign = side === 0 ? 1 : -1;
      if (n > 1) { mg -= sign * 12 * (n - 1); eg -= sign * 20 * (n - 1); }
      const iso = (f === 0 || !pawnFiles[side][f - 1]) && (f === 7 || !pawnFiles[side][f + 1]);
      if (iso) { mg -= sign * 10; eg -= sign * 12; }
    }
  }
  for (let s = 0; s < 64; s++) {
    const p = sq[s];
    if (p !== P && p !== -P) continue;
    const f = s & 7, r = s >> 3;
    let passed = true;
    if (p === P) {
      for (let df = -1; df <= 1 && passed; df++) {
        const ff = f + df;
        if (ff < 0 || ff > 7) continue;
        if (pawnMaxRank[1][ff] > r) passed = false;
      }
      if (passed) { mg += PASSED[r] >> 1; eg += PASSED[r]; }
    } else {
      for (let df = -1; df <= 1 && passed; df++) {
        const ff = f + df;
        if (ff < 0 || ff > 7) continue;
        if (pawnFiles[0][ff] && pawnMinRank[0][ff] < r) passed = false;
      }
      if (passed) { mg -= PASSED[7 - r] >> 1; eg -= PASSED[7 - r]; }
    }
  }
  // rooks on open / half-open files
  for (let s = 0; s < 64; s++) {
    const p = sq[s];
    if (p !== R && p !== -R) continue;
    const f = s & 7;
    const own = p > 0 ? 0 : 1;
    const sign = p > 0 ? 1 : -1;
    if (!pawnFiles[own][f]) { const b = pawnFiles[1 - own][f] ? 8 : 16; mg += sign * b; eg += sign * (b >> 1); }
  }
  if (wb >= 2) { mg += 30; eg += 45; }
  if (bb >= 2) { mg -= 30; eg -= 45; }
  if (phase > 24) phase = 24;
  let score = Math.round((mg * phase + eg * (24 - phase)) / 24);
  // mop-up: with a big material edge and no enemy pawns, drive the bare king to the edge
  const diff = material[0] - material[1];
  if (Math.abs(diff) >= 400) {
    const strong = diff > 0 ? 0 : 1;
    const weakHasPawns = pawnFiles[1 - strong].some((x) => x > 0);
    if (!weakHasPawns) {
      const wk = pos.kings[1 - strong], sk = pos.kings[strong];
      if (wk < 0 || sk < 0) return (score + (pos.special ? variantTerms(pos) : 0)) * pos.side;
      const cd = Math.max(3 - (wk & 7), (wk & 7) - 4) + Math.max(3 - (wk >> 3), (wk >> 3) - 4);
      const kd = Math.abs((wk & 7) - (sk & 7)) + Math.abs((wk >> 3) - (sk >> 3));
      const bonus = 10 * cd + 4 * (14 - kd);
      score += strong === 0 ? bonus : -bonus;
    }
  }
  if (pos.special) score += variantTerms(pos);
  return score * pos.side;
}

/** Chebyshev distance from a square to the nearest hill square (0 on the hill) */
export function hillDistance(s: number): number {
  if (s < 0) return 9;
  const f = s & 7, r = s >> 3;
  const df = f < 3 ? 3 - f : f > 4 ? f - 4 : 0, dr = r < 3 ? 3 - r : r > 4 ? r - 4 : 0;
  return Math.max(df, dr);
}
const HILL_BONUS = [0, 110, 50, 20, 6, 0, 0, 0, 0, 0];
const CHECK_BONUS = [0, 140, 420, 0];

/**
 * The variants' own evaluation terms, centipawns from White's view:
 * King of the Hill: how close each king is to the centre. Three-check: checks already given.
 * Atomic: pieces packed round your own king are bombs waiting for a capture. Horde: the pawns' march
 * (advanced pawns, a storm near the black king), so the bot pushes instead of shuffling.
 */
export function variantTerms(pos: Position): number {
  const sq = pos.sq;
  switch (pos.variant) {
    case 'king-of-the-hill':
      return HILL_BONUS[hillDistance(pos.kings[0])] - HILL_BONUS[hillDistance(pos.kings[1])];
    case 'three-check':
      return CHECK_BONUS[Math.min(3, pos.checks[0])] - CHECK_BONUS[Math.min(3, pos.checks[1])];
    case 'atomic': {
      let s = 0;
      for (let ci = 0; ci < 2; ci++) {
        const k = pos.kings[ci];
        if (k < 0) continue;
        const sign = ci === 0 ? 1 : -1;
        const o = pos.kings[1 - ci];
        if (o >= 0 && Math.abs((k & 7) - (o & 7)) <= 1 && Math.abs((k >> 3) - (o >> 3)) <= 1) { s += sign * 40; continue; } // touching kings: safe
        for (const t of KING_TARGETS[k]) {
          const p = sq[t];
          if (!p) continue;
          // any piece of ours beside our king is a fuse: capturing it blows the king up
          if (p * sign > 0) s -= sign * (pos.attacked(t, -sign) ? 120 : 18);
        }
      }
      return s;
    }
    case 'horde': {
      let s = 0;
      const bk = pos.kings[1];
      for (let t = 0; t < 64; t++) {
        if (sq[t] !== P) continue;
        const r = t >> 3;
        s += r * r * 2;
        if (bk >= 0 && r >= 3 && Math.abs((t & 7) - (bk & 7)) <= 2) s += 6 + 3 * r;
      }
      return s;
    }
    default:
      return 0;
  }
}

/** material only, in pawns, from White's view (for explanations) */
export function materialBalance(pos: Position): number {
  let m = 0;
  for (let s = 0; s < 64; s++) { const p = pos.sq[s]; if (p) m += Math.sign(p) * [0, 1, 3, 3, 5, 9, 0][Math.abs(p)]; }
  return m;
}

// ---------------------------------------------------------------- search

export const MATE = 30000;
const INF = 32000;
const TT_BITS = 18;
const TT_SIZE = 1 << TT_BITS;
const TT_MASK = TT_SIZE - 1;
const EXACT = 1, LOWER = 2, UPPER = 3;

export interface SearchResult {
  /** best move (packed int) or 0 when there are no legal moves */
  move: number;
  /** centipawns from the side to move's view; mates are ±(30000 - plies) */
  score: number;
  depth: number;
  nodes: number;
  /** principal variation (packed moves) */
  pv: number[];
  /** root scores (only when noise > 0) */
  rootScores?: { move: number; score: number }[];
}

export interface SearchOptions {
  maxDepth?: number;
  maxNodes?: number;
  timeMs?: number;
  /** hashes [lo, hi] of earlier positions in the game (for repetition draws), oldest first */
  history?: [number, number][];
  /** score every root move with a full window (needed for noise) */
  allRoot?: boolean;
}

/** Reusable searcher (keeps its transposition table between moves). */
export class Searcher {
  private ttLo = new Int32Array(TT_SIZE);
  private ttHi = new Int32Array(TT_SIZE);
  private ttMove = new Int32Array(TT_SIZE);
  private ttScore = new Int16Array(TT_SIZE);
  private ttDepth = new Int8Array(TT_SIZE);
  private ttFlag = new Uint8Array(TT_SIZE);
  private killers = new Int32Array(128 * 2);
  private hist = new Int32Array(13 * 64);
  private pathLo: number[] = [];
  private pathHi: number[] = [];
  private nodes = 0;
  private stop = false;
  private deadline = 0;
  private nodeCap = 0;
  private pos!: Position;

  clear() {
    this.ttLo.fill(0); this.ttHi.fill(0); this.ttMove.fill(0); this.ttDepth.fill(0); this.ttFlag.fill(0);
  }

  search(pos: Position, opts: SearchOptions = {}): SearchResult {
    this.pos = pos;
    this.nodes = 0;
    this.stop = false;
    this.killers.fill(0);
    for (let i = 0; i < this.hist.length; i++) this.hist[i] >>= 2;
    const maxDepth = Math.min(opts.maxDepth ?? 64, 64);
    this.nodeCap = opts.maxNodes ?? 1e12;
    this.deadline = opts.timeMs ? now() + opts.timeMs : Infinity;
    this.pathLo = (opts.history ?? []).map((h) => h[0]);
    this.pathHi = (opts.history ?? []).map((h) => h[1]);

    const legal = pos.legalMoves();
    if (!legal.length) return { move: 0, score: pos.inCheck() ? -MATE : 0, depth: 0, nodes: 0, pv: [] };
    let best = legal[0], bestScore = -INF, bestDepth = 0;
    let rootScores: { move: number; score: number }[] | undefined;
    let order = legal.slice();
    for (let d = 1; d <= maxDepth; d++) {
      let alpha = -INF;
      const beta = INF;
      let iterBest = 0, iterScore = -INF;
      const scores: { move: number; score: number }[] = [];
      for (let i = 0; i < order.length; i++) {
        const m = order[i];
        pos.make(m);
        this.push();
        let sc: number;
        if (opts.allRoot || i === 0) sc = -this.negamax(d - 1, opts.allRoot ? -INF : -beta, opts.allRoot ? INF : -alpha, 1, true);
        else {
          sc = -this.negamax(d - 1, -alpha - 1, -alpha, 1, true);
          if (sc > alpha && !this.stop) sc = -this.negamax(d - 1, -beta, -alpha, 1, true);
        }
        this.pop();
        pos.unmake();
        if (this.stop) break;
        scores.push({ move: m, score: sc });
        if (sc > iterScore) { iterScore = sc; iterBest = m; }
        if (sc > alpha) alpha = sc;
      }
      if (iterBest && (!this.stop || scores.length)) {
        // a partial iteration still counts if its best move beat everything it searched (first move = old best)
        if (!this.stop || iterScore >= bestScore || iterBest === best) { best = iterBest; bestScore = iterScore; bestDepth = this.stop ? bestDepth : d; }
        if (!this.stop && opts.allRoot) rootScores = scores;
      }
      if (this.stop) break;
      // reorder: best first, then by score
      const sm = new Map(scores.map((s) => [s.move, s.score]));
      order = order.slice().sort((a, b) => (sm.get(b) ?? -INF) - (sm.get(a) ?? -INF));
      if (Math.abs(bestScore) > MATE - 100 && !opts.allRoot) break; // found a forced mate
      if (this.nodes >= this.nodeCap * 0.55 && d >= 1) break; // next iteration would not finish
    }
    return { move: best, score: bestScore, depth: bestDepth, nodes: this.nodes, pv: this.pv(pos, best), rootScores };
  }

  private push() { this.pathLo.push(this.pos.lo); this.pathHi.push(this.pos.hi); }
  private pop() { this.pathLo.pop(); this.pathHi.pop(); }

  private repeated(): boolean {
    const n = this.pathLo.length - 1;
    const lo = this.pathLo[n], hi = this.pathHi[n];
    const lim = Math.max(0, n - this.pos.half);
    for (let i = n - 2; i >= lim; i -= 2) if (this.pathLo[i] === lo && this.pathHi[i] === hi) return true;
    return false;
  }

  private checkStop() {
    if (this.nodes >= this.nodeCap || ((this.nodes & 1023) === 0 && now() > this.deadline)) this.stop = true;
  }

  private negamax(depth: number, alpha: number, beta: number, ply: number, allowNull: boolean): number {
    const pos = this.pos;
    this.nodes++;
    this.checkStop();
    if (this.stop) return 0;
    if (pos.special && pos.variantWinner()) return -MATE + ply; // the other side has just won by the variant
    if (this.repeated() || pos.half >= 100) return 0;
    const inCheck = pos.inCheck();
    if (inCheck) depth++;
    if (depth <= 0) return this.qsearch(alpha, beta, ply, 0);
    if (ply >= 100) return evaluate(pos);

    // mate distance pruning
    alpha = Math.max(alpha, -MATE + ply);
    beta = Math.min(beta, MATE - ply - 1);
    if (alpha >= beta) return alpha;

    const ti = pos.lo & TT_MASK;
    let ttMove = 0;
    if (this.ttLo[ti] === pos.lo && this.ttHi[ti] === pos.hi && this.ttFlag[ti]) {
      ttMove = this.ttMove[ti];
      if (this.ttDepth[ti] >= depth) {
        let s = this.ttScore[ti];
        if (s > MATE - 200) s -= ply; else if (s < -MATE + 200) s += ply;
        const fl = this.ttFlag[ti];
        if (fl === EXACT || (fl === LOWER && s >= beta) || (fl === UPPER && s <= alpha)) return s;
      }
    }

    const pvNode = beta - alpha > 1;
    if (!inCheck && !pvNode && allowNull && depth >= 3 && this.hasPieces(pos.side)) {
      const se = evaluate(pos);
      if (se >= beta) {
        pos.makeNull();
        this.push();
        const s = -this.negamax(depth - 3, -beta, -beta + 1, ply + 1, false);
        this.pop();
        pos.unmakeNull();
        if (this.stop) return 0;
        if (s >= beta) return beta;
      }
    }

    const moves = pos.genPseudo([]);
    const scores = this.scoreMoves(moves, ttMove, ply);
    const a0 = alpha;
    let best = -INF, bestMove = 0, legal = 0;
    for (let i = 0; i < moves.length; i++) {
      // selection sort step
      let bi = i;
      for (let j = i + 1; j < moves.length; j++) if (scores[j] > scores[bi]) bi = j;
      if (bi !== i) { [moves[i], moves[bi]] = [moves[bi], moves[i]]; [scores[i], scores[bi]] = [scores[bi], scores[i]]; }
      const m = moves[i];
      const quiet = !pos.sq[mTo(m)] && !mPromo(m) && mFlag(m) !== F_EP;
      if (!pos.make(m)) continue;
      legal++;
      this.push();
      let s: number;
      if (legal === 1) s = -this.negamax(depth - 1, -beta, -alpha, ply + 1, true);
      else {
        let r = 0;
        if (depth >= 3 && legal > 3 && quiet && !inCheck && !pos.inCheck()) r = legal > 10 ? 2 : 1;
        s = -this.negamax(depth - 1 - r, -alpha - 1, -alpha, ply + 1, true);
        if (s > alpha && r && !this.stop) s = -this.negamax(depth - 1, -alpha - 1, -alpha, ply + 1, true);
        if (s > alpha && s < beta && !this.stop) s = -this.negamax(depth - 1, -beta, -alpha, ply + 1, true);
      }
      this.pop();
      pos.unmake();
      if (this.stop) return 0;
      if (s > best) {
        best = s;
        bestMove = m;
        if (s > alpha) {
          alpha = s;
          if (alpha >= beta) {
            if (quiet) {
              const k = ply * 2;
              if (this.killers[k] !== m) { this.killers[k + 1] = this.killers[k]; this.killers[k] = m; }
              this.hist[(pos.sq[mFrom(m)] + 6) * 64 + mTo(m)] += depth * depth;
            }
            break;
          }
        }
      }
    }
    if (!legal) return inCheck ? -MATE + ply : 0;
    let st = best;
    if (st > MATE - 200) st += ply; else if (st < -MATE + 200) st -= ply;
    this.ttLo[ti] = pos.lo; this.ttHi[ti] = pos.hi; this.ttMove[ti] = bestMove;
    this.ttScore[ti] = st; this.ttDepth[ti] = depth;
    this.ttFlag[ti] = best >= beta ? LOWER : best > a0 ? EXACT : UPPER;
    return best;
  }

  private qsearch(alpha: number, beta: number, ply: number, qply: number): number {
    const pos = this.pos;
    this.nodes++;
    this.checkStop();
    if (this.stop) return 0;
    if (pos.special) {
      if (pos.variantWinner()) return -MATE + ply;
      if (qply === 0 && this.quietWin()) return MATE - ply - 1;
    }
    const inCheck = qply < 2 && pos.inCheck();
    let best = -INF;
    if (!inCheck) {
      const stand = evaluate(pos);
      if (stand >= beta) return stand;
      if (stand > alpha) alpha = stand;
      best = stand;
    }
    const moves = pos.genPseudo([], !inCheck);
    const scores = this.scoreMoves(moves, 0, ply);
    let legal = 0;
    for (let i = 0; i < moves.length; i++) {
      let bi = i;
      for (let j = i + 1; j < moves.length; j++) if (scores[j] > scores[bi]) bi = j;
      if (bi !== i) { [moves[i], moves[bi]] = [moves[bi], moves[i]]; [scores[i], scores[bi]] = [scores[bi], scores[i]]; }
      const m = moves[i];
      if (!pos.make(m)) continue;
      legal++;
      const s = -this.qsearch(-beta, -alpha, ply + 1, qply + 1);
      pos.unmake();
      if (this.stop) return 0;
      if (s > best) {
        best = s;
        if (s > alpha) { alpha = s; if (alpha >= beta) break; }
      }
    }
    if (inCheck && !legal) return -MATE + ply;
    return best;
  }

  /**
   * Quiet moves that win at once, which quiescence (captures only) would miss: a king stepping onto the hill,
   * or a third check.
   */
  private quietWin(): boolean {
    const pos = this.pos;
    const ci = pos.side === 1 ? 0 : 1;
    let cands: number[] = [];
    if (pos.variant === 'king-of-the-hill') {
      const k = pos.kings[ci];
      if (hillDistance(k) !== 1) return false;
      cands = HILL.filter((h) => KING_TARGETS[k].includes(h) && pos.sq[h] * pos.side <= 0).map((h) => mk(k, h));
    } else if (pos.variant === 'three-check' && pos.checks[ci] === 2) cands = pos.genPseudo([]);
    else return false;
    for (const m of cands) {
      if (!pos.make(m)) continue;
      const won = !!pos.variantWinner();
      pos.unmake();
      if (won) return true;
    }
    return false;
  }

  private hasPieces(side: number): boolean {
    for (let s = 0; s < 64; s++) { const p = this.pos.sq[s] * side; if (p >= N && p <= Q) return true; }
    return false;
  }

  private scoreMoves(moves: number[], ttMove: number, ply: number): number[] {
    const sq = this.pos.sq;
    const k0 = this.killers[ply * 2], k1 = this.killers[ply * 2 + 1];
    return moves.map((m) => {
      if (m === ttMove) return 1e7;
      const victim = mFlag(m) === F_EP ? P : Math.abs(sq[mTo(m)]);
      const attacker = Math.abs(sq[mFrom(m)]);
      const pr = mPromo(m);
      if (victim || pr) return 1e6 + VAL[victim] * 10 - attacker + (pr === Q ? 9000 : pr ? -5000 : 0);
      if (m === k0) return 9e5;
      if (m === k1) return 8e5;
      if (mFlag(m) === F_CASTLE) return 7e5;
      return this.hist[(sq[mFrom(m)] + 6) * 64 + mTo(m)];
    });
  }

  private pv(pos: Position, first: number): number[] {
    const line: number[] = [];
    let m = first;
    let made = 0;
    const seen = new Set<number>();
    while (m && line.length < 12) {
      const legal = pos.legalMoves();
      if (!legal.includes(m)) break;
      line.push(m);
      pos.make(m);
      made++;
      if (seen.has(pos.lo)) break;
      seen.add(pos.lo);
      const ti = pos.lo & TT_MASK;
      m = this.ttLo[ti] === pos.lo && this.ttHi[ti] === pos.hi ? this.ttMove[ti] : 0;
    }
    while (made--) pos.unmake();
    return line;
  }
}

function now(): number {
  return typeof performance !== 'undefined' ? performance.now() : Date.now();
}

// ---------------------------------------------------------------- opening book

/** A small book of mainstream openings (UCI). Bots pick a random continuation while in book. */
export const BOOK: string[] = [
  'e2e4 e7e5 g1f3 b8c6 f1b5 a7a6 b5a4 g8f6 e1g1 f8e7 f1e1 b7b5',
  'e2e4 e7e5 g1f3 b8c6 f1c4 f8c5 c2c3 g8f6 d2d3 d7d6',
  'e2e4 e7e5 g1f3 b8c6 d2d4 e5d4 f3d4 g8f6 d4c6 b7c6',
  'e2e4 e7e5 g1f3 g8f6 f3e5 d7d6 e5f3 f6e4 d2d4 d6d5',
  'e2e4 c7c5 g1f3 d7d6 d2d4 c5d4 f3d4 g8f6 b1c3 a7a6',
  'e2e4 c7c5 g1f3 b8c6 d2d4 c5d4 f3d4 g8f6 b1c3 e7e5',
  'e2e4 c7c5 b1c3 b8c6 g2g3 g7g6 f1g2 f8g7',
  'e2e4 e7e6 d2d4 d7d5 b1c3 g8f6 c1g5 f8e7 e4e5 f6d7',
  'e2e4 c7c6 d2d4 d7d5 b1c3 d5e4 c3e4 c8f5 e4g3 f5g6',
  'e2e4 d7d5 e4d5 d8d5 b1c3 d5a5 d2d4 g8f6 g1f3 c8f5',
  'd2d4 d7d5 c2c4 e7e6 b1c3 g8f6 c1g5 f8e7 e2e3 e8g8',
  'd2d4 d7d5 c2c4 c7c6 g1f3 g8f6 b1c3 d5c4 a2a4 c8f5',
  'd2d4 g8f6 c2c4 e7e6 b1c3 f8b4 e2e3 e8g8 f1d3 d7d5',
  'd2d4 g8f6 c2c4 g7g6 b1c3 f8g7 e2e4 d7d6 g1f3 e8g8',
  'd2d4 g8f6 g1f3 e7e6 c1f4 d7d5 e2e3 f8d6',
  'c2c4 e7e5 b1c3 g8f6 g1f3 b8c6 g2g3 d7d5',
  'g1f3 d7d5 d2d4 g8f6 c2c4 e7e6 b1c3 f8e7',
];

export function bookMove(moves: string[], rng: () => number, startFen: string = START_FEN): string | null {
  if (startFen !== START_FEN) return null;
  const n = moves.length;
  const opts = new Set<string>();
  for (const line of BOOK) {
    const l = line.split(' ');
    if (l.length > n && moves.every((m, i) => l[i] === m)) opts.add(l[n]);
  }
  if (!opts.size) return null;
  const arr = [...opts];
  return arr[Math.floor(rng() * arr.length)];
}

// ---------------------------------------------------------------- choosing a move

export interface BotChoice {
  uci: string;
  /** centipawns from the bot's (side to move's) view, when it searched */
  score: number;
  depth: number;
  nodes: number;
  /** principal variation in UCI */
  pv: string[];
  /** how the move was chosen */
  why: 'book' | 'search' | 'noise' | 'blunder' | 'random' | 'mate' | 'only';
}

/** Replay a game record and return the current position plus earlier hashes (for repetition). */
export function replay(g: Pick<ChessGame, 'startFen' | 'moves'>): { pos: Position; history: [number, number][] } {
  const pos = Position.fromFen(g.startFen);
  const history: [number, number][] = [];
  for (const u of g.moves) {
    history.push([pos.lo, pos.hi]);
    const m = pos.parseUci(u);
    if (m == null) throw new Error('bad move in record ' + u);
    pos.make(m);
  }
  return { pos, history };
}

let shared: Searcher | null = null;
const searcher = () => (shared ??= new Searcher());

function gauss(rng: () => number): number {
  const u = Math.max(1e-9, rng()), v = rng();
  return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v);
}

/**
 * Pick a move for the side to move in `g` at the given level.
 * `opts.timeMs` overrides the level's wall-clock cap; `opts.nodesOnly` ignores time (deterministic tests).
 */
export function chooseMove(
  g: Pick<ChessGame, 'startFen' | 'moves'>, levelId: string, rng: () => number,
  opts: { timeMs?: number; nodesOnly?: boolean } = {},
): BotChoice {
  const L = levelSpec(levelId);
  const { pos, history } = replay(g);
  const legal = pos.legalMoves();
  if (!legal.length) throw new Error('no legal moves');
  const out = (m: number, why: BotChoice['why'], score = 0, depth = 0, nodes = 0, pv: number[] = [m]): BotChoice => ({
    uci: pos.uci(m), score, depth, nodes, why, pv: uciLine(pos, pv),
  });
  if (legal.length === 1) return out(legal[0], 'only');

  if (L.random) {
    // Pip: notices mate in one only sometimes, likes captures a bit, otherwise random.
    if (rng() < (L.seeMate ?? 0)) {
      for (const m of legal) {
        pos.make(m);
        const mate = !!pos.variantWinner() || (pos.inCheck() && !pos.hasLegalMove());
        pos.unmake();
        if (mate) return out(m, 'mate');
      }
    }
    const caps = legal.filter((m) => pos.sq[mTo(m)] || mFlag(m) === F_EP);
    if (caps.length && rng() < 0.35) return out(caps[Math.floor(rng() * caps.length)], 'random');
    return out(legal[Math.floor(rng() * legal.length)], 'random');
  }

  if (L.book && g.moves.length < 12) {
    const b = bookMove(g.moves, rng, g.startFen);
    const m = b ? pos.parseUci(b, legal) : null;
    if (m != null) return out(m, 'book');
  }

  if (L.blunder && rng() < L.blunder) return out(legal[Math.floor(rng() * legal.length)], 'blunder');

  const r = searcher().search(pos, {
    maxDepth: L.depth, maxNodes: L.nodes, timeMs: opts.nodesOnly ? undefined : opts.timeMs ?? L.timeMs,
    history, allRoot: L.noise > 0,
  });
  if (L.noise > 0 && r.rootScores?.length) {
    let bm = r.move, bs = -Infinity, raw = r.score;
    for (const rs of r.rootScores) {
      // never "noise away" a forced mate we can see
      const s = Math.abs(rs.score) > MATE - 200 ? rs.score : rs.score + gauss(rng) * L.noise;
      if (s > bs) { bs = s; bm = rs.move; raw = rs.score; }
    }
    return out(bm, bm === r.move ? 'search' : 'noise', raw, r.depth, r.nodes, bm === r.move ? r.pv : [bm]);
  }
  return out(r.move, 'search', r.score, r.depth, r.nodes, r.pv);
}

/** Engine analysis of the side to move: best move, score and line (used for hints and explanations). */
export function analyse(g: Pick<ChessGame, 'startFen' | 'moves'>, opts: { timeMs?: number; maxNodes?: number; maxDepth?: number } = {}): BotChoice {
  const { pos, history } = replay(g);
  const legal = pos.legalMoves();
  if (!legal.length) return { uci: '', score: pos.inCheck() ? -MATE : 0, depth: 0, nodes: 0, pv: [], why: 'search' };
  const r = searcher().search(pos, {
    maxDepth: opts.maxDepth ?? ANALYSIS.depth, maxNodes: opts.maxNodes ?? ANALYSIS.nodes, timeMs: opts.timeMs ?? ANALYSIS.timeMs, history,
  });
  return { uci: pos.uci(r.move), score: r.score, depth: r.depth, nodes: r.nodes, pv: uciLine(pos, r.pv), why: 'search' };
}

function uciLine(pos: Position, line: number[]): string[] {
  const out: string[] = [];
  let made = 0;
  for (const m of line) {
    if (!pos.legalMoves().includes(m)) break;
    out.push(pos.uci(m));
    pos.make(m);
    made++;
  }
  while (made--) pos.unmake();
  return out;
}

/** Would the bot accept a draw offer? Yes if it is clearly worse (or the position is dead level late on). */
export function acceptsDraw(g: Pick<ChessGame, 'startFen' | 'moves'>, botColor: 'w' | 'b'): boolean {
  const { pos } = replay(g);
  const a = analyse(g, { timeMs: 400, maxNodes: 150_000 });
  const fromBot = (pos.side === 1) === (botColor === 'w') ? a.score : -a.score;
  if (fromBot <= -150) return true;
  return g.moves.length >= 80 && Math.abs(fromBot) <= 25;
}


// ---------------------------------------------------------------- puzzle / lesson helpers

/**
 * Best move for any FEN. `depth` searches exactly that deep (no time cap) when given; otherwise `timeMs`
 * (default 700 ms) and `maxNodes` cap it. Returns UCI, score (side to move's view, centipawns; mates ±(30000-plies)) and PV.
 */
export function bestMove(fen: string, opts: { depth?: number; timeMs?: number; maxNodes?: number } = {}): BotChoice {
  return analyse({ startFen: fen, moves: [] }, opts.depth
    ? { maxDepth: opts.depth, timeMs: opts.timeMs ?? 60_000, maxNodes: opts.maxNodes ?? 1e9 }
    : { timeMs: opts.timeMs, maxNodes: opts.maxNodes });
}

export interface MateSolution {
  /** every first move (UCI) that forces mate in <= n moves against any defence */
  moves: string[];
  /** a sample main line (UCI) against the most stubborn defence found */
  line: string[];
}

/**
 * Exact mate-in-N verifier (brute force with forced replies, no evaluation heuristics).
 * Returns the set of first moves that mate in at most `n` moves (the side to move mates) against
 * every defence, or null if there is no forced mate in n. Fast for n <= 3 in normal puzzle positions.
 * Pass `{ exact: true }` to require that no shorter mate exists (classic "mate in exactly n" puzzles).
 */
export function solveMate(fen: string, n: number, opts: { exact?: boolean; firstOnly?: boolean } = {}): MateSolution | null {
  const pos = Position.fromFen(fen);
  if (opts.exact && n > 1 && solveMate(fen, n - 1, { firstOnly: true })) return null;
  const memo = new Map<string, boolean>();
  // attacker to move: can mate in <= k ?
  const win = (k: number): boolean => {
    const key = `${pos.lo},${pos.hi},${k}`;
    const c = memo.get(key);
    if (c !== undefined) return c;
    let ok = false;
    const moves = pos.legalMoves();
    // checks first: they usually lead to mates fastest
    moves.sort((a, b) => givesCheck(pos, b) - givesCheck(pos, a));
    for (const m of moves) {
      pos.make(m);
      const r = defends(k);
      pos.unmake();
      if (r) { ok = true; break; }
    }
    memo.set(key, ok);
    return ok;
  };
  // defender to move after attacker's move: true if every defence loses (mated now or mate in k-1)
  const defends = (k: number): boolean => {
    const replies = pos.legalMoves();
    if (!replies.length) return pos.inCheck();
    if (k <= 1) return false;
    for (const r of replies) {
      pos.make(r);
      const w = win(k - 1);
      pos.unmake();
      if (!w) return false;
    }
    return true;
  };
  const sols: string[] = [];
  let line: string[] = [];
  for (const m of pos.legalMoves()) {
    pos.make(m);
    const ok = defends(n);
    pos.unmake();
    if (ok) {
      sols.push(pos.uci(m));
      if (!line.length) line = mateLine(pos, m, n, win);
      if (opts.firstOnly) break;
    }
  }
  return sols.length ? { moves: sols, line } : null;
}

function givesCheck(pos: Position, m: number): number {
  pos.make(m);
  const c = pos.inCheck() ? 1 : 0;
  pos.unmake();
  return c;
}

function mateLine(pos: Position, first: number, n: number, win: (k: number) => boolean): string[] {
  const line: string[] = [];
  let made = 0;
  let m: number | null = first;
  for (let k = n; m != null && k >= 1; k--) {
    line.push(pos.uci(m));
    pos.make(m); made++;
    const replies = pos.legalMoves();
    if (!replies.length || k === 1) break;
    // the stubborn defence: the reply after which mate takes longest (try shortest k first)
    let pick = replies[0], longest = -1;
    for (const r of replies) {
      pos.make(r);
      let need = k - 1;
      for (let j = 1; j < k - 1; j++) if (win(j)) { need = j; break; }
      pos.unmake();
      if (need > longest) { longest = need; pick = r; }
    }
    line.push(pos.uci(pick));
    pos.make(pick); made++;
    m = null;
    for (const a of pos.legalMoves()) {
      pos.make(a);
      const rs = pos.legalMoves();
      let ok: boolean;
      if (!rs.length) ok = pos.inCheck();
      else if (k - 1 <= 1) ok = false;
      else { ok = true; for (const r of rs) { pos.make(r); const w = win(k - 2); pos.unmake(); if (!w) { ok = false; break; } } }
      pos.unmake();
      if (ok) { m = a; break; }
    }
  }
  while (made--) pos.unmake();
  return line;
}

export { mFrom, mTo, R, B };
