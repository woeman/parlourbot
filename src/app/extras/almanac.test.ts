import { describe, it, expect } from 'vitest';
import { ALMANAC } from './almanac-data';
import { PLANNED } from '@/games/_planned';

describe('almanac', () => {
  it('covers every game in the house plan in 60 to 120 words', () => {
    const ids = new Set(ALMANAC.map((e) => e.id));
    for (const g of PLANNED) expect(ids.has(g.id), g.id).toBe(true);
    for (const e of ALMANAC) {
      const n = e.text.split(/\s+/).filter(Boolean).length;
      expect(n, `${e.id}: ${n} words`).toBeGreaterThanOrEqual(60);
      expect(n, `${e.id}: ${n} words`).toBeLessThanOrEqual(120);
      expect(e.sources.length).toBeGreaterThan(0);
    }
  });
});
