import { describe, expect, it, vi } from 'vitest';

// generation and brute-force checks are slow when the whole suite runs in parallel
vi.setConfig({ testTimeout: 60000 });
import { mulberry32 } from '@/core/rng';
import {
  DIFFICULTIES, LEVEL_OF, SIZE_OF, SState, contradiction, generate, geo, hintFor, isSolved, nextStep, outline, solveCount, solveLogic,
  type DifficultyId, type Puzzle,
} from './engine';
import { TUTORIAL_PUZZLE } from './tutorial';

describe('geometry', () => {
  it('numbers edges and dots', () => {
    const g = geo(3, 2);
    expect(g.nE).toBe(3 * 3 + 2 * 4);
    expect(g.nV).toBe(12);
    expect(g.vertEdges[0].length).toBe(2);
    expect(g.vertEdges[5].length).toBe(4);
    expect(g.cellEdges.every((es) => es.length === 4)).toBe(true);
  });
  it('outlines a single cell as one loop', () => {
    const g = geo(2, 2);
    const e = outline(g, [1, 0, 0, 0]);
    expect(e.filter((x) => x === 1).length).toBe(4);
    expect(isSolved(2, 2, [4, -1, -1, -1].map((k, i) => (i ? k : 4)) as number[], e)).toBe(true);
  });
  it('spots two loops, branches and wrong numbers', () => {
    const g = geo(3, 1);
    const two = outline(g, [1, 0, 1]);
    expect(contradiction(new SState(g, [-1, -1, -1], two))).toBe(true);
    const one = outline(g, [1, 1, 1]);
    expect(isSolved(3, 1, [3, 2, 3], one)).toBe(true);
    expect(isSolved(3, 1, [3, 3, 3], one)).toBe(false);
  });
});

describe('the lesson', () => {
  it('has a unique loop that simple logic finishes', () => {
    const p = TUTORIAL_PUZZLE;
    expect(solveCount(p.w, p.h, p.clues).count).toBe(1);
    expect(solveLogic(new SState(geo(p.w, p.h), p.clues), 2).solved).toBe(true);
    expect(isSolved(p.w, p.h, p.clues, p.solution)).toBe(true);
    // the corner 3 the lesson starts on
    expect(p.clues[0]).toBe(3);
    expect(p.solution[0]).toBe(1);
    expect(p.solution[geo(4, 4).cellEdges[0][1]]).toBe(-1);
  });
});

const SEEDS: Record<DifficultyId, number> = { easy: 10, medium: 8, hard: 5, expert: 3 };
describe.each(DIFFICULTIES)('generator: %s', (diff: DifficultyId) => {
  const made: { p: Puzzle; ms: number }[] = [];
  for (let i = 0; i < SEEDS[diff]; i++) {
    const t = performance.now();
    const p = generate(diff, 300 + i * 7919);
    made.push({ p, ms: performance.now() - t });
  }
  it('has the right size and a valid loop', () => {
    for (const { p } of made) {
      expect([p.w, p.h]).toEqual(SIZE_OF[diff]);
      expect(isSolved(p.w, p.h, p.clues, p.solution)).toBe(true);
      expect(p.clues.every((k) => k >= -1 && k <= 3)).toBe(true);
    }
  });
  it('has exactly one solution (brute force)', () => {
    for (const { p } of made) {
      const r = solveCount(p.w, p.h, p.clues, 2);
      expect(r.aborted).toBe(false);
      expect(r.count).toBe(1);
      expect(r.solutions[0]).toEqual(p.solution);
    }
  });
  it('needs the deduction depth its level promises', () => {
    const L = LEVEL_OF[diff];
    for (const { p } of made) {
      const g = geo(p.w, p.h);
      expect(solveLogic(new SState(g, p.clues), L).solved).toBe(true);
      if (L > 2) expect(solveLogic(new SState(g, p.clues), L - 1).solved).toBe(false);
    }
  });
  it('is deterministic and quick enough', () => {
    expect(generate(diff, 300)).toEqual(made[0].p);
    expect(made.reduce((s, m) => s + m.ms, 0) / made.length).toBeLessThan(diff === 'expert' ? 4000 : 2000);
  });
});

describe('hints', () => {
  const p = generate('medium', 12);
  const g = geo(p.w, p.h);
  it('steps are sound and finish the puzzle', () => {
    const e = new Array(g.nE).fill(0);
    const names = new Set<string>();
    for (let i = 0; i < 2000; i++) {
      const h = hintFor(p.w, p.h, p.clues, e, p.solution);
      if (h.kind === 'done') break;
      expect(h.kind).toBe('step');
      names.add(h.step!.name);
      for (const { edge, v } of h.edges) { expect(p.solution[edge]).toBe(v); e[edge] = v; }
    }
    expect(isSolved(p.w, p.h, p.clues, e)).toBe(true);
    expect(names.size).toBeGreaterThan(2);
  });
  it('points out a wrong line first', () => {
    const e = new Array(g.nE).fill(0);
    const x = p.solution.findIndex((v) => v === -1);
    e[x] = 1;
    const h = hintFor(p.w, p.h, p.clues, e, p.solution);
    expect(h.kind).toBe('mistake');
    expect(h.edges[0].edge).toBe(x);
  });
  it('names classic patterns', () => {
    const seen = new Set<string>();
    for (let s = 0; s < 8; s++) {
      const q = generate('hard', s);
      const st = new SState(geo(q.w, q.h), q.clues);
      for (let i = 0; i < 1500; i++) {
        const step = nextStep(st, 4);
        if (!step) break;
        seen.add(step.name);
        for (const { edge, v } of step.set) st.e[edge] = v;
      }
    }
    const all = [...seen].join('|');
    expect(all).toMatch(/A 0/);
    expect(all).toMatch(/Corner|corner/);
    expect(all).toMatch(/Loop can't close early|No dead ends|No branches/);
  });
  it('trial steps only on expert-style grids are still sound', () => {
    const q = generate('expert', 5);
    const st = new SState(geo(q.w, q.h), q.clues);
    for (let i = 0; i < 3000; i++) {
      const step = nextStep(st, 4);
      if (!step) break;
      for (const { edge, v } of step.set) { expect(q.solution[edge]).toBe(v); st.e[edge] = v; }
    }
    expect(st.unknown()).toBe(false);
  });
});

void mulberry32;
