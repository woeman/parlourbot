import { describe, expect, it } from 'vitest';
import { houseTour } from './tour';
import { stepGesture, GESTURES } from '@/podrick/3d/gestures';
import type { TutorialScript } from './types';

const words = (s: string) => s.trim().split(/\s+/).length;

describe('the tour of the house', () => {
  it('names a route on every step (so Back works across screens) and has targets on the middle steps', () => {
    for (const s of houseTour.steps) expect(s.route).not.toBeUndefined();
    for (const s of houseTour.steps.slice(1, -1)) expect(s.target).toBeTruthy();
  });
  it('covers every part of the house it promises', () => {
    const routes = new Set(houseTour.steps.map((s) => s.route));
    for (const r of ['', 'profiles', 'stats', 'trophies', 'almanac', 'settings']) expect(routes.has(r)).toBe(true);
    const targets = houseTour.steps.map((s) => s.target ?? '').join(' ');
    for (const t of ['.room-grid', '.today', 'data-tut="hint"', 'data-tut="help"']) expect(targets).toContain(t);
  });
  it('bows at both ends, points in between, and stays succinct', () => {
    const n = houseTour.steps.length;
    houseTour.steps.forEach((s, i) => {
      expect(stepGesture(s, i, n)).toBe(i === 0 || i === n - 1 ? 'bow' : 'point');
      expect(words(s.say)).toBeLessThanOrEqual(22);
    });
  });
});

/** every game's lesson runs with the 3D tutor unchanged: each step gets a valid gesture */
describe('every game tutorial works with the 3D tutor', () => {
  const mods = import.meta.glob<{ tutorial: TutorialScript }>('../games/*/tutorial.ts');
  const ids = Object.keys(mods);
  it('finds the games', () => expect(ids.length).toBeGreaterThanOrEqual(34));
  for (const id of ids) {
    it(id.split('/')[2], async () => {
      const { tutorial } = await mods[id]();
      expect(tutorial.steps.length).toBeGreaterThan(1);
      const n = tutorial.steps.length;
      tutorial.steps.forEach((s, i) => expect(GESTURES).toContain(stepGesture(s, i, n)));
      expect(stepGesture(tutorial.steps[0], 0, n)).toMatch(/bow|point/);
    });
  }
});
