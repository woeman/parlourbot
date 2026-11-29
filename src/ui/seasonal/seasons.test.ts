import { describe, expect, it } from 'vitest';
import { easterSunday, seasonFor, seasonOverride, SEASON_IDS, SEASONS } from './seasons';

const on = (y: number, m: number, d: number) => seasonFor(new Date(y, m - 1, d, 12));

describe('easterSunday (Anonymous Gregorian algorithm)', () => {
  const known: [number, number, number][] = [
    [1818, 3, 22], [1886, 4, 25], [1943, 4, 25], [1961, 4, 2], [2000, 4, 23], [2008, 3, 23], [2011, 4, 24],
    [2019, 4, 21], [2024, 3, 31], [2025, 4, 20], [2026, 4, 5], [2027, 3, 28], [2028, 4, 16], [2038, 4, 25], [2285, 3, 22],
  ];
  for (const [y, m, d] of known) it(`${y}: ${d}/${m}`, () => expect(easterSunday(y)).toEqual({ month: m, day: d }));
  it('always falls between 22 March and 25 April', () => {
    for (let y = 1600; y <= 2400; y++) {
      const { month, day } = easterSunday(y);
      const n = month * 100 + day;
      expect(n).toBeGreaterThanOrEqual(322);
      expect(n).toBeLessThanOrEqual(425);
      expect(new Date(y, month - 1, day).getDay()).toBe(0); // a Sunday
    }
  });
});

describe('seasonFor', () => {
  it('Christmas runs through December, New Year beats it on the 31st', () => {
    expect(on(2026, 11, 30)).toBe(null);
    expect(on(2026, 12, 1)).toBe('christmas');
    expect(on(2026, 12, 25)).toBe('christmas');
    expect(on(2026, 12, 30)).toBe('christmas');
    expect(on(2026, 12, 31)).toBe('newyear');
    expect(on(2027, 1, 1)).toBe('newyear');
    expect(on(2027, 1, 2)).toBe('newyear');
    expect(on(2027, 1, 3)).toBe(null);
  });
  it('Halloween, Bonfire Night and Valentine windows', () => {
    expect(on(2026, 10, 23)).toBe(null);
    expect(on(2026, 10, 24)).toBe('halloween');
    expect(on(2026, 10, 31)).toBe('halloween');
    expect(on(2026, 11, 1)).toBe('bonfire');
    expect(on(2026, 11, 6)).toBe('bonfire');
    expect(on(2026, 11, 7)).toBe(null);
    expect(on(2027, 2, 11)).toBe(null);
    expect(on(2027, 2, 12)).toBe('valentine');
    expect(on(2027, 2, 15)).toBe('valentine');
    expect(on(2027, 2, 16)).toBe(null);
  });
  it('Easter runs Good Friday to Easter Monday', () => {
    // Easter 2026 is 5 April; 2024 was 31 March (Good Friday 29 March, Monday 1 April)
    expect(on(2026, 4, 2)).toBe(null);
    expect(on(2026, 4, 3)).toBe('easter');
    expect(on(2026, 4, 5)).toBe('easter');
    expect(on(2026, 4, 6)).toBe('easter');
    expect(on(2026, 4, 7)).toBe(null);
    expect(on(2024, 3, 29)).toBe('easter');
    expect(on(2024, 4, 1)).toBe('easter');
    expect(on(2024, 4, 2)).toBe(null);
  });
  it('an ordinary day is ordinary', () => {
    expect(on(2026, 7, 14)).toBe(null);
  });
});

describe('seasonOverride', () => {
  it('reads ?season= before or after the hash', () => {
    expect(seasonOverride('?season=halloween')).toBe('halloween');
    expect(seasonOverride('', '#/?season=Easter')).toBe('easter');
    expect(seasonOverride('?x=1&season=christmas', '#/room/puzzle')).toBe('christmas');
  });
  it('off turns it off; nonsense and absence are ignored', () => {
    expect(seasonOverride('?season=off')).toBe(null);
    expect(seasonOverride('?season=none')).toBe(null);
    expect(seasonOverride('?season=arbor-day')).toBe(undefined);
    expect(seasonOverride('', '#/')).toBe(undefined);
  });
});

describe('greetings', () => {
  it('one short line per season', () => {
    for (const id of SEASON_IDS) {
      const g = SEASONS[id].greeting;
      expect(g.length).toBeGreaterThan(10);
      expect(g.split(/\s+/).length).toBeLessThanOrEqual(20);
    }
  });
});
