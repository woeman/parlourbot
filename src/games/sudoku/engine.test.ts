import { describe, expect, it } from 'vitest';
import { mulberry32 } from '@/core/rng';
import {
  CLUE_TARGET, DIFFICULTIES, LEVEL_OF, LogicState, UNITS, generate, grade, hintFor, isUnique, nextStep, randomSolution, solveCount, type DifficultyId,
} from './engine';
import { TUTORIAL_PUZZLE } from './tutorial';

const parse = (s: string) => s.replace(/\s/g, '').split('').map((ch) => (ch === '.' ? 0 : +ch));
// a well-known puzzle with a single solution
const CLASSIC = parse(`
  53..7.... 6..195... .98....6. 8...6...3 4..8.3..1 7...2...6 .6....28. ...419..5 ....8..79`);

function validSolution(g: number[]) {
  return UNITS.every((u) => new Set(u.map((c) => g[c])).size === 9 && u.every((c) => g[c] >= 1 && g[c] <= 9));
}

describe('brute-force solver', () => {
  it('solves a classic puzzle uniquely', () => {
    const r = solveCount(CLASSIC, 2);
    expect(r.count).toBe(1);
    expect(validSolution(r.solution!)).toBe(true);
    CLASSIC.forEach((v, i) => v && expect(r.solution![i]).toBe(v));
  });
  it('finds several solutions for an empty grid and none for a broken one', () => {
    expect(solveCount(new Array(81).fill(0), 2).count).toBe(2);
    const bad = CLASSIC.slice();
    bad[2] = 5; // second 5 in row 1
    expect(solveCount(bad, 2).count).toBe(0);
  });
  it('detects a puzzle that lost its uniqueness', () => {
    const p = generate('hard', 99);
    const g = p.givens.slice();
    // remove clues until it is no longer unique
    let removed = 0;
    for (let c = 0; c < 81 && isUnique(g); c++) if (g[c]) { g[c] = 0; removed++; }
    expect(removed).toBeGreaterThan(0);
    expect(solveCount(g, 2).count).toBe(2);
  });
  it('makes valid random grids', () => {
    for (let s = 1; s <= 20; s++) expect(validSolution(randomSolution(mulberry32(s)))).toBe(true);
  });
});

describe('logical solver', () => {
  it('solves the classic puzzle with singles only', () => {
    const g = grade(CLASSIC);
    expect(g.solved).toBe(true);
    expect(g.level).toBe(1);
  });
  it('is stumped rather than wrong when capped', () => {
    const p = generate('expert', 7);
    expect(grade(p.givens, 1).solved).toBe(false);
  });
});

const SEEDS = 25;
describe.each(DIFFICULTIES)('generator: %s', (diff: DifficultyId) => {
  const puzzles = Array.from({ length: SEEDS }, (_, i) => {
    const t = performance.now();
    const p = generate(diff, 1000 + i * 7919);
    return { p, ms: performance.now() - t };
  });

  it(`produces ${SEEDS} puzzles with exactly one solution`, () => {
    for (const { p } of puzzles) {
      const r = solveCount(p.givens, 2);
      expect(r.count).toBe(1);
      expect(r.solution).toEqual(p.solution);
      expect(validSolution(p.solution)).toBe(true);
      p.givens.forEach((v, i) => v && expect(v).toBe(p.solution[i]));
    }
  });

  it('grades at exactly the requested level, and the level below is not enough', () => {
    const lvl = LEVEL_OF[diff];
    for (const { p } of puzzles) {
      const g = grade(p.givens);
      expect(g.solved).toBe(true);
      expect(g.level).toBe(lvl);
      if (lvl > 1) expect(grade(p.givens, lvl - 1).solved).toBe(false);
    }
  });

  it('has a realistic number of clues and rotational symmetry', () => {
    const [lo, hi] = CLUE_TARGET[diff];
    for (const { p } of puzzles) {
      const n = p.givens.filter(Boolean).length;
      expect(n).toBe(p.clues);
      expect(n).toBeGreaterThanOrEqual(lo);
      expect(n).toBeLessThanOrEqual(hi);
      for (let c = 0; c < 81; c++) expect(!!p.givens[c]).toBe(!!p.givens[80 - c]);
    }
  });

  it('never takes a logical step that contradicts the solution', () => {
    for (const { p } of puzzles.slice(0, 10)) {
      const s = new LogicState(p.givens);
      while (!s.solved()) {
        const st = nextStep(s)!;
        expect(st).toBeTruthy();
        if (st.place) expect(p.solution[st.place.cell]).toBe(st.place.digit);
        for (const e of st.elim ?? []) expect(p.solution[e.cell]).not.toBe(e.digit);
        expect(st.text.length).toBeGreaterThan(20);
        s.apply(st);
      }
    }
  });

  it('is deterministic for a seed', () => {
    expect(generate(diff, 1000).givens).toEqual(puzzles[0].p.givens);
  });

  it('generates quickly', () => {
    const times = puzzles.map((x) => x.ms).sort((a, b) => a - b);
    // desktop CI is several times faster than a mid-range phone; keep a wide margin under 1.5 s
    expect(times[Math.floor(times.length / 2)]).toBeLessThan(250);
    expect(times[times.length - 1]).toBeLessThan(1000);
  });
});

describe('hints', () => {
  const p = generate('medium', 4242);
  it('points out a wrong entry first', () => {
    const v = p.givens.slice();
    const c = v.indexOf(0);
    v[c] = (p.solution[c] % 9) + 1;
    const h = hintFor(v, p.solution);
    expect(h.kind).toBe('mistake');
    expect(h.cells).toEqual([c]);
  });
  it('gives a correct, named, plain-English step', () => {
    const h = hintFor(p.givens, p.solution);
    expect(h.kind).toBe('step');
    expect(h.cells.length).toBeGreaterThan(0);
    if (h.step!.place) expect(p.solution[h.step!.place.cell]).toBe(h.step!.place.digit);
    expect(h.text).toMatch(/row|column|box/);
  });
  it('walks a puzzle to completion using only hints', () => {
    const v = p.givens.slice();
    const elims: { cell: number; digit: number }[] = [];
    for (let i = 0; i < 500; i++) {
      const h = hintFor(v, p.solution, elims);
      if (h.kind === 'done') break;
      expect(h.kind).not.toBe('mistake');
      if (h.step?.place) v[h.step.place.cell] = h.step.place.digit;
      if (h.step?.elim) elims.push(...h.step.elim);
    }
    expect(v).toEqual(p.solution);
  });
  it('reports done on a full grid', () => {
    expect(hintFor(p.solution, p.solution).kind).toBe('done');
  });
});

describe('tutorial puzzle', () => {
  it('is valid and unique', () => {
    expect(validSolution(TUTORIAL_PUZZLE.solution)).toBe(true);
    expect(solveCount(TUTORIAL_PUZZLE.givens, 2).count).toBe(1);
    // the lesson's scripted moves: top-left is 5, middle box gap in column 4 is 8
    expect(TUTORIAL_PUZZLE.solution[0]).toBe(5);
    expect(TUTORIAL_PUZZLE.solution[4 * 9 + 3]).toBe(8);
    expect(TUTORIAL_PUZZLE.givens[0]).toBe(0);
    expect(TUTORIAL_PUZZLE.givens[4 * 9 + 3]).toBe(0);
  });
});
