import { describe, it, expect } from 'vitest';
import { dailyDifficulty, dailyPuzzleSeed, familyDailyStreak, personalDailyStreak, weekLedger, weekStart, dateShift, dailyGames } from './daily';
import type { ProfileData } from './profiles';
import type { GameDef } from './registry';

const blank = (): ProfileData => ({ games: {}, ratings: {}, daily: {}, flags: {}, saves: {} });
const withDailies = (dates: string[], game = 'sudoku'): ProfileData => {
  const d = blank();
  d.daily[game] = { history: Object.fromEntries(dates.map((k) => [k, { outcome: 'win' as const }])), streak: 0, bestStreak: 0 };
  return d;
};

describe('daily', () => {
  it('gives one stable seed per game per day', () => {
    expect(dailyPuzzleSeed('sudoku', '2026-11-29')).toBe(dailyPuzzleSeed('sudoku', '2026-11-29'));
    expect(dailyPuzzleSeed('sudoku', '2026-11-29')).not.toBe(dailyPuzzleSeed('sudoku', '2026-11-30'));
    expect(dailyPuzzleSeed('sudoku', '2026-11-29')).not.toBe(dailyPuzzleSeed('kakuro', '2026-11-29'));
  });
  it('gets harder through the week', () => {
    const ids = ['easy', 'medium', 'hard', 'expert'];
    expect(dailyDifficulty(ids, '2026-11-30')).toBe('easy'); // Monday
    expect(dailyDifficulty(ids, '2026-12-02')).toBe('medium'); // Wednesday
    expect(dailyDifficulty(ids, '2026-12-04')).toBe('hard'); // Friday
    expect(dailyDifficulty(ids, '2026-11-29')).toBe('expert'); // Sunday
    expect(dailyDifficulty(['a', 'b'], '2026-11-29')).toBe('b');
    expect(dailyDifficulty([], '2026-11-29')).toBeUndefined();
  });
  it('counts personal and family streaks, forgiving an unfinished today', () => {
    const today = '2026-11-29';
    const a = withDailies([today, dateShift(today, -1), dateShift(today, -2), dateShift(today, -4)]);
    const b = withDailies([dateShift(today, -1), dateShift(today, -2), dateShift(today, -3)], 'kakuro');
    expect(personalDailyStreak(a, today)).toBe(3);
    expect(personalDailyStreak(b, today)).toBe(3); // today not done yet: counts from yesterday
    expect(familyDailyStreak([a, b], today)).toBe(2);
    expect(familyDailyStreak([], today)).toBe(0);
  });
  it('ranks the week ledger from Monday', () => {
    const now = new Date('2026-11-29T15:00:00'); // Sunday
    expect(weekStart(now).getDay()).toBe(1);
    const a = blank();
    a.log = [{ t: now.getTime() - 3600e3, g: 'chess', o: 'win' }, { t: weekStart(now).getTime() - 1000, g: 'chess', o: 'win' }];
    const b = withDailies(['2026-11-28', '2026-11-27', '2026-11-20']);
    const rows = weekLedger([{ id: 'a', data: a }, { id: 'b', data: b }], now);
    expect(rows.map((r) => [r.id, r.points])).toEqual([['b', 4], ['a', 3]]);
  });
  it('lists ready puzzles and declared dailies', () => {
    const g = (id: string, room: GameDef['room'], status: GameDef['status'], daily?: boolean) => ({ id, room, status, daily, name: id, tagline: '', icon: '' }) as GameDef;
    expect(dailyGames([g('a', 'puzzle', 'ready'), g('b', 'puzzle', 'coming'), g('c', 'cards', 'ready'), g('d', 'word', 'ready', true)]).map((x) => x.id)).toEqual(['a', 'd']);
  });
});
