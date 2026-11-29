import { describe, it, expect } from 'vitest';
import { mulberry32 } from '@/core/rng';
import { PICTURES } from './pictures';
import {
  solveLine, lineSolve, lineClue, cluesOf, fromPicture, generateRandom, picturesFor, findHint, isSolved,
  satisfiedBlocks, lineSatisfied, mistakes, explainLine, TUTORIAL_PICTURE, SIZES,
} from './engine';

/** Exhaustive line check: all fillings of a short line consistent with clue and known cells. */
function bruteLine(clue: number[], line: number[]): number[] | null {
  const n = line.length;
  let canF = new Array(n).fill(false), canE = new Array(n).fill(false), any = false;
  for (let m = 0; m < 1 << n; m++) {
    const arr = Array.from({ length: n }, (_, i) => (m >> i) & 1);
    if (arr.some((v, i) => line[i] !== -1 && line[i] !== v)) continue;
    const c = lineClue(arr);
    if (c.length !== clue.length || c.some((v, i) => v !== clue[i])) continue;
    any = true;
    arr.forEach((v, i) => (v ? (canF[i] = true) : (canE[i] = true)));
  }
  if (!any) return null;
  return canF.map((f, i) => (f && canE[i] ? -1 : f ? 1 : 0));
}

describe('line solver', () => {
  it('matches brute force on thousands of random lines', () => {
    const rng = mulberry32(3);
    for (let t = 0; t < 4000; t++) {
      const n = 1 + Math.floor(rng() * 11);
      const sol = Array.from({ length: n }, () => (rng() < 0.55 ? 1 : 0));
      const clue = rng() < 0.15 ? lineClue(Array.from({ length: n }, () => (rng() < 0.5 ? 1 : 0))) : lineClue(sol);
      const line = sol.map((v) => (rng() < 0.3 ? (rng() < 0.1 ? 1 - v : v) : -1));
      expect(solveLine(clue, line)).toEqual(bruteLine(clue, line));
    }
  });
  it('does the classic overlap: 8 in 10 fills the middle 6', () => {
    expect(solveLine([8], new Array(10).fill(-1))).toEqual([-1, -1, 1, 1, 1, 1, 1, 1, -1, -1]);
  });
  it('fills a full-width clue and empties a zero clue', () => {
    expect(solveLine([2, 2], [-1, -1, -1, -1, -1])).toEqual([1, 1, 0, 1, 1]);
    expect(solveLine([], [-1, -1, -1])).toEqual([0, 0, 0]);
  });
});

describe('picture library', () => {
  it('has at least 30 pictures across 5, 10 and 15', () => {
    expect(PICTURES.length).toBeGreaterThanOrEqual(30);
    for (const s of [5, 10, 15]) expect(picturesFor(s).length).toBeGreaterThanOrEqual(8);
    expect(new Set(PICTURES.map((p) => p.id)).size).toBe(PICTURES.length);
  });
  for (const pic of [TUTORIAL_PICTURE, ...PICTURES]) {
    it(`${pic.id} is square, coloured and line-solvable (unique, no guessing)`, () => {
      const n = pic.rows.length;
      expect([5, 10, 15]).toContain(n);
      pic.rows.forEach((r) => expect(r.length).toBe(n));
      for (const ch of pic.rows.join('')) if (ch !== '.') expect(pic.palette[ch] ?? pic.palette['#']).toBeTruthy();
      const p = fromPicture(pic, 'x');
      const out = lineSolve(p.w, p.h, p.rows, p.cols);
      expect(out.contradiction).toBe(false);
      expect(out.solved).toBe(true);
      expect(out.grid).toEqual(p.cells);
      expect(p.caption.length).toBeGreaterThan(5);
    });
  }
});

describe('random puzzles', () => {
  for (const d of ['easy', 'medium', 'hard', 'expert'] as const) {
    it(`${d}: line-solvable to the generated image, across 40 seeds`, () => {
      const size = SIZES[d];
      for (let s = 1; s <= 40; s++) {
        const p = generateRandom(size, s * 101, d);
        expect(p.w).toBe(size);
        const out = lineSolve(p.w, p.h, p.rows, p.cols);
        expect(out.solved).toBe(true);
        expect(out.grid).toEqual(p.cells);
        const { rows, cols } = cluesOf(size, size, p.cells);
        expect(rows).toEqual(p.rows);
        expect(cols).toEqual(p.cols);
      }
    });
  }
  it('is deterministic', () => {
    expect(generateRandom(20, 9, 'expert')).toEqual(generateRandom(20, 9, 'expert'));
  });
  it('generates 20x20 quickly', () => {
    const t0 = performance.now();
    for (let s = 0; s < 50; s++) generateRandom(20, 500 + s, 'expert');
    const avg = (performance.now() - t0) / 50;
    console.log(`20x20 generation: ${avg.toFixed(2)} ms average`);
    expect(avg).toBeLessThan(50);
  });
});

describe('hints', () => {
  it('following hints alone solves every library picture', () => {
    for (const pic of PICTURES) {
      const p = fromPicture(pic, 'x');
      const marks = new Array(p.w * p.h).fill(-1);
      for (let guard = 0; guard < 400 && !isSolved(p, marks); guard++) {
        const h = findHint(p, marks)!;
        expect(h).toBeTruthy();
        expect(h.kind).toBe('line');
        expect(h.text.length).toBeGreaterThan(20);
        h.cells.forEach((c, i) => {
          expect(h.values![i]).toBe(p.cells[c]);
          marks[c] = h.values![i];
        });
      }
      expect(isSolved(p, marks)).toBe(true);
    }
  });
  it('points out a mistake before anything else', () => {
    const p = fromPicture(TUTORIAL_PICTURE, 'x');
    const marks = new Array(25).fill(-1);
    marks[0] = 1; // (0,0) is empty in the heart
    const h = findHint(p, marks)!;
    expect(h.kind).toBe('mistake');
    expect(h.cells).toEqual([0]);
    expect(mistakes(p, marks)).toEqual([0]);
  });
  it('explains the overlap rule on a fresh line', () => {
    const before = new Array(10).fill(-1);
    const t = explainLine('row', 0, [8], before, solveLine([8], before)!);
    expect(t).toMatch(/overlap/i);
  });
});

describe('clue satisfaction', () => {
  it('ticks blocks from the ends and the whole line', () => {
    expect(lineSatisfied([1, 1], [1, 0, 1, -1, -1])).toBe(true);
    expect(satisfiedBlocks([2, 1], [1, 1, 0, -1, -1])).toEqual([true, false]);
    expect(satisfiedBlocks([2, 1], [-1, -1, -1, 0, 1])).toEqual([false, true]);
    expect(satisfiedBlocks([2, 1], [1, 1, -1, -1, -1])).toEqual([false, false]);
  });
});
