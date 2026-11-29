import { describe, it, expect } from 'vitest';
import { createProfile, switchProfile, recordResult, readData } from './profiles';
import { registerGame } from './registry';
import { checkTrophies, startTrophyWatch, trophyToastStore } from './trophies';
import { recordHeadToHead } from './h2h';
import { PLANNED } from '@/games/_planned';

describe('trophy watcher', () => {
  it('back-fills silently, then toasts new trophies on results and head-to-heads', async () => {
    PLANNED.forEach((g) => registerGame({ ...g, status: g.id === 'klondike' || g.id === 'chess' ? 'ready' : 'coming' }));
    const a = createProfile('Ada');
    const b = createProfile('Bert');
    switchProfile(a.id);
    startTrophyWatch();
    await new Promise((r) => setTimeout(r, 5));
    expect(readData(a.id).trophies).toEqual({});
    expect(trophyToastStore.get()).toHaveLength(0);
    recordResult('klondike', { outcome: 'win', difficulty: 'draw1', timeMs: 200_000 });
    const tro = readData(a.id).trophies!;
    expect(tro['first:klondike']).toBeTruthy();
    expect(tro['played-1']).toBeTruthy();
    expect(trophyToastStore.get()).toHaveLength(1);
    expect(trophyToastStore.get()[0].more).toBeGreaterThanOrEqual(1);
    // a non-active player earns from a head-to-head
    recordHeadToHead('chess', { players: [a.id, b.id], winner: b.id });
    expect(readData(b.id).trophies?.['h2h-1']).toBeTruthy();
    expect(readData(b.id).trophies?.['h2h-everyone']).toBeTruthy();
    expect(checkTrophies(a.id)).toEqual([]);
  });
});
