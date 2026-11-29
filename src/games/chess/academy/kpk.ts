/**
 * King and pawn against king: an exact endgame table (retrograde analysis), built lazily one pawn file at a
 * time (about 50k positions per file, a few tens of milliseconds).
 *
 * Conventions: the table is built for White having the pawn. `probe` normalises any K+P v K position
 * (black pawn: flip the board and swap colours; e-h files: mirror). Promotion counts as a win when the new
 * queen cannot be taken at once (the same rule as the well-known KPK bitbases); stalemate and losing the
 * pawn are draws. Distances are in plies to a safe promotion, and strictly fall along the winning line,
 * so a bot that always picks the shortest win makes progress.
 */
import { Position, P, K, Q, R, mTo } from '../engine';

const WIN = 1, DRAW = 2, BAD = 3;
const adj = (a: number, b: number) => a !== b && Math.abs((a & 7) - (b & 7)) <= 1 && Math.abs((a >> 3) - (b >> 3)) <= 1;
const KING_STEPS: number[][] = [];
for (let s = 0; s < 64; s++) {
  KING_STEPS[s] = [];
  for (let t = 0; t < 64; t++) if (adj(s, t)) KING_STEPS[s].push(t);
}
const pawnHits = (p: number, t: number) => (t === p + 7 && (p & 7) > 0) || (t === p + 9 && (p & 7) < 7);

interface Table { res: Uint8Array; dist: Uint8Array }
const tables: (Table | undefined)[] = [];

/** index: stm (0 white, 1 black), pawn rank 1..6 (0-based), white king, black king; the file is fixed */
const idx = (stm: number, pr: number, wk: number, bk: number) => ((stm * 6 + (pr - 1)) * 64 + wk) * 64 + bk;

function build(file: number): Table {
  const N = 2 * 6 * 4096;
  const res = new Uint8Array(N), dist = new Uint8Array(N);
  // initial classification
  for (let stm = 0; stm < 2; stm++) for (let pr = 1; pr <= 6; pr++) {
    const p = pr * 8 + file;
    for (let wk = 0; wk < 64; wk++) for (let bk = 0; bk < 64; bk++) {
      const i = idx(stm, pr, wk, bk);
      if (wk === bk || adj(wk, bk) || wk === p || bk === p || (stm === 0 && pawnHits(p, bk))) { res[i] = BAD; continue; }
      if (stm === 1) {
        // black to move: can it take the pawn? any legal move at all?
        let any = false, take = false;
        for (const t of KING_STEPS[bk]) {
          if (adj(t, wk) || t === wk) continue;
          if (t === p) { if (!adj(p, wk)) take = true; continue; }
          if (pawnHits(p, t)) continue;
          any = true;
        }
        if (take) res[i] = DRAW;
        else if (!any) { if (pawnHits(p, bk)) { res[i] = WIN; dist[i] = 0; } else res[i] = DRAW; }
      } else if (pr === 6) {
        const q = p + 8;
        if (q !== wk && q !== bk && (!adj(bk, q) || adj(wk, q))) { res[i] = WIN; dist[i] = 1; }
      }
    }
  }
  // iterate to a fixed point
  let changed = true;
  while (changed) {
    changed = false;
    for (let stm = 0; stm < 2; stm++) for (let pr = 1; pr <= 6; pr++) {
      const p = pr * 8 + file;
      for (let wk = 0; wk < 64; wk++) for (let bk = 0; bk < 64; bk++) {
        const i = idx(stm, pr, wk, bk);
        if (res[i]) continue;
        if (stm === 0) {
          let best = 999;
          for (const t of KING_STEPS[wk]) {
            if (t === p || adj(t, bk)) continue;
            const j = idx(1, pr, t, bk);
            if (res[j] === WIN && dist[j] + 1 < best) best = dist[j] + 1;
          }
          const one = p + 8;
          if (pr < 6 && one !== wk && one !== bk) {
            const j = idx(1, pr + 1, wk, bk);
            if (res[j] === WIN && dist[j] + 1 < best) best = dist[j] + 1;
            const two = p + 16;
            if (pr === 1 && two !== wk && two !== bk) {
              const j2 = idx(1, 3, wk, bk);
              if (res[j2] === WIN && dist[j2] + 1 < best) best = dist[j2] + 1;
            }
          }
          if (best < 999) { res[i] = WIN; dist[i] = Math.min(255, best); changed = true; }
        } else {
          let worst = -1, draw = false, unknown = false;
          for (const t of KING_STEPS[bk]) {
            if (t === wk || adj(t, wk) || t === p || pawnHits(p, t)) continue;
            const j = idx(0, pr, wk, t);
            const r = res[j];
            if (r === DRAW) { draw = true; break; }
            if (r === WIN) { if (dist[j] > worst) worst = dist[j]; } else if (r !== BAD) unknown = true;
          }
          if (draw) { res[i] = DRAW; changed = true; }
          else if (!unknown && worst >= 0) { res[i] = WIN; dist[i] = Math.min(255, worst + 1); changed = true; }
        }
      }
    }
  }
  for (let i = 0; i < N; i++) if (!res[i]) res[i] = DRAW;
  return { res, dist };
}

function table(file: number): Table {
  return (tables[file] ??= build(file));
}

export interface KpkProbe {
  /** 'win' = the side with the pawn wins with best play; 'draw' otherwise */
  result: 'win' | 'draw';
  /** plies to a safe promotion (wins only) */
  dist: number;
  /** colour of the side with the pawn */
  strong: 'w' | 'b';
}

/** true if the position is exactly king and one pawn against a bare king */
export function isKpk(pos: Position): boolean {
  let pawns = 0, other = 0;
  for (let s = 0; s < 64; s++) {
    const a = Math.abs(pos.sq[s]);
    if (a === P) pawns++;
    else if (a && a !== K) other++;
  }
  return pawns === 1 && other === 0;
}

/**
 * Exact result of a K+P v K position, or of a position just after promotion (K+Q/R v K counts as a win
 * unless the new piece hangs or it is stalemate; K+B/N v K and K v K are draws). Returns null otherwise.
 */
export function probe(pos: Position): KpkProbe | null {
  let pawn = -1, extra = -1;
  for (let s = 0; s < 64; s++) {
    const a = Math.abs(pos.sq[s]);
    if (!a || a === K) continue;
    if (a === P) { if (pawn >= 0) return null; pawn = s; } else { if (extra >= 0) return null; extra = s; }
  }
  if (pawn >= 0 && extra >= 0) return null;
  if (pawn < 0) {
    if (extra < 0) return { result: 'draw', dist: 0, strong: 'w' };
    const code = pos.sq[extra];
    const strong = code > 0 ? 'w' : 'b';
    const a = Math.abs(code);
    if (a !== Q && a !== R) return { result: 'draw', dist: 0, strong };
    if (!pos.hasLegalMove()) return { result: pos.inCheck() ? 'win' : 'draw', dist: 0, strong };
    const weakToMove = (pos.side === 1) !== (strong === 'w');
    if (weakToMove) {
      const strongK = pos.kings[strong === 'w' ? 0 : 1], weakK = pos.kings[strong === 'w' ? 1 : 0];
      if (adj(weakK, extra) && !adj(strongK, extra)) return { result: 'draw', dist: 0, strong };
    }
    return { result: 'win', dist: 0, strong };
  }
  const strong = pos.sq[pawn] > 0 ? 'w' : 'b';
  let wk = pos.kings[0], bk = pos.kings[1], p = pawn, stm = pos.side === 1 ? 0 : 1;
  if (strong === 'b') { const t = wk; wk = bk ^ 56; bk = t ^ 56; p ^= 56; stm ^= 1; }
  if ((p & 7) > 3) { wk ^= 7; bk ^= 7; p ^= 7; }
  const T = table(p & 7);
  const i = idx(stm, p >> 3, wk, bk);
  const r = T.res[i];
  if (r === BAD) return null;
  return { result: r === WIN ? 'win' : 'draw', dist: T.dist[i], strong };
}

export interface KpkMove { uci: string; result: 'win' | 'draw'; dist: number }

/** every legal move in a K+P v K position with its exact outcome (from the pawn side's point of view) */
export function rateMoves(fen: string): KpkMove[] {
  const pos = Position.fromFen(fen);
  const out: KpkMove[] = [];
  for (const m of pos.legalMoves()) {
    pos.make(m);
    const pr = probe(pos);
    pos.unmake();
    if (pr) out.push({ uci: pos.uci(m), result: pr.result, dist: pr.dist });
  }
  return out;
}

/**
 * Perfect-play move for the side to move: the pawn side picks the quickest win (or any draw if it has no
 * win); the defender picks a drawing move, or else the slowest loss. Ties are broken by `rng`.
 */
export function kpkBestMove(fen: string, rng: () => number = Math.random): string | null {
  const pos = Position.fromFen(fen);
  const me = probe(pos);
  const moves = rateMoves(fen);
  if (!me || !moves.length) return null;
  const strongToMove = (pos.side === 1) === (me.strong === 'w');
  let pool: KpkMove[];
  if (strongToMove) {
    const wins = moves.filter((m) => m.result === 'win');
    if (wins.length) {
      const d = Math.min(...wins.map((m) => m.dist));
      pool = wins.filter((m) => m.dist === d);
      // promote to a queen when promoting
      const q = pool.filter((m) => m.uci.length < 5 || m.uci[4] === 'q');
      if (q.length) pool = q;
    } else pool = moves.filter((m) => m.uci.length < 5 || m.uci[4] === 'q');
  } else {
    const draws = moves.filter((m) => m.result === 'draw');
    if (draws.length) {
      // prefer taking the pawn, then staying close to it
      const takes = draws.filter((m) => { const t = Position.fromFen(fen); const mm = t.parseUci(m.uci)!; return t.sq[mTo(mm)] !== 0; });
      pool = takes.length ? takes : draws;
    } else {
      const d = Math.max(...moves.map((m) => m.dist));
      pool = moves.filter((m) => m.dist === d);
    }
  }
  if (!pool.length) pool = moves;
  return pool[Math.floor(rng() * pool.length)].uci;
}
