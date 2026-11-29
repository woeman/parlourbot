import { describe, expect, it } from 'vitest';
import { mulberry32 } from '@/core/rng';
import {
  FLEET, SIZE, apply, around, check, engine, fleetError, init, parseCell, cellName, placementError, randomFleet, shipCells, toMove, viewFor,
  type BsState, type ShipPlace,
} from './engine';
import { TUT_DRAFT, TUT_ENEMY } from './tutorial';

const fleetA: ShipPlace[] = [
  { r: 0, c: 0, dir: 'h' }, // A1-A5
  { r: 2, c: 0, dir: 'h' }, // C1-C4
  { r: 4, c: 0, dir: 'v' }, // E1-G1
  { r: 4, c: 5, dir: 'h' }, // E6-E8
  { r: 9, c: 8, dir: 'h' }, // J9-J10
];
const started = (opts = {}) => apply(apply(init(opts), { t: 'place', ships: fleetA }), { t: 'place', ships: TUT_ENEMY });
const fire = (s: BsState, ...names: string[]) => names.reduce((g, n) => apply(g, { t: 'fire', cell: parseCell(n) }), s);

describe('cells and ships', () => {
  it('names cells A1..J10', () => {
    expect(cellName(0)).toBe('A1');
    expect(cellName(99)).toBe('J10');
    for (let c = 0; c < 100; c++) expect(parseCell(cellName(c))).toBe(c);
  });
  it('a fleet is 5, 4, 3, 3 and 2 squares long', () => {
    expect(FLEET.map((f) => f.len)).toEqual([5, 4, 3, 3, 2]);
    expect(shipCells({ r: 1, c: 2, dir: 'v' }, 3)).toEqual([12, 22, 32]);
  });
});

describe('placement', () => {
  it('rejects ships off the chart and overlaps', () => {
    expect(placementError([], 0, { r: 0, c: 6, dir: 'h' }, false)).toMatch(/edge/);
    expect(placementError([], 0, { r: 6, c: 0, dir: 'v' }, false)).toMatch(/edge/);
    expect(placementError([{ r: 0, c: 0, dir: 'h' }], 1, { r: 0, c: 3, dir: 'v' }, false)).toMatch(/overlap/);
    expect(placementError([{ r: 0, c: 0, dir: 'h' }], 1, { r: 1, c: 0, dir: 'h' }, false)).toBeNull();
  });
  it('with no touching on, ships need sea all round, corners included', () => {
    expect(placementError([{ r: 0, c: 0, dir: 'h' }], 1, { r: 1, c: 0, dir: 'h' }, true)).toMatch(/touching/);
    expect(placementError([{ r: 0, c: 0, dir: 'h' }], 1, { r: 1, c: 5, dir: 'h' }, true)).toMatch(/touching/); // diagonal from A5
    expect(placementError([{ r: 0, c: 0, dir: 'h' }], 1, { r: 2, c: 0, dir: 'h' }, true)).toBeNull();
    expect(fleetError(fleetA, true)).toBeNull();
    expect(fleetError(fleetA.map((s, i) => (i === 1 ? { r: 1, c: 0, dir: 'h' as const } : s)), true)).toMatch(/touching/);
  });
  it('random fleets are always legal, under both rules', () => {
    const r = mulberry32(1);
    for (let k = 0; k < 300; k++) {
      expect(fleetError(randomFleet(r, false), false)).toBeNull();
      expect(fleetError(randomFleet(r, true), true)).toBeNull();
      expect(fleetError(randomFleet(r, false, true), false)).toBeNull();
    }
  });
  it('both seats place in turn, then the battle starts with seat 0', () => {
    let s = init();
    expect(toMove(s)).toBe(0);
    expect(check(s, { t: 'place', ships: fleetA.slice(0, 4) })).toMatch(/all five/);
    s = apply(s, { t: 'place', ships: fleetA });
    expect(toMove(s)).toBe(1);
    expect(check(s, { t: 'fire', cell: 0 })).toMatch(/Place/);
    s = apply(s, { t: 'place', ships: TUT_ENEMY });
    expect(s.phase).toBe('play');
    expect(toMove(s)).toBe(0);
  });
  it('the lesson fleets are legal', () => {
    expect(fleetError(TUT_ENEMY, false)).toBeNull();
    expect(fleetError([...TUT_DRAFT.slice(0, 4), { r: 9, c: 0, dir: 'h' }], false)).toBeNull();
  });
});

describe('firing', () => {
  it('miss, hit and sunk, with turns alternating', () => {
    let s = started();
    s = fire(s, 'B2');
    expect(s.log.at(-1)).toMatchObject({ seat: 0, res: 'miss' });
    expect(s.turn).toBe(1);
    s = fire(s, 'J1');
    s = fire(s, 'E5');
    expect(s.log.at(-1)).toMatchObject({ res: 'hit', ship: 4 });
    s = fire(s, 'J2');
    s = fire(s, 'E6');
    expect(s.log.at(-1)).toMatchObject({ res: 'sunk', ship: 4 });
    expect(s.sunk[1]).toEqual([4]);
  });
  it('cannot fire twice at the same square', () => {
    const s = fire(started(), 'B2', 'J1');
    expect(check(s, { t: 'fire', cell: parseCell('B2') })).toMatch(/already/);
  });
  it('fire again on a hit, when that rule is on', () => {
    let s = started({ fireAgain: true });
    s = fire(s, 'E5');
    expect(s.turn).toBe(0);
    s = fire(s, 'B2');
    expect(s.turn).toBe(1);
  });
  it('sinking the whole fleet wins', () => {
    let s = started({ fireAgain: true });
    const cells = TUT_ENEMY.flatMap((sh, i) => shipCells(sh, FLEET[i].len));
    for (const c of cells) s = apply(s, { t: 'fire', cell: c });
    expect(s.phase).toBe('over');
    expect(s.winner).toBe(0);
    expect(engine.result(s)).toEqual([1, 0]);
    expect(engine.isOver(s)).toBe(true);
  });
});

describe('hidden information', () => {
  it('viewFor hides the other fleet until ships sink, and shows everything at the end', () => {
    let s = started();
    let v = viewFor(s, 0);
    expect(v.fleets[1].every((x) => x === null)).toBe(true);
    expect(v.fleets[0]).toEqual(fleetA);
    s = fire(s, 'E5', 'A1', 'E6');
    v = viewFor(s, 0);
    expect(v.fleets[1][4]).toEqual(TUT_ENEMY[4]);
    expect(v.fleets[1].filter(Boolean).length).toBe(1);
    expect(viewFor(s, 1).fleets[0].every((x) => x === null)).toBe(true);
    const over = { ...s, phase: 'over' as const };
    expect(viewFor(over, 0).fleets[1]).toEqual(TUT_ENEMY);
  });
  it('legal moves are the untried squares; the state survives JSON', () => {
    const s = fire(started(), 'B2', 'J1');
    const j = JSON.parse(JSON.stringify(s)) as BsState;
    expect(engine.legalMoves(j).length).toBe(SIZE * SIZE - 1);
    expect(around(0).sort((a, b) => a - b)).toEqual([1, 10, 11]);
  });
});
