import { describe, expect, it } from 'vitest';
import {
  allowedCats, apply, applyScore, CATS, emptyCard, finalScores, init, isLegal, legalMoves, rawScore, result,
  scoreFor, totals, diceCupEngine, type Cat, type DCState, type ScoreCard,
} from './engine';
import { chooseMove, expertAdvice, planTurn } from './bot';
import { mulberry32 } from '@/core/rng';

const card = (filled: Partial<Record<Cat, number>> = {}, cupBonus = 0): ScoreCard => ({ ...emptyCard(), ...filled, cupBonus });

describe('scoring categories', () => {
  it('upper boxes add matching dice', () => {
    expect(rawScore('ones', [1, 1, 2, 3, 1])).toBe(3);
    expect(rawScore('twos', [2, 2, 2, 2, 5])).toBe(8);
    expect(rawScore('threes', [1, 2, 4, 5, 6])).toBe(0);
    expect(rawScore('fours', [4, 4, 1, 1, 1])).toBe(8);
    expect(rawScore('fives', [5, 5, 5, 5, 5])).toBe(25);
    expect(rawScore('sixes', [6, 1, 6, 2, 6])).toBe(18);
  });
  it('three and four of a kind total all dice', () => {
    expect(rawScore('three', [3, 3, 3, 5, 6])).toBe(20);
    expect(rawScore('three', [3, 3, 2, 5, 6])).toBe(0);
    expect(rawScore('three', [4, 4, 4, 4, 1])).toBe(17);
    expect(rawScore('four', [4, 4, 4, 4, 1])).toBe(17);
    expect(rawScore('four', [4, 4, 4, 1, 1])).toBe(0);
    expect(rawScore('four', [2, 2, 2, 2, 2])).toBe(10);
  });
  it('full house needs exactly three and two', () => {
    expect(rawScore('house', [2, 2, 3, 3, 3])).toBe(25);
    expect(rawScore('house', [2, 2, 2, 2, 3])).toBe(0);
    expect(rawScore('house', [5, 5, 5, 5, 5])).toBe(0); // only via the joker rule
  });
  it('straights', () => {
    expect(rawScore('small', [1, 2, 3, 4, 6])).toBe(30);
    expect(rawScore('small', [3, 4, 5, 6, 6])).toBe(30);
    expect(rawScore('small', [2, 3, 4, 5, 2])).toBe(30);
    expect(rawScore('small', [1, 2, 3, 5, 6])).toBe(0);
    expect(rawScore('small', [1, 2, 3, 4, 5])).toBe(30);
    expect(rawScore('large', [1, 2, 3, 4, 5])).toBe(40);
    expect(rawScore('large', [6, 5, 4, 3, 2])).toBe(40);
    expect(rawScore('large', [1, 2, 3, 4, 6])).toBe(0);
  });
  it('full cup and chance', () => {
    expect(rawScore('cup', [6, 6, 6, 6, 6])).toBe(50);
    expect(rawScore('cup', [6, 6, 6, 6, 5])).toBe(0);
    expect(rawScore('chance', [1, 2, 3, 4, 6])).toBe(16);
  });
});

describe('bonuses and the joker rule', () => {
  it('upper bonus of 35 at 63 or more', () => {
    const c = card({ ones: 3, twos: 6, threes: 9, fours: 12, fives: 15, sixes: 18 });
    expect(totals(c).upper).toBe(63);
    expect(totals(c).bonus).toBe(35);
    const d = card({ ones: 2, twos: 6, threes: 9, fours: 12, fives: 15, sixes: 18 });
    expect(totals(d).bonus).toBe(0);
    // a zero in one box can still be made up elsewhere
    const e = card({ ones: 0, twos: 6, threes: 9, fours: 16, fives: 15, sixes: 24 });
    expect(totals(e).bonus).toBe(35);
  });
  it('100 bonus for a second five-of-a-kind when Full Cup holds 50', () => {
    const c = card({ cup: 50 });
    const r = applyScore(c, 'fours', [4, 4, 4, 4, 4]);
    expect(r.points).toBe(20);
    expect(r.bonus).toBe(100);
    expect(totals(r.card).total).toBe(50 + 20 + 100);
  });
  it('no bonus when Full Cup holds 0, but the joker still applies', () => {
    const c = card({ cup: 0, threes: 6 });
    expect(allowedCats([3, 3, 3, 3, 3], c)).toEqual(['three', 'four', 'house', 'small', 'large', 'chance']);
    const r = applyScore(c, 'large', [3, 3, 3, 3, 3]);
    expect(r.points).toBe(40);
    expect(r.bonus).toBe(0);
  });
  it('forced joker: matching upper box first', () => {
    const c = card({ cup: 50 });
    expect(allowedCats([6, 6, 6, 6, 6], c)).toEqual(['sixes']);
    expect(() => applyScore(c, 'chance', [6, 6, 6, 6, 6])).toThrow();
  });
  it('forced joker: lower boxes score in full', () => {
    const c = card({ cup: 50, twos: 4 });
    expect(scoreFor('house', [2, 2, 2, 2, 2], c)).toBe(25);
    expect(scoreFor('small', [2, 2, 2, 2, 2], c)).toBe(30);
    expect(scoreFor('large', [2, 2, 2, 2, 2], c)).toBe(40);
    expect(scoreFor('three', [2, 2, 2, 2, 2], c)).toBe(10);
  });
  it('forced joker: zero in an upper box when the lower section is full', () => {
    const c = card({ cup: 50, twos: 4, three: 20, four: 10, house: 25, small: 30, large: 40, chance: 20 });
    const allowed = allowedCats([2, 2, 2, 2, 2], c);
    expect(allowed).toEqual(['ones', 'threes', 'fours', 'fives', 'sixes']);
    const r = applyScore(c, 'sixes', [2, 2, 2, 2, 2]);
    expect(r.points).toBe(0);
    expect(r.bonus).toBe(100);
  });
  it('a box cannot be used twice', () => {
    expect(() => applyScore(card({ ones: 2 }), 'ones', [1, 1, 2, 3, 4])).toThrow();
  });
});

const solo = (seed = 1, level: 'beginner' | 'regular' | 'expert' = 'expert') => init({ players: [{ name: 'B', kind: 'bot', level }] }, seed);

describe('turn flow', () => {
  it('three rolls, holds respected, then must score', () => {
    let s = solo(5);
    expect(legalMoves(s).every((m) => m.t === 'roll')).toBe(true);
    s = apply(s, { t: 'roll', hold: [false, false, false, false, false] });
    const first = s.dice.slice();
    s = apply(s, { t: 'roll', hold: [true, true, false, false, false] });
    expect(s.dice.slice(0, 2)).toEqual(first.slice(0, 2));
    s = apply(s, { t: 'roll', hold: [true, true, true, false, false] });
    expect(s.rolls).toBe(3);
    expect(isLegal(s, { t: 'roll', hold: [false, false, false, false, false] })).toBe(false);
    expect(legalMoves(s).every((m) => m.t === 'score')).toBe(true);
  });
  it('cannot score before rolling', () => {
    expect(isLegal(solo(), { t: 'score', cat: 'chance' })).toBe(false);
  });
  it('fixed dice for the tutorial', () => {
    let s = init({ players: [{ name: 'You', kind: 'human' }], fixed: [5, 5, 2, 5, 3, 5, 1] }, 9);
    s = apply(s, { t: 'roll', hold: [false, false, false, false, false] });
    expect(s.dice).toEqual([5, 5, 2, 5, 3]);
    s = apply(s, { t: 'roll', hold: [true, true, false, true, false] });
    expect(s.dice).toEqual([5, 5, 5, 5, 1]);
  });
  it('state round-trips through JSON (save/restore)', () => {
    let s = solo(77);
    s = apply(s, { t: 'roll', hold: [false, false, false, false, false] });
    const r: DCState = JSON.parse(JSON.stringify(s));
    const a = apply(s, { t: 'roll', hold: [true, false, false, false, false] });
    const b = apply(r, { t: 'roll', hold: [true, false, false, false, false] });
    expect(b.dice).toEqual(a.dice);
  });
  it('viewFor hides the dice seed', () => {
    expect(diceCupEngine.viewFor!(solo(3), 0).seed).toBe(0);
  });
});

function playOut(s: DCState, rng: () => number): DCState {
  let guard = 0;
  while (!s.over && guard++ < 1000) {
    const p = s.players[s.cur];
    const m = chooseMove(diceCupEngine.viewFor!(s, s.cur), s.cur, p.level ?? 'beginner', rng);
    expect(isLegal(s, m)).toBe(true);
    s = apply(s, m);
  }
  return s;
}

describe('bots', () => {
  it('every level always plays legal moves and fills all 13 boxes', () => {
    for (const lv of ['beginner', 'regular', 'expert'] as const) {
      for (let seed = 1; seed <= 3; seed++) {
        const s = playOut(solo(seed * 31, lv), mulberry32(seed));
        expect(s.over).toBe(true);
        expect(CATS.every((c) => s.players[0].card[c] !== null)).toBe(true);
      }
    }
  });
  it('expert keeps a made large straight and scores it', () => {
    const s: DCState = { ...solo(), dice: [2, 3, 4, 5, 6], rolls: 1 };
    const a = expertAdvice(s);
    expect(a.kind).toBe('score');
    expect(a.cat).toBe('large');
  });
  it('expert holds a triple early', () => {
    const s: DCState = { ...solo(), dice: [6, 6, 6, 2, 1], rolls: 1 };
    const a = expertAdvice(s);
    expect(a.kind).toBe('roll');
    expect(a.hold).toEqual([true, true, true, false, false]);
  });
  it('plans a turn quickly', () => {
    const t = performance.now();
    for (let i = 0; i < 5; i++) planTurn(emptyCard());
    expect((performance.now() - t) / 5).toBeLessThan(150);
  });
  it('expert beats beginner on average, and regular sits between', () => {
    const avg = (lv: 'beginner' | 'regular' | 'expert', n: number) => {
      let tot = 0;
      for (let i = 0; i < n; i++) tot += finalScores(playOut(solo(1000 + i, lv), mulberry32(i)))[0];
      return tot / n;
    };
    const b = avg('beginner', 30), r = avg('regular', 30), e = avg('expert', 30);
    // eslint-disable-next-line no-console
    console.log(`Dice Cup averages: beginner ${b.toFixed(1)}, regular ${r.toFixed(1)}, expert ${e.toFixed(1)}`);
    expect(e).toBeGreaterThan(b + 30);
    expect(e).toBeGreaterThan(r);
    expect(r).toBeGreaterThan(b);
  }, 60000);
  it('head to head: expert wins most games against beginner', () => {
    let wins = 0;
    for (let i = 0; i < 20; i++) {
      const s = playOut(init({ players: [{ name: 'E', kind: 'bot', level: 'expert' }, { name: 'B', kind: 'bot', level: 'beginner' }] }, 500 + i), mulberry32(i));
      wins += result(s)[0];
    }
    expect(wins).toBeGreaterThanOrEqual(14);
  }, 60000);
});
