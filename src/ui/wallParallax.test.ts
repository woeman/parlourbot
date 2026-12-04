import { describe, expect, it } from 'vitest';
import { wallShift } from './wallParallax';

describe('wallShift', () => {
  it('slides the layer at the given rate until the spare height runs out', () => {
    expect(wallShift(0, 0.5, 400)).toEqual({ move: 0, base: 0 });
    expect(wallShift(300, 0.5, 400)).toEqual({ move: 150, base: 0 });
  });
  it('hands whole spare heights to the pattern so the sum is always rate × scroll', () => {
    for (const y of [799, 800, 801, 2345, 10000]) {
      const { move, base } = wallShift(y, 0.5, 400);
      expect(move + base).toBeCloseTo(y * 0.5);
      expect(move).toBeGreaterThanOrEqual(0);
      expect(move).toBeLessThan(400);
      expect(base % 400).toBe(0);
    }
  });
  it('ignores iOS rubber-band scrolling above the top', () => {
    expect(wallShift(-60, 0.5, 400)).toEqual({ move: 0, base: 0 });
  });
});
