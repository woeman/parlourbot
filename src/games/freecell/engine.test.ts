import { describe, it, expect } from 'vitest';
import {
  msDealOrder, dealGame, apply, isLegal, maxRun, runLength, canStack, settle, autoMove, isSafeHome, tapTarget, isWon,
  isFinishable, anyHomeMove, randomDeal, legalMoves, IMPOSSIBLE_DEALS, type FState, type Move,
} from './engine';
import { solve, solveRobust, verifySolution } from './solver';
import { explainMove } from './hints';
import { tutorialState } from './tutorialDeal';
import { makeCard } from '@/cards/deck';
import { mulberry32 } from '@/core/rng';
import type { Card, Rank, Suit } from '@/cards/types';

const C = (r: number, s: Suit): Card => makeCard(r as Rank, s);
const empty = (): FState => ({ deal: 0, cells: [null, null, null, null], found: [[], [], [], []], cols: Array.from({ length: 8 }, () => []), moves: 0 });
const ids = (cs: Card[]) => cs.map((c) => c.id).join(' ').replace(/10/g, 'T');

describe('Microsoft deal numbers', () => {
  it('deal #1 matches the published layout (Rosetta Code)', () => {
    expect(ids(msDealOrder(1))).toBe(
      'JD 2D 9H JC 5D 7H 7C 5H KD KC 9S 5S AD QC KH 3H 2S KS 9D QD JS AS AH 3C 4C 5C TS QH 4H AC 4D 7S 3S TD 4S TH 8H 2C JH 7D 6D 8S 8D QS 6C 3D 8C TC 6S 9C 2H 6H',
    );
  });
  it('deal #617 matches the published layout', () => {
    expect(ids(msDealOrder(617))).toBe(
      '7D AD 5C 3S 5S 8C 2D AH TD 7S QD AC 6D 8H AS KH TH QC 3H 9D 6S 8D 3D TC KD 5H 9S 3C 8S 7H 4D JS 4C QS 9C 9H 7C 6H 2C 2S 4S TS 2H 5D JC 6C JH QH JD KS KC 4H',
    );
  });
  it('deals 52 distinct cards across 8 columns (7,7,7,7,6,6,6,6)', () => {
    const s = dealGame(1000000);
    expect(s.cols.map((c) => c.length)).toEqual([7, 7, 7, 7, 6, 6, 6, 6]);
    expect(new Set(s.cols.flat().map((c) => c.id)).size).toBe(52);
    expect(s.cols[0][0].id).toBe(msDealOrder(1000000)[0].id);
  });
  it('random deals are in range and never impossible', () => {
    const r = mulberry32(5);
    for (let i = 0; i < 2000; i++) {
      const d = randomDeal(r);
      expect(d).toBeGreaterThanOrEqual(1);
      expect(d).toBeLessThanOrEqual(1_000_000);
      expect(IMPOSSIBLE_DEALS).not.toContain(d);
    }
    let k = 0;
    expect(randomDeal(() => [11981 / 1e6, 0.5][k++])).toBe(500001);
  });
});

describe('rules', () => {
  it('builds down in alternating colours; anything on an empty column', () => {
    expect(canStack(C(6, 'H'), C(7, 'S'))).toBe(true);
    expect(canStack(C(6, 'H'), C(7, 'D'))).toBe(false);
    expect(canStack(C(6, 'H'), C(8, 'C'))).toBe(false);
    expect(canStack(C(12, 'D'), undefined)).toBe(true);
  });
  it('supermove limit is (free cells + 1) * 2^(empty columns), destination empty column excluded', () => {
    const s = empty();
    s.cols.forEach((c, i) => { if (i < 6) c.push(C(13, i % 2 ? 'H' : 'S')); });
    expect(maxRun(s, false)).toBe(5 * 4);
    expect(maxRun(s, true)).toBe(5 * 2);
    s.cells = [C(1, 'S'), C(1, 'H'), null, null];
    expect(maxRun(s, false)).toBe(3 * 4);
    s.cols[6].push(C(5, 'C'));
    s.cols[7].push(C(5, 'D'));
    expect(maxRun(s, false)).toBe(3);
    expect(maxRun(s, true)).toBe(3); // no empty column at all: nothing to subtract
  });
  it('allows a run only within the limit', () => {
    const s = empty();
    // a 5-card run in column 0; target black 10 in column 1; all other columns occupied; 1 free cell
    s.cols[0] = [C(2, 'C'), C(9, 'H'), C(8, 'S'), C(7, 'H'), C(6, 'S'), C(5, 'H')];
    s.cols[1] = [C(10, 'C')];
    for (let i = 2; i < 8; i++) s.cols[i] = [C(13, 'D')];
    s.cells = [C(1, 'D'), C(2, 'D'), C(3, 'D'), null];
    expect(runLength(s.cols[0])).toBe(5);
    const m: Move = { from: { k: 'c', i: 0 }, to: { k: 'c', i: 1 }, n: 5 };
    expect(maxRun(s, false)).toBe(2);
    expect(isLegal(s, m)).toBe(false);
    s.cells = [null, null, null, null];
    s.cols[7] = [];
    expect(maxRun(s, false)).toBe(10);
    expect(isLegal(s, m)).toBe(true);
    const n = apply(s, m);
    expect(ids(n.cols[1])).toBe('TC 9H 8S 7H 6S 5H');
    expect(n.moves).toBe(1);
    expect(isLegal(s, { ...m, n: 6 })).toBe(false); // 2C is not part of the run
  });
  it('free cells take one card; foundations by suit from the Ace; never back off a foundation', () => {
    const s = empty();
    s.cols[0] = [C(2, 'S'), C(1, 'S')];
    s.cells = [C(9, 'H'), null, null, null];
    expect(isLegal(s, { from: { k: 'c', i: 0 }, to: { k: 'f', i: 0 }, n: 1 })).toBe(false);
    expect(isLegal(s, { from: { k: 'c', i: 0 }, to: { k: 'f', i: 1 }, n: 1 })).toBe(true);
    expect(isLegal(s, { from: { k: 'c', i: 0 }, to: { k: 'f', i: 1 }, n: 2 })).toBe(false);
    expect(isLegal(s, { from: { k: 'c', i: 0 }, to: { k: 'h', i: 1 }, n: 1 })).toBe(false);
    const a = apply(s, { from: { k: 'c', i: 0 }, to: { k: 'h', i: 0 }, n: 1 });
    expect(a.found[0].map((c) => c.id)).toEqual(['AS']);
    expect(isLegal(a, { from: { k: 'h', i: 0 }, to: { k: 'c', i: 3 }, n: 1 })).toBe(false);
  });
  it('auto-moves only safe cards', () => {
    const s = empty();
    s.found = [[C(1, 'S'), C(2, 'S')], [C(1, 'H')], [C(1, 'D')], [C(1, 'C')]];
    s.cols[0] = [C(3, 'S')];
    s.cols[1] = [C(2, 'H')];
    expect(isSafeHome(C(3, 'S'), s)).toBe(false); // red 2s not home yet
    expect(isSafeHome(C(2, 'H'), s)).toBe(true);
    const { state, auto } = settle(s);
    expect(auto.length).toBe(1);
    expect(state.found[1].length).toBe(2);
    expect(autoMove(state)).toBeNull();
  });
  it('tap goes home first, then a column, then an empty column, then a cell', () => {
    const s = empty();
    s.cols[0] = [C(1, 'H')];
    s.cols[1] = [C(8, 'C'), C(7, 'D')];
    s.cols[2] = [C(8, 'S')];
    s.cols[3] = [C(13, 'C'), C(9, 'S')];
    for (let i = 4; i < 8; i++) s.cols[i] = [C(13, 'D')];
    expect(tapTarget(s, { k: 'c', i: 0 }, 1)?.to).toEqual({ k: 'h', i: 1 });
    expect(tapTarget(s, { k: 'c', i: 1 }, 1)?.to).toEqual({ k: 'c', i: 2 });
    expect(tapTarget(s, { k: 'c', i: 3 }, 1)?.to).toEqual({ k: 'f', i: 0 });
    s.cols[7] = [];
    expect(tapTarget(s, { k: 'c', i: 3 }, 1)?.to).toEqual({ k: 'c', i: 7 });
  });
  it('a sorted position can be played out automatically', () => {
    let g = empty();
    g.cols = [[C(2, 'S'), C(1, 'H')], [C(2, 'H'), C(1, 'S')], [], [], [], [], [], []];
    expect(isFinishable(g)).toBe(true);
    let m;
    while ((m = anyHomeMove(g))) g = apply(g, m, false);
    expect(g.found[0].length + g.found[1].length).toBe(4);
    g.cols[2] = [C(3, 'S'), C(5, 'H')];
    expect(isFinishable(g)).toBe(false);
  });
});

describe('solver', () => {
  it('solves deals 1..40 and every solution replays to a win through the rules', () => {
    for (let d = 1; d <= 40; d++) {
      const r = solveRobust(dealGame(d));
      expect(r.status, `deal ${d}`).toBe('solved');
      expect(verifySolution(dealGame(d), r.moves), `deal ${d}`).toBe(true);
    }
  });
  it('solves a spread of deals across the million', () => {
    for (let k = 0; k < 25; k++) {
      const d = 1 + ((k * 39916801) % 1_000_000);
      const r = solveRobust(dealGame(d));
      expect(r.status, `deal ${d}`).toBe('solved');
      expect(verifySolution(dealGame(d), r.moves)).toBe(true);
    }
  });
  it('proves the famous deal #11982 impossible by exhausting it', () => {
    const r = solve(dealGame(11982), { maxNodes: 400_000 });
    expect(r.status).toBe('impossible');
  });
  it('proves two more of the eight impossible deals', () => {
    expect(solve(dealGame(146692), { maxNodes: 400_000 }).status).toBe('impossible');
    expect(solve(dealGame(186216), { maxNodes: 400_000 }).status).toBe('impossible');
  });
  it('hints from the middle of a game; explanations are plain English', () => {
    let s = settle(dealGame(164)).state;
    const r = solveRobust(s);
    for (const m of r.moves.slice(0, 10)) {
      const t = explainMove(s, m);
      expect(t.length).toBeGreaterThan(20);
      expect(t).not.toMatch(/undefined|NaN/);
      s = settle(apply(s, m)).state;
    }
    const r2 = solveRobust(s);
    expect(r2.status).toBe('solved');
    expect(verifySolution(s, r2.moves)).toBe(true);
  });
  it('legal moves never include foundation-to-column', () => {
    const s = settle(dealGame(3)).state;
    expect(legalMoves(s).every((m) => m.from.k !== 'h' && isLegal(s, m))).toBe(true);
  });
});

describe('tutorial position', () => {
  it('holds all 52 cards once and nothing is auto-movable at the start', () => {
    const s = tutorialState();
    const all = [...s.found.flat(), ...s.cols.flat()];
    expect(all.length).toBe(52);
    expect(new Set(all.map((c) => c.id)).size).toBe(52);
    expect(autoMove(s)).toBeNull();
  });
  it('plays out the scripted lesson moves by tapping', () => {
    let s = tutorialState();
    const tap = (col: number, n = 1) => {
      const m = tapTarget(s, { k: 'c', i: col }, n)!;
      s = settle(apply(s, m)).state;
      return m;
    };
    expect(tap(0).to.k).toBe('f'); // 9C to a cell
    expect(s.found[1].length).toBe(3); // 3H home
    expect(tap(2).to).toEqual({ k: 'c', i: 1 }); // 7H onto 8S
    expect(s.found[2].length).toBe(4); // 3D and 4D home
    expect(tap(4, 2).to).toEqual({ k: 'c', i: 3 }); // 8D 7C onto 9S
    const r = solveRobust(s);
    expect(r.status).toBe('solved');
    expect(verifySolution(s, r.moves)).toBe(true);
    expect(isWon(s)).toBe(false);
  });
});
