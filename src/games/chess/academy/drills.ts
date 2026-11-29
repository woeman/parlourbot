/**
 * Piece drills on a board without kings (pure logic).
 *
 *  - reach / collect: move one white piece onto every star square. Black "guards" never move; you may not
 *    land on a guard, or on any square a guard attacks. Sliders are blocked by guards.
 *  - sweep: capture every black piece with one white piece. Black pieces never move, but you may not land
 *    on a square defended by another black piece (including capturing a defended one).
 *
 * `solveDrill` is an exact breadth-first search over (square, targets left), so every level's par is proven.
 * `makeDrill` builds levels from a seed; the tests rebuild and re-solve every level.
 */
import { mulberry32 } from '@/core/rng';
import { RAYS, KNIGHT_TARGETS, KING_TARGETS, sqName, sqIndex, type PieceType, type Sq } from '../engine';

export type DrillPiece = 'n' | 'b' | 'r' | 'q' | 'k';
export interface Foe { sq: Sq; type: PieceType }
export interface DrillSpec {
  mode: 'collect' | 'sweep';
  piece: DrillPiece;
  start: Sq;
  /** collect: star squares. sweep: ignored (the foes are the targets) */
  stars: Sq[];
  foes: Foe[];
  /** fewest moves (proven by solveDrill) */
  par: number;
}

const dirsOf = (p: PieceType) => (p === 'b' ? [4, 5, 6, 7] : p === 'r' ? [0, 1, 2, 3] : [0, 1, 2, 3, 4, 5, 6, 7]);

/** squares attacked by a black piece of type t on s, with `occ` blocking sliders */
function foeAttacks(t: PieceType, s: number, occ: (i: number) => boolean): number[] {
  if (t === 'p') {
    const f = s & 7, out: number[] = [];
    if (s - 9 >= 0 && f > 0) out.push(s - 9);
    if (s - 7 >= 0 && f < 7) out.push(s - 7);
    return out;
  }
  if (t === 'n') return KNIGHT_TARGETS[s];
  if (t === 'k') return KING_TARGETS[s];
  const out: number[] = [];
  for (const d of dirsOf(t)) for (const x of RAYS[d][s]) { out.push(x); if (occ(x)) break; }
  return out;
}

/** destinations of the white piece from s; `occ` = squares holding foes */
export function pieceMoves(piece: DrillPiece, s: number, occ: (i: number) => boolean): number[] {
  if (piece === 'n') return KNIGHT_TARGETS[s];
  if (piece === 'k') return KING_TARGETS[s];
  const out: number[] = [];
  for (const d of dirsOf(piece)) for (const x of RAYS[d][s]) { out.push(x); if (occ(x)) break; }
  return out;
}

/** the drill's state as the player plays */
export interface DrillState { at: Sq; left: Sq[]; foes: Foe[]; moves: number }

export function initDrill(spec: DrillSpec): DrillState {
  return { at: spec.start, left: spec.mode === 'collect' ? spec.stars.slice() : spec.foes.map((f) => f.sq), foes: spec.foes.slice(), moves: 0 };
}

/** squares the black pieces currently attack */
export function dangerSquares(st: { foes: Foe[] }): Set<Sq> {
  const occ = new Set(st.foes.map((f) => sqIndex(f.sq)));
  const out = new Set<Sq>();
  for (const f of st.foes) for (const t of foeAttacks(f.type, sqIndex(f.sq), (i) => occ.has(i))) out.add(sqName(t));
  return out;
}

/** the black pieces guarding `sq` (a foe standing on `sq` itself is treated as captured) */
export function guardsOf(st: { foes: Foe[] }, sq: Sq): Foe[] {
  const rest = st.foes.filter((f) => f.sq !== sq);
  const occ = new Set(rest.map((f) => sqIndex(f.sq)));
  const t = sqIndex(sq);
  return rest.filter((f) => foeAttacks(f.type, sqIndex(f.sq), (i) => occ.has(i)).includes(t));
}

/** legal destinations right now, with why the others are refused */
export function drillTargets(spec: DrillSpec, st: DrillState): { ok: Sq[]; unsafe: Sq[] } {
  const occ = new Set(st.foes.map((f) => sqIndex(f.sq)));
  const ok: Sq[] = [], unsafe: Sq[] = [];
  for (const t of pieceMoves(spec.piece, sqIndex(st.at), (i) => occ.has(i))) {
    const name = sqName(t);
    const isFoe = occ.has(t);
    if (isFoe && spec.mode === 'collect') continue;
    // attacks after the move: a captured foe no longer defends anything
    const rest = isFoe ? st.foes.filter((f) => f.sq !== name) : st.foes;
    if (dangerSquares({ foes: rest }).has(name)) unsafe.push(name);
    else ok.push(name);
  }
  return { ok, unsafe };
}

export function applyDrill(spec: DrillSpec, st: DrillState, to: Sq): DrillState {
  const foes = spec.mode === 'sweep' ? st.foes.filter((f) => f.sq !== to) : st.foes;
  return { at: to, foes, left: st.left.filter((s) => s !== to), moves: st.moves + 1 };
}

/** exact fewest-moves solution, or null if impossible. Returns the path of squares (excluding the start). */
export function solveDrill(spec: Omit<DrillSpec, 'par'>): Sq[] | null {
  const targets = spec.mode === 'collect' ? spec.stars : spec.foes.map((f) => f.sq);
  const n = targets.length;
  if (n > 12) throw new Error('too many targets');
  const full = (1 << n) - 1;
  const tIndex = new Map(targets.map((t, i) => [sqIndex(t), i]));
  const start = sqIndex(spec.start);
  const seen = new Int32Array(64 << n).fill(-1);
  const key = (s: number, mask: number) => (mask << 6) | s;
  const q: number[] = [key(start, 0)];
  seen[q[0]] = -2;
  for (let h = 0; h < q.length; h++) {
    const k = q[h];
    const s = k & 63, mask = k >> 6;
    if (mask === full) {
      const path: Sq[] = [];
      let cur = k;
      while (seen[cur] !== -2) { path.push(sqName(cur & 63)); cur = seen[cur]; }
      return path.reverse();
    }
    // foes still on the board
    const foes = spec.mode === 'sweep' ? spec.foes.filter((_, i) => !(mask & (1 << i))) : spec.foes;
    const occ = new Set(foes.map((f) => sqIndex(f.sq)));
    for (const t of pieceMoves(spec.piece, s, (i) => occ.has(i))) {
      const isFoe = occ.has(t);
      if (isFoe && spec.mode === 'collect') continue;
      const rest = isFoe ? foes.filter((f) => sqIndex(f.sq) !== t) : foes;
      const occ2 = new Set(rest.map((f) => sqIndex(f.sq)));
      let danger = false;
      for (const f of rest) if (foeAttacks(f.type, sqIndex(f.sq), (i) => occ2.has(i)).includes(t)) { danger = true; break; }
      if (danger) continue;
      const ti = tIndex.get(t);
      const nm = ti != null ? mask | (1 << ti) : mask;
      const nk = key(t, nm);
      if (seen[nk] !== -1) continue;
      seen[nk] = k;
      q.push(nk);
    }
  }
  return null;
}

export interface DrillRecipe {
  mode: 'collect' | 'sweep';
  piece: DrillPiece;
  /** number of stars (collect) or foes to capture (sweep) */
  targets: number;
  /** extra guards (collect only) */
  guards: number;
  guardTypes?: PieceType[];
  foeTypes?: PieceType[];
  /** par must fall in [min, max] */
  par: [number, number];
}

/** build a level from a recipe and a seed; tries successive seeds until one fits. Deterministic. */
export function makeDrill(r: DrillRecipe, seed: number): DrillSpec {
  for (let k = 0; k < 4000; k++) {
    const rng = mulberry32(seed * 7919 + k);
    const used = new Set<number>();
    const pickSq = (ok: (i: number) => boolean = () => true) => {
      for (let i = 0; i < 100; i++) { const s = Math.floor(rng() * 64); if (!used.has(s) && ok(s)) { used.add(s); return s; } }
      return -1;
    };
    const start = pickSq();
    const light = ((start >> 3) + (start & 7)) % 2;
    const sameColour = (i: number) => r.piece !== 'b' || ((i >> 3) + (i & 7)) % 2 === light;
    const foes: Foe[] = [];
    const stars: Sq[] = [];
    const notPawnRank = (i: number) => (i >> 3) > 0 && (i >> 3) < 7;
    if (r.mode === 'collect') {
      for (let i = 0; i < r.guards; i++) {
        const t = (r.guardTypes ?? ['p'])[Math.floor(rng() * (r.guardTypes ?? ['p']).length)];
        const s = pickSq((x) => t !== 'p' || notPawnRank(x));
        if (s >= 0) foes.push({ sq: sqName(s), type: t });
      }
      for (let i = 0; i < r.targets; i++) { const s = pickSq(sameColour); if (s >= 0) stars.push(sqName(s)); }
    } else {
      for (let i = 0; i < r.targets; i++) {
        const t = (r.foeTypes ?? ['p'])[Math.floor(rng() * (r.foeTypes ?? ['p']).length)];
        const s = pickSq((x) => sameColour(x) && (t !== 'p' || notPawnRank(x)));
        if (s >= 0) foes.push({ sq: sqName(s), type: t });
      }
    }
    const spec = { mode: r.mode, piece: r.piece, start: sqName(start), stars, foes };
    // start and stars must be safe
    const danger = dangerSquares(spec);
    if (danger.has(spec.start) || stars.some((s) => danger.has(s))) continue;
    if (r.mode === 'sweep' && foes.length !== r.targets) continue;
    if (r.mode === 'collect' && stars.length !== r.targets) continue;
    const path = solveDrill(spec);
    if (!path || path.length < r.par[0] || path.length > r.par[1]) continue;
    return { ...spec, par: path.length };
  }
  throw new Error('no drill found for recipe');
}

/** 1-3 stars from moves used and whether a hint was taken */
export function drillStars(par: number, moves: number, hinted: boolean): number {
  const s = moves <= par ? 3 : moves <= par + Math.max(1, Math.floor(par / 4)) ? 2 : 1;
  return hinted ? Math.min(2, s) : s;
}
