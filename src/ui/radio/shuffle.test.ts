import { describe, expect, it } from 'vitest';
import { mulberry32 } from '@/core/rng';
import { ShuffleQueue, shuffleOrder } from './shuffle';

describe('shuffle order', () => {
  it('is a permutation', () => {
    const rng = mulberry32(3);
    for (let n = 0; n < 12; n++) expect(shuffleOrder(n, rng).sort((a, b) => a - b)).toEqual(Array.from({ length: n }, (_, i) => i));
  });
  it('never opens with the excluded track', () => {
    const rng = mulberry32(9);
    for (let i = 0; i < 300; i++) expect(shuffleOrder(5, rng, 2)[0]).not.toBe(2);
    expect(shuffleOrder(1, rng, 0)).toEqual([0]);
  });
  it('is not always the same order', () => {
    const rng = mulberry32(11);
    const seen = new Set(Array.from({ length: 50 }, () => shuffleOrder(6, rng).join()));
    expect(seen.size).toBeGreaterThan(30);
  });
});

describe('shuffle queue', () => {
  it('plays every track once a round and never the same twice running', () => {
    const q = new ShuffleQueue(8, mulberry32(5));
    const played = Array.from({ length: 80 }, () => q.next()!);
    for (let r = 0; r < 10; r++) expect(new Set(played.slice(r * 8, r * 8 + 8)).size).toBe(8);
    for (let i = 1; i < played.length; i++) expect(played[i]).not.toBe(played[i - 1]);
  });
  it('skips missing tracks and gives up when none are left', () => {
    const q = new ShuffleQueue(3, mulberry32(1));
    q.markMissing(0); q.markMissing(2);
    expect([q.next(), q.next(), q.next()]).toEqual([1, 1, 1]);
    q.markMissing(1);
    expect(q.next()).toBeNull();
    expect(new ShuffleQueue(0, mulberry32(1)).next()).toBeNull();
  });
});
