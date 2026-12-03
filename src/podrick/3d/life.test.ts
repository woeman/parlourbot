import { describe, expect, it } from 'vitest';
import { FLOURISH_MAX, FLOURISH_MIN, IDLE_FLOURISHES, RECENT_MS, available, flourishDelay, openingClip, pickFrom } from './life';

const seq = (...xs: number[]) => { let i = 0; return () => xs[i++ % xs.length]; };

describe('podrick life', () => {
  it('never repeats a flourish twice running', () => {
    let prev: string | null = null;
    const rng = seq(0, 0.3, 0.99, 0.5, 0.1);
    for (let i = 0; i < 50; i++) {
      const next: string = pickFrom(IDLE_FLOURISHES, prev, rng);
      expect(next).not.toBe(prev);
      expect(IDLE_FLOURISHES).toContain(next);
      prev = next;
    }
  });
  it('waits 6 to 12 seconds between flourishes', () => {
    expect(flourishDelay(() => 0)).toBe(FLOURISH_MIN);
    expect(flourishDelay(() => 0.999999)).toBeLessThan(FLOURISH_MAX);
  });
  it('greets by context', () => {
    const now = 1e12;
    expect(openingClip({ seenThisVisit: false, last: null, now }, () => 0)).toBe('Bow');
    expect(openingClip({ seenThisVisit: true, last: null, now }, () => 0)).toBe('Welcome');
    expect(openingClip({ seenThisVisit: true, last: { outcome: 'win', at: now - 1000 }, now }, () => 0)).toBe('Cheer');
    expect(['Sigh', 'Head_Shake']).toContain(openingClip({ seenThisVisit: true, last: { outcome: 'loss', at: now - 1000 }, now }, Math.random));
    expect(openingClip({ seenThisVisit: true, last: { outcome: 'win', at: now - RECENT_MS - 1 }, now }, () => 0)).toBe('Welcome');
  });
  it('drops clips the model lacks', () => {
    expect(available(['Bow', 'Moonwalk'], (n) => n === 'Bow')).toEqual(['Bow']);
  });
});
