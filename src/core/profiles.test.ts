import { describe, it, expect } from 'vitest';
import { createProfile, switchProfile, recordResult, getRatingHistory, setFlag, getFlag, resetTutorials, reloadProfiles, profilesStore } from './profiles';
import { exportAll, importAll } from './storage';

describe('profiles', () => {
  it('keeps a rating history for rated games only', () => {
    const p = createProfile('Ada');
    switchProfile(p.id);
    recordResult('chess', { outcome: 'win', opponent: { rating: 1500 } });
    recordResult('chess', { outcome: 'abandon', opponent: { rating: 1500 } });
    recordResult('sudoku', { outcome: 'win', timeMs: 1000, difficulty: 'easy' });
    const h = getRatingHistory('chess');
    expect(h).toHaveLength(2);
    expect(h[0].rating).toBeGreaterThan(1500);
    expect(h[1].rating).toBeLessThan(h[0].rating);
    expect(getRatingHistory('sudoku')).toEqual([]);
  });

  it('resets tutorial flags but keeps other flags', () => {
    setFlag('tut:sudoku');
    setFlag('other');
    resetTutorials();
    expect(getFlag('tut:sudoku')).toBe(false);
    expect(getFlag('other')).toBe(true);
  });

  it('backs up and restores every pb: key', () => {
    const snap = exportAll();
    expect(Object.keys(snap)).toContain('pb:profiles');
    createProfile('Bertie');
    importAll(snap);
    reloadProfiles();
    expect(profilesStore.get().map((p) => p.name)).toEqual(['Ada']);
    expect(() => importAll({ nope: 1 })).toThrow();
  });
});
