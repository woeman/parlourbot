import { describe, it, expect } from 'vitest';
import { mood, allMoodLines, timeBand, daysAwayAndMark, weatherLine } from './moods';

const at = (iso: string) => new Date(iso);
describe('Podrick moods', () => {
  it('has 40+ short, unique lines', () => {
    const lines = allMoodLines();
    expect(lines.length).toBeGreaterThanOrEqual(40);
    expect(new Set(lines).size).toBe(lines.length);
    for (const l of lines) expect(l.split(/\s+/).length, l).toBeLessThanOrEqual(14);
  });
  it('reacts to the hour', () => {
    expect(timeBand(3)).toBe('small-hours');
    expect(timeBand(6)).toBe('dawn');
    expect(timeBand(23)).toBe('late');
    expect(mood({ now: at('2026-11-29T23:30:00'), daysAway: 0 })).toMatchObject({ line: 'Go to bed.', reason: 'late', pose: 'candle' });
    expect(mood({ now: at('2026-11-29T06:30:00'), daysAway: 0 }).reason).toBe('dawn');
  });
  it('notices absence and losing streaks before anything else', () => {
    const now = at('2026-11-29T15:00:00');
    expect(mood({ now, daysAway: 5 }).reason).toBe('absence');
    expect(mood({ now, daysAway: 30 }).reason).toBe('long-absence');
    expect(mood({ now, daysAway: null }).reason).toBe('first');
    expect(mood({ now, daysAway: 0, losingRun: 4 }).reason).toBe('losing');
    expect(['day', 'weather', 'time']).toContain(mood({ now, daysAway: 0 }).reason);
  });
  it('is stable within an hour and weather is the same all day', () => {
    const a = mood({ now: at('2026-11-29T15:05:00'), name: 'Ada', daysAway: 0 });
    const b = mood({ now: at('2026-11-29T15:55:00'), name: 'Ada', daysAway: 0 });
    expect(a).toEqual(b);
    expect(weatherLine('2026-11-29')).toBe(weatherLine('2026-11-29'));
  });
  it('tracks visits', () => {
    const now = Date.now();
    expect(daysAwayAndMark('v1', undefined, now)).toBeNull();
    expect(daysAwayAndMark('v2', now - 6 * 864e5, now)).toBe(6);
    expect(daysAwayAndMark('v2', undefined, now + 1)).toBe(6); // cached for this page load
  });
});
