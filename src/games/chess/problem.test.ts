import { describe, expect, it } from 'vitest';
import { dateShift } from '@/core/daily';
import { solveMate } from './bot';
import { Chess } from './engine';
import { dailyProblem } from './problem';

describe("Podrick's Problem", () => {
  it('is the same all day and changes from day to day', () => {
    expect(dailyProblem('2026-11-30')).toEqual(dailyProblem('2026-11-30'));
    const fens = new Set<string>();
    for (let i = 0; i < 28; i++) fens.add(dailyProblem(dateShift('2026-11-30', i)).fen);
    expect(fens.size).toBeGreaterThan(20);
  });
  it('follows the weekly rhythm: mate in 1 Mon/Tue, 2 Wed-Sat, 3 Sun', () => {
    // 2026-11-30 is a Monday
    expect([0, 1, 2, 3, 4, 5, 6].map((i) => dailyProblem(dateShift('2026-11-30', i)).n)).toEqual([1, 1, 2, 2, 2, 2, 3]);
  });
  // every day for twelve weeks, re-proven by the exact mate solver after the symmetry is applied
  for (let i = 0; i < 84; i++) {
    const date = dateShift('2026-11-30', i);
    it(`${date}: an exact mate in n, with every winning first move listed`, () => {
      const p = dailyProblem(date);
      const sol = solveMate(p.fen, p.n, { exact: true });
      expect(sol, p.fen).not.toBeNull();
      expect([...sol!.moves].sort()).toEqual([...p.solutions].sort());
      const c = new Chess(p.fen);
      for (const u of p.line) expect(c.move(u), `${u} in ${p.fen}`).not.toBeNull();
      expect(c.isCheckmate()).toBe(true);
    }, 30_000);
  }
});
