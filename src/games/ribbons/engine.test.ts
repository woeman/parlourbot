import { describe, it, expect } from 'vitest';
import { mulberry32 } from '@/core/rng';
import {
  solve, generate, neighbours, randomHamiltonian, hasSelfHug, selfTouches, adjacent, PALETTE,
  TUTORIAL_PUZZLE, emptyPlay, startDrag, dragTo, dragView, isSolved, isComplete, coverage,
  hint, applyRibbon, stepsBetween, type DifficultyId, type Puzzle,
} from './engine';

/** Plain exhaustive counter with no pruning, to check the fast solver against. */
function bruteCount(size: number, dots: [number, number][]): number {
  const N = size * size, nb = neighbours(size);
  const g = new Int8Array(N).fill(-1);
  dots.forEach(([a, b], k) => { g[a] = k; g[b] = k; });
  let count = 0;
  const go = (k: number, head: number) => {
    if (k === dots.length) { if (g.every((v) => v >= 0)) count++; return; }
    for (const m of nb[head]) {
      if (m === dots[k][1]) { go(k + 1, k + 1 < dots.length ? dots[k + 1][0] : -1); continue; }
      if (g[m] !== -1) continue;
      g[m] = k; go(k, m); g[m] = -1;
    }
  };
  go(0, dots[0][0]);
  return count;
}

function checkPuzzle(p: Puzzle) {
  const n = p.size;
  // the solution is a valid partition: every cell exactly once, each ribbon a simple orthogonal path
  const seen = new Set<number>();
  p.solution.forEach((path, k) => {
    expect(path[0]).toBe(p.dots[k][0]);
    expect(path[path.length - 1]).toBe(p.dots[k][1]);
    path.forEach((c, i) => {
      expect(seen.has(c)).toBe(false);
      seen.add(c);
      if (i) expect(adjacent(n, path[i - 1], c)).toBe(true);
    });
    expect(path.length).toBeGreaterThanOrEqual(2);
    expect(selfTouches(n, path)).toBe(0);
  });
  expect(seen.size).toBe(n * n);
  expect(hasSelfHug(n, p.solution)).toBe(false);
  expect(p.dots.length).toBeLessThanOrEqual(PALETTE.length);
  // at most one length-2 ribbon
  expect(p.solution.filter((s) => s.length < 3).length).toBeLessThanOrEqual(1);
  // unique: exhaustive search (no node budget) finds exactly one solution, and it is the stored one
  const r = solve(n, p.dots, 2, 1e9);
  expect(r.aborted).toBe(false);
  expect(r.count).toBe(1);
  const g = r.first!;
  p.solution.forEach((path, k) => path.forEach((c) => expect(g[c]).toBe(k)));
}

describe('solver', () => {
  it('agrees with brute force on random 4x4 and 5x5 boards (including ones with many solutions)', () => {
    const rng = mulberry32(7);
    let multi = 0, checked = 0;
    for (let t = 0; t < 300; t++) {
      const size = t % 2 ? 4 : 5;
      const ham = randomHamiltonian(size, rng);
      const paths: number[][] = [];
      for (let i = 0; i < ham.length;) { const l = 2 + Math.floor(rng() * 5); paths.push(ham.slice(i, i + l)); i += l; }
      if (paths[paths.length - 1].length < 2) continue;
      const dots = paths.map((p) => [p[0], p[p.length - 1]] as [number, number]);
      const b = bruteCount(size, dots);
      const s = solve(size, dots, 1000, 1e8);
      expect(s.count).toBe(b);
      checked++;
      if (b > 1) multi++;
    }
    expect(checked).toBeGreaterThan(200);
    expect(multi).toBeGreaterThan(20);
  });
  it('returns zero for an impossible board', () => {
    // two pairs that must cross: 2x2 diagonals
    expect(solve(2, [[0, 3], [1, 2]]).count).toBe(0);
  });
});

describe('generator', () => {
  const runs: Record<DifficultyId, number> = { easy: 60, medium: 50, hard: 40, expert: 25 };
  for (const d of Object.keys(runs) as DifficultyId[]) {
    it(`${d}: valid, unique, no 2x2 self-hugs, across ${runs[d]} seeds`, () => {
      for (let s = 1; s <= runs[d]; s++) {
        const p = generate(d, s * 7919);
        checkPuzzle(p);
      }
    }, 120000);
  }
  it('is deterministic for a seed', () => {
    expect(generate('hard', 42)).toEqual(generate('hard', 42));
  });
  it('generates quickly (expert well under the 1.5 s phone budget on desktop)', () => {
    const times: number[] = [];
    for (let s = 1; s <= 40; s++) {
      const t0 = performance.now();
      generate('expert', 1000 + s);
      times.push(performance.now() - t0);
    }
    times.sort((a, b) => a - b);
    const median = times[20], max = times[39];
    console.log(`expert generation: median ${median.toFixed(1)} ms, max ${max.toFixed(1)} ms`);
    expect(median).toBeLessThan(150);
    expect(max).toBeLessThan(1000);
  }, 60000);
});

describe('self-hug detection', () => {
  it('spots a 2x2 block of one colour', () => {
    expect(hasSelfHug(3, [[0, 1, 4, 3]])).toBe(true);
    expect(hasSelfHug(3, [[0, 1, 2, 5, 4, 3]])).toBe(true);
    expect(hasSelfHug(3, [[0, 1, 2], [3, 4, 5]])).toBe(false);
  });
});

describe('tutorial puzzle', () => {
  it('is valid and unique', () => checkPuzzle(TUTORIAL_PUZZLE));
});

describe('drawing rules', () => {
  const p = TUTORIAL_PUZZLE; // 5x5; colour 1 runs down the right edge 4..24
  it('draws a ribbon from dot to dot and completes it', () => {
    let st = emptyPlay(p);
    let d = startDrag(p, st, 4)!;
    for (const c of [9, 14, 19, 24]) d = dragTo(p, d, c);
    st = { paths: dragView(p, d) };
    expect(isComplete(p, st.paths[1], 1)).toBe(true);
    // cannot grow past the partner dot
    expect(dragTo(p, d, 23)).toBe(d);
  });
  it('cannot step onto another colour dot or jump', () => {
    const st = emptyPlay(p);
    let d = startDrag(p, st, 0)!; // red
    expect(dragTo(p, d, 5)).toBe(d); // 5 is the orange dot
    expect(dragTo(p, d, 2)).toBe(d); // not adjacent
    d = dragTo(p, d, 1);
    expect(d.path).toEqual([0, 1]);
  });
  it('backs up along its own ribbon', () => {
    let d = startDrag(p, emptyPlay(p), 0)!;
    for (const c of [1, 2, 3]) d = dragTo(p, d, c);
    d = dragTo(p, d, 1);
    expect(d.path).toEqual([0, 1]);
  });
  it('cuts other ribbons it crosses, and restores them if it backs off', () => {
    let st = emptyPlay(p);
    let d = startDrag(p, st, 4)!;
    for (const c of [9, 14, 19, 24]) d = dragTo(p, d, c);
    st = { paths: dragView(p, d) };
    // red from 0 along the top to 3 then across into 8 then 9 (blue's cell)
    let r = startDrag(p, st, 0)!;
    for (const c of [1, 2, 3, 8, 9]) r = dragTo(p, r, c);
    expect(dragView(p, r)[1]).toEqual([4]);
    r = dragTo(p, r, 8);
    expect(dragView(p, r)[1]).toEqual([4, 9, 14, 19, 24]);
  });
  it('picks up an existing ribbon from its middle, truncating it', () => {
    let st = emptyPlay(p);
    let d = startDrag(p, st, 4)!;
    for (const c of [9, 14, 19]) d = dragTo(p, d, c);
    st = { paths: dragView(p, d) };
    const g = startDrag(p, st, 14)!;
    expect(g.colour).toBe(1);
    expect(g.path).toEqual([4, 9, 14]);
  });
  it('steps between distant cells orthogonally', () => {
    const s = stepsBetween(5, 0, 12);
    expect(s[s.length - 1]).toBe(12);
    let prev = 0;
    for (const c of s) { expect(adjacent(5, prev, c)).toBe(true); prev = c; }
  });
  it('is solved only when every ribbon is joined and every square filled', () => {
    const st = { paths: p.solution.map((s) => s.slice()) };
    expect(isSolved(p, st)).toBe(true);
    expect(coverage(p, st)).toBe(1);
    const broken = { paths: st.paths.map((s, k) => (k === 0 ? s.slice(0, -1) : s)) };
    expect(isSolved(p, broken)).toBe(false);
  });
});

describe('hints', () => {
  it('reveals correct ribbons one at a time until solved, with an explanation', () => {
    const p = generate('medium', 5);
    let st = emptyPlay(p);
    for (let i = 0; i < p.dots.length; i++) {
      const h = hint(p, st)!;
      expect(h.text.length).toBeGreaterThan(30);
      st = applyRibbon(p, st, h.colour);
    }
    expect(isSolved(p, st)).toBe(true);
    expect(hint(p, st)).toBeNull();
  });
});
