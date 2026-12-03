import { describe, it, expect } from 'vitest';
import { houseCup, overallOrder, normaliseCode, buildSnapshot, type BoardPlayer } from './snapshot';
import type { GameDef } from '@/core/registry';
import type { ProfileData } from '@/core/profiles';

const P = (id: string, games: BoardPlayer['games'], overall: BoardPlayer['overall'] = {}): BoardPlayer =>
  ({ id, name: id, colour: '#777777', avatar: 0, overall, updatedAt: '', games });

describe('house cup', () => {
  it('ranks each game and sums places', () => {
    const rows = houseCup([
      P('a', { chess: { p: 5, v: 1600 }, sudoku: { p: 3, v: 50 } }),
      P('b', { chess: { p: 9, v: 1400 }, sudoku: { p: 8, v: 300 } }),
      P('c', { chess: { p: 1, v: 1500 } }),
    ]);
    const by = Object.fromEntries(rows.map((r) => [r.id, r]));
    expect(by.a.points).toBe(10 + 7);
    expect(by.b.points).toBe(5 + 10);
    expect(by.c.points).toBe(7);
    expect(by.a.firsts).toBe(1);
    expect(by.b.firsts).toBe(1);
  });
  it('ignores games only one member has played', () => {
    const rows = houseCup([P('a', { go: { p: 4, v: 1700 } }), P('b', {})]);
    expect(rows.every((r) => r.points === 0)).toBe(true);
  });
  it('shares tied places', () => {
    const rows = houseCup([P('a', { x: { p: 1, v: 10 } }), P('b', { x: { p: 1, v: 10 } }), P('c', { x: { p: 1, v: 5 } })]);
    const by = Object.fromEntries(rows.map((r) => [r.id, r.points]));
    expect(by).toEqual({ a: 10, b: 10, c: 5 });
  });
  it('orders the overall table by cup points then firsts', () => {
    const order = overallOrder([
      P('a', { x: { p: 1, v: 1 }, y: { p: 1, v: 9 } }),
      P('b', { x: { p: 1, v: 9 }, y: { p: 1, v: 1 } }, { house: 3 }),
    ]).map((r) => r.p.id);
    expect(order).toEqual(['b', 'a']);
  });
});

describe('codes', () => {
  it('normalises and rejects', () => {
    expect(normaliseCode(' abc-def ')).toBe('ABCDEF');
    expect(normaliseCode('ABC0EF')).toBeNull();
    expect(normaliseCode('ABCDE')).toBeNull();
  });
});

describe('snapshot', () => {
  const games = [
    { id: 'sudoku', name: 'Sudoku', room: 'puzzle', status: 'ready', difficulties: [{ id: 'easy', label: 'Easy' }, { id: 'hard', label: 'Hard' }] },
    { id: 'chess', name: 'Chess', room: 'board', status: 'ready', bots: [{ id: 'maud', name: 'Maud', rating: 600 }] },
    { id: 'idle', name: 'Idle', room: 'board', status: 'ready' },
  ] as unknown as GameDef[];
  const stats = (o: object) => ({ played: 0, won: 0, lost: 0, drawn: 0, totalTimeMs: 0, bestTimes: {}, bestScores: {}, currentStreak: 0, bestStreak: 0, lastPlayed: 0, counters: {}, ...o });
  const d: ProfileData = {
    games: { sudoku: stats({ played: 4, won: 4, bestTimes: { easy: 120000, 'bad key!': 5 } }), chess: stats({ played: 2, won: 1, lost: 1 }) },
    ratings: { chess: { rating: 1234.6, rd: 200, vol: 0.06, games: 2 } as never },
    daily: {}, flags: {}, saves: { sudoku: { huge: 'x'.repeat(10000) } },
  };
  const s = buildSnapshot(games, d, '1.2.3');
  it('includes played games only, without saves', () => {
    expect(Object.keys(s.games).sort()).toEqual(['chess', 'sudoku']);
    expect(JSON.stringify(s).length).toBeLessThan(1000);
  });
  it('ranks rated games by rating and marks provisional', () => {
    expect(s.games.chess).toMatchObject({ m: 'r', v: 1235, pv: 1, w: 1, l: 1 });
  });
  it('keeps only sane best-time keys', () => {
    expect(s.games.sudoku.bt).toEqual({ easy: 120000 });
    expect(s.games.sudoku.m).toBe('p');
  });
  it('totals the overall line', () => {
    expect(s.overall).toMatchObject({ wins: 5, played: 6, reg: 0, v: '1.2.3' });
  });
});
