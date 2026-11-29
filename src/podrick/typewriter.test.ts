import { describe, expect, it } from 'vitest';
import { CHAR_MS, charsAt, revealDuration, revealTimes } from './typewriter';

describe('typewriter', () => {
  it('reveals nothing at the start and everything by the end', () => {
    const t = 'Ah. A new game. How thrilling.';
    expect(charsAt(t, 0)).toBe(0);
    expect(charsAt(t, revealDuration(t))).toBe(t.length);
    expect(charsAt(t, 1e9)).toBe(t.length);
  });
  it('is monotonic', () => {
    const t = 'Tap the glowing square, then the 7.';
    let prev = 0;
    for (let ms = 0; ms < revealDuration(t) + 50; ms += 7) {
      const n = charsAt(t, ms);
      expect(n).toBeGreaterThanOrEqual(prev);
      prev = n;
    }
  });
  it('pauses after punctuation but not at the end or inside "..."', () => {
    const plain = revealTimes('ab cd');
    const comma = revealTimes('ab, cd');
    expect(comma[3] - comma[2]).toBeGreaterThan(CHAR_MS);
    expect(plain[3] - plain[2]).toBe(CHAR_MS);
    const dots = revealTimes('No...');
    expect(dots[3] - dots[2]).toBe(CHAR_MS);
    expect(revealDuration('Hi.')).toBe(3 * CHAR_MS);
  });
  it('handles empty text', () => {
    expect(revealDuration('')).toBe(0);
    expect(charsAt('', 100)).toBe(0);
  });
});
