import { describe, expect, it } from 'vitest';
import { createStorm, MIN_STRIKE_GAP, pulseAt } from './storm';
import { boltPath } from './mansionRain';

const HOUR = 3600;

describe('the storm over the house', () => {
  it('never stops raining, and the rain swings', () => {
    const st = createStorm(7);
    let lo = Infinity, hi = -Infinity, aLo = Infinity, aHi = -Infinity;
    for (let t = 0; t < HOUR; t += 0.25) {
      const w = st.sample(t);
      lo = Math.min(lo, w.intensity); hi = Math.max(hi, w.intensity);
      aLo = Math.min(aLo, w.angle); aHi = Math.max(aHi, w.angle);
    }
    expect(lo).toBeGreaterThanOrEqual(0.55);
    expect(hi - lo).toBeGreaterThan(0.35); // squalls and lulls, not one steady drizzle
    expect((aHi - aLo) * 180 / Math.PI).toBeGreaterThan(8); // gusts lean it over
    expect(aHi * 180 / Math.PI).toBeLessThan(32);
  });

  it('strikes now and then, and soon after opening', () => {
    const st = createStorm(11);
    const all = st.strikesBetween(-1, HOUR);
    expect(all[0].at).toBeLessThan(3);
    expect(all.length).toBeGreaterThan(60);  // roughly every 20 to 50 s
    expect(all.length).toBeLessThan(400);
  });

  it('is safe for photosensitive eyes: strikes apart, never more than two pulses a second', () => {
    for (const seed of [1, 2, 3, 99, 12345]) {
      const st = createStorm(seed);
      const all = st.strikesBetween(-1, HOUR);
      for (let i = 1; i < all.length; i++) expect(all[i].at - all[i - 1].at).toBeGreaterThanOrEqual(MIN_STRIKE_GAP);
      for (const s of all) {
        expect(s.pulses.length).toBeLessThanOrEqual(2);
        expect(s.pulses[s.pulses.length - 1].at).toBeLessThan(0.5);
        for (const p of s.pulses) expect(p.peak).toBeLessThanOrEqual(1);
      }
      // count rises above half brightness in any 1 s window, sampled finely
      let prev = 0; const rises: number[] = [];
      for (let t = 0; t < 600; t += 0.005) {
        const f = st.sample(t).flash;
        if (prev < 0.25 && f >= 0.25) rises.push(t);
        prev = f;
      }
      for (let i = 2; i < rises.length; i++) expect(rises[i] - rises[i - 2]).toBeGreaterThan(1);
    }
  });

  it('has dark sky almost all the time', () => {
    const st = createStorm(5);
    let lit = 0, n = 0;
    for (let t = 0; t < HOUR; t += 0.05, n++) if (st.sample(t).flash > 0.05) lit++;
    expect(lit / n).toBeLessThan(0.03);
  });

  it('pulses rise quickly and fade softly', () => {
    expect(pulseAt(-0.1)).toBe(0);
    expect(pulseAt(0.06)).toBeCloseTo(1);
    expect(pulseAt(0.2)).toBeGreaterThan(0);
    expect(pulseAt(0.2)).toBeLessThan(1);
    expect(pulseAt(1)).toBe(0);
  });

  it('draws forks inside the open sky, the same each time for a seed', () => {
    for (let k = 0; k < 50; k++) {
      const forks = boltPath(k * 7919, k / 50);
      expect(forks).toEqual(boltPath(k * 7919, k / 50));
      for (const f of forks) for (const [x, y] of f) {
        expect(x).toBeGreaterThan(80); expect(x).toBeLessThan(760);
        expect(y).toBeGreaterThanOrEqual(40); expect(y).toBeLessThan(520);
      }
    }
  });
});
