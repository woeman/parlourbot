import { describe, it, expect } from 'vitest';
import { createProfile, switchProfile, recordResult, readData } from './profiles';
import { registerGame } from './registry';
import { startTierWatch, tierToastStore, lastPromotionStore } from './tierWatch';
import { HOUSE_KEY } from './tiers';

describe('tier watcher', () => {
  it('back-fills silently, then announces promotions beyond the peak', async () => {
    registerGame({ id: 'sudoku', room: 'puzzle', name: 'Sudoku', tagline: '', icon: '', status: 'ready',
      difficulties: ['easy', 'medium', 'hard', 'expert'].map((id) => ({ id, label: id })) });
    const a = createProfile('Ada');
    switchProfile(a.id);
    startTierWatch();
    await new Promise((r) => setTimeout(r, 5));
    expect(readData(a.id).tierPeak).toEqual({});
    recordResult('sudoku', { outcome: 'win', difficulty: 'easy', timeMs: 200_000 });
    expect(readData(a.id).tierPeak).toEqual({ sudoku: 1, [HOUSE_KEY]: 1 });
    expect(tierToastStore.get().map((t) => [t.key, t.to])).toEqual([['sudoku', 1], [HOUSE_KEY, 1]]);
    expect(lastPromotionStore.get()).toEqual({ gameId: 'sudoku', promotion: { key: 'sudoku', from: 0, to: 1 } });
    // a loss changes nothing and announces nothing
    recordResult('sudoku', { outcome: 'loss', difficulty: 'easy' });
    expect(tierToastStore.get()).toHaveLength(2);
    expect(lastPromotionStore.get()).toEqual({ gameId: 'sudoku', promotion: null });
  });
});
