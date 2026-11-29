/**
 * "Find the hidden queen": a black queen hides on an empty square. Some empty squares carry a clue:
 * "attacked" (the queen could move there) or "safe" (she cannot). White pieces on the board block her lines.
 * Exactly one empty square fits every clue; the generator proves it, and the tests check it again.
 */
import { mulberry32 } from '@/core/rng';
import { RAYS, sqName, sqIndex, type PieceType, type Sq } from '../engine';

export interface Clue { sq: Sq; hit: boolean }
export interface HiddenQueenSpec {
  blockers: { sq: Sq; type: PieceType }[];
  clues: Clue[];
  queen: Sq;
}

/** squares a queen on q attacks, with `blocked` squares stopping her (she may land on them) */
export function queenSees(q: number, blocked: (i: number) => boolean): Set<number> {
  const out = new Set<number>();
  for (let d = 0; d < 8; d++) for (const t of RAYS[d][q]) { out.add(t); if (blocked(t)) break; }
  return out;
}

/** empty, unclued squares where the queen could be, given the clues */
export function candidates(spec: Pick<HiddenQueenSpec, 'blockers' | 'clues'>, ruledOut: Sq[] = []): Sq[] {
  const occ = new Set(spec.blockers.map((b) => sqIndex(b.sq)));
  const clued = new Set(spec.clues.map((c) => c.sq));
  const out: Sq[] = [];
  for (let s = 0; s < 64; s++) {
    const n = sqName(s);
    if (occ.has(s) || clued.has(n) || ruledOut.includes(n)) continue;
    const sees = queenSees(s, (i) => occ.has(i));
    if (spec.clues.every((c) => sees.has(sqIndex(c.sq)) === c.hit)) out.push(n);
  }
  return out;
}

export interface HiddenRecipe { blockers: number; types?: PieceType[]; maxClues: number; minClues?: number }

export function makeHiddenQueen(r: HiddenRecipe, seed: number): HiddenQueenSpec {
  for (let k = 0; k < 2000; k++) {
    const rng = mulberry32(seed * 104729 + k);
    const used = new Set<number>();
    const blockers: { sq: Sq; type: PieceType }[] = [];
    const types = r.types ?? ['p', 'p', 'n', 'b', 'r'];
    while (blockers.length < r.blockers) {
      const s = Math.floor(rng() * 64);
      if (used.has(s)) continue;
      const t = types[Math.floor(rng() * types.length)];
      if (t === 'p' && ((s >> 3) === 0 || (s >> 3) === 7)) continue;
      used.add(s);
      blockers.push({ sq: sqName(s), type: t });
    }
    let q = -1;
    while (q < 0) { const s = Math.floor(rng() * 64); if (!used.has(s)) q = s; }
    const sees = queenSees(q, (i) => used.has(i));
    const clues: Clue[] = [];
    let cands = candidates({ blockers, clues });
    while (cands.length > 1 && clues.length < r.maxClues) {
      // choose the clue that leaves the fewest candidates (random tie-break, a little noise)
      let best: Clue | null = null, bestN = Infinity;
      for (let s = 0; s < 64; s++) {
        const n = sqName(s);
        if (used.has(s) || s === q || clues.some((c) => c.sq === n)) continue;
        const c = { sq: n, hit: sees.has(s) };
        const left = candidates({ blockers, clues: [...clues, c] }).length + rng() * 1.5;
        if (left < bestN) { bestN = left; best = c; }
      }
      if (!best) break;
      clues.push(best);
      cands = candidates({ blockers, clues });
    }
    if (cands.length !== 1 || cands[0] !== sqName(q)) continue;
    if (r.minClues && clues.length < r.minClues) continue;
    return { blockers, clues, queen: sqName(q) };
  }
  throw new Error('no hidden-queen puzzle found');
}

export function hiddenStars(wrong: number, hinted: boolean): number {
  const s = wrong === 0 ? 3 : wrong === 1 ? 2 : 1;
  return hinted ? Math.min(2, s) : s;
}
