import { describe, it, expect } from 'vitest';
import { type Pos, type Side, genPlays, legalPlays, initialPos, pips, playNotation, isRace, winKind, flip } from './core';
import {
  newMatch, apply, chanceMove, toMove, canDouble, isLegalPlay, posFor, legalMoves, type BgState, type BgMove,
} from './engine';
import { mulberry32 } from '@/core/rng';

/** build a side from { point: count }; remaining checkers are borne off */
function side(m: Record<number, number>): Side {
  const s = new Array(26).fill(0);
  let n = 0;
  for (const [k, v] of Object.entries(m)) { s[Number(k)] = v; n += v; }
  s[0] = 15 - n;
  return s;
}
const P = (me: Record<number, number>, opp: Record<number, number>): Pos => ({ me: side(me), opp: side(opp) });
const stepsOf = (p: Pos, a: number, b: number) => genPlays(p, a, b).map((x) => playNotation(x.steps, p)).sort();

describe('move generation', () => {
  it('opening 3-1 includes making the 5 point and has the classic count', () => {
    const plays = stepsOf(initialPos(), 3, 1);
    expect(plays).toContain('8/5 6/5');
  });
  it('opening 6-5 includes running a back checker 24/13', () => {
    expect(stepsOf(initialPos(), 6, 5)).toContain('24/13');
  });
  it('must enter from the bar before any other move', () => {
    // opponent holds their 1..5 points = our 24..20; only 19 (die 6) is open
    const p = P({ 25: 1, 13: 5, 6: 5, 8: 4 }, { 1: 2, 2: 2, 3: 2, 4: 2, 5: 2, 13: 5 });
    const plays = genPlays(p, 6, 5);
    expect(plays.length).toBeGreaterThan(0);
    for (const pl of plays) expect(pl.steps[0]).toEqual([25, 19]);
  });
  it('closed board: no legal play from the bar', () => {
    const p = P({ 25: 2, 13: 13 }, { 1: 2, 2: 2, 3: 2, 4: 2, 5: 2, 6: 2, 13: 3 });
    expect(genPlays(p, 6, 5)).toEqual([]);
    expect(legalPlays(p, 6, 5)).toEqual([{ steps: [], pos: p }]);
  });
  it('two on the bar with one entry: only one checker enters, nothing else moves', () => {
    const p = P({ 25: 2, 13: 13 }, { 1: 2, 2: 2, 3: 2, 4: 2, 5: 2, 13: 5 }); // our 19 open (6), 22 (3) closed
    const plays = genPlays(p, 6, 3);
    expect(plays.map((x) => x.steps)).toEqual([[[25, 19]]]);
  });
  it('bears off with a higher die from the highest point', () => {
    const p = P({ 3: 1, 2: 1 }, { 1: 2 });
    const plays = stepsOf(p, 6, 5);
    expect(plays).toEqual(['3/off 2/off']);
  });
  it('may not bear off with a higher die while a checker sits higher', () => {
    const p = P({ 6: 1, 2: 1 }, { 1: 2 });
    expect(stepsOf(p, 5, 3)).toEqual(['6/1 2/off', '6/off']);
  });
  it('must use both dice when possible (only one order works)', () => {
    // single runner on 24, the rest on the 1 point; our 18 is blocked so the 6 cannot go first
    const p = P({ 24: 1, 1: 14 }, { 7: 2 /* = our 18 */ });
    const plays = genPlays(p, 6, 5);
    expect(plays.map((x) => x.steps)).toEqual([[[24, 19], [19, 13]]]);
  });
  it('if only one die can be played, it must be the larger', () => {
    // 24/18 and 24/19 are both possible, but 13 is blocked so no checker can play both
    const p = P({ 24: 1, 1: 14 }, { 12: 2 /* = our 13 */ });
    const plays = genPlays(p, 6, 5);
    expect(plays.map((x) => x.steps)).toEqual([[[24, 18]]]);
  });
  it('if only the smaller die can be played, play it', () => {
    const p = P({ 24: 1, 1: 14 }, { 7: 2 /* our 18 */, 12: 2 /* our 13 */ });
    expect(genPlays(p, 6, 5).map((x) => x.steps)).toEqual([[[24, 19]]]);
  });
  it('doubles play four times and stop at a block', () => {
    const p = P({ 24: 1, 1: 14 }, { 9: 2 /* our 16 */ });
    // 4-4: 24/20, then 20/16 blocked; nothing else can move
    expect(genPlays(p, 4, 4).map((x) => x.steps)).toEqual([[[24, 20]]]);
    const q = P({ 13: 2, 6: 13 }, {});
    for (const pl of genPlays(q, 2, 2)) expect(pl.steps.length).toBe(4);
  });
  it('hitting sends a blot to the bar', () => {
    const p = P({ 13: 15 }, { 17: 1, 1: 14 }); // opp blot on their 17 = our 8
    const pl = genPlays(p, 5, 3).find((x) => playNotation(x.steps, p) === '13/8*/5' || playNotation(x.steps, p) === '13/8* 13/10');
    expect(pl).toBeTruthy();
    expect(pl!.pos.opp[25]).toBe(1);
  });
  it('bar entry hit', () => {
    const p = P({ 25: 1, 13: 14 }, { 4: 1, 1: 14 }); // opp blot on their 4 = our 21
    const pl = genPlays(p, 4, 1).find((x) => x.steps[0][0] === 25 && x.steps[0][1] === 21);
    expect(pl!.pos.opp[25]).toBe(1);
  });
});

describe('pips, races and results', () => {
  it('pip count starts at 167', () => {
    expect(pips(initialPos().me)).toBe(167);
  });
  it('detects a race', () => {
    expect(isRace(initialPos())).toBe(false);
    expect(isRace(P({ 6: 5, 5: 5 }, { 6: 5, 5: 5 }))).toBe(true);
  });
  it('gammon and backgammon', () => {
    expect(winKind(side({}), side({ 6: 15 }))).toBe(2);
    expect(winKind(side({}), side({ 3: 2, 6: 13 }))).toBe(2);
    expect(winKind(side({}), side({ 20: 1, 6: 14 }))).toBe(3); // opp 20 = our 5: in our home
    expect(winKind(side({}), side({ 25: 1, 6: 14 }))).toBe(3);
    expect(winKind(side({}), side({ 6: 14 }))).toBe(1);
  });
});

// ---------------- engine flow ----------------
function st(over: Partial<BgState>, me: Record<number, number>, opp: Record<number, number>, opts = {}): BgState {
  const s = newMatch(opts);
  s.board = [side(me), side(opp)];
  s.phase = 'decide';
  s.turn = 0;
  return { ...s, ...over };
}

describe('game engine', () => {
  it('opening roll: tie rerolls, higher die starts and plays both numbers', () => {
    let s = newMatch();
    s = apply(s, { t: 'opening', dice: [4, 4] });
    expect(s.phase).toBe('opening');
    s = apply(s, { t: 'opening', dice: [2, 5] });
    expect(s.turn).toBe(1);
    expect(s.phase).toBe('move');
    expect(s.dice).toEqual([2, 5]);
  });
  it('rejects illegal plays and accepts legal ones', () => {
    let s = apply(newMatch(), { t: 'opening', dice: [3, 1] });
    expect(isLegalPlay(s, [[8, 5], [6, 5]])).toBe(true);
    expect(isLegalPlay(s, [[6, 5], [8, 5]])).toBe(true);
    expect(isLegalPlay(s, [[8, 4]])).toBe(false);
    expect(() => apply(s, { t: 'play', steps: [[8, 2]] })).toThrow();
    s = apply(s, { t: 'play', steps: [[8, 5], [6, 5]] });
    expect(s.turn).toBe(1);
    expect(s.phase).toBe('decide');
    expect(toMove(s)).toBe(1);
  });
  it('a single checker play when only one die is usable is accepted alone', () => {
    const s = st({ phase: 'move', dice: [6, 5] }, { 24: 1, 1: 14 }, { 12: 2, 1: 13 });
    expect(isLegalPlay(s, [[24, 18]])).toBe(true);
    expect(isLegalPlay(s, [[24, 19]])).toBe(false);
  });
  it('scores gammons and backgammons times the cube (money, no Jacoby)', () => {
    const s = st({ phase: 'move', dice: [2, 1], cube: { value: 2, owner: 1 } }, { 1: 1, 2: 1 }, { 6: 15 }, { jacoby: false });
    const e = apply(s, { t: 'play', steps: [[2, 0], [1, 0]] });
    expect(e.result).toMatchObject({ winner: 0, kind: 2, points: 4 });
    const s2 = st({ phase: 'move', dice: [2, 1] }, { 1: 1, 2: 1 }, { 22: 1, 6: 14 }, { jacoby: false });
    expect(apply(s2, { t: 'play', steps: [[2, 0], [1, 0]] }).result).toMatchObject({ kind: 3, points: 3 });
  });
  it('Jacoby: gammons count single with a centred cube in money play', () => {
    const s = st({ phase: 'move', dice: [2, 1] }, { 1: 1, 2: 1 }, { 6: 15 }, { jacoby: true });
    expect(apply(s, { t: 'play', steps: [[2, 0], [1, 0]] }).result).toMatchObject({ kind: 1, points: 1 });
    const t = st({ phase: 'move', dice: [2, 1], cube: { value: 2, owner: 1 } }, { 1: 1, 2: 1 }, { 6: 15 }, { jacoby: true });
    expect(apply(t, { t: 'play', steps: [[2, 0], [1, 0]] }).result).toMatchObject({ kind: 2, points: 4 });
  });
  it('doubling: take doubles the cube and gives it to the taker; drop loses the current value', () => {
    let s = st({}, { 6: 15 }, { 6: 15 });
    s = apply(s, { t: 'double' });
    expect(s.phase).toBe('offered');
    expect(toMove(s)).toBe(1);
    const taken = apply(s, { t: 'take' });
    expect(taken.cube).toEqual({ value: 2, owner: 1 });
    expect(taken.phase).toBe('chance');
    expect(canDouble(taken, 0)).toBe(false);
    expect(canDouble(taken, 1)).toBe(true);
    const dropped = apply(s, { t: 'drop' });
    expect(dropped.result).toMatchObject({ winner: 0, points: 1, how: 'dropped' });
    // redouble after take: cube 4 dropped -> 2 points
    let r = apply(taken, { t: 'dice', dice: [1, 2] });
    r = apply(r, { t: 'play', steps: legalMoves(r).find((m): m is Extract<BgMove, { t: 'play' }> => m.t === 'play')!.steps });
    expect(r.turn).toBe(1);
    expect(r.phase).toBe('decide');
    r = apply(apply(r, { t: 'double' }), { t: 'drop' });
    expect(r.result).toMatchObject({ winner: 1, points: 2 });
  });
  it('Crawford rule: no doubling in the game after reaching match point, then doubling returns', () => {
    let s = st({ phase: 'move', dice: [2, 1] }, { 1: 1, 2: 1 }, { 6: 5, 3: 2 }, { matchLength: 3 });
    s.score = [1, 0];
    s = apply(s, { t: 'play', steps: [[2, 0], [1, 0]] });
    expect(s.score).toEqual([2, 0]);
    expect(s.crawford).toBe(true);
    s = apply(s, { t: 'next' });
    s = apply(s, { t: 'opening', dice: [3, 1] });
    s = apply(s, { t: 'play', steps: [[8, 5], [6, 5]] });
    expect(s.phase).toBe('chance'); // no doubling in the Crawford game
    expect(canDouble(s, 1)).toBe(false);
    // finish the Crawford game with a win for seat 1
    s.board = [side({ 6: 14 }), side({ 1: 1 })];
    s = apply(s, { t: 'dice', dice: [1, 2] });
    s = apply(s, { t: 'play', steps: [[1, 0]] });
    expect(s.score).toEqual([2, 1]);
    expect(s.crawford).toBe(false);
    expect(s.crawfordDone).toBe(true);
    s = apply(s, { t: 'next' });
    expect(canDouble(s, 1)).toBe(true); // trailer may double post-Crawford
    expect(canDouble(s, 0)).toBe(false); // leader gains nothing from doubling
  });
  it('match ends when a player reaches the length', () => {
    let s = st({ phase: 'move', dice: [2, 1], cube: { value: 2, owner: 0 } }, { 1: 1, 2: 1 }, { 6: 5, 3: 2 }, { matchLength: 5 });
    s.score = [3, 2];
    s = apply(s, { t: 'play', steps: [[2, 0], [1, 0]] });
    expect(s.phase).toBe('matchOver');
    expect(s.score[0]).toBe(5);
  });
  it('resigning concedes the game as it stands', () => {
    const s = st({}, { 6: 15 }, { 1: 1 }, { jacoby: false });
    const r = apply(s, { t: 'resign' });
    expect(r.result).toMatchObject({ winner: 1, kind: 2, how: 'resigned' });
  });
  it('random games always end and keep 15 checkers each', () => {
    const rng = mulberry32(3);
    for (let g = 0; g < 30; g++) {
      let s = newMatch({ cube: false });
      for (let i = 0; i < 2000 && s.phase !== 'matchOver'; i++) {
        const c = chanceMove(s, rng);
        if (c) { s = apply(s, c); continue; }
        const moves = legalMoves(s).filter((m) => m.t !== 'resign' && m.t !== 'double');
        s = apply(s, moves[Math.floor(rng() * moves.length)]);
        for (const b of s.board) expect(b.reduce((a, x) => a + x, 0)).toBe(15);
        expect(posFor(s, 0).me).toBe(s.board[0]);
      }
      expect(s.phase).toBe('matchOver');
    }
  }, 60000);
  it('flip swaps perspective', () => {
    const p = P({ 6: 1 }, { 5: 2 });
    expect(flip(p).me).toBe(p.opp);
  });
});
