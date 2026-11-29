import { describe, expect, it, vi } from 'vitest';

// generation and brute-force checks are slow when the whole suite runs in parallel
vi.setConfig({ testTimeout: 60000 });
import {
  BState, DIFFICULTIES, LEVEL_OF, SIZE_OF, buildGraph, generate, grade, groupsOf, hintFor, isSolved, islandCounts, nextStep, solveCount,
  type DifficultyId, type Island, type Puzzle,
} from './engine';
import { TUTORIAL_PUZZLE } from './tutorial';

describe('graph', () => {
  it('links islands that see each other and finds crossings', () => {
    const isl: Island[] = [{ r: 0, c: 1, n: 1 }, { r: 2, c: 1, n: 1 }, { r: 1, c: 0, n: 1 }, { r: 1, c: 2, n: 1 }];
    const g = buildGraph(3, 3, isl);
    expect(g.edges.length).toBe(2);
    expect(g.crosses[0]).toEqual([1]);
    // two 1s on each line, but the bridges would cross and the pairs can't join: no solution
    expect(solveCount(g).count).toBe(0);
  });
  it('counts several answers for a loop of 2s', () => {
    const isl: Island[] = [{ r: 0, c: 0, n: 2 }, { r: 0, c: 2, n: 2 }, { r: 2, c: 0, n: 2 }, { r: 2, c: 2, n: 2 }];
    const g = buildGraph(3, 3, isl);
    // the ring of single bridges, or two double bridges that leave the group split: just the ring connects
    expect(solveCount(g).count).toBe(1);
    const isl3: Island[] = [{ r: 0, c: 0, n: 3 }, { r: 0, c: 2, n: 3 }, { r: 2, c: 0, n: 3 }, { r: 2, c: 2, n: 3 }];
    expect(solveCount(buildGraph(3, 3, isl3)).count).toBe(2);
  });
});

describe('the lesson', () => {
  it('is unique and solvable by counting', () => {
    const g = buildGraph(5, 5, TUTORIAL_PUZZLE.islands);
    expect(solveCount(g).count).toBe(1);
    const gr = grade(g, 1);
    expect(gr.solved).toBe(true);
    expect(isSolved(g, TUTORIAL_PUZZLE.solution)).toBe(true);
    // the corner 4 is the first thing the hint points at
    const h = hintFor(g, new Array(g.edges.length).fill(0), TUTORIAL_PUZZLE.solution);
    expect(h.islands).toContain(0);
    expect(h.text).toMatch(/every possible bridge|two right/);
  });
});

const SEEDS = 12;
describe.each(DIFFICULTIES)('generator: %s', (diff: DifficultyId) => {
  const made: { p: Puzzle; ms: number }[] = [];
  for (let i = 0; i < SEEDS; i++) {
    const t = performance.now();
    const p = generate(diff, 900 + i * 7919);
    made.push({ p, ms: performance.now() - t });
  }
  it('has the right size and a valid answer', () => {
    for (const { p } of made) {
      expect(p.w).toBe(SIZE_OF[diff]);
      const g = buildGraph(p.w, p.h, p.islands);
      expect(isSolved(g, p.solution)).toBe(true);
      expect(p.solution.every((n) => n >= 0 && n <= 2)).toBe(true);
      expect(p.islands.every((q) => q.n >= 1 && q.n <= 8)).toBe(true);
    }
  });
  it('has exactly one solution (brute force)', () => {
    for (const { p } of made) {
      const r = solveCount(buildGraph(p.w, p.h, p.islands), 2);
      expect(r.aborted).toBe(false);
      expect(r.count).toBe(1);
      expect(r.solutions[0]).toEqual(p.solution);
    }
  });
  it('needs the logic its level promises', () => {
    for (const { p } of made) {
      const g = buildGraph(p.w, p.h, p.islands);
      expect(grade(g, LEVEL_OF[diff]).solved).toBe(true);
      if (LEVEL_OF[diff] > 1) expect(grade(g, LEVEL_OF[diff] - 1).solved).toBe(false);
    }
  });
  it('is deterministic and quick', () => {
    expect(generate(diff, 900)).toEqual(made[0].p);
    expect(made.reduce((s, m) => s + m.ms, 0) / made.length).toBeLessThan(1000);
  });
});

describe('logic', () => {
  it('only makes sound deductions', () => {
    for (const d of DIFFICULTIES) {
      const p = generate(d, 31);
      const g = buildGraph(p.w, p.h, p.islands);
      const s = new BState(g);
      for (let i = 0; i < 3000; i++) {
        const st = nextStep(s, 3);
        if (!st) break;
        for (const c of st.changes) {
          if (c.lo != null) expect(p.solution[c.edge]).toBeGreaterThanOrEqual(c.lo);
          if (c.hi != null) expect(p.solution[c.edge]).toBeLessThanOrEqual(c.hi);
          if (c.lo != null) s.lo[c.edge] = Math.max(s.lo[c.edge], c.lo);
          if (c.hi != null) s.hi[c.edge] = Math.min(s.hi[c.edge], c.hi);
        }
        expect(st.text.length).toBeGreaterThan(20);
      }
      expect(s.decided()).toBe(true);
      expect(Array.from(s.lo)).toEqual(p.solution);
    }
  });
});

describe('play helpers and hints', () => {
  const p = generate('medium', 8);
  const g = buildGraph(p.w, p.h, p.islands);
  it('counts bridges and groups', () => {
    const none = new Array(g.edges.length).fill(0);
    expect(islandCounts(g, none).every((n) => n === 0)).toBe(true);
    expect(new Set(groupsOf(g, none)).size).toBe(p.islands.length);
    expect(new Set(groupsOf(g, p.solution)).size).toBe(1);
  });
  it('flags a bridge that is not in the answer', () => {
    const b = new Array(g.edges.length).fill(0);
    const e = p.solution.findIndex((n) => n < 2);
    b[e] = p.solution[e] + 1;
    const h = hintFor(g, b, p.solution);
    expect(h.kind).toBe('mistake');
    expect(h.edges).toContain(e);
  });
  it('steps forward with remembered limits until done', () => {
    const b = new Array(g.edges.length).fill(0);
    let memo: number[] | null = null;
    for (let i = 0; i < 500; i++) {
      const h = hintFor(g, b, p.solution, memo);
      if (h.kind === 'done') break;
      expect(h.kind === 'step' || h.kind === 'reveal').toBe(true);
      for (const c of h.step!.changes) {
        if (c.lo != null) b[c.edge] = Math.max(b[c.edge], c.lo);
        if (c.hi != null) { memo ??= new Array(g.edges.length).fill(2); memo[c.edge] = Math.min(memo[c.edge], c.hi); }
      }
    }
    expect(isSolved(g, b)).toBe(true);
  });
});
