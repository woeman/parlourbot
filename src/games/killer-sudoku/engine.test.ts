import { describe, expect, it, vi } from 'vitest';

// generation and brute-force checks are slow when the whole suite runs in parallel
vi.setConfig({ testTimeout: 60000 });
import { mulberry32 } from '@/core/rng';
import { randomSolution, UNITS } from '@/games/sudoku/engine';
import {
  COMBOS, DIFFICULTIES, KState, LEVEL_OF, MAX_EASY_GIVENS, cageFeasible, fastSolve, generate, grade, hintFor, isSolved, makeCages,
  nextStep, searchCount, solveCount, type Cage, type DifficultyId, type Puzzle,
} from './engine';
import { cagePath } from './outline';
import { TUTORIAL_PUZZLE } from './tutorial';

const NB = (c: number) => [c - 9, c + 9, c % 9 ? c - 1 : -1, c % 9 < 8 ? c + 1 : -1].filter((x) => x >= 0 && x < 81);
function checkCages(cages: Cage[], sol: number[]) {
  const seen = new Array(81).fill(0);
  for (const k of cages) {
    for (const c of k.cells) seen[c]++;
    expect(new Set(k.cells.map((c) => sol[c])).size).toBe(k.cells.length);
    expect(k.cells.reduce((s, c) => s + sol[c], 0)).toBe(k.sum);
    // connected
    const set = new Set(k.cells), reach = new Set([k.cells[0]]), st = [k.cells[0]];
    while (st.length) for (const n of NB(st.pop()!)) if (set.has(n) && !reach.has(n)) { reach.add(n); st.push(n); }
    expect(reach.size).toBe(k.cells.length);
  }
  expect(seen.every((n) => n === 1)).toBe(true);
}

describe('cage arithmetic', () => {
  it('lists every combination', () => {
    expect(COMBOS[2][3]).toEqual([0b11]);
    expect(COMBOS[2][17]).toEqual([0b110000000]);
    expect(COMBOS[9][45].length).toBe(1);
    expect(COMBOS.flat().reduce((n, l) => n + l.length, 0)).toBe(511);
    expect(COMBOS[3][15].length).toBe(8);
  });
  it('checks a cage by matching, not just by digit sets', () => {
    // two squares adding to 10, one of them can only be 5: impossible (5+5 repeats)
    const f = cageFeasible([0b10000, 0b111111111], 10);
    expect(f.sets).toEqual([]);
    const g = cageFeasible([0b1, 0b111111111], 10); // first is 1 -> other is 9
    expect(g.per).toEqual([0b1, 0b100000000]);
  });
});

describe('brute-force solver', () => {
  it('finds the lesson unique', () => {
    expect(solveCount(TUTORIAL_PUZZLE.cages, TUTORIAL_PUZZLE.givens, 2).count).toBe(1);
    checkCages(TUTORIAL_PUZZLE.cages, TUTORIAL_PUZZLE.solution);
  });
  it('sees several answers when the cages say too little', () => {
    const rows: Cage[] = UNITS.slice(0, 9).map((u) => ({ cells: u, sum: 45 }));
    expect(solveCount(rows, undefined, 2).count).toBe(2);
    expect(searchCount(new KState(rows, new Array(81).fill(0)), 2).count).toBe(2);
  });
  it('rejects a contradiction', () => {
    const sol = randomSolution(mulberry32(3));
    const cages = makeCages(sol, mulberry32(4), 'medium');
    const bad = cages.map((k, i) => (i === 0 ? { ...k, sum: k.sum + 1 } : k));
    expect(solveCount(bad, undefined, 2).count).toBeLessThanOrEqual(1);
    const bad2 = cages.map((k) => ({ ...k, sum: k.sum + (k.cells.length > 1 ? 1 : 0) }));
    expect(solveCount(bad2, undefined, 2, undefined, 5e5).count).toBe(0);
  });
  it('makes valid cage partitions', () => {
    for (const d of DIFFICULTIES) for (let s = 1; s <= 5; s++) {
      const sol = randomSolution(mulberry32(s));
      checkCages(makeCages(sol, mulberry32(s * 31), d), sol);
    }
  });
});

const SEEDS: Record<DifficultyId, number> = { easy: 12, medium: 10, hard: 6, expert: 5 };
describe.each(DIFFICULTIES)('generator: %s', (diff: DifficultyId) => {
  const made: { p: Puzzle; ms: number }[] = [];
  for (let i = 0; i < SEEDS[diff]; i++) {
    const t = performance.now();
    const p = generate(diff, 4242 + i * 7919);
    made.push({ p, ms: performance.now() - t });
  }
  it('makes valid cages over a valid grid', () => {
    for (const { p } of made) {
      checkCages(p.cages, p.solution);
      expect(isSolved(p.cages, p.solution)).toBe(true);
      p.givens.forEach((v, c) => v && expect(v).toBe(p.solution[c]));
    }
  });
  it('has exactly one solution (independent search)', () => {
    for (const { p } of made) {
      const r = diff === 'easy' || diff === 'medium' ? solveCount(p.cages, p.givens, 2, undefined, 5e6) : searchCount(new KState(p.cages, p.givens), 2, 1e6);
      expect(r.aborted).toBe(false);
      expect(r.count).toBe(1);
      expect(r.solutions[0]).toEqual(p.solution);
    }
  });
  it('needs exactly the logic its level promises', () => {
    const L = LEVEL_OF[diff];
    for (const { p } of made) {
      expect(fastSolve(new KState(p.cages, p.givens), L).solved).toBe(true);
      if (L > 1) expect(fastSolve(new KState(p.cages, p.givens), L - 1).solved).toBe(false);
    }
  });
  it('prints digits only on Easy, and only a few', () => {
    for (const { p } of made) {
      const n = p.givens.filter(Boolean).length;
      if (diff === 'easy') expect(n).toBeLessThanOrEqual(MAX_EASY_GIVENS);
      else expect(n).toBe(0);
    }
  });
  it('is deterministic and quick enough', () => {
    expect(generate(diff, 4242)).toEqual(made[0].p);
    const avg = made.reduce((s, m) => s + m.ms, 0) / made.length;
    expect(avg).toBeLessThan(diff === 'expert' ? 4000 : 2500);
  });
});

describe('logical steps', () => {
  it('never contradict the answer, step by step', () => {
    for (const d of ['medium', 'hard'] as DifficultyId[]) {
      const p = generate(d, 77);
      const k = new KState(p.cages, p.givens);
      let steps = 0;
      while (!k.solved() && steps < 2000) {
        const st = nextStep(k, 4);
        expect(st).not.toBeNull();
        if (st!.place) expect(st!.place.digit).toBe(p.solution[st!.place.cell]);
        for (const e of st!.elim ?? []) expect(e.digit).not.toBe(p.solution[e.cell]);
        expect(st!.text.length).toBeGreaterThan(20);
        k.apply(st!);
        steps++;
      }
      expect(k.solved()).toBe(true);
    }
  });
  it('grades the lesson as level 1', () => {
    const g = grade(TUTORIAL_PUZZLE.cages, TUTORIAL_PUZZLE.givens, 1);
    expect(g.solved).toBe(true);
  });
  it('explains the 45 rule', () => {
    const texts = new Set<string>();
    for (let s = 1; s <= 6 && ![...texts].some((t) => t.startsWith('The 45 rule')); s++) {
      const p = generate('medium', s);
      const k = new KState(p.cages, p.givens);
      while (!k.solved()) { const st = nextStep(k, 4)!; texts.add(st.text); k.apply(st); }
    }
    expect([...texts].some((t) => t.startsWith('The 45 rule') && t.includes('45'))).toBe(true);
  });
});

describe('hints', () => {
  const p = generate('medium', 5);
  it('points out a wrong digit first', () => {
    const v = p.givens.slice();
    const c = v.findIndex((x) => !x);
    v[c] = (p.solution[c] % 9) + 1;
    const h = hintFor(p.cages, v, p.solution);
    expect(h.kind).toBe('mistake');
    expect(h.cells).toEqual([c]);
  });
  it('gives a cage step on a fresh grid', () => {
    const h = hintFor(p.cages, p.givens, p.solution);
    expect(h.kind).toBe('step');
    expect(h.cages?.length).toBeGreaterThan(0);
  });
  it('knows when it is finished', () => {
    expect(hintFor(p.cages, p.solution, p.solution).kind).toBe('done');
  });
});

describe('outline', () => {
  it('draws four sides for a single square and joins an L shape', () => {
    expect(cagePath([0]).match(/M/g)!.length).toBe(4);
    // L: (0,0),(1,0),(1,1): concave corner pokes past the square edge
    const d = cagePath([0, 9, 10], 0.1);
    expect(d).toContain('1.1');
  });
});
