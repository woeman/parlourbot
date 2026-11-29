import { describe, it, expect } from 'vitest';
import { mulberry32 } from '@/core/rng';
import { LAYOUTS, layoutById } from './layouts';
import {
  geometryOf, deal, isFree, freePairs, solve, validSolution, reshuffle, repairPlan, matches, matchKey, fullPairs, faceInfo,
  FLOWER0, SEASON0, FACE_COUNT,
} from './engine';
import { TUTORIAL } from './tutorialDeal';

describe('tile set', () => {
  it('has 144 tiles: 4 of each of 34 faces plus 4 flowers and 4 seasons', () => {
    const tiles = fullPairs().flat();
    expect(tiles.length).toBe(144);
    for (let f = 0; f < FLOWER0; f++) expect(tiles.filter((t) => t === f).length).toBe(4);
    for (let f = FLOWER0; f < FACE_COUNT; f++) expect(tiles.filter((t) => t === f).length).toBe(1);
  });
  it('flowers match flowers, seasons match seasons, nothing else crosses', () => {
    expect(matches(FLOWER0, FLOWER0 + 3)).toBe(true);
    expect(matches(SEASON0 + 1, SEASON0 + 2)).toBe(true);
    expect(matches(FLOWER0, SEASON0)).toBe(false);
    expect(matches(3, 3)).toBe(true);
    expect(matches(3, 12)).toBe(false);
    expect(matchKey(FLOWER0 + 2)).toBe(FLOWER0);
  });
  it('names every face', () => {
    for (let f = 0; f < FACE_COUNT; f++) expect(faceInfo(f).name.length).toBeGreaterThan(2);
    expect(faceInfo(0).name).toBe('1 of Teacups');
    expect(faceInfo(27).name).toBe('North weathervane');
  });
});

describe('layouts', () => {
  for (const L of LAYOUTS) {
    it(`${L.name}: even count, no two tiles in the same place, every raised tile supported`, () => {
      const g = geometryOf(L);
      expect(g.n % 2).toBe(0);
      const seen = new Set<string>();
      for (const p of L.positions) {
        const k = `${p.x},${p.y},${p.z}`;
        expect(seen.has(k)).toBe(false);
        seen.add(k);
      }
      for (let i = 0; i < g.n; i++) if (L.positions[i].z > 0) expect(g.below[i].length).toBeGreaterThan(0);
      // overlapping tiles on the same layer would be a layout bug
      for (let i = 0; i < g.n; i++)
        for (let j = i + 1; j < g.n; j++) {
          const a = L.positions[i];
          const b = L.positions[j];
          if (a.z === b.z) expect(Math.abs(a.x - b.x) >= 2 || Math.abs(a.y - b.y) >= 2).toBe(true);
        }
    });
  }
  it('the tortoise has 144 tiles in layers of 87, 36, 16, 4 and 1', () => {
    const L = layoutById('turtle');
    expect(L.positions.length).toBe(144);
    const byZ = [0, 1, 2, 3, 4].map((z) => L.positions.filter((p) => p.z === z).length);
    expect(byZ).toEqual([87, 36, 16, 4, 1]);
  });
  it('phone layouts are at most 8 tiles wide (fit 390px)', () => {
    for (const L of LAYOUTS.filter((l) => l.phone)) expect(geometryOf(L).width / 2).toBeLessThanOrEqual(8.5);
  });
});

describe('free tiles', () => {
  it('a tile is free only with nothing on top and one side open', () => {
    const g = geometryOf('pyramid');
    const present = new Array(g.n).fill(1);
    const free = present.map((_, i) => isFree(g, present, i));
    // corners of the bottom layer: free (outer side open, nothing above)
    const corner = g.pos.findIndex((p) => p.x === 0 && p.y === 0 && p.z === 0);
    expect(free[corner]).toBe(true);
    // a bottom tile in the middle of a row with both neighbours present is blocked
    const mid = g.pos.findIndex((p) => p.x === 4 && p.y === 0 && p.z === 0);
    expect(free[mid]).toBe(false);
    // a bottom tile under the second layer is covered
    const under = g.pos.findIndex((p) => p.x === 2 && p.y === 2 && p.z === 0);
    expect(free[under]).toBe(false);
    // the top of the heap: 4 tiles in a 2x2, each has one side open
    const tops = g.pos.map((p, i) => (p.z === 2 ? i : -1)).filter((i) => i >= 0);
    expect(tops.every((i) => free[i])).toBe(true);
  });
});

describe('dealing is always solvable', () => {
  for (const L of LAYOUTS) {
    it(`${L.name}: 40 deals, each with a valid construction solution and the right tile set`, () => {
      const g = geometryOf(L);
      const t0 = performance.now();
      for (let s = 0; s < 40; s++) {
        const d = deal(L.id, 1000 + s);
        expect(d.faces.every((f) => f >= 0)).toBe(true);
        // every match group has an even count
        const counts = new Map<number, number>();
        for (const f of d.faces) counts.set(matchKey(f), (counts.get(matchKey(f)) ?? 0) + 1);
        for (const c of counts.values()) expect(c % 2).toBe(0);
        expect(validSolution(g, d.faces, d.solution)).toBe(true);
      }
      const per = (performance.now() - t0) / 40;
      expect(per).toBeLessThan(300);
    });
  }

  for (const L of LAYOUTS) {
    it(`${L.name}: the independent solver also clears fresh deals`, () => {
      const g = geometryOf(L);
      let solved = 0;
      const N = L.id === 'turtle' ? 12 : 20;
      for (let s = 0; s < N; s++) {
        const d = deal(L.id, 77 + s);
        const r = solve(g, d.faces.map(() => 1), d.faces, 400_000);
        expect(r.solved).not.toBe(false);
        if (r.solved) {
          expect(validSolution(g, d.faces, r.path)).toBe(true);
          solved++;
        }
      }
      // the tortoise is a hard search; the construction order above is the real proof, so allow a few give-ups
      expect(solved).toBeGreaterThanOrEqual(L.id === 'turtle' ? N - 3 : N);
    }, 60_000);
  }
});

describe('reshuffle', () => {
  it('keeps the same faces on the same tiles and makes a winnable table from a mid-game position', () => {
    const g = geometryOf('tray');
    const rng = mulberry32(5);
    for (let s = 0; s < 20; s++) {
      const d = deal('tray', 500 + s);
      const present = d.faces.map(() => 1);
      // play some moves greedily (may wreck solvability)
      for (let k = 0; k < 12; k++) {
        const ps = freePairs(g, present, d.faces);
        if (!ps.length) break;
        const [a, b] = ps[Math.floor(rng() * ps.length)];
        present[a] = 0;
        present[b] = 0;
      }
      const before = d.faces.filter((_, i) => present[i]).map(matchKey).sort((a, b) => a - b);
      const r = reshuffle(g, present, d.faces, rng)!;
      expect(r).not.toBeNull();
      const after = r.faces.filter((_, i) => present[i]).map(matchKey).sort((a, b) => a - b);
      expect(after).toEqual(before);
      const sub = r.faces.map((f, i) => (present[i] ? f : -1));
      expect(validSolution(g, sub, r.solution)).toBe(true);
    }
  });
});

describe('solver', () => {
  it('proves a tiny blocked position impossible', () => {
    // pyramid with only two tiles left, one directly on top of the other, same face
    const g = geometryOf('pyramid');
    const present = new Array(g.n).fill(0);
    const top = g.pos.findIndex((p) => p.z === 1 && p.x === 2 && p.y === 2);
    const under = g.pos.findIndex((p) => p.z === 0 && p.x === 2 && p.y === 2);
    present[top] = 1;
    present[under] = 1;
    const faces = new Array(g.n).fill(5);
    expect(solve(g, present, faces).solved).toBe(false);
  });
});

describe('tutorial deal', () => {
  it('is winnable and the scripted first pair is free', () => {
    const g = geometryOf(TUTORIAL.layout);
    expect(TUTORIAL.faces.length).toBe(g.n);
    const r = solve(g, TUTORIAL.faces.map(() => 1), TUTORIAL.faces);
    expect(r.solved).toBe(true);
    const present = TUTORIAL.faces.map(() => 1);
    expect(isFree(g, present, TUTORIAL.first[0])).toBe(true);
    expect(isFree(g, present, TUTORIAL.first[1])).toBe(true);
    expect(matches(TUTORIAL.faces[TUTORIAL.first[0]], TUTORIAL.faces[TUTORIAL.first[1]])).toBe(true);
    expect(isFree(g, present, TUTORIAL.blocked)).toBe(false);
  });
});

describe('plan repair (for hints)', () => {
  it('follows the player when they take a different tile of the same kind', () => {
    const g = geometryOf('tray');
    let repaired = 0;
    for (let s = 0; s < 30; s++) {
      const d = deal('tray', 900 + s);
      const present = d.faces.map(() => 1);
      for (let k = 0; k < 10; k++) {
        const plan = repairPlan(g, d.solution, present, d.faces);
        if (!plan) break; // a genuine deviation may break the plan; the solver takes over then
        const [a, b] = plan[0];
        const alt = freePairs(g, present, d.faces).find(([x, y]) => (x === a || y === a) && x !== b && y !== b);
        const [x, y] = alt ?? [a, b];
        present[x] = 0;
        present[y] = 0;
        if (alt && repairPlan(g, d.solution, present, d.faces)) repaired++;
      }
      // following the plan exactly always works
      const fresh = d.faces.map(() => 1);
      for (const [a, b] of d.solution) {
        expect(repairPlan(g, d.solution, fresh, d.faces)![0]).toEqual([a, b]);
        fresh[a] = 0;
        fresh[b] = 0;
      }
    }
    expect(repaired).toBeGreaterThan(0);
  });
});
