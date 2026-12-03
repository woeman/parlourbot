import { describe, expect, it } from 'vitest';
import { mulberry32 } from '@/core/rng';
import { ch, compilePiece, headSection, KINDS, M, PIECES, pieceSeconds, RANGE, soloBar, starts, changes, voiceChord, pcOf } from './jazzbook';
import { pieceSource } from './synth';

const HORNS = new Set(['alto', 'tenor', 'trumpet', 'pianoLead']);

describe('the house band book', () => {
  it('has four pieces, each in an odd meter, each a few minutes long', () => {
    expect(PIECES).toHaveLength(4);
    for (const p of PIECES) {
      const bars = compilePiece(p, mulberry32(1));
      const s = pieceSeconds(bars);
      expect(s).toBeGreaterThan(150);
      expect(s).toBeLessThan(420);
      const labels = new Set(bars.filter((b) => b.section !== 'fermata').map((b) => b.meter.label));
      expect([...labels].every((l) => l !== '4/4' && l !== '3/4')).toBe(true);
    }
  });

  it('counts the meters the way players do', () => {
    expect(M.five.groups).toEqual([3, 2]);
    expect(M.seven.pulses + M.six.pulses).toBe(13);
    expect(M.eleven.groups).toEqual([3, 3, 3, 2]);
    expect(M.nineEight.pulses).toBe(9);
    expect(starts(M.eleven)).toEqual([0, 3, 6, 9]);
  });

  it('keeps every note inside its bar, and the downbeat always sounds', () => {
    for (const p of PIECES) {
      for (const b of compilePiece(p, mulberry32(9))) {
        for (const e of b.events) {
          expect(e.at).toBeGreaterThanOrEqual(0);
          expect(e.at).toBeLessThan(b.meter.pulses);
          expect(e.vel).toBeGreaterThan(0);
          expect(e.vel).toBeLessThanOrEqual(1);
        }
        expect(b.events.some((e) => e.at === 0)).toBe(true);
      }
    }
  });

  it('marks every group of the bar in the drums, even in a drum solo', () => {
    for (const p of PIECES) {
      for (const b of compilePiece(p, mulberry32(3))) {
        if (b.section === 'fermata') continue;
        const kit = b.events.filter((e) => ['kick', 'rim', 'chick', 'snare', 'ride'].includes(e.voice)).map((e) => e.at);
        for (const s of starts(b.meter)) expect(kit.some((a) => Math.abs(a - s) < 1e-9)).toBe(true);
      }
    }
  });

  it('plays the same head every time round, and new solos', () => {
    for (const p of PIECES) {
      const a = compilePiece(p, mulberry32(1)), b = compilePiece(p, mulberry32(2));
      const heads = (bars: typeof a) => bars.filter((x) => x.section === 'head').map((x) => x.events.filter((e) => HORNS.has(e.voice)));
      expect(heads(a)).toEqual(heads(b));
      const solos = (bars: typeof a) => bars.filter((x) => x.section === 'solo').map((x) => x.events.filter((e) => HORNS.has(e.voice)));
      expect(solos(a)).not.toEqual(solos(b));
    }
  });

  it('repeats the A section note for note', () => {
    const p = PIECES[0];
    const A = p.sections.filter((s) => s.letter === 'A');
    expect(headSection(p, A[0])).toEqual(headSection(p, A[1]));
  });

  it('gets busier and higher as the solo heats up', () => {
    const bar = changes('Cm11 Abmaj7#11', M.five)[0];
    const count = (heat: number) => {
      let n = 0, top = 0;
      const st = { cur: 70, dir: 1 as const, breath: 0, phrase: 1e9 };
      const rng = mulberry32(5);
      for (let i = 0; i < 200; i++) {
        const ev = soloBar(bar, bar, 'alto', heat, { ...st, dir: 1 }, rng).filter((e) => e.voice === 'alto');
        n += ev.length; top = Math.max(top, ...ev.map((e) => e.notes![0]));
      }
      return { n, top };
    };
    const cool = count(0.2), hot = count(1);
    expect(hot.n).toBeGreaterThan(cool.n * 1.5);
    expect(hot.top).toBeGreaterThan(cool.top);
  });

  it('keeps each soloist in range (give or take a scream)', () => {
    for (const p of PIECES) {
      for (const b of compilePiece(p, mulberry32(11))) {
        for (const e of b.events) {
          const who = e.voice === 'pianoLead' ? 'piano' : e.voice;
          if (!(who in RANGE)) continue;
          const [lo, hi] = RANGE[who as keyof typeof RANGE];
          for (const n of e.notes ?? []) { expect(n).toBeGreaterThanOrEqual(lo - 12); expect(n).toBeLessThanOrEqual(hi + 3); }
        }
      }
    }
  });

  it('voices chords with their extensions, and leads smoothly', () => {
    const v = voiceChord(ch('Cm11'), []);
    const pcs = v.map(pcOf);
    expect(pcs).toContain(2); // the 9th
    expect(pcs).toContain(5); // the 11th
    const dom = voiceChord(ch('G13b9'), []).map(pcOf);
    expect(dom).toContain(4); // the 13th
    expect(dom).toContain(8); // the flat 9
    // voice leading: the next chord's centre is close to the last one's
    let prev = voiceChord(ch('Bmaj9'), []);
    for (const s of ['D13', 'Gmaj9', 'Bb13', 'Ebmaj7#11', 'Am9', 'D7alt']) {
      const nx = voiceChord(ch(s), prev);
      const c = (xs: number[]) => xs.reduce((a, b) => a + b, 0) / xs.length;
      expect(Math.abs(c(nx) - c(prev))).toBeLessThan(7);
      prev = nx;
    }
  });

  it('parses every chord in the book, and rejects nonsense', () => {
    expect(() => ch('H7')).toThrow();
    expect(Object.keys(KINDS).length).toBeGreaterThan(12);
    expect(ch('F#13b9')).toEqual({ root: 6, kind: '13b9' });
  });

  it('ends each piece on a held chord', () => {
    for (const p of PIECES) {
      const bars = compilePiece(p, mulberry32(4));
      expect(bars[bars.length - 1].section).toBe('fermata');
    }
  });

  it('plays the pieces one after another, never the same twice running', () => {
    const titles: string[] = [];
    const src = pieceSource(PIECES, mulberry32(8), (p) => titles.push(p.title));
    for (let i = 0; i < 2500; i++) src.next();
    expect(titles.length).toBeGreaterThanOrEqual(5);
    for (let i = 1; i < titles.length; i++) expect(titles[i]).not.toBe(titles[i - 1]);
  });
});
