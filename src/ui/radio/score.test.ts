import { describe, expect, it } from 'vitest';
import { mulberry32 } from '@/core/rng';
import { ACCENT, accentPattern, barFor, groupStarts, inRange, jazzBar, baroqueBar, METERS, SCORES, type MeterId } from './score';

const groupsOf = (m: MeterId) => METERS[m].groups;

describe('meters and accents', () => {
  it('counts the odd meters the way players do', () => {
    expect(groupsOf('5/4')).toEqual([3, 2]);
    expect(groupsOf('7/4')).toEqual([4, 3]);
    expect(groupsOf('7/8')).toEqual([2, 2, 3]);
    expect(groupsOf('11/8')).toEqual([3, 3, 3, 2]);
    for (const m of Object.values(METERS)) expect(m.groups.reduce((a, b) => a + b, 0)).toBe(m.pulses);
  });
  it('accents the downbeat, then each group start', () => {
    const A = ACCENT.bar, G = ACCENT.group, w = ACCENT.weak;
    expect(accentPattern(METERS['5/4'])).toEqual([A, w, w, G, w]);
    expect(accentPattern(METERS['7/4'])).toEqual([A, w, w, w, G, w, w]);
    expect(accentPattern(METERS['7/8'])).toEqual([A, w, G, w, G, w, w]);
    expect(accentPattern(METERS['11/8'])).toEqual([A, w, w, G, w, w, G, w, w, G, w]);
    expect(groupStarts(METERS['11/8'])).toEqual([0, 3, 6, 9]);
  });
});

describe('the placeholder band', () => {
  const rng = mulberry32(7);
  for (const id of ['4/4', '5/4', '7/4', '7/8', '11/8'] as MeterId[]) {
    it(`plays ${id} audibly in ${METERS[id].groups.join('+')}`, () => {
      const m = METERS[id];
      const spec = SCORES[id];
      for (let bar = 0; bar < 24; bar++) {
        const ev = jazzBar(m, spec.changes[bar % spec.changes.length], spec.changes[(bar + 1) % spec.changes.length], rng);
        const starts = groupStarts(m);
        // kick on the downbeat only, a rim click on every later group start
        expect(ev.filter((e) => e.voice === 'kick').map((e) => e.at)).toEqual([0]);
        expect(ev.filter((e) => e.voice === 'rim').map((e) => e.at)).toEqual(starts.slice(1));
        // the ride is loudest on group starts
        const ride = ev.filter((e) => e.voice === 'ride' && Number.isInteger(e.at));
        expect(ride).toHaveLength(m.pulses);
        const loud = Math.max(...ride.map((e) => e.vel));
        expect(ride.filter((e) => e.vel === loud).map((e) => e.at)).toEqual([0]);
        for (const e of ride) if (starts.includes(e.at)) expect(e.vel).toBeGreaterThan(ride.find((r) => !starts.includes(r.at))!.vel);
        // keys comp on group starts (or a swung quaver before), always on the downbeat
        const keys = ev.filter((e) => e.voice === 'keys');
        expect(keys[0].at).toBe(0);
        for (const k of keys) expect(starts.some((s) => Math.abs(k.at - s) < 0.5)).toBe(true);
        // bass: every pulse in x/4, every group start in x/8; nothing lands outside the bar
        const bass = ev.filter((e) => e.voice === 'bass').map((e) => e.at);
        expect(bass).toEqual(m.unit === 4 ? Array.from({ length: m.pulses }, (_, i) => i) : starts);
        for (const e of ev) { expect(e.at).toBeGreaterThanOrEqual(0); expect(e.at).toBeLessThan(m.pulses); }
      }
    });
  }
  it('walks the bass in range, from the root, towards the next chord', () => {
    const spec = SCORES['4/4'];
    let prev = 43;
    for (let bar = 0; bar < 40; bar++) {
      const chord = spec.changes[bar % 8], next = spec.changes[(bar + 1) % 8];
      const bass = jazzBar(METERS['4/4'], chord, next, rng, prev).filter((e) => e.voice === 'bass').map((e) => e.notes![0]);
      expect(bass[0] % 12).toBe(chord.root % 12);
      for (const n of bass) { expect(n).toBeGreaterThanOrEqual(32); expect(n).toBeLessThanOrEqual(53); }
      const d = Math.abs(((bass[3] - next.root) % 12 + 12) % 12);
      expect([1, 11]).toContain(d); // a semitone either side of the next root
      prev = bass[3];
    }
  });
  it('plays the minuet in three, with a quaver arpeggio', () => {
    const spec = SCORES['3/4'];
    const ev = baroqueBar(METERS['3/4'], spec.changes[0], spec.changes[1], rng);
    expect(ev.filter((e) => e.voice === 'harpsi').map((e) => e.at)).toEqual([0, 0.5, 1, 1.5, 2, 2.5]);
    expect(ev.find((e) => e.voice === 'pad')!.dur).toBe(3);
  });
  it('is deterministic for a seed', () => {
    const a = barFor(SCORES['11/8'], 3, mulberry32(1)), b = barFor(SCORES['11/8'], 3, mulberry32(1));
    expect(a).toEqual(b);
  });
  it('puts pitch classes in a register', () => {
    expect(inRange(2, 48)).toBe(50);
    expect(inRange(0, 48)).toBe(48);
    expect(inRange(11, 48)).toBe(59);
  });
});
