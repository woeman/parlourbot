import { describe, expect, it } from 'vitest';
import { wallTravel } from './wallParallax';

describe('wallTravel', () => {
  it('is the rate times the scrollable height, never negative', () => {
    expect(wallTravel(2000, 800, 0.4)).toBe(480);
    expect(wallTravel(600, 800, 0.4)).toBe(0);
  });
});
