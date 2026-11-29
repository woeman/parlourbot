import { describe, it, expect } from 'vitest';
import { allTrophies, earnedTrophies, longestLosingRun, currentLosingRun, beatBot, FIRST_WIN_LINES, type TrophyContext } from './achievements';
import { emptyStats, type ProfileData, type LogEntry } from './profiles';
import { PLANNED } from '@/games/_planned';
import type { GameDef } from './registry';

const ready: GameDef[] = PLANNED.map((g) => ({ ...g, status: 'ready' as const }));
ready.find((g) => g.id === 'chess')!.bots = [
  { id: 'pip', name: 'Pip', rating: 800, blurb: '' },
  { id: 'mid', name: 'Mid', rating: 1400, blurb: '' },
  { id: 'top', name: 'Top', rating: 2000, blurb: '' },
];
ready.find((g) => g.id === 'sudoku')!.difficulties = [{ id: 'easy', label: 'Easy' }, { id: 'expert', label: 'Expert' }];

const blank = (): ProfileData => ({ games: {}, ratings: {}, daily: {}, flags: {}, saves: {}, log: [] });
const ctx = (data: ProfileData, extra: Partial<TrophyContext> = {}): TrophyContext => ({
  profileId: 'me', data, games: ready, h2h: [], others: ['you'], tournamentsPlayed: 0, tournamentsWon: 0, ...extra,
});

describe('achievements', () => {
  const list = allTrophies(ready);
  it('has 50+ trophies, unique ids, every one with a glum title and a short line', () => {
    expect(list.length).toBeGreaterThanOrEqual(50);
    expect(new Set(list.map((t) => t.id)).size).toBe(list.length);
    for (const t of list) {
      expect(t.title.length).toBeGreaterThan(2);
      expect(t.line.split(/\s+/).length).toBeLessThanOrEqual(14);
      expect(t.how.length).toBeGreaterThan(5);
    }
    for (const g of PLANNED) expect(FIRST_WIN_LINES[g.id], g.id).toBeTruthy();
  });
  it('starts empty and earns first wins, stamina and streaks from stats', () => {
    expect(earnedTrophies(list, ctx(blank())).size).toBe(0);
    const d = blank();
    d.games.klondike = { ...emptyStats(), played: 12, won: 11, bestStreak: 5 };
    const got = earnedTrophies(list, ctx(d));
    for (const id of ['first:klondike', 'played-1', 'played-10', 'wins-10', 'streak-3', 'streak-5']) expect(got.has(id), id).toBe(true);
    expect(got.has('streak-10')).toBe(false);
    expect(got.has('first:chess')).toBe(false);
  });
  it('reads bot levels from difficulty suffixes or ratings', () => {
    const log: LogEntry[] = [{ t: 1, g: 'chess', o: 'win', d: 'casual-pip' }, { t: 2, g: 'chess', o: 'win', r: 2000 }, { t: 3, g: 'chess', o: 'loss', d: 'mid' }];
    expect(beatBot(log, 'chess', 'pip', 800)).toBe(true);
    expect(beatBot(log, 'chess', 'top', 2000)).toBe(true);
    expect(beatBot(log, 'chess', 'mid', 1400)).toBe(false);
    const d = blank();
    d.log = log;
    const got = earnedTrophies(list, ctx(d));
    expect(got.has('bot:chess:pip')).toBe(true);
    expect(got.has('giant-killer')).toBe(true);
    expect(got.has('club-first')).toBe(true);
  });
  it('tracks losing runs and comebacks', () => {
    const o = (x: LogEntry['o']): LogEntry => ({ t: 0, g: 'x', o: x });
    const log = [o('loss'), o('abandon'), o('draw'), o('loss'), o('win'), o('loss'), o('loss')];
    expect(longestLosingRun(log)).toBe(3);
    expect(currentLosingRun(log)).toBe(2);
    const d = blank();
    d.log = log;
    expect(earnedTrophies(list, ctx(d)).has('comeback')).toBe(true);
  });
  it('handles puzzles, dailies, time of day, family and collectors', () => {
    const d = blank();
    d.games.sudoku = { ...emptyStats(), played: 2, won: 2, bestTimes: { easy: 50_000, expert: 500_000 } };
    d.daily.sudoku = { history: { '2026-11-27': { outcome: 'win' }, '2026-11-28': { outcome: 'win' }, '2026-11-29': { outcome: 'win' } }, streak: 3, bestStreak: 3 };
    d.log = [{ t: new Date('2026-11-29T02:30:00').getTime(), g: 'sudoku', o: 'win' }];
    const h2h = [{ t: 0, gameId: 'chess', players: ['me', 'you'] as [string, string], winner: 'me' }];
    const got = earnedTrophies(list, ctx(d, { h2h, tournamentsPlayed: 1, tournamentsWon: 1 }));
    for (const id of ['brisk', 'hard-fast', 'full-set', 'sudoku-expert', 'daily-1', 'daily-streak-3', 'night-owl', 'sunday', 'h2h-1', 'h2h-everyone', 'tourney-won', 'trophies-10'])
      expect(got.has(id), id).toBe(true);
    expect(got.has('daily-streak-7')).toBe(false);
  });
  it('gives progress for counting trophies', () => {
    const d = blank();
    d.games.hearts = { ...emptyStats(), played: 4, won: 1 };
    const t = list.find((x) => x.id === 'played-10')!;
    expect(t.progress!(ctx(d))).toEqual([4, 10]);
  });

  it('rank trophies follow the tiers', () => {
    const d = blank();
    d.games.chess = { ...emptyStats(), played: 12, won: 8 };
    d.ratings.chess = { rating: 1400, rd: 90, vol: 0.06, games: 12 };
    let got = earnedTrophies(list, ctx(d));
    expect(got.has('tier-under-any')).toBe(true);
    expect(got.has('tier-butler-any')).toBe(true);
    expect(got.has('tier-head-any')).toBe(false);
    expect(got.has('tier-house-butler')).toBe(false);
    for (const g of ['checkers', 'reversi']) {
      d.games[g] = { ...emptyStats(), played: 12, won: 8 };
      d.ratings[g] = { rating: 1400, rd: 90, vol: 0.06, games: 12 };
    }
    got = earnedTrophies(list, ctx(d));
    expect(got.has('tier-house-butler')).toBe(true);
    expect(got.has('tier-butler-rooms')).toBe(false);
  });
});
