import { describe, it, expect } from 'vitest';
import { recordHeadToHead, pairRecord, h2hTotals, h2hStore, onHeadToHead } from './h2h';

describe('head to head', () => {
  it('records valid results and rejects nonsense', () => {
    h2hStore.set([]);
    const seen: string[] = [];
    const off = onHeadToHead((r) => seen.push(r.winner));
    expect(recordHeadToHead('chess', { players: ['a', 'b'], winner: 'a' })).not.toBeNull();
    expect(recordHeadToHead('chess', { players: ['b', 'a'], winner: 'a' })).not.toBeNull();
    expect(recordHeadToHead('checkers', { players: ['a', 'b'], winner: 'draw' })).not.toBeNull();
    expect(recordHeadToHead('chess', { players: ['a', 'b'], winner: null })?.winner).toBe('draw');
    expect(recordHeadToHead('chess', { players: ['a', 'a'], winner: 'a' })).toBeNull();
    expect(recordHeadToHead('chess', { players: ['a', 'b'], winner: 'c' })).toBeNull();
    off();
    expect(seen).toEqual(['a', 'a', 'draw', 'draw']);
    const recs = h2hStore.get();
    expect(pairRecord(recs, 'a', 'b')).toEqual({ wins: 2, losses: 0, draws: 2, played: 4 });
    expect(pairRecord(recs, 'b', 'a', 'chess')).toEqual({ wins: 0, losses: 2, draws: 1, played: 3 });
    expect(h2hTotals(recs, 'checkers').a).toEqual({ wins: 0, losses: 0, draws: 1, played: 1 });
  });
});
