import { describe, it, expect } from 'vitest';
import { buildMaster, MUSIC_TRIM, SFX_TRIM } from './mixer';
import { voiceAllowed, MAX_VOICES, MAX_SAME, type Ringing } from './sound';
import { duckFor, DUCK_FROM, LOOKAHEAD_S } from './radio/engine';

function fakeAC() {
  const edges: [string, string][] = [];
  let n = 0;
  const node = (kind: string, extra: Record<string, unknown> = {}) => {
    const id = `${kind}${n++}`;
    const o: Record<string, unknown> = { id, connect: (to: { id: string }) => { edges.push([id, to.id]); return to; }, ...extra };
    return o;
  };
  const p = () => ({ value: 0 });
  const ac = {
    destination: { id: 'out' },
    createGain: () => node('gain', { gain: p() }),
    createDynamicsCompressor: () => node('lim', { threshold: p(), knee: p(), ratio: p(), attack: p(), release: p() }),
  };
  return { ac: ac as unknown as BaseAudioContext, edges };
}

describe('master bus', () => {
  it('sums music and effects through one limiter into the speakers', () => {
    const { ac, edges } = fakeAC();
    const m = buildMaster(ac);
    const id = (x: unknown) => (x as { id: string }).id;
    expect(edges).toContainEqual([id(m.music), id(m.master)]);
    expect(edges).toContainEqual([id(m.sfx), id(m.master)]);
    expect(edges).toContainEqual([id(m.master), id(m.limiter)]);
    expect(edges).toContainEqual([id(m.limiter), 'out']);
    // nothing else reaches the speakers
    expect(edges.filter((e) => e[1] === 'out')).toHaveLength(1);
  });
  it('is a real limiter with headroom', () => {
    const { ac } = fakeAC();
    const m = buildMaster(ac);
    expect(m.limiter.threshold.value).toBeLessThanOrEqual(-1);
    expect(m.limiter.ratio.value).toBeGreaterThanOrEqual(12);
    expect(m.limiter.attack.value).toBeLessThanOrEqual(0.003);
    // two buses peaking near -6 dBFS (0.5) must not sum far past full scale
    expect(0.5 * MUSIC_TRIM + 0.5 * SFX_TRIM).toBeLessThan(1);
  });
});

describe('voice cap', () => {
  it(`allows at most ${MAX_VOICES} ordinary effects at once`, () => {
    const r: Ringing[] = [];
    const names = ['card-deal', 'card-flip', 'piece-place', 'piece-slide', 'puzzle-pencil', 'ui-click', 'card-slide', 'piece-chess', 'piece-tile', 'card-chip'] as const;
    let allowed = 0;
    for (const nm of names) if (voiceAllowed(r, nm, 1, 0.1)) { allowed++; r.push({ name: nm, end: 2 }); }
    expect(allowed).toBe(MAX_VOICES);
  });
  it(`allows at most ${MAX_SAME} copies of one effect`, () => {
    const r: Ringing[] = [];
    let allowed = 0;
    for (let i = 0; i < 10; i++) if (voiceAllowed(r, 'card-deal', 1, 0.1)) { allowed++; r.push({ name: 'card-deal', end: 2 }); }
    expect(allowed).toBe(MAX_SAME);
  });
  it('frees voices once they finish ringing', () => {
    const r: Ringing[] = Array.from({ length: MAX_VOICES }, () => ({ name: 'card-deal' as const, end: 1.1 }));
    expect(voiceAllowed(r, 'piece-place', 1, 0.1)).toBe(false);
    expect(voiceAllowed(r, 'piece-place', 1.2, 0.1)).toBe(true);
    expect(r).toHaveLength(0);
  });
  it('always lets a fanfare through', () => {
    const r: Ringing[] = Array.from({ length: 20 }, () => ({ name: 'card-deal' as const, end: 5 }));
    expect(voiceAllowed(r, 'ui-fanfare', 1, 0.8)).toBe(true);
  });
});

describe('radio under effects', () => {
  it('does not dip for ordinary clicks, cards and pieces', () => {
    for (const lv of [0.04, 0.1, 0.15, 0.25]) expect(duckFor(lv)).toBe(0);
  });
  it('dips moderately for the big moments', () => {
    expect(duckFor(DUCK_FROM)).toBeGreaterThan(0);
    expect(duckFor(0.8)).toBeLessThanOrEqual(0.4);
  });
  it('schedules the band far enough ahead to ride out a busy page', () => {
    expect(LOOKAHEAD_S).toBeGreaterThanOrEqual(2);
  });
});
