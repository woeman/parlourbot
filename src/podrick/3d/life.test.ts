import { describe, expect, it } from 'vitest';
import { DOZE_AFTER, FLOURISH_MAX, FLOURISH_MIN, IDLE_FLOURISHES, IDLE_WEIGHTS, RECENT_MS, TAP_GESTURES, available, flourishDelay, nextIdle, openingClip, pickFrom, pickWeighted } from './life';

const seq = (...xs: number[]) => { let i = 0; return () => xs[i++ % xs.length]; };

describe('podrick life', () => {
  it('never repeats a flourish twice running', () => {
    let prev: string | null = null;
    const rng = seq(0, 0.3, 0.99, 0.5, 0.1);
    for (let i = 0; i < 50; i++) {
      const next: string = i % 2 ? pickWeighted(IDLE_FLOURISHES, prev, rng) : pickFrom(TAP_GESTURES, prev, rng);
      expect(next).not.toBe(prev);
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

describe('weighted idles and dozing', () => {
  it('favours the clips Will asked for', () => {
    const n: Record<string, number> = {};
    let a = 12345;
    const rng = () => { a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
    for (let i = 0; i < 20000; i++) { const k = pickWeighted(IDLE_FLOURISHES, null, rng); n[k] = (n[k] ?? 0) + 1; }
    expect(n.Wing_Drum).toBeGreaterThan(n.Foot_Tap * 2);
    expect(n.Mutter).toBeGreaterThan(n.Yawn * 2);
    expect(Object.keys(n).sort()).toEqual(Object.keys(IDLE_WEIGHTS).sort());
  });
  it('dozes once after a long quiet stretch', () => {
    const base = { names: IDLE_FLOURISHES, prev: null, canDoze: true, dozedThisStretch: false };
    expect(nextIdle({ ...base, quietFor: DOZE_AFTER + 1 }, () => 0)).toBe('Doze');
    expect(nextIdle({ ...base, quietFor: 5 }, () => 0)).not.toBe('Doze');
    expect(nextIdle({ ...base, quietFor: 99, dozedThisStretch: true }, () => 0)).not.toBe('Doze');
    expect(nextIdle({ ...base, quietFor: 99, canDoze: false }, () => 0)).not.toBe('Doze');
  });
});
