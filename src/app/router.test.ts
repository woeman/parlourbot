import { describe, it, expect, vi } from 'vitest';

describe('router', () => {
  it('parses daily play routes and the new pages', async () => {
    vi.stubGlobal('location', { hash: '' });
    vi.stubGlobal('window', { addEventListener: () => {}, scrollTo: () => {} });
    const { parse } = await import('./router');
    expect(parse('#/play/sudoku?daily=1')).toEqual({ name: 'play', game: 'sudoku', tutorial: false, daily: true });
    expect(parse('#/play/sudoku')).toEqual({ name: 'play', game: 'sudoku', tutorial: false });
    expect(parse('#/play/sudoku/tutorial')).toMatchObject({ tutorial: true });
    expect(parse('#/trophies').name).toBe('trophies');
    expect(parse('#/leaderboard').name).toBe('leaderboard');
    expect(parse('#/almanac/chess')).toEqual({ name: 'almanac', game: 'chess' });
    expect(parse('#/tournament').name).toBe('tournament');
    expect(parse('#/wardrobe').name).toBe('wardrobe');
    vi.unstubAllGlobals();
  });
});
