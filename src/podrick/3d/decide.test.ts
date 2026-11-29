import { describe, expect, it } from 'vitest';
import { IDLE_SPIN, HOP_TIME, hopHeight, relaxSpin, shouldUse3D, why2D, type Caps3D } from './decide';

const good: Caps3D = { webgl: true, reducedMotion: false, deviceMemory: 8, saveData: false };
const on = { podrick3d: true };

describe('why2D / shouldUse3D', () => {
  it('uses 3D on a capable device with the setting on', () => {
    expect(why2D(good, on)).toBeNull();
    expect(shouldUse3D(good, on)).toBe(true);
  });
  it('treats an unreported deviceMemory or connection as fine', () => {
    expect(shouldUse3D({ webgl: true, reducedMotion: false }, on)).toBe(true);
  });
  it('respects the setting first', () => {
    expect(why2D(good, { podrick3d: false })).toBe('setting');
  });
  it('falls back for each limiting capability', () => {
    expect(why2D({ ...good, webgl: false }, on)).toBe('no-webgl');
    expect(why2D({ ...good, reducedMotion: true }, on)).toBe('reduced-motion');
    expect(why2D({ ...good, deviceMemory: 2 }, on)).toBe('low-memory');
    expect(why2D({ ...good, deviceMemory: 0.5 }, on)).toBe('low-memory');
    expect(why2D({ ...good, saveData: true }, on)).toBe('save-data');
  });
  it('allows exactly 4 GB', () => {
    expect(shouldUse3D({ ...good, deviceMemory: 4 }, on)).toBe(true);
  });
});

describe('turntable maths', () => {
  it('relaxes a fling back to the idle spin', () => {
    let v = 10;
    for (let i = 0; i < 300; i++) v = relaxSpin(v, 1 / 60);
    expect(v).toBeCloseTo(IDLE_SPIN, 3);
    expect(relaxSpin(10, 0)).toBe(10);
    expect(relaxSpin(10, 0.1)).toBeLessThan(10);
    expect(relaxSpin(-5, 0.1)).toBeGreaterThan(-5);
  });
  it('hops up and comes back down', () => {
    expect(hopHeight(0)).toBe(0);
    expect(hopHeight(HOP_TIME)).toBe(0);
    expect(hopHeight(-1)).toBe(0);
    expect(hopHeight(HOP_TIME / 2)).toBeCloseTo(0.12);
  });
});
