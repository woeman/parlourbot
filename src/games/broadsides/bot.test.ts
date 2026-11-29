import { describe, expect, it } from 'vitest';
import { mulberry32 } from '@/core/rng';
import { FLEET, apply, around, init, parseCell, randomFleet, shipCells, sunkCells, viewFor, type BsState } from './engine';
import { chooseMove, density, type BsLevel } from './bot';

function shotsToSink(level: BsLevel, seed: number, noTouch = false) {
  const r = mulberry32(seed);
  let s: BsState = init({ noTouch });
  s = apply(s, { t: 'place', ships: randomFleet(r, noTouch) });
  s = apply(s, { t: 'place', ships: randomFleet(r, noTouch) });
  let n = 0;
  while (s.phase !== 'over') {
    s = { ...s, turn: 0 };
    const m = chooseMove(viewFor(s, 0), 0, level, r);
    if (m.t !== 'fire') throw new Error('bad move');
    expect(s.shots[0][m.cell]).toBe(0);
    s = apply(s, m);
    n++;
  }
  return n;
}
const avg = (lv: BsLevel, noTouch = false, games = 80) => {
  let t = 0;
  for (let g = 0; g < games; g++) t += shotsToSink(lv, 1000 + g, noTouch);
  return t / games;
};

describe('Broadsides bots', () => {
  it('get steadily better: beginner > regular > expert in shots needed', () => {
    const b = avg('beginner');
    const r = avg('regular');
    const e = avg('expert');
    expect(b).toBeGreaterThan(r + 10);
    expect(r).toBeGreaterThan(e + 3);
    expect(e).toBeLessThan(48);
    expect(b).toBeGreaterThan(70); // a child playing sensibly needs about 60-70
  });
  it('use the no-touching rule: never fire next to a sunk ship', () => {
    for (let g = 0; g < 30; g++) {
      const r = mulberry32(g);
      let s: BsState = init({ noTouch: true });
      s = apply(s, { t: 'place', ships: randomFleet(r, true) });
      s = apply(s, { t: 'place', ships: randomFleet(r, true) });
      while (s.phase !== 'over') {
        s = { ...s, turn: 0 };
        const m = chooseMove(viewFor(s, 0), 0, 'expert', r);
        if (m.t !== 'fire') throw new Error();
        const sunk = sunkCells(s, 1);
        expect(around(m.cell).some((a) => sunk.has(a))).toBe(false);
        s = apply(s, m);
      }
    }
  });
  it('do not peek: the choice depends only on the view', () => {
    const r = mulberry32(3);
    let a: BsState = init();
    a = apply(a, { t: 'place', ships: randomFleet(r, false) });
    let b = a;
    a = apply(a, { t: 'place', ships: randomFleet(mulberry32(10), false) });
    b = apply(b, { t: 'place', ships: randomFleet(mulberry32(11), false) });
    for (const lv of ['beginner', 'regular', 'expert'] as BsLevel[]) {
      expect(chooseMove(viewFor(a, 0), 0, lv, mulberry32(5))).toEqual(chooseMove(viewFor(b, 0), 0, lv, mulberry32(5)));
    }
  });
  it('regular and expert follow up a hit beside it', () => {
    let s: BsState = init();
    s = apply(s, { t: 'place', ships: randomFleet(mulberry32(1), false) });
    s = apply(s, { t: 'place', ships: [{ r: 0, c: 0, dir: 'h' }, { r: 2, c: 0, dir: 'h' }, { r: 4, c: 0, dir: 'v' }, { r: 4, c: 5, dir: 'h' }, { r: 9, c: 8, dir: 'h' }] });
    s = apply(s, { t: 'fire', cell: parseCell('E6') }); // hit the corvette
    const beside = ['D6', 'F6', 'E5', 'E7'].map(parseCell);
    for (const lv of ['regular', 'expert'] as BsLevel[]) {
      const m = chooseMove(viewFor({ ...s, turn: 0 }, 0), 0, lv, mulberry32(2));
      expect(m.t === 'fire' && beside.includes(m.cell)).toBe(true);
    }
    const d = density(viewFor({ ...s, turn: 0 }, 0), 0);
    expect(d.target).toBe(true);
    expect(beside).toContain(d.best);
    expect(shipCells({ r: 4, c: 5, dir: 'h' }, FLEET[3].len)).toContain(parseCell('E6'));
  });
});
