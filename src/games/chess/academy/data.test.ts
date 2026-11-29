/**
 * Proves every Academy position is legal and solvable as claimed.
 */
import { describe, expect, it } from 'vitest';
import { Chess, Position } from '../engine';
import { solveMate } from '../bot';
import { allSets } from './sets';
import { probe, rateMoves, kpkBestMove } from './kpk';
import { solveDrill, initDrill, applyDrill, drillTargets, dangerSquares } from './drills';
import { candidates } from './hiddenQueen';
import { pawnStart, pawnSolve, pawnMoves } from './pawnwar';
import { stillForced, stubbornReply } from './mate';
import { classify } from './motifs';
import { rootScores, material, playLine, isMateScore } from './check';
import { mulberry32 } from '@/core/rng';
import type { LevelSpec } from './types';

const sets = allSets();
const levels = sets.flatMap((s) => s.levels.map((l) => ({ set: s, l })));
const of = <K extends LevelSpec['kind']>(k: K) => levels.filter((x) => x.l.spec.kind === k) as { set: typeof sets[0]; l: { id: string; spec: Extract<LevelSpec, { kind: K }> } }[];

describe('academy catalogue', () => {
  it('has at least 12 sets and 150 positions, with unique ids', () => {
    expect(sets.length).toBeGreaterThanOrEqual(12);
    expect(levels.length).toBeGreaterThanOrEqual(150);
    const ids = levels.map((x) => x.l.id);
    expect(new Set(ids).size).toBe(ids.length);
    for (const s of sets) expect(s.ids).toEqual(s.levels.map((l) => l.id));
  });
  it('builds deterministically', () => {
    const a = JSON.stringify(allSets().map((s) => s.levels.map((l) => l.spec)));
    expect(a).toEqual(JSON.stringify(sets.map((s) => s.levels.map((l) => l.spec))));
  });
});

describe('mate puzzles (exact solver)', () => {
  for (const { l } of of('mate')) {
    it(`${l.id} is an exact mate in ${l.spec.n} and the solution list is complete`, () => {
      const sol = solveMate(l.spec.fen, l.spec.n, { exact: true });
      expect(sol, 'no forced mate').not.toBeNull();
      expect(sol!.moves.slice().sort()).toEqual(l.spec.solutions.slice().sort());
      // the stored line replays legally and ends in mate
      const c = new Chess(l.spec.fen);
      for (const u of l.spec.line) expect(c.move(u), u).not.toBeNull();
      expect(c.isCheckmate()).toBe(true);
    });
  }
  it('the runtime helpers agree on a sample line', () => {
    for (const { l } of of('mate').filter((x) => x.l.spec.n === 3).slice(0, 3)) {
      const c = new Chess(l.spec.fen);
      c.move(l.spec.solutions[0]);
      expect(stillForced(c.fen(), 3)).toBe(true);
      const r = stubbornReply(c.fen(), 2);
      expect(r).not.toBeNull();
    }
  });
});

describe('tactic puzzles (engine-checked)', () => {
  for (const { l } of of('tactic')) {
    it(`${l.id} (${l.spec.theme}): the key move is clearly best and wins material`, () => {
      const { fen, line } = l.spec;
      expect(classify(fen, line[0]).some((m) => m.theme === l.spec.theme)).toBe(true);
      const rs = rootScores(fen, 5);
      expect(rs[0].uci).toBe(line[0]);
      expect(rs[0].score).toBeGreaterThanOrEqual(150);
      expect(rs[0].score - rs[1].score).toBeGreaterThanOrEqual(150);
      const sign = fen.split(' ')[1] === 'w' ? 1 : -1;
      const end = playLine(fen, line);
      const gain = (material(end) - material(fen)) * sign;
      expect(gain >= 2 || new Chess(end).isCheckmate()).toBe(true);
      // alternatives are legal
      l.spec.alts.forEach((a, i) => { const f = playLine(fen, line.slice(0, 2 * (i + 1))); for (const u of a) expect(new Chess(f).find(u), u).not.toBeNull(); });
    }, 30_000);
  }
});

describe('king and pawn endings (exact table)', () => {
  it('matches known theory', () => {
    const r = (f: string) => probe(Position.fromFen(f))!.result;
    expect(r('4k3/4P3/4K3/8/8/8/8/8 w - - 0 1')).toBe('win');     // king supports the pawn: White to move wins
    expect(r('4k3/4P3/4K3/8/8/8/8/8 b - - 0 1')).toBe('draw');    // same, Black to move: stalemate
    expect(r('k7/8/8/8/8/8/P7/K7 w - - 0 1')).toBe('draw');       // rook pawn, defender in the corner
    expect(r('4k3/8/4K3/4P3/8/8/8/8 b - - 0 1')).toBe('win');     // king on the sixth in front of its pawn
    expect(r('8/4k3/8/4K3/4P3/8/8/8 w - - 0 1')).toBe('draw');    // opposition: White to move cannot win
    expect(r('8/4k3/8/4K3/4P3/8/8/8 b - - 0 1')).toBe('win');     // ... but wins if Black must give way
    expect(r('8/8/8/8/k7/8/7P/7K b - - 0 1')).toBe('win');        // outside the square of the pawn
    expect(r('8/8/8/8/8/4k3/4p3/4K3 w - - 0 1')).toBe('draw');    // black pawn: colours swapped correctly
  });
  for (const { l } of of('kpk')) {
    it(`${l.id}: ${l.spec.goal} with best play, and not every move does it`, () => {
      const pos = Position.fromFen(l.spec.fen);
      const pr = probe(pos)!;
      const strongToMove = (pos.side === 1) === (pr.strong === 'w');
      if (l.spec.goal === 'win') { expect(strongToMove).toBe(true); expect(pr.result).toBe('win'); }
      else { expect(strongToMove).toBe(false); expect(pr.result).toBe('draw'); }
      const ms = rateMoves(l.spec.fen);
      const good = ms.filter((m) => (l.spec.goal === 'win' ? m.result === 'win' : m.result === 'draw'));
      expect(good.length).toBeGreaterThanOrEqual(1);
      expect(good.length).toBeLessThan(ms.length);
    });
  }
  it('the table bot converts a win by itself', () => {
    const { l } = of('kpk').find((x) => x.l.spec.goal === 'win')!;
    const c = new Chess(l.spec.fen);
    const rng = mulberry32(3);
    for (let i = 0; i < 80 && !c.isGameOver(); i++) {
      const before = c.history().length;
      c.move(kpkBestMove(c.fen(), rng)!);
      if (c.history()[before].promotion) break;
    }
    expect(c.history().some((h) => h.promotion === 'q')).toBe(true);
  });
});

describe('piece drills (exact search)', () => {
  for (const { l } of of('drill')) {
    it(`${l.id}: solvable in exactly par ${l.spec.drill.par}`, () => {
      const d = l.spec.drill;
      const path = solveDrill(d)!;
      expect(path).not.toBeNull();
      expect(path.length).toBe(d.par);
      const danger = dangerSquares(d);
      expect(danger.has(d.start)).toBe(false);
      for (const s of d.stars) expect(danger.has(s)).toBe(false);
      // the path is playable through the same rules the UI uses
      let st = initDrill(d);
      for (const sq of path) { expect(drillTargets(d, st).ok).toContain(sq); st = applyDrill(d, st, sq); }
      expect(st.left).toEqual([]);
    });
  }
});

describe('hidden queen (unique answer)', () => {
  for (const { l } of of('hidden')) {
    it(`${l.id}: exactly one square fits the clues`, () => {
      expect(candidates(l.spec.spec)).toEqual([l.spec.spec.queen]);
    });
  }
});

describe('pawn wars', () => {
  for (const { l } of of('pawnwar')) {
    it(`${l.id}: legal start${l.spec.provenWin ? ', and a proven win for White' : ''}`, () => {
      for (const s of [...l.spec.white, ...l.spec.black]) expect(['1', '8']).not.toContain(s[1]);
      const st = pawnStart(l.spec.white, l.spec.black);
      expect(pawnMoves(st).length).toBeGreaterThan(0);
      if (l.spec.provenWin) expect(pawnSolve(st)).toBe(1);
    }, 60_000);
  }
});

describe('checker sanity', () => {
  it('mate scores are recognised', () => { expect(isMateScore(29990)).toBe(true); expect(isMateScore(500)).toBe(false); });
});
