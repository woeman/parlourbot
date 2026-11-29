import { describe, expect, it } from 'vitest';
import {
  COMBOS, DIFFICULTIES, KState, PARAMS, analyseRun, bit, combinations, comboSentence, generate, grade, hintFor, layoutFrom, nextStep, solveCount,
  type DifficultyId, type Layout,
} from './engine';
import { TUTORIAL_PUZZLE } from './tutorial';

describe('combinations', () => {
  it('knows the classic one-way sums', () => {
    expect(combinations(2, 3)).toEqual([[1, 2]]);
    expect(combinations(2, 17)).toEqual([[8, 9]]);
    expect(combinations(3, 6)).toEqual([[1, 2, 3]]);
    expect(combinations(3, 24)).toEqual([[7, 8, 9]]);
    expect(combinations(4, 10)).toEqual([[1, 2, 3, 4]]);
    expect(combinations(9, 45)).toEqual([[1, 2, 3, 4, 5, 6, 7, 8, 9]]);
    expect(combinations(2, 10).length).toBe(4); // 1+9 2+8 3+7 4+6
    expect(combinations(2, 2)).toEqual([]); // 1+1 repeats
  });
  it('has the right totals', () => {
    let n = 0;
    for (let l = 1; l <= 9; l++) for (let s = 0; s <= 45; s++) n += COMBOS[l][s].length;
    expect(n).toBe(511);
  });
  it('explains them in plain English', () => {
    expect(comboSentence(2, 3)).toBe('A 2-square run adding up to 3 must be 1 and 2.');
  });
});

describe('run analysis', () => {
  it('uses exact fitting, not just combinations', () => {
    // 2 squares make 10; first square can only be 1 or 2 -> second must be 9 or 8
    const a = analyseRun([bit(1) | bit(2), 511], 10)!;
    expect(a.allowed[0]).toBe(bit(1) | bit(2));
    expect(a.allowed[1]).toBe(bit(8) | bit(9));
  });
  it('spots an impossible run', () => {
    expect(analyseRun([bit(5), bit(5)], 10)).toBeNull();
  });
});

function checkLayout(L: Layout, size: number) {
  const n = size * size;
  for (let i = 0; i < n; i++) {
    const r = (i / size) | 0, c = i % size;
    if (r === 0 || c === 0) expect(L.white[i]).toBe(false);
    if (r > 0 && c > 0) expect(L.white[i]).toBe(L.white[(size - r) * size + (size - c)]); // symmetric
    if (L.white[i]) {
      expect(L.acrossOf[i]).toBeGreaterThanOrEqual(0);
      expect(L.downOf[i]).toBeGreaterThanOrEqual(0);
    }
  }
  for (const run of L.runs) {
    expect(run.cells.length).toBeGreaterThanOrEqual(2);
    expect(run.cells.length).toBeLessThanOrEqual(9);
  }
  // connected
  const start = L.white.indexOf(true);
  const seen = new Set([start]);
  const q = [start];
  while (q.length) {
    const i = q.pop()!;
    for (const j of [i - 1, i + 1, i - size, i + size]) {
      if (j < 0 || j >= n || !L.white[j] || seen.has(j)) continue;
      if (Math.abs((j % size) - (i % size)) > 1) continue;
      seen.add(j);
      q.push(j);
    }
  }
  expect(seen.size).toBe(L.white.filter(Boolean).length);
}

function checkFill(L: Layout, sol: number[]) {
  for (const run of L.runs) {
    const ds = run.cells.map((c) => sol[c]);
    expect(new Set(ds).size).toBe(ds.length);
    ds.forEach((d) => expect(d >= 1 && d <= 9).toBe(true));
    expect(ds.reduce((a, b) => a + b, 0)).toBe(run.sum);
  }
}

describe('tutorial puzzle', () => {
  const L = layoutFrom(TUTORIAL_PUZZLE.size, TUTORIAL_PUZZLE.solution);
  it('has the expected runs and a single solution', () => {
    expect(L.runs.length).toBe(6);
    expect(L.acrossClue[4]).toBe(3);
    expect(L.downClue[1]).toBe(4);
    checkFill(L, TUTORIAL_PUZZLE.solution);
    expect(solveCount(L, 2).count).toBe(1);
    expect(grade(L).level).toBe(1);
  });
});

describe('uniqueness solver', () => {
  it('finds both answers to an ambiguous square', () => {
    // a 2x2 block of whites can swap 1/2 diagonally: across 3,3 and down 3,3
    const sol = [0, 0, 0, 0, 1, 2, 0, 2, 1];
    const L = layoutFrom(3, sol);
    expect(solveCount(L, 5).count).toBe(2);
  });
});

const SEEDS: Record<DifficultyId, number> = { easy: 30, medium: 25, hard: 20, expert: 15 };
describe.each(DIFFICULTIES)('generator: %s', (diff: DifficultyId) => {
  const P = PARAMS[diff];
  const puzzles = Array.from({ length: SEEDS[diff] }, (_, i) => {
    const t = performance.now();
    const p = generate(diff, 500 + i * 104729);
    return { p, ms: performance.now() - t, L: layoutFrom(p.size, p.solution) };
  });

  it(`produces ${SEEDS[diff]} well-formed puzzles with exactly one solution`, () => {
    for (const { p, L } of puzzles) {
      expect(p.size).toBe(P.size);
      checkLayout(L, p.size);
      checkFill(L, p.solution);
      const r = solveCount(L, 2, 2_000_000);
      expect(r.aborted).toBe(false);
      expect(r.count).toBe(1);
      expect(r.solutions[0]).toEqual(p.solution);
    }
  });

  it('can be solved by the logical solver at a fitting level', () => {
    for (const { p, L } of puzzles) {
      const g = grade(L);
      expect(g.solved).toBe(true);
      expect(g.level).toBe(p.level);
      expect(g.level).toBeGreaterThanOrEqual(P.levels[0] - 1);
      expect(g.level).toBeLessThanOrEqual(P.levels[1]);
    }
  });

  it('never takes a logical step that contradicts the solution', () => {
    for (const { p, L } of puzzles.slice(0, 6)) {
      const s = new KState(L);
      while (!s.solved()) {
        const st = nextStep(s)!;
        expect(st).toBeTruthy();
        if (st.place) expect(p.solution[st.place.cell]).toBe(st.place.digit);
        for (const e of st.elim ?? []) expect(p.solution[e.cell]).not.toBe(e.digit);
        s.apply(st);
      }
    }
  });

  it('is deterministic for a seed', () => {
    expect(generate(diff, 500).solution).toEqual(puzzles[0].p.solution);
  });

  it('generates quickly', () => {
    const times = puzzles.map((x) => x.ms).sort((a, b) => a - b);
    expect(times[Math.floor(times.length / 2)]).toBeLessThan(400);
    expect(times[times.length - 1]).toBeLessThan(2500);
  });
});

describe('levels get harder', () => {
  it('easy puzzles mostly need only combinations and crossings; hard ones need exact fitting', () => {
    const lv = (d: DifficultyId) => Array.from({ length: 8 }, (_, i) => generate(d, 77 + i).level);
    const easy = lv('easy'), hard = lv('hard');
    expect(Math.max(...easy)).toBeLessThanOrEqual(2);
    expect(Math.min(...hard)).toBeGreaterThanOrEqual(3);
  });
});

describe('hints', () => {
  const p = generate('medium', 31337);
  const L = layoutFrom(p.size, p.solution);
  const empty = new Array(p.size * p.size).fill(0);
  it('points out wrong entries', () => {
    const v = empty.slice();
    const c = L.white.indexOf(true);
    v[c] = (p.solution[c] % 9) + 1;
    const h = hintFor(L, v, p.solution);
    expect(h.kind).toBe('mistake');
    expect(h.cells).toEqual([c]);
  });
  it('explains a correct placement', () => {
    const h = hintFor(L, empty, p.solution);
    expect(h.kind).toBe('step');
    expect(p.solution[h.place!.cell]).toBe(h.place!.digit);
    expect(h.text).toMatch(/run|square/);
  });
  it('can walk a whole puzzle with hints', () => {
    const v = empty.slice();
    for (let i = 0; i < 300; i++) {
      const h = hintFor(L, v, p.solution);
      if (h.kind === 'done') break;
      expect(h.kind).toBe('step');
      v[h.place!.cell] = h.place!.digit;
    }
    expect(v).toEqual(p.solution);
  });
  it('mentions the classic crossing for the lesson grid', () => {
    const T = layoutFrom(TUTORIAL_PUZZLE.size, TUTORIAL_PUZZLE.solution);
    const h = hintFor(T, new Array(16).fill(0), TUTORIAL_PUZZLE.solution);
    expect(h.kind).toBe('step');
    expect(h.text).toMatch(/must be/);
  });
});
