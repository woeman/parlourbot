import { describe, expect, it, vi } from 'vitest';
import { readFileSync } from 'node:fs';
import { parseChangelog, newsKey, RELEASES } from './changelog';

describe('parseChangelog', () => {
  const text = `# Changelog
Intro, mentioning \`## Version — date\` in passing.

## Unreleased
### Board
- One
- Two
### Empty

## 1.2.0 — 3 March 2027
- Loose line
### Cards
* Three

## 1.1.0 - 1 January 2027
`;
  const r = parseChangelog(text);
  it('reads releases, groups and entries, and drops empty ones', () => {
    expect(r.map((x) => x.version)).toEqual(['Unreleased', '1.2.0']);
    expect(r[0]).toMatchObject({ unreleased: true, date: null, groups: [{ title: 'Board', items: ['One', 'Two'] }] });
    expect(r[1]).toMatchObject({ unreleased: false, date: '3 March 2027' });
    expect(r[1].groups).toEqual([{ title: '', items: ['Loose line'] }, { title: 'Cards', items: ['Three'] }]);
  });
  it('the news key changes with new entries', () => {
    expect(newsKey(r)).toBe('Unreleased:2');
    expect(newsKey(parseChangelog(text.replace('- Two', '- Two\n- Three')))).toBe('Unreleased:3');
    expect(newsKey([])).toBe('');
  });
});

describe('CHANGELOG.md', () => {
  const real = parseChangelog(readFileSync(decodeURIComponent(new URL('../../../CHANGELOG.md', import.meta.url).pathname), 'utf8'));
  it('is bundled and parses', () => {
    expect(RELEASES).toEqual(real);
    expect(real.length).toBeGreaterThanOrEqual(2);
  });
  it('has the first release, dated', () => {
    const first = real.find((x) => x.version === '0.1.0');
    expect(first?.date).toBe('29 November 2026');
    expect(first!.groups.length).toBeGreaterThan(3);
  });
  it('the released version matches package.json', () => {
    const pkg = JSON.parse(readFileSync(decodeURIComponent(new URL('../../../package.json', import.meta.url).pathname), 'utf8'));
    expect(real.find((x) => !x.unreleased)?.version).toBe(pkg.version);
  });
  it('entries are one line each', () => {
    for (const rel of real) for (const g of rel.groups) for (const i of g.items) expect(i.length).toBeLessThan(140);
  });
});

describe('routes', () => {
  it('changelog and credits', async () => {
    vi.stubGlobal('location', { hash: '' });
    vi.stubGlobal('window', { addEventListener: () => {}, scrollTo: () => {} });
    const { parse } = await import('../router');
    expect(parse('#/changelog')).toEqual({ name: 'changelog' });
    expect(parse('#/credits')).toEqual({ name: 'credits' });
  });
});
