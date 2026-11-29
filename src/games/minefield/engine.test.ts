import { describe, it, expect } from 'vitest';
import {
  LEVELS, generate, isSolvableFrom, makeBoard, Solver, geometry, floodOpen, chordTargets, isWon, findHint,
  clampCustom, COVERED, OPEN, FLAG,
} from './engine';
import { TUTORIAL_BOARD } from './tutorialBoard';
import { mulberry32 } from '@/core/rng';

describe('geometry', () => {
  it('has 3, 5 and 8 neighbours at corner, edge and middle', () => {
    const g = geometry(9, 9);
    expect(g.nbrs[0].length).toBe(3);
    expect(g.nbrs[4].length).toBe(5);
    expect(g.nbrs[40].length).toBe(8);
  });
});

describe('generation', () => {
  for (const L of LEVELS) {
    it(`${L.label}: first click safe, opens an area, solvable by logic (many seeds)`, () => {
      const seeds = L.id === 'expert' ? 40 : 80;
      const rng = mulberry32(1234 + L.w);
      for (let s = 0; s < seeds; s++) {
        const first = Math.floor(rng() * L.w * L.h);
        const r = generate(L.w, L.h, L.mines, first, mulberry32(s * 31 + 7));
        expect(r.mines.length).toBe(L.mines);
        expect(new Set(r.mines).size).toBe(L.mines);
        const b = makeBoard(L.w, L.h, r.mines);
        expect(b.mines[first]).toBe(0);
        expect(b.counts[first]).toBe(0); // opens an area
        expect(isSolvableFrom(L.w, L.h, r.mines, first)).toBe(true);
      }
    });
  }
  it('Expert generates in well under 1.5 s', () => {
    const L = LEVELS[2];
    let worst = 0;
    for (let s = 0; s < 30; s++) {
      const t = performance.now();
      generate(L.w, L.h, L.mines, 7 * 30 + 15, mulberry32(900 + s));
      worst = Math.max(worst, performance.now() - t);
    }
    expect(worst).toBeLessThan(1500);
  });
  it('portrait Expert (16 x 30) and corner first clicks work too', () => {
    for (let s = 0; s < 15; s++) {
      const r = generate(16, 30, 99, 0, mulberry32(s + 50));
      expect(isSolvableFrom(16, 30, r.mines, 0)).toBe(true);
    }
  });
  it('custom boards at the maximum density stay fast', () => {
    const c = clampCustom(30, 24, 999);
    expect(c.mines).toBe(Math.floor(30 * 24 * 0.22));
    const t = performance.now();
    for (let s = 0; s < 5; s++) {
      const r = generate(c.w, c.h, c.mines, 12 * 30 + 15, mulberry32(s + 3));
      expect(isSolvableFrom(c.w, c.h, r.mines, 12 * 30 + 15)).toBe(true);
    }
    expect((performance.now() - t) / 5).toBeLessThan(1500);
  });
  it('is deterministic for a seed', () => {
    const a = generate(16, 16, 40, 100, mulberry32(5));
    const b = generate(16, 16, 40, 100, mulberry32(5));
    expect(a.mines).toEqual(b.mines);
  });
});

/** Brute force: every mine layout consistent with the opened numbers and the total. */
function consistentLayouts(w: number, h: number, total: number, know: Uint8Array, counts: Uint8Array) {
  const g = geometry(w, h);
  const covered = [...know.keys()].filter((i) => know[i] !== 1);
  const out: Set<number>[] = [];
  const n = covered.length;
  const rec = (i: number, chosen: number[]) => {
    if (chosen.length > total) return;
    if (i === n) {
      if (chosen.length !== total) return;
      const set = new Set(chosen);
      for (let c = 0; c < g.n; c++) {
        if (know[c] !== 1) continue;
        let k = 0;
        for (const j of g.nbrs[c]) if (set.has(j)) k++;
        if (k !== counts[c]) return;
      }
      out.push(set);
      return;
    }
    rec(i + 1, chosen);
    chosen.push(covered[i]);
    rec(i + 1, chosen);
    chosen.pop();
  };
  rec(0, []);
  return out;
}

describe('solver soundness (checked by brute force on small boards)', () => {
  it('every deduction holds in every consistent layout', () => {
    const rng = mulberry32(77);
    let checked = 0;
    for (let t = 0; t < 300 && checked < 120; t++) {
      const w = 5, h = 4, m = 3 + Math.floor(rng() * 3);
      const cells = new Set<number>();
      while (cells.size < m) cells.add(Math.floor(rng() * w * h));
      const b = makeBoard(w, h, cells);
      const start = [...Array(w * h).keys()].find((i) => !b.mines[i] && b.counts[i] === 0);
      if (start === undefined) continue;
      const s = new Solver(b);
      s.open(start);
      for (let round = 0; round < 50 && !s.done; round++) {
        const ds = s.step();
        if (!ds.length) break;
        // knowledge as the player would have it: opened cells only (mines found so far are implied)
        const view = new Uint8Array(s.know.map((v) => (v === 1 ? 1 : 0)));
        const layouts = consistentLayouts(w, h, b.total, view, b.counts);
        for (const d of ds) {
          for (const L of layouts) expect(L.has(d.cell)).toBe(d.mine);
          checked++;
        }
        s.apply(ds);
      }
    }
    expect(checked).toBeGreaterThan(100);
  });
});

describe('play helpers', () => {
  const b = makeBoard(5, 5, [24]); // single mine in the bottom-right corner
  it('flood opens zeros with distances', () => {
    const st = new Uint8Array(25);
    const opened = floodOpen(b, st, 0);
    expect(opened[0]).toEqual({ cell: 0, d: 0 });
    expect(opened.length).toBe(24);
    expect(isWon(b, st)).toBe(true);
  });
  it('chord needs exactly the right number of flags', () => {
    const st = new Uint8Array(25);
    st[18] = OPEN; // the 1 diagonally next to the mine
    expect(chordTargets(b, st, 18)).toBeNull();
    st[24] = FLAG;
    const t = chordTargets(b, st, 18)!;
    expect(t).not.toContain(24);
    expect(t.length).toBe(7);
  });
  it('hints point out mistaken flags first, then a safe square', () => {
    const r = generate(9, 9, 10, 40, mulberry32(11));
    const b2 = makeBoard(9, 9, r.mines);
    const st = new Uint8Array(81).fill(COVERED);
    floodOpen(b2, st, 40);
    const coveredSafe = [...st.keys()].filter((i) => st[i] === COVERED && !b2.mines[i]);
    if (coveredSafe.length) {
      st[coveredSafe[0]] = FLAG;
      expect(findHint(b2, st).kind).toBe('wrong-flag');
      st[coveredSafe[0]] = COVERED;
    }
    // follow hints all the way to a win: each must be true
    for (let i = 0; i < 200 && !isWon(b2, st); i++) {
      const h = findHint(b2, st);
      expect(['safe', 'mine']).toContain(h.kind);
      expect(h.text.length).toBeGreaterThan(20);
      if (h.kind === 'safe') {
        expect(b2.mines[h.cell!]).toBe(0);
        floodOpen(b2, st, h.cell!);
      } else {
        expect(b2.mines[h.cell!]).toBe(1);
        st[h.cell!] = FLAG;
      }
    }
    expect(isWon(b2, st)).toBe(true);
  });
});

describe('tutorial board', () => {
  it('is solvable from the lesson start, with the scripted flag and chord', () => {
    const T = TUTORIAL_BOARD;
    expect(isSolvableFrom(T.w, T.h, T.mines, T.first)).toBe(true);
    const b = makeBoard(T.w, T.h, T.mines);
    const st = new Uint8Array(T.w * T.h);
    floodOpen(b, st, T.first);
    expect(st[T.flagFrom]).toBe(OPEN);
    expect(b.counts[T.flagFrom]).toBe(1);
    expect(b.mines[T.flag]).toBe(1);
    st[T.flag] = FLAG;
    expect(chordTargets(b, st, T.chord)?.length).toBeGreaterThan(0);
  });
});
