import { describe, expect, it } from 'vitest';
import { delayDepthFor, lofiParams, valveCurve, WOW_HZ } from './lofi';

describe('old-wireless effect mapping', () => {
  it('is clean at zero', () => {
    const p = lofiParams(0);
    expect(p.wet).toBe(0);
    expect(p.wowCents).toBe(0);
    expect(p.hiss).toBe(0);
    expect(p.crackle).toBe(0);
  });
  it('is the wireless band (about 300 Hz to 4 kHz) and gets heavier as the slider rises', () => {
    expect(lofiParams(0.5).hpHz).toBeGreaterThanOrEqual(300);
    expect(lofiParams(0.5).lpHz).toBeLessThanOrEqual(4000);
    let prev = lofiParams(0);
    for (let e = 0.05; e <= 1.0001; e += 0.05) {
      const p = lofiParams(e);
      expect(p.wet).toBeGreaterThanOrEqual(prev.wet);
      expect(p.hpHz).toBeGreaterThanOrEqual(prev.hpHz);
      expect(p.lpHz).toBeLessThanOrEqual(prev.lpHz);
      expect(p.drive).toBeGreaterThan(prev.drive);
      expect(p.wowCents).toBeGreaterThan(prev.wowCents);
      expect(p.crackle).toBeGreaterThan(prev.crackle);
      expect(p.hpHz).toBeLessThan(p.lpHz);
      prev = p;
    }
    const max = lofiParams(1);
    expect(max.wet).toBe(1);
    expect(max.wowCents).toBeLessThanOrEqual(15); // seasick is not the brief
    expect(max.hiss).toBeLessThan(0.02);
  });
  it('clamps silly values', () => {
    expect(lofiParams(-1)).toEqual(lofiParams(0));
    expect(lofiParams(7)).toEqual(lofiParams(1));
    expect(lofiParams(NaN)).toEqual(lofiParams(0));
  });
  it('turns cents into a delay swing', () => {
    const d = delayDepthFor(12, WOW_HZ);
    // peak pitch ratio = 2*pi*f*depth
    expect(2 * Math.PI * WOW_HZ * d).toBeCloseTo(2 ** (12 / 1200) - 1, 8);
    expect(delayDepthFor(0, WOW_HZ)).toBe(0);
  });
  it('saturates softly with unity gain for quiet signals and never exceeds full scale', () => {
    const c = valveCurve(4, 1001);
    expect(c[500]).toBeCloseTo(0, 6);
    expect((c[505] - c[495]) / (10 / 500)).toBeCloseTo(1, 1);
    for (const v of c) expect(Math.abs(v)).toBeLessThanOrEqual(1);
  });
});

describe('placeholder band trim', () => {
  it('lifts the jazz and lowers the strings as the effect comes in, within sensible bounds', async () => {
    const { bandTrim } = await import('./lofi');
    expect(bandTrim('jazz', 1)).toBeGreaterThan(bandTrim('jazz', 0));
    expect(bandTrim('baroque', 1)).toBeLessThan(bandTrim('baroque', 0));
    for (const e of [0, 0.3, 0.6, 1]) for (const st of ['jazz', 'baroque'] as const) {
      expect(bandTrim(st, e)).toBeGreaterThan(0.5);
      expect(bandTrim(st, e)).toBeLessThanOrEqual(2);
    }
  });
});
