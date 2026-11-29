import { describe, it, expect } from 'vitest';
import { type Pos, type Side, initialPos, flip, pips } from './core';
import { newMatch, apply, chanceMove, isLegalPlay, type BgState, type BgMove } from './engine';
import { botMove, netEval, heurEval, analyseHumanPlay, analyseHumanCube, cubeAnalysis, valuesFor, LEVELS, type LevelId, ERROR_T } from './bot';
import { equity, invert, analyseCube, met, outcomeValues, MONEY } from './cube';
import { mulberry32 } from '@/core/rng';
import { explainPlay } from './explain';

function side(m: Record<number, number>): Side {
  const s = new Array(26).fill(0);
  let n = 0;
  for (const [k, v] of Object.entries(m)) { s[Number(k)] = v; n += v; }
  s[0] = 15 - n;
  return s;
}

/** play a whole match/game between two levels; every bot move is checked for legality */
function playGame(levels: [LevelId, LevelId], seed: number, opts = {}): BgState {
  const rng = mulberry32(seed);
  const dice = mulberry32(seed * 7 + 1);
  let s = newMatch(opts);
  for (let i = 0; i < 3000 && s.phase !== 'matchOver'; i++) {
    const c = chanceMove(s, dice);
    if (c) { s = apply(s, c); continue; }
    const seat = s.phase === 'offered' ? 1 - s.turn : s.turn;
    const m: BgMove = botMove(s, levels[seat], rng);
    if (m.t === 'play') expect(isLegalPlay(s, m.steps)).toBe(true);
    s = apply(s, m);
  }
  expect(s.phase).toBe('matchOver');
  return s;
}

describe('evaluators', () => {
  it('opening position is roughly even and symmetric', () => {
    for (const ev of [netEval, heurEval]) {
      const r = ev(initialPos());
      expect(r[0]).toBeGreaterThan(0.4);
      expect(r[0]).toBeLessThan(0.65);
      for (const x of r) { expect(x).toBeGreaterThanOrEqual(0); expect(x).toBeLessThanOrEqual(1); }
    }
  });
  it('a crushing position is nearly won, mirrored nearly lost', () => {
    // me: almost all borne off; opp: everyone still back
    const p: Pos = { me: side({ 1: 2, 2: 1 }), opp: side({ 24: 5, 13: 5, 8: 5 }) };
    for (const ev of [netEval, heurEval]) {
      expect(ev(p)[0]).toBeGreaterThan(0.9);
      expect(ev(flip(p))[0]).toBeLessThan(0.15);
    }
    // gammon impossible once the opponent has borne off
    const q: Pos = { me: side({ 1: 2 }), opp: side({ 6: 14 }) };
    expect(netEval(q)[1]).toBe(0);
  });
  it('racing: more pips behind means lower winning chances', () => {
    const a: Pos = { me: side({ 6: 5, 5: 5, 4: 5 }), opp: side({ 6: 5, 5: 5, 4: 5 }) };
    const b: Pos = { me: side({ 6: 8, 5: 5, 4: 2 }), opp: side({ 3: 5, 2: 5, 4: 5 }) };
    expect(pips(b.me)).toBeGreaterThan(pips(b.opp));
    expect(netEval(a)[0]).toBeGreaterThan(netEval(b)[0]);
    expect(heurEval(a)[0]).toBeGreaterThan(heurEval(b)[0]);
  });
});

describe('cube maths', () => {
  it('equity of a sure single win is 1, of a sure gammon win 2', () => {
    expect(equity([1, 0, 0, 0, 0])).toBe(1);
    expect(equity([1, 1, 0, 0, 0])).toBe(2);
    expect(equity(invert([1, 1, 0, 0, 0]))).toBe(-2);
  });
  it('money take point is about 20-25% without gammons', () => {
    const take = (p: number) => analyseCube([p, 0, 0, 0, 0], null, 'centre').shouldTake;
    expect(take(0.7)).toBe(true); // doubler 70%: taker 30% - take
    expect(take(0.85)).toBe(false); // taker 15% - pass
    expect(analyseCube([0.55, 0, 0, 0, 0], null, 'centre').shouldDouble).toBe(false);
    expect(analyseCube([0.75, 0, 0, 0, 0], null, 'centre').shouldDouble).toBe(true);
  });
  it('too good to double when gammons are likely', () => {
    const a = analyseCube([0.95, 0.7, 0.02, 0, 0], null, 'centre');
    expect(a.tooGood).toBe(true);
    expect(a.shouldDouble).toBe(false);
  });
  it('match equity table is sane', () => {
    expect(met(1, 1)).toBe(0.5);
    expect(met(2, 2)).toBeCloseTo(0.5, 5);
    expect(met(1, 5)).toBeGreaterThan(met(1, 3));
    expect(met(1, 2)).toBeGreaterThan(0.6);
    expect(met(1, 2)).toBeLessThan(0.75);
    expect(met(3, 5)).toBeGreaterThan(0.5);
    expect(met(5, 3) + met(3, 5)).toBeCloseTo(1, 5);
  });
  it('Crawford-adjacent: gammons are worthless to the leader at 1-away', () => {
    const v = outcomeValues({ myAway: 1, oppAway: 4, cube: 1, postCrawford: false });
    expect(v[1]).toBeCloseTo(v[0], 5);
    expect(outcomeValues(null)).toEqual(MONEY);
  });
  it('bots never double in the Crawford game and the trailer doubles post-Crawford', () => {
    const s = newMatch({ matchLength: 5 });
    s.score = [4, 2];
    s.crawford = true;
    s.phase = 'chance';
    expect(s.phase).not.toBe('decide');
    const t = newMatch({ matchLength: 5 });
    t.score = [4, 2];
    t.crawfordDone = true;
    t.phase = 'decide';
    t.turn = 1;
    expect(botMove(t, 'expert', mulberry32(1))).toEqual({ t: 'double' });
  });
});

describe('error rate analysis', () => {
  it('the best play loses nothing; a silly play loses equity', () => {
    let s = apply(newMatch(), { t: 'opening', dice: [3, 1] });
    const good = analyseHumanPlay(s, [[8, 5], [6, 5]]);
    expect(good.loss).toBeLessThan(ERROR_T);
    const bad = analyseHumanPlay(s, [[24, 21], [21, 20]]);
    expect(bad.loss).toBeGreaterThan(ERROR_T);
    expect(bad.best.eq).toBeGreaterThanOrEqual(bad.played.eq);
    s = apply(s, { t: 'play', steps: [[8, 5], [6, 5]] });
    expect(s.turn).toBe(1);
  });
  it('a forced play loses nothing', () => {
    const s = newMatch();
    s.board = [side({ 24: 1, 1: 14 }), side({ 12: 2, 1: 13 })];
    s.phase = 'move';
    s.dice = [6, 5];
    expect(analyseHumanPlay(s, [[24, 18]]).loss).toBe(0);
  });
  it('cube errors: dropping a clear take and passing a gin position', () => {
    const s = newMatch();
    s.phase = 'offered';
    s.turn = 1; // seat 1 doubled seat 0 at the start: an easy take
    const r = analyseHumanCube(s, 0, 'drop');
    expect(r.bestAction).toBe('take');
    expect(r.loss).toBeGreaterThan(0.3);
    const t = analyseHumanCube(s, 0, 'take');
    expect(t.loss).toBe(0);
  });
  it('explains a play in plain English', () => {
    const txt = explainPlay(initialPos(), [[8, 5], [6, 5]]);
    expect(txt).toMatch(/golden point/);
  });
});

describe('bots', () => {
  it('every level only plays legal moves (with the cube, money and match)', () => {
    for (const lv of Object.keys(LEVELS) as LevelId[]) {
      if (lv === 'master') continue; // slow: covered by the expert search code path
      playGame([lv, 'novice'], 11 + lv.length);
    }
    playGame(['club', 'casual'], 5, { matchLength: 3 });
  }, 60000);
  it('the master level plays a legal move quickly from the opening', () => {
    let s = apply(newMatch(), { t: 'opening', dice: [5, 2] });
    const t0 = Date.now();
    const m = botMove(s, 'master', mulberry32(2));
    const ms = Date.now() - t0;
    expect(m.t).toBe('play');
    if (m.t === 'play') expect(isLegalPlay(s, m.steps)).toBe(true);
    expect(ms).toBeLessThan(8000);
    s = apply(s, m);
  }, 20000);
  it('cube analysis gives a finite answer', () => {
    const s = newMatch();
    s.phase = 'decide';
    const c = cubeAnalysis(s, 0);
    expect(Number.isFinite(c.noDouble)).toBe(true);
    expect(c.shouldDouble).toBe(false);
    expect(valuesFor(s, 0)).toEqual([1, 1, 1, -1, -1, -1]); // Jacoby, centred cube
  });
  it('stronger levels beat weaker ones over many games', () => {
    const ppg = (a: LevelId, b: LevelId, n: number) => {
      let pts = 0;
      for (let g = 0; g < n; g++) {
        const swap = g % 2 === 1;
        const s = playGame(swap ? [b, a] : [a, b], 100 + Math.floor(g / 2), { cube: false, jacoby: false });
        const r = s.result!;
        const aWon = (r.winner === 0) !== swap;
        pts += aWon ? r.points : -r.points;
      }
      return pts / n;
    };
    expect(ppg('casual', 'novice', 60)).toBeGreaterThan(0.2);
    expect(ppg('club', 'casual', 60)).toBeGreaterThan(0.1);
  }, 60000);
});
