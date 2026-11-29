import { describe, it, expect } from 'vitest';
import { ART_STANDIN, NEW_POSES, ORIGINAL_POSES, PODRICK_POSES, SVG_POSE, standinChain, podrickArtPath } from './poses';

describe('Podrick poses', () => {
  it('has the eight originals and seventeen new poses, all unique', () => {
    expect(ORIGINAL_POSES.length).toBe(8);
    expect(NEW_POSES.length).toBe(17);
    expect(new Set(PODRICK_POSES).size).toBe(25);
  });
  it('every stand-in names a real pose', () => {
    for (const [p, list] of Object.entries(ART_STANDIN)) {
      expect(PODRICK_POSES, p).toContain(p);
      for (const q of list!) expect(PODRICK_POSES, `${p} -> ${q}`).toContain(q);
    }
  });
  it('every new pose has a stand-in chain', () => {
    for (const p of NEW_POSES) expect(ART_STANDIN[p]?.length, p).toBeGreaterThan(0);
  });
  it('following the first stand-in from any pose reaches an original pose without looping', () => {
    for (const start of PODRICK_POSES) {
      let p = start;
      const seen = new Set<string>();
      while (!(ORIGINAL_POSES as readonly string[]).includes(p)) {
        expect(seen.has(p), `cycle from ${start}`).toBe(false);
        seen.add(p);
        p = ART_STANDIN[p]![0];
      }
    }
  });
  it('the stand-in graph has no cycles at all', () => {
    const state = new Map<string, 'open' | 'done'>();
    const visit = (p: string, path: string[]) => {
      expect(state.get(p), `cycle: ${[...path, p].join(' -> ')}`).not.toBe('open');
      if (state.get(p) === 'done') return;
      state.set(p, 'open');
      for (const q of ART_STANDIN[p as keyof typeof ART_STANDIN] ?? []) visit(q, [...path, p]);
      state.set(p, 'done');
    };
    for (const p of PODRICK_POSES) visit(p, []);
  });
  it('chains start at the pose, never repeat, end at idle and contain an original before it', () => {
    for (const p of PODRICK_POSES) {
      const c = standinChain(p);
      expect(c[0]).toBe(p);
      expect(new Set(c).size).toBe(c.length);
      expect(c[c.length - 1]).toBe('idle');
      expect(c.length).toBeLessThanOrEqual(PODRICK_POSES.length);
    }
    expect(standinChain('weep')).toEqual(['weep', 'sigh', 'oops', 'idle']);
    expect(standinChain('idle')).toEqual(['idle']);
    expect(standinChain('party').slice(0, 3)).toEqual(['party', 'clap', 'cheer']);
  });
  it('the drawing knows every pose (new ones map to an original)', () => {
    for (const p of PODRICK_POSES) expect(ORIGINAL_POSES, p).toContain(SVG_POSE[p]);
    for (const p of ORIGINAL_POSES) expect(SVG_POSE[p]).toBe(p);
  });
  it('art paths', () => {
    expect(podrickArtPath('tea')).toBe('art/podrick/tea.png');
  });
});
