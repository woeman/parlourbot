import { describe, it, expect } from 'vitest';
import { mulberry32 } from '@/core/rng';
import {
  LEVELS, levelById, score, allCodes, candidates, minimaxGuess, hint, randomCode, dailyCode, isValidGuess, deduce,
  type Row,
} from './engine';

describe('scoring (standard rule)', () => {
  const cases: [number[], number[], number, number][] = [
    [[0, 1, 2, 3], [0, 1, 2, 3], 4, 0],
    [[0, 1, 2, 3], [3, 2, 1, 0], 0, 4],
    [[0, 1, 2, 3], [4, 4, 5, 5], 0, 0],
    // repeats: a guess colour can only be credited as often as it appears in the secret
    [[0, 0, 1, 1], [0, 0, 0, 0], 2, 0],
    [[0, 1, 1, 1], [1, 0, 0, 0], 0, 2],
    [[0, 0, 1, 2], [2, 0, 0, 3], 1, 2],
    [[1, 1, 2, 2], [2, 2, 1, 1], 0, 4],
    [[0, 1, 2, 3], [0, 0, 0, 0], 1, 0], // extra 0s are not "misplaced"
    [[5, 5, 5, 1], [1, 5, 2, 2], 1, 1],
    [[0, 0, 1, 1, 2], [1, 1, 0, 0, 2], 1, 4],
  ];
  for (const [s, g, e, m] of cases) {
    it(`${s.join('')} vs ${g.join('')} -> ${e} exact, ${m} misplaced`, () => {
      expect(score(s, g)).toEqual({ exact: e, misplaced: m });
    });
  }
  it('is symmetric', () => {
    const rng = mulberry32(3);
    for (let i = 0; i < 500; i++) {
      const a = randomCode(levelById('hard'), rng);
      const b = randomCode(levelById('hard'), rng);
      expect(score(a, b)).toEqual(score(b, a));
    }
  });
});

describe('code space', () => {
  it('has the expected sizes', () => {
    expect(allCodes(levelById('easy')).length / 4).toBe(360);
    expect(allCodes(levelById('classic')).length / 4).toBe(1296);
    expect(allCodes(levelById('hard')).length / 5).toBe(32768);
  });
  it('random codes respect the no-repeats rule', () => {
    const rng = mulberry32(9);
    for (let i = 0; i < 200; i++) {
      const c = randomCode(levelById('easy'), rng);
      expect(new Set(c).size).toBe(4);
      expect(isValidGuess(levelById('easy'), c)).toBe(true);
    }
    expect(isValidGuess(levelById('easy'), [0, 0, 1, 2])).toBe(false);
    expect(isValidGuess(levelById('classic'), [0, 0, 1, 2])).toBe(true);
    expect(isValidGuess(levelById('classic'), [0, 0, 1])).toBe(false);
    expect(isValidGuess(levelById('classic'), [0, 0, 1, 7])).toBe(false);
  });
  it('daily code is deterministic', () => {
    expect(dailyCode(1234)).toEqual(dailyCode(1234));
    expect(dailyCode(1234)).not.toEqual(dailyCode(98765));
  });
});

describe('candidates and deduction', () => {
  it('the secret always stays a candidate', () => {
    const L = levelById('classic');
    const rng = mulberry32(5);
    for (let t = 0; t < 30; t++) {
      const secret = randomCode(L, rng);
      const rows: Row[] = [];
      for (let k = 0; k < 3; k++) {
        const g = randomCode(L, rng);
        rows.push({ guess: g, fb: score(secret, g) });
      }
      const c = candidates(L, rows);
      expect(c.some((x) => x.join() === secret.join())).toBe(true);
    }
  });
  it('finds absent colours and fixed slots', () => {
    const L = levelById('classic');
    const secret = [0, 1, 2, 2];
    const rows: Row[] = [[5, 5, 4, 4], [0, 1, 3, 3], [0, 1, 2, 0]].map((g) => ({ guess: g, fb: score(secret, g) }));
    const c = candidates(L, rows);
    const d = deduce(L, rows, c);
    expect(d.absent).toEqual(expect.arrayContaining([3, 4, 5]));
    expect(d.fixed.length).toBeGreaterThan(0);
  });
});

describe('hints', () => {
  it('every hint is consistent with all feedback so far', () => {
    for (const L of LEVELS) {
      const rng = mulberry32(17 + L.pegs);
      for (let t = 0; t < (L.id === 'hard' ? 3 : 10); t++) {
        const secret = randomCode(L, rng);
        const rows: Row[] = [];
        for (let k = 0; k < L.guesses; k++) {
          const h = hint(L, rows, rng);
          expect(isValidGuess(L, h.guess)).toBe(true);
          expect(h.text.length).toBeGreaterThan(10);
          if (rows.length) {
            for (const r of rows) expect(score(h.guess, r.guess)).toEqual(r.fb);
          }
          const fb = score(secret, h.guess);
          rows.push({ guess: h.guess, fb });
          if (fb.exact === L.pegs) break;
        }
        expect(rows[rows.length - 1].fb.exact).toBe(L.pegs);
      }
    }
  }, 60_000);

  it('classic minimax play solves every one of 150 secrets within 7 guesses, averaging under 5', () => {
    const L = levelById('classic');
    const rng = mulberry32(99);
    let total = 0;
    let worst = 0;
    for (let t = 0; t < 150; t++) {
      const secret = randomCode(L, rng);
      const rows: Row[] = [];
      while (true) {
        const h = hint(L, rows);
        const fb = score(secret, h.guess);
        rows.push({ guess: h.guess, fb });
        if (fb.exact === 4) break;
      }
      total += rows.length;
      worst = Math.max(worst, rows.length);
    }
    expect(worst).toBeLessThanOrEqual(7);
    expect(total / 150).toBeLessThan(5);
  }, 60_000);

  it('minimax after Knuth\'s opening 1122 scoring 1 exact leaves a small worst case', () => {
    const L = levelById('classic');
    const rows: Row[] = [{ guess: [0, 0, 1, 1], fb: { exact: 1, misplaced: 0 } }];
    const c = candidates(L, rows);
    expect(c.length).toBe(256); // Knuth 1976: answer "one black" leaves 256 codes
    const m = minimaxGuess(L, c, 10_000_000);
    expect(m.worst).toBeLessThanOrEqual(56);
  });

  it('hard-mode hint is quick enough for a phone', () => {
    const L = levelById('hard');
    const secret = [3, 6, 6, 1, 7];
    const rows: Row[] = [{ guess: [0, 0, 1, 1, 2], fb: score(secret, [0, 0, 1, 1, 2]) }];
    const t0 = performance.now();
    const h = hint(L, rows);
    const ms = performance.now() - t0;
    expect(h.guess.length).toBe(5);
    expect(ms).toBeLessThan(1500);
  });
});
