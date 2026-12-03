import { describe, it, expect } from 'vitest';
import { pickScheme, SCHEMES } from './scheme';

describe('house colour schemes', () => {
  it('never repeats the last scheme when rotating', () => {
    for (const last of SCHEMES.map((s) => s.id)) {
      for (let i = 0; i < 20; i++) expect(pickScheme('rotate', last, () => i / 20)).not.toBe(last);
    }
  });
  it('can land on every scheme', () => {
    const seen = new Set<string>();
    for (let i = 0; i < 100; i++) seen.add(pickScheme('rotate', null, () => i / 100));
    expect(seen.size).toBe(SCHEMES.length);
  });
  it('a pinned scheme always wins, even if it was last', () => {
    expect(pickScheme('plum', 'plum', () => 0.5)).toBe('plum');
  });
  it('ignores a pin to a scheme that no longer exists', () => {
    expect(SCHEMES.map((s) => s.id)).toContain(pickScheme('chintz', null, () => 0.99));
  });
  it('every scheme has its styles', async () => {
    const { readFileSync } = await import('node:fs');
    const css = readFileSync(decodeURIComponent(new URL('../styles/schemes.css', import.meta.url).pathname), 'utf8');
    for (const s of SCHEMES) expect(css).toContain(`html[data-scheme='${s.id}']`);
  });
});
