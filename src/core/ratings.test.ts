import { describe, it, expect } from 'vitest';
import { glickoUpdate, eloUpdate, eloExpected } from './ratings';

describe('Glicko-2', () => {
  it("matches Glickman's worked example", () => {
    const p = { rating: 1500, rd: 200, vol: 0.06, games: 0 };
    const out = glickoUpdate(p, [
      { rating: 1400, rd: 30, score: 1 },
      { rating: 1550, rd: 100, score: 0 },
      { rating: 1700, rd: 300, score: 0 },
    ]);
    expect(out.rating).toBeCloseTo(1464.06, 1);
    expect(out.rd).toBeCloseTo(151.52, 1);
    expect(out.vol).toBeCloseTo(0.05999, 4);
  });
});

describe('Elo', () => {
  it('equal players expect 0.5 and swing by k/2', () => {
    expect(eloExpected(1500, 1500)).toBe(0.5);
    expect(eloUpdate(1500, 1500, 1)).toBe(1516);
  });
  it('400 points gap is 10:1 odds', () => {
    expect(eloExpected(1900, 1500)).toBeCloseTo(10 / 11, 6);
  });
});
