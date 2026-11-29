/**
 * Checkers opponents: negamax alpha-beta with iterative deepening, a transposition table,
 * capture extensions (no quiet "horizon" while a jump is pending) and a hand-tuned evaluation:
 * material (kings worth more), trading down when ahead, back-rank guard, centre control,
 * mobility, advancement/tempo in the endgame, and king hunting / double-corner defence.
 */
import { generate, hasCapture, posKey, rowOf, colOf, NB, dirsFor, type CkState, type RawMove } from './engine';

export type CkLevel = 'pip' | 'thimble' | 'crowe' | 'vicar' | 'oracle';
export const LEVEL_IDS: CkLevel[] = ['pip', 'thimble', 'crowe', 'vicar', 'oracle'];

interface Cfg { depth: number; timeMs: number; mistake: number; noise: number }
const CFG: Record<CkLevel, Cfg> = {
  pip: { depth: 1, timeMs: 0, mistake: 0.4, noise: 60 },
  thimble: { depth: 3, timeMs: 0, mistake: 0.12, noise: 25 },
  crowe: { depth: 6, timeMs: 0, mistake: 0.02, noise: 8 },
  vicar: { depth: 10, timeMs: 450, mistake: 0, noise: 0 },
  oracle: { depth: 40, timeMs: 1300, mistake: 0, noise: 0 },
};

// ---- zobrist ----
const Z1 = new Int32Array(32 * 5), Z2 = new Int32Array(32 * 5);
{
  let x = 0x2545f491;
  const r = () => { x ^= x << 13; x ^= x >>> 17; x ^= x << 5; return x | 0; };
  for (let i = 0; i < Z1.length; i++) { Z1[i] = r(); Z2[i] = r(); }
}
const pIdx = (v: number) => (v === 1 ? 0 : v === 2 ? 1 : v === -1 ? 2 : 3);
const SIDE1 = 0x5bd1e995 | 0, SIDE2 = 0x1b873593 | 0;

const TT_BITS = 18;
const TT_SIZE = 1 << TT_BITS;
const ttK1 = new Int32Array(TT_SIZE), ttK2 = new Int32Array(TT_SIZE);
const ttDepth = new Int8Array(TT_SIZE), ttFlag = new Int8Array(TT_SIZE), ttScore = new Int16Array(TT_SIZE);
const ttMoveFrom = new Int8Array(TT_SIZE), ttMoveTo = new Int8Array(TT_SIZE);
const EXACT = 1, LOWER = 2, UPPER = 3;

const WIN = 30000;

// ---- evaluation (from dark's point of view) ----
const CENTRE = new Int8Array(32);
for (let i = 0; i < 32; i++) {
  const r = rowOf(i), c = colOf(i);
  CENTRE[i] = (r >= 2 && r <= 5 && c >= 2 && c <= 5 ? 4 : 0) + (r >= 3 && r <= 4 && c >= 2 && c <= 5 ? 3 : 0);
}
// double corners: squares 1 & 5 (idx 0,4) and 28 & 32 (idx 27,31)
const DOUBLE_CORNER = new Set([0, 4, 27, 31]);

export function evaluate(b: Int8Array | number[]): number {
  let dm = 0, dk = 0, lm = 0, lk = 0;
  let pos = 0;
  let dAdv = 0, lAdv = 0;
  let dMob = 0, lMob = 0;
  for (let i = 0; i < 32; i++) {
    const v = b[i];
    if (!v) continue;
    const r = rowOf(i);
    if (v === 1) { dm++; pos += CENTRE[i]; dAdv += r; }
    else if (v === -1) { lm++; pos -= CENTRE[i]; lAdv += 7 - r; }
    else if (v === 2) { dk++; pos += CENTRE[i] * 1.5; }
    else { lk++; pos -= CENTRE[i] * 1.5; }
    const dirs = dirsFor(v);
    let mob = 0;
    for (let k = 0; k < dirs.length; k++) { const t = NB[i * 4 + dirs[k]]; if (t >= 0 && b[t] === 0) mob++; }
    if (v > 0) dMob += mob; else lMob += mob;
  }
  if (dm + dk === 0) return -WIN;
  if (lm + lk === 0) return WIN;
  return Math.round(evalBody(b, dm, dk, lm, lk, pos, dAdv, lAdv, dMob, lMob));
}
function evalBody(b: Int8Array | number[], dm: number, dk: number, lm: number, lk: number, pos: number, dAdv: number, lAdv: number, dMob: number, lMob: number): number {
  const total = dm + dk + lm + lk;
  const dMat = dm * 100 + dk * 140, lMat = lm * 100 + lk * 140;
  let s = dMat - lMat;
  // when ahead, trading down helps: scale the lead by how empty the board is
  s += Math.round(((dMat - lMat) * (24 - total)) / 48);
  s += pos;
  s += (dMob - lMob) * 2;
  // back-rank guard while the opponent has no king yet (dark home row 0, light home row 7)
  if (lk === 0) { if (b[0] === 1) s += 9; if (b[2] === 1) s += 9; if (b[1] === 1) s += 4; if (b[3] === 1) s += 2; }
  if (dk === 0) { if (b[31] === -1) s -= 9; if (b[29] === -1) s -= 9; if (b[30] === -1) s -= 4; if (b[28] === -1) s -= 2; }
  // endgame: advance men toward the crown (tempo), kings hunt or hide
  if (total <= 12) {
    s += (dAdv - lAdv) * 2;
    if (dMat > lMat + 50) s += kingHunt(b, 1);
    else if (lMat > dMat + 50) s -= kingHunt(b, -1);
  }
  return s;
}

/** stronger side's kings want to be near enemy pieces; weaker side likes double corners */
function kingHunt(b: Int8Array | number[], sign: number): number {
  let s = 0;
  for (let i = 0; i < 32; i++) {
    const v = b[i];
    if (v * sign === 2) {
      let best = 14;
      for (let j = 0; j < 32; j++) if (b[j] * sign < 0) best = Math.min(best, Math.max(Math.abs(rowOf(i) - rowOf(j)), Math.abs(colOf(i) - colOf(j))));
      s += (7 - best) * 3;
    } else if (v * sign < 0 && DOUBLE_CORNER.has(i)) s -= 8;
  }
  return s;
}

// ---- search ----
class Abort extends Error {}

class Searcher {
  b: Int8Array;
  h1 = 0; h2 = 0;
  side: 0 | 1;
  nodes = 0;
  deadline = Infinity;
  constructor(state: CkState) {
    this.b = Int8Array.from(state.board);
    this.side = state.turn;
    for (let i = 0; i < 32; i++) if (this.b[i]) { this.h1 ^= Z1[i * 5 + pIdx(this.b[i])]; this.h2 ^= Z2[i * 5 + pIdx(this.b[i])]; }
    if (this.side) { this.h1 ^= SIDE1; this.h2 ^= SIDE2; }
  }
  private toggle(i: number, v: number) { const k = i * 5 + pIdx(v); this.h1 ^= Z1[k]; this.h2 ^= Z2[k]; }
  make(m: RawMove): number[] {
    const b = this.b;
    const from = m.path[0], to = m.path[m.path.length - 1];
    const v = b[from];
    const undo = [from, v, to];
    this.toggle(from, v); b[from] = 0;
    for (const c of m.caps) { undo.push(c, b[c]); this.toggle(c, b[c]); b[c] = 0; }
    const nv = m.crown ? 2 * Math.sign(v) : v;
    b[to] = nv; this.toggle(to, nv);
    this.side = (1 - this.side) as 0 | 1; this.h1 ^= SIDE1; this.h2 ^= SIDE2;
    return undo;
  }
  unmake(u: number[]) {
    const b = this.b;
    const [from, v, to] = u;
    this.toggle(to, b[to]); b[to] = 0;
    for (let i = 3; i < u.length; i += 2) { b[u[i]] = u[i + 1]; this.toggle(u[i], u[i + 1]); }
    b[from] = v; this.toggle(from, v);
    this.side = (1 - this.side) as 0 | 1; this.h1 ^= SIDE1; this.h2 ^= SIDE2;
  }
  evalSide(): number {
    const e = evaluate(this.b);
    return this.side === 0 ? e : -e;
  }

  negamax(depth: number, alpha: number, beta: number, ply: number): number {
    if ((++this.nodes & 2047) === 0 && Date.now() > this.deadline) throw new Abort();
    const captureNow = hasCapture(this.b, this.side);
    // capture extension: never stand pat with a jump pending
    if (depth <= 0 && !captureNow) return this.evalSide();
    if (ply > 60) return this.evalSide();
    const moves = generate(this.b, this.side);
    if (!moves.length) return -WIN + ply;

    const slot = (this.h1 ^ Math.imul(this.h2, 0x9e3779b1)) & (TT_SIZE - 1);
    let ttFrom = -1, ttTo = -1;
    const a0 = alpha;
    if (ttK1[slot] === this.h1 && ttK2[slot] === this.h2) {
      ttFrom = ttMoveFrom[slot]; ttTo = ttMoveTo[slot];
      if (ttDepth[slot] >= depth) {
        const sc = ttScore[slot], f = ttFlag[slot];
        if (f === EXACT) return sc;
        if (f === LOWER && sc >= beta) return sc;
        if (f === UPPER && sc <= alpha) return sc;
      }
    }
    // ordering: TT move, then bigger captures, crowning, centre
    if (moves.length > 1) {
      const key = (m: RawMove) => (m.path[0] === ttFrom && m.path[m.path.length - 1] === ttTo ? 1000 : 0) + m.caps.length * 50 + (m.crown ? 30 : 0) + CENTRE[m.path[m.path.length - 1]];
      moves.sort((x, y) => key(y) - key(x));
    }
    let best = -Infinity, bestM = moves[0];
    for (const m of moves) {
      const u = this.make(m);
      // a single forced reply does not cost depth
      const sc = -this.negamax(moves.length === 1 ? depth : depth - 1, -beta, -alpha, ply + 1);
      this.unmake(u);
      if (sc > best) { best = sc; bestM = m; }
      if (sc > alpha) alpha = sc;
      if (alpha >= beta) break;
    }
    ttK1[slot] = this.h1; ttK2[slot] = this.h2;
    ttDepth[slot] = Math.max(-1, Math.min(100, depth));
    ttScore[slot] = Math.max(-32000, Math.min(32000, best));
    ttFlag[slot] = best <= a0 ? UPPER : best >= beta ? LOWER : EXACT;
    ttMoveFrom[slot] = bestM.path[0]; ttMoveTo[slot] = bestM.path[bestM.path.length - 1];
    return best;
  }
}

export interface Scored { move: RawMove; score: number }

/** Iterative deepening at the root; the first entry is the best move, later scores may be upper bounds. */
export function scoreMoves(state: CkState, depth: number, timeMs: number): { scored: Scored[]; depth: number } {
  const roots = generate(state.board, state.turn);
  const S = new Searcher(state);
  let result: Scored[] = roots.map((m) => ({ move: m, score: 0 }));
  if (roots.length <= 1) return { scored: result, depth: 0 };
  const start = Date.now();
  S.deadline = timeMs ? start + timeMs : Infinity;
  let done = 0;
  for (let d = 1; d <= depth; d++) {
    try {
      const out: Scored[] = [];
      let alpha = -Infinity;
      // principal ordering: previous best first
      for (const r of result) {
        const u = S.make(r.move);
        // narrow window for everything after the first; re-search if it might be better
        let sc: number;
        if (alpha === -Infinity) sc = -S.negamax(d - 1, -Infinity, Infinity, 1);
        else {
          sc = -S.negamax(d - 1, -alpha - 1, -alpha, 1);
          if (sc > alpha) sc = -S.negamax(d - 1, -Infinity, -alpha, 1);
          // failed low: only an upper bound, so keep it strictly below the best
          else sc = Math.min(sc, alpha) - 0.5;
        }
        S.unmake(u);
        out.push({ move: r.move, score: sc });
        if (sc > alpha) alpha = sc;
      }
      out.sort((a, b) => b.score - a.score);
      result = out;
      done = d;
      if (Math.abs(result[0].score) > WIN - 200) break; // a forced result is found
      if (timeMs && Date.now() - start > timeMs * 0.5) break; // the next iteration would not finish
    } catch (e) {
      if (!(e instanceof Abort)) throw e;
      break;
    }
  }
  return { scored: result, depth: done };
}

/** Full-window scores for every move (slower; used for noisy weak bots and hints). */
export function exactScores(state: CkState, depth: number): Scored[] {
  const roots = generate(state.board, state.turn);
  const S = new Searcher(state);
  return roots
    .map((m) => { const u = S.make(m); const sc = -S.negamax(depth - 1, -Infinity, Infinity, 1); S.unmake(u); return { move: m, score: sc }; })
    .sort((a, b) => b.score - a.score);
}

export function chooseMove(state: CkState, level: CkLevel, rng: () => number): RawMove {
  const cfg = CFG[level] ?? CFG.crowe;
  const moves = generate(state.board, state.turn);
  if (moves.length === 1) return moves[0];
  if (rng() < cfg.mistake) return moves[Math.floor(rng() * moves.length)];
  if (cfg.noise) {
    const sc = exactScores(state, cfg.depth).map((x) => ({ ...x, score: x.score + (rng() - 0.5) * 2 * cfg.noise }));
    sc.sort((a, b) => b.score - a.score);
    return sc[0].move;
  }
  const { scored } = scoreMoves(state, cfg.depth, cfg.timeMs);
  const top = scored.filter((x) => x.score === scored[0].score);
  let pick = top[Math.floor(rng() * top.length)];
  // when ahead, steer away from repeating positions (a third repetition would only draw)
  if (pick.score > 30 && repeats(state, pick.move)) {
    const alt = scored.find((x) => x.score >= pick.score - 40 && !repeats(state, x.move));
    if (alt) pick = alt;
  }
  return pick.move;
}

function repeats(state: CkState, m: RawMove): boolean {
  if (m.caps.length || Math.abs(state.board[m.path[0]]) === 1) return false;
  const b = state.board.slice();
  const v = b[m.path[0]];
  b[m.path[0]] = 0;
  b[m.path[m.path.length - 1]] = v;
  return (state.seen[posKey(b, 1 - state.turn)] ?? 0) >= 1;
}

/** Would the bot in `botSeat` accept a draw offer? It looks a few moves ahead and accepts if it is not better. */
export function acceptsDraw(state: CkState, botSeat: 0 | 1, level: CkLevel): boolean {
  const cfg = CFG[level] ?? CFG.crowe;
  if (state.ply < 20) return false;
  const { scored } = scoreMoves(state, Math.min(cfg.depth, 8), 300);
  const best = scored[0]?.score ?? 0; // from the side to move
  const botEval = state.turn === botSeat ? best : -best;
  return botEval <= 25;
}

export { WIN };

// ---------------- hints ----------------

export type CkWhy = 'only' | 'must-capture' | 'multi' | 'crown' | 'shot' | 'safe' | 'trade' | 'king' | 'centre' | 'back-rank';
export interface CkHint { path: number[]; why: CkWhy; caps: number; others?: number }

function after(state: CkState, m: RawMove): Int8Array {
  const b = Int8Array.from(state.board);
  const v = b[m.path[0]];
  b[m.path[0]] = 0;
  for (const c of m.caps) b[c] = 0;
  b[m.path[m.path.length - 1]] = m.crown ? 2 * Math.sign(v) : v;
  return b;
}
const material = (b: ArrayLike<number>, sign: number) => {
  let s = 0;
  for (let i = 0; i < 32; i++) { const v = b[i] * sign; if (v === 1) s += 100; else if (v === 2) s += 140; else if (v < 0) s -= v === -1 ? 100 : 140; }
  return s;
};

/** Best move for the side to move, with the reason in a form the UI turns into words. */
export function suggest(state: CkState, timeMs = 700): CkHint {
  const moves = generate(state.board, state.turn);
  const { scored } = moves.length > 1 ? scoreMoves(state, 30, timeMs) : { scored: moves.map((m) => ({ move: m, score: 0 })) };
  const best = scored[0].move;
  const opp = (1 - state.turn) as 0 | 1;
  const sign = state.turn === 0 ? 1 : -1;
  const base: CkHint = { path: best.path, why: 'centre', caps: best.caps.length };
  if (moves.length === 1) return { ...base, why: best.caps.length ? 'must-capture' : 'only' };
  if (best.caps.length >= 2) return { ...base, why: 'multi' };
  if (best.crown) return { ...base, why: 'crown' };
  // a shot: material gained by force a few moves deep, more than what is on the board now
  if (scored[0].score - (material(state.board, sign)) >= 80 && !best.caps.length) return { ...base, why: 'shot' };
  if (best.caps.length) return { ...base, why: 'must-capture' };
  const b2 = after(state, best);
  // offering an exchange
  if (hasCapture(b2, opp)) return { ...base, why: 'trade' };
  // other moves hang a piece?
  let hanging = 0;
  for (const m of moves) if (m !== best && hasCapture(after(state, m), opp)) hanging++;
  if (hanging >= Math.max(1, Math.floor(moves.length / 3))) return { ...base, why: 'safe', others: hanging };
  if (Math.abs(state.board[best.path[0]]) === 2) return { ...base, why: 'king' };
  const fromRow = rowOf(best.path[0]);
  if ((sign > 0 && fromRow !== 0) || (sign < 0 && fromRow !== 7)) {
    const backMoves = moves.filter((m) => rowOf(m.path[0]) === (sign > 0 ? 0 : 7));
    if (backMoves.length) return { ...base, why: 'back-rank' };
  }
  return base;
}
