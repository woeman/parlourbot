import { describe, it, expect } from 'vitest';
import type { GameDef } from './registry';
import type { ProfileData, LogEntry, GameStats } from './profiles';
import { emptyStats } from './profiles';
import { DEFAULT_GLICKO, glickoUpdate, type Glicko } from './ratings';
import {
  TIERS, RATED_THRESHOLDS, POINT_THRESHOLDS, HOUSE_KEY, difficultyWeight, findPromotions, houseTierFromTiers, pointsFor, tierFor,
} from './tiers';

const chess: GameDef = { id: 'chess', room: 'board', name: 'Chess', tagline: '', icon: '', status: 'ready',
  bots: [{ id: 'pip', name: 'Pip', rating: 400, blurb: '' }, { id: 'top', name: 'Top', rating: 2000, blurb: '' }] };
const sudoku: GameDef = { id: 'sudoku', room: 'puzzle', name: 'Sudoku', tagline: '', icon: '', status: 'ready',
  difficulties: ['easy', 'medium', 'hard', 'expert'].map((id) => ({ id, label: id })) };
const freecell: GameDef = { id: 'freecell', room: 'cards', name: 'FreeCell', tagline: '', icon: '', status: 'ready', difficulties: [{ id: 'standard', label: 'Standard' }] };
const inkwell: GameDef = { id: 'inkwell', room: 'puzzle', name: 'Inkwell', tagline: '', icon: '', status: 'ready', difficulties: [{ id: 'daily', label: 'Daily' }, { id: 'practice', label: 'Practice' }] };

const blank = (): ProfileData => ({ games: {}, ratings: {}, daily: {}, flags: {}, saves: {}, log: [] });
const stats = (p: Partial<GameStats>): GameStats => ({ ...emptyStats(), ...p });
function wins(d: ProfileData, g: string, diff: string, n: number) {
  const s = (d.games[g] = stats({ ...d.games[g] }));
  for (let i = 0; i < n; i++) (d.log as LogEntry[]).push({ t: i, g, o: 'win', d: diff });
  s.played += n; s.won += n;
  s.bestTimes[diff] ??= 300000;
  s.bestStreak = Math.max(s.bestStreak, n);
}
const rated = (rating: number, rd: number, games: number): Glicko => ({ rating, rd, vol: 0.06, games });
function ratedData(g: Glicko): ProfileData {
  const d = blank();
  d.games.chess = stats({ played: g.games, won: Math.ceil(g.games / 2) });
  d.ratings.chess = g;
  return d;
}

describe('tiers: names and lines', () => {
  it('seven tiers in order, each with a short glum line', () => {
    expect(TIERS.map((t) => t.name)).toEqual(['Scullery Hand', 'Footman', 'Under-Butler', 'Butler', 'Head Butler', 'Majordomo', 'Grand Pigeon of the House']);
    expect(TIERS[1].line).toBe('Congratulations. You may now carry things.');
    for (const t of TIERS) expect(t.line.split(/\s+/).length, t.id).toBeLessThanOrEqual(10);
    expect(RATED_THRESHOLDS).toHaveLength(7);
    expect(POINT_THRESHOLDS).toHaveLength(7);
    for (let i = 2; i < 7; i++) {
      expect(RATED_THRESHOLDS[i].rating).toBeGreaterThan(RATED_THRESHOLDS[i - 1].rating);
      expect(POINT_THRESHOLDS[i]).toBeGreaterThan(POINT_THRESHOLDS[i - 1]);
    }
  });
});

describe('rated tiers', () => {
  it('unplayed is Scullery Hand; the starting 1500 does not jump the queue', () => {
    expect(tierFor(chess, 'chess', blank()).tier).toBe(0);
    expect(tierFor(chess, 'chess', ratedData(rated(1500, 300, 1))).tier).toBe(1);
    expect(tierFor(chess, 'chess', ratedData(rated(1500, 200, 3))).tier).toBe(2);
    expect(tierFor(chess, 'chess', ratedData(rated(1500, 140, 6))).tier).toBe(3);
  });
  it('maps rating to tiers once settled', () => {
    const at = (r: number) => tierFor(chess, 'chess', ratedData(rated(r, 60, 40))).tier;
    expect(at(700)).toBe(0);
    expect(at(800)).toBe(1);
    expect(at(1049)).toBe(1);
    expect(at(1050)).toBe(2);
    expect(at(1300)).toBe(3);
    expect(at(1550)).toBe(4);
    expect(at(1800)).toBe(5);
    expect(at(1999)).toBe(5);
    expect(at(2000)).toBe(6);
  });
  it('the top tiers need games and a settled RD', () => {
    expect(tierFor(chess, 'chess', ratedData(rated(2100, 60, 12))).tier).toBe(4);
    expect(tierFor(chess, 'chess', ratedData(rated(2100, 100, 40))).tier).toBe(4);
    expect(tierFor(chess, 'chess', ratedData(rated(2100, 85, 40))).tier).toBe(5);
    const info = tierFor(chess, 'chess', ratedData(rated(2100, 60, 25)));
    expect(info.tier).toBe(5);
    expect(info.gate).toBe('5 more games');
  });
  it('demotion is gentle: the peak holds within the grace margin', () => {
    const d = ratedData(rated(1500, 60, 40)); // Butler by rating
    expect(tierFor(chess, 'chess', d, 4).tier).toBe(4); // 50 under Head Butler: kept
    d.ratings.chess.rating = 1460;
    expect(tierFor(chess, 'chess', d, 4).tier).toBe(3); // 90 under: slips to Butler
  });
  it('progress counts up towards the next threshold', () => {
    const i = tierFor(chess, 'chess', ratedData(rated(1425, 60, 40)));
    expect(i.tier).toBe(3);
    expect(i.next).toBe(4);
    expect(i.progress).toBeCloseTo(0.5, 2);
    expect(i.toGo).toBe('125 rating points');
  });
  it('a real run of wins against mid bots settles RD in time for the gates', () => {
    let g = DEFAULT_GLICKO;
    for (let i = 0; i < 12; i++) g = glickoUpdate(g, [{ rating: 1600, rd: 60, score: i % 3 === 0 ? 0 : 1 }]);
    expect(g.rd).toBeLessThan(110);
    expect(tierFor(chess, 'chess', ratedData(g)).tier).toBeGreaterThanOrEqual(4);
  });
});

describe('points tiers', () => {
  it('weights difficulties from 1 to 4', () => {
    expect(difficultyWeight(sudoku, 'easy')).toBe(1);
    expect(difficultyWeight(sudoku, 'medium')).toBe(2);
    expect(difficultyWeight(sudoku, 'hard')).toBe(3);
    expect(difficultyWeight(sudoku, 'expert')).toBe(4);
    expect(difficultyWeight(freecell, 'standard')).toBe(2);
    expect(difficultyWeight(inkwell, 'daily')).toBe(2);
    expect(difficultyWeight(inkwell, 'practice')).toBe(1);
    expect(difficultyWeight(undefined, 'whatever')).toBe(1);
  });
  it('one easy win makes a Footman', () => {
    const d = blank();
    wins(d, 'sudoku', 'easy', 1);
    expect(tierFor(sudoku, 'sudoku', d).tier).toBe(1);
    expect(tierFor(sudoku, 'sudoku', blank()).tier).toBe(0);
  });
  it('steady medium play reaches Butler and Head Butler', () => {
    const d = blank();
    wins(d, 'sudoku', 'medium', 10);
    expect(tierFor(sudoku, 'sudoku', d).tier).toBe(3);
    wins(d, 'sudoku', 'medium', 20);
    expect(tierFor(sudoku, 'sudoku', d).tier).toBe(4);
  });
  it('Majordomo needs a hard win; Grand Pigeon needs the top level and a long run', () => {
    const d = blank();
    wins(d, 'sudoku', 'medium', 80);
    expect(pointsFor(sudoku, 'sudoku', d).total).toBeGreaterThan(1500);
    let i = tierFor(sudoku, 'sudoku', d);
    expect(i.tier).toBe(4);
    expect(i.gate).toBe('a win at a hard level');
    wins(d, 'sudoku', 'hard', 1);
    expect(tierFor(sudoku, 'sudoku', d).tier).toBe(5);
    d.games.sudoku.bestStreak = 3;
    wins(d, 'sudoku', 'hard', 3);
    d.games.sudoku.bestStreak = 3;
    i = tierFor(sudoku, 'sudoku', d);
    expect(i.tier).toBe(5); // not enough points yet
    wins(d, 'sudoku', 'expert', 30);
    d.games.sudoku.bestStreak = 4;
    i = tierFor(sudoku, 'sudoku', d);
    expect(i.tier).toBe(5);
    expect(i.gate).toMatch(/streak/);
    d.games.sudoku.bestStreak = 10;
    expect(tierFor(sudoku, 'sudoku', d).tier).toBe(6);
  });
  it('wins that fell off the log still count, at weight 1', () => {
    const d = blank();
    d.games.freecell = stats({ played: 40, won: 30 });
    expect(pointsFor(freecell, 'freecell', d).wins).toBe(300);
  });
  it('dailies add points', () => {
    const d = blank();
    wins(d, 'inkwell', 'daily', 3);
    const before = pointsFor(inkwell, 'inkwell', d).total;
    d.daily.inkwell = { history: { '2026-11-01': { outcome: 'win' }, '2026-11-02': { outcome: 'win' } }, streak: 2, bestStreak: 2 };
    expect(pointsFor(inkwell, 'inkwell', d).total).toBe(before + 2 * 15 + 2 * 10);
  });
});

describe('house tier and promotions', () => {
  it('house tier needs a spread of tiers', () => {
    expect(houseTierFromTiers([]).tier).toBe(0);
    expect(houseTierFromTiers([1]).tier).toBe(1);
    expect(houseTierFromTiers([6]).tier).toBe(1);
    expect(houseTierFromTiers([3, 3, 3]).tier).toBe(3);
    expect(houseTierFromTiers([6, 6, 6, 6, 6, 5]).tier).toBe(5);
    expect(houseTierFromTiers([6, 6, 6, 6, 6, 6]).tier).toBe(6);
    const h = houseTierFromTiers([4, 3, 1]);
    expect(h).toEqual({ tier: 2, next: 3, have: 2, need: 3 });
  });
  it('announces only rises beyond the stored peak', () => {
    const d = blank();
    wins(d, 'sudoku', 'easy', 1);
    let r = findPromotions([sudoku, chess], d);
    expect(r.promotions).toEqual([{ key: 'sudoku', from: 0, to: 1 }, { key: HOUSE_KEY, from: 0, to: 1 }]);
    d.tierPeak = r.peaks;
    expect(findPromotions([sudoku, chess], d).promotions).toEqual([]);
    d.tierPeak = { sudoku: 3, [HOUSE_KEY]: 1 };
    r = findPromotions([sudoku], d);
    expect(r.promotions).toEqual([]);
    expect(r.peaks.sudoku).toBe(3); // peaks never fall
  });
});
