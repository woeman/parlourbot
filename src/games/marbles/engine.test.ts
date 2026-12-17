import { describe, it, expect } from 'vitest';
import { CELLS, EMPTY, SIZE, LEVELS, bestMove, empties, findPath, linesThrough, move, newGame, points, reachable, type State } from './engine';

const at = (r: number, c: number) => r * SIZE + c;
const blank = (): number[] => Array(CELLS).fill(EMPTY);
const state = (grid: number[], extra: Partial<State> = {}): State => ({
  level: 'classic', grid, next: [0, 1, 2], score: 0, moves: 0, lines: 0, biggest: 0, rng: 42, over: false, ...extra,
});

describe('lost marbles engine', () => {
  it('starts with five marbles, no lines, three in the forecast', () => {
    for (const L of LEVELS) for (let seed = 1; seed < 60; seed++) {
      const s = newGame(L.id, seed);
      expect(CELLS - empties(s.grid).length).toBe(5);
      expect(linesThrough(s.grid, s.grid.map((_, i) => i))).toEqual([]);
      expect(s.next).toHaveLength(3);
      for (const c of [...s.grid.filter((v) => v !== EMPTY), ...s.next]) expect(c).toBeLessThan(L.colours);
    }
  });

  it('is deterministic for a seed', () => {
    expect(newGame('classic', 7)).toEqual(newGame('classic', 7));
    expect(newGame('classic', 7).grid).not.toEqual(newGame('classic', 8).grid);
  });

  it('scores more for longer lines', () => {
    expect([4, 5, 6, 7, 8, 9].map(points)).toEqual([0, 10, 14, 22, 34, 50]);
  });

  it('finds lines across, down and on both diagonals, but not four', () => {
    const g = blank();
    for (let k = 0; k < 4; k++) g[at(0, k)] = 1;
    expect(linesThrough(g, [at(0, 0)])).toEqual([]);
    g[at(0, 4)] = 1;
    expect(linesThrough(g, [at(0, 2)])).toHaveLength(5);
    const d = blank();
    for (let k = 0; k < 6; k++) d[at(k, k)] = 3;
    expect(linesThrough(d, [at(5, 5)])).toHaveLength(6);
    const a = blank();
    for (let k = 0; k < 5; k++) a[at(k, 8 - k)] = 2;
    expect(linesThrough(a, [at(2, 6)])).toHaveLength(5);
    const v = blank();
    for (let k = 2; k < 7; k++) v[at(k, 4)] = 0;
    v[at(4, 4)] = 5; // broken by another colour
    expect(linesThrough(v, [at(2, 4)])).toEqual([]);
  });

  it('counts a cross of two lines once per marble', () => {
    const g = blank();
    for (let k = 0; k < 5; k++) { g[at(4, k + 2)] = 0; g[at(k + 2, 4)] = 0; }
    expect(linesThrough(g, [at(4, 4)])).toHaveLength(9);
  });

  it('paths go only across and down through empty squares', () => {
    const g = blank();
    g[at(0, 0)] = 1;
    // wall off (0,0) except a gap
    g[at(1, 0)] = 2; g[at(1, 1)] = 2; g[at(0, 2)] = 2; g[at(1, 2)] = 2;
    expect(findPath(g, at(0, 0), at(8, 8))).toBeNull();
    expect(findPath(g, at(0, 0), at(0, 1))).toEqual([at(0, 0), at(0, 1)]);
    g[at(1, 1)] = EMPTY;
    const p = findPath(g, at(0, 0), at(8, 8))!;
    expect(p[0]).toBe(at(0, 0));
    expect(p[p.length - 1]).toBe(at(8, 8));
    for (let i = 1; i < p.length; i++) {
      const d = Math.abs(p[i] - p[i - 1]);
      expect(d === 1 || d === SIZE).toBe(true);
      expect(g[p[i]]).toBe(EMPTY);
    }
    // diagonal squeeze is not allowed
    const q = blank();
    q[at(4, 4)] = 1; q[at(3, 4)] = 2; q[at(5, 4)] = 2; q[at(4, 3)] = 2; q[at(4, 5)] = 2;
    expect(reachable(q, at(4, 4)).size).toBe(0);
  });

  it('a line removes marbles, scores, and brings no new marbles', () => {
    const g = blank();
    for (let k = 0; k < 4; k++) g[at(2, k)] = 4;
    g[at(7, 7)] = 4;
    const r = move(state(g), at(7, 7), at(2, 4))!;
    expect(r.cleared).toHaveLength(5);
    expect(r.gained).toBe(10);
    expect(r.spawned).toEqual([]);
    expect(empties(r.state.grid)).toHaveLength(CELLS);
    expect(r.state.score).toBe(10);
    expect(r.state.next).toEqual([0, 1, 2]);
  });

  it('a move with no line brings the forecast marbles and a new forecast', () => {
    const g = blank();
    g[at(0, 0)] = 1;
    const r = move(state(g), at(0, 0), at(8, 8))!;
    expect(r.spawned).toHaveLength(3);
    expect(r.spawned.map((i) => r.state.grid[i])).toEqual([0, 1, 2]);
    expect(r.state.grid[at(0, 0)]).toBe(EMPTY);
    expect(r.state.grid[at(8, 8)]).toBe(1);
    expect(r.state.moves).toBe(1);
  });

  it('rejects illegal moves', () => {
    const g = blank();
    g[at(0, 0)] = 1; g[at(0, 1)] = 2;
    const s = state(g);
    expect(move(s, at(4, 4), at(5, 5))).toBeNull(); // no marble
    expect(move(s, at(0, 0), at(0, 1))).toBeNull(); // occupied
    expect(move({ ...s, over: true }, at(0, 0), at(5, 5))).toBeNull();
  });

  it('ends when the board fills', () => {
    const g = blank().map((_, i) => (i % 2 ? 0 : 1) + 2 * ((Math.floor(i / SIZE) % 2)));
    // leave three free cells, with a marble able to move
    [at(8, 6), at(8, 7), at(8, 8)].forEach((i) => (g[i] = EMPTY));
    expect(linesThrough(g, g.map((_, i) => i))).toEqual([]);
    const r = move(state(g, { next: [5, 6, 5] }), at(8, 5), at(8, 6))!;
    expect(r.state.over).toBe(true);
    expect(empties(r.state.grid)).toHaveLength(0);
  });

  it('the hint completes a ready line', () => {
    const g = blank();
    for (let k = 0; k < 4; k++) g[at(6, k + 1)] = 3;
    g[at(0, 8)] = 3;
    g[at(3, 3)] = 1;
    const h = bestMove(state(g))!;
    expect(h.clears).toBe(5);
    expect([at(6, 0), at(6, 5)]).toContain(h.to);
    expect(h.text).toMatch(/Ochre/);
  });

  it('plays a whole game to the end with hints, quickly', () => {
    for (const L of LEVELS) {
      let s = newGame(L.id, 99);
      const t = performance.now();
      let n = 0;
      while (!s.over && n < 2000) {
        const h = bestMove(s);
        if (!h) break;
        const r = move(s, h.from, h.to)!;
        expect(r).not.toBeNull();
        s = r.state;
        n++;
      }
      expect(s.over || !bestMove(s)).toBe(true);
      expect(s.score).toBeGreaterThan(0);
      expect((performance.now() - t) / n).toBeLessThan(40);
    }
  });
});
