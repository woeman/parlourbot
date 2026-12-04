import { describe, expect, it } from 'vitest';
import { FADE_IN, FADE_OUT, GESTURES, IDLE_GESTURES, ROOM_GESTURE, TAP_GESTURES, gapAfter, GAP_MIN, GAP_MAX, gestureMix, nextGesture, openingGesture, tapGesture } from './clips';
import { DOZE_AFTER, RECENT_MS } from '../3d/life';

const seq = (...xs: number[]) => { let i = 0; return () => xs[i++ % xs.length]; };

describe('filmed podrick', () => {
  it('only ever asks for clips that ship', () => {
    for (const c of [...IDLE_GESTURES, ...TAP_GESTURES, ROOM_GESTURE]) expect(GESTURES).toContain(c);
    expect(GESTURES).not.toContain('tea');
  });
  it('greets by context', () => {
    const now = 1e12;
    expect(openingGesture({ seenThisVisit: false, last: null, now })).toBe('bow');
    expect(openingGesture({ seenThisVisit: true, last: null, now })).toBe('wave');
    expect(openingGesture({ seenThisVisit: true, last: { outcome: 'win', at: now - 1000 }, now })).toBe('clap');
    expect(openingGesture({ seenThisVisit: true, last: { outcome: 'loss', at: now - 1000 }, now })).toBe('sigh');
    expect(openingGesture({ seenThisVisit: false, last: { outcome: 'win', at: now - RECENT_MS - 1 }, now })).toBe('bow');
  });
  it('dozes once after a quiet stretch, otherwise never repeats', () => {
    const have = GESTURES;
    expect(nextGesture({ have, prev: null, quietFor: DOZE_AFTER, dozedThisStretch: false }, Math.random)).toBe('doze');
    expect(nextGesture({ have, prev: null, quietFor: DOZE_AFTER, dozedThisStretch: true }, Math.random)).not.toBe('doze');
    let prev = null as ReturnType<typeof tapGesture>;
    const rng = seq(0, 0.4, 0.99, 0.6, 0.2);
    for (let i = 0; i < 40; i++) {
      const n = i % 2 ? nextGesture({ have, prev, quietFor: 0, dozedThisStretch: false }, rng) : tapGesture(have, prev, rng);
      expect(n).not.toBe(prev);
      prev = n;
    }
  });
  it('skips clips that failed to load', () => {
    expect(nextGesture({ have: [], prev: null, quietFor: 99, dozedThisStretch: false }, Math.random)).toBeNull();
    expect(tapGesture(['wave'], 'wave', Math.random)).toBe('wave');
  });
  it('waits between gestures', () => {
    expect(gapAfter(() => 0)).toBe(GAP_MIN);
    expect(gapAfter(() => 0.9999)).toBeLessThan(GAP_MAX);
  });
  it('crossfades in and out', () => {
    expect(gestureMix(0, 5)).toBe(0);
    expect(gestureMix(FADE_IN / 2, 5)).toBeCloseTo(0.5);
    expect(gestureMix(2, 5)).toBe(1);
    expect(gestureMix(5 - FADE_OUT / 2, 5)).toBeCloseTo(0.5);
    expect(gestureMix(5, 5)).toBe(0);
    expect(gestureMix(1, NaN)).toBe(0);
  });
});
