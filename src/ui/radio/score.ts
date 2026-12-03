/**
 * The placeholder band's sheet music. Pure (no DOM, no Web Audio): meters, accent patterns, chord changes and
 * one bar of notes at a time, which src/ui/radio/synth.ts then plays. Tested in score.test.ts.
 *
 * Times are in pulses from the start of the bar (a pulse is a crotchet in x/4, a quaver in 11/8).
 */
import type { Rng } from '@/core/rng';

export type MeterId = '3/4' | '4/4' | '5/4' | '7/4' | '7/8' | '11/8';

export interface Meter {
  id: MeterId;
  /** pulses in a bar */
  pulses: number;
  unit: 4 | 8;
  /** how the bar is counted: 5/4 is 3+2, 7/4 is 4+3, 7/8 is 2+2+3, 11/8 is 3+3+3+2 */
  groups: number[];
  /** swung quavers (x/4 jazz); 11/8 is straight */
  swing: boolean;
}

export const METERS: Record<MeterId, Meter> = {
  '3/4': { id: '3/4', pulses: 3, unit: 4, groups: [3], swing: false },
  '4/4': { id: '4/4', pulses: 4, unit: 4, groups: [2, 2], swing: true },
  '5/4': { id: '5/4', pulses: 5, unit: 4, groups: [3, 2], swing: true },
  '7/4': { id: '7/4', pulses: 7, unit: 4, groups: [4, 3], swing: true },
  '7/8': { id: '7/8', pulses: 7, unit: 8, groups: [2, 2, 3], swing: false },
  '11/8': { id: '11/8', pulses: 11, unit: 8, groups: [3, 3, 3, 2], swing: false },
};

/** Pulse indices where each group begins, e.g. 5/4 gives [0, 3]. */
export function groupStarts(m: Meter): number[] {
  const out: number[] = [];
  let at = 0;
  for (const g of m.groups) { out.push(at); at += g; }
  return out;
}

export const ACCENT = { bar: 1, group: 0.7, weak: 0.35 } as const;

/** Loudness of each pulse: the downbeat strongest, then each group's first pulse, then the rest. */
export function accentPattern(m: Meter): number[] {
  const starts = new Set(groupStarts(m));
  return Array.from({ length: m.pulses }, (_, i) => (i === 0 ? ACCENT.bar : starts.has(i) ? ACCENT.group : ACCENT.weak));
}

// ---------- harmony ----------

export type ChordKind = 'm7' | 'm9' | 'm11' | 'm7b5' | 'dom9' | '7b9' | '7alt' | 'maj7' | 'maj7#11' | 'maj' | 'min' | 'dim';
/** chord tones for the bass (intervals from the root) and an upper voicing for the keys or strings */
const KINDS: Record<ChordKind, { tones: number[]; voicing: number[] }> = {
  m7: { tones: [0, 3, 7, 10], voicing: [3, 7, 10, 14] },
  m9: { tones: [0, 3, 7, 10], voicing: [3, 10, 14, 19] },
  m11: { tones: [0, 3, 7, 10], voicing: [3, 10, 14, 17] },
  m7b5: { tones: [0, 3, 6, 10], voicing: [3, 6, 10, 12] },
  dom9: { tones: [0, 4, 7, 10], voicing: [4, 10, 14, 21] },
  '7b9': { tones: [0, 4, 7, 10], voicing: [4, 10, 13, 19] },
  '7alt': { tones: [0, 4, 8, 10], voicing: [4, 10, 15, 20] },
  maj7: { tones: [0, 4, 7, 11], voicing: [4, 7, 11, 14] },
  'maj7#11': { tones: [0, 4, 7, 11], voicing: [4, 11, 14, 18] },
  maj: { tones: [0, 4, 7], voicing: [0, 4, 7, 12] },
  min: { tones: [0, 3, 7], voicing: [0, 3, 7, 12] },
  dim: { tones: [0, 3, 6], voicing: [0, 3, 6, 12] },
};

export interface Chord { root: number; kind: ChordKind }
const c = (root: number, kind: ChordKind): Chord => ({ root, kind });

export interface ScoreSpec {
  meter: MeterId;
  /** pulses per minute */
  bpm: number;
  style: 'jazz' | 'baroque';
  /** one chord per bar, looping */
  changes: Chord[];
}

/** The placeholder band's tune for each meter. */
export const SCORES: Record<MeterId, ScoreSpec> = {
  // Gloomy Jazz: a minor ii-V-i, then round through the relative major
  '4/4': { meter: '4/4', bpm: 72, style: 'jazz', changes: [c(2, 'm7b5'), c(7, '7b9'), c(0, 'm9'), c(0, 'm9'), c(5, 'm9'), c(10, 'dom9'), c(3, 'maj7'), c(7, '7alt')] },
  // The Odd Hours, in turn: a brooding vamp in five, a hall clock in seven, a Balkan footman in 7/8, eleven to finish
  '5/4': { meter: '5/4', bpm: 138, style: 'jazz', changes: [c(3, 'm9'), c(10, 'm7'), c(3, 'm9'), c(10, 'm7'), c(11, 'maj7'), c(10, 'm7'), c(8, 'm9'), c(10, '7alt')] },
  '7/4': { meter: '7/4', bpm: 126, style: 'jazz', changes: [c(9, 'm9'), c(2, 'dom9'), c(5, 'maj7#11'), c(4, '7b9')] },
  '7/8': { meter: '7/8', bpm: 276, style: 'jazz', changes: [c(2, 'min'), c(2, 'min'), c(7, 'min'), c(9, '7b9'), c(2, 'min'), c(10, 'maj'), c(4, 'm7b5'), c(9, '7b9')] },
  '11/8': { meter: '11/8', bpm: 264, style: 'jazz', changes: [c(7, 'm11'), c(8, 'maj7#11'), c(7, 'm11'), c(2, '7alt')] },
  // Regal Strings: D minor, stately: i V VI III iv i ii° V
  '3/4': { meter: '3/4', bpm: 76, style: 'baroque', changes: [c(2, 'min'), c(9, 'maj'), c(10, 'maj'), c(5, 'maj'), c(7, 'min'), c(2, 'min'), c(4, 'dim'), c(9, 'maj')] },
};

/** How many bars the band plays in one meter before moving to the next (stations with several meters). */
export const BARS_PER_PIECE = 16;

// ---------- one bar of notes ----------

export type Voice =
  | 'bass' | 'keys' | 'lead' | 'ride' | 'chick' | 'kick' | 'rim' | 'brush' | 'pad' | 'harpsi'
  // the house band (jazzbook.ts): horns, a piano that solos, and the rest of the kit
  | 'alto' | 'tenor' | 'trumpet' | 'pianoLead' | 'snare' | 'tom' | 'crash';
export interface NoteEvent {
  voice: Voice;
  /** pulses from the start of the bar */
  at: number;
  /** pulses */
  dur: number;
  /** 0..1 */
  vel: number;
  /** MIDI note numbers (drums have none; a tom's is 0 high, 1 mid, 2 floor) */
  notes?: number[];
  /** horns: scoop up into the note from this many semitones below */
  bend?: number;
  /** horns: a wide vibrato on a long note */
  vibrato?: boolean;
}

/** Put a pitch class into a register: the lowest note >= lo with that pitch class. */
export function inRange(pc: number, lo: number): number {
  return lo + ((((pc - lo) % 12) + 12) % 12);
}

function nearest(target: number, pcs: number[], lo: number, hi: number): number {
  let best = lo, bestD = Infinity;
  for (let n = lo; n <= hi; n++) {
    if (!pcs.includes(((n % 12) + 12) % 12)) continue;
    const d = Math.abs(n - target);
    if (d < bestD) { best = n; bestD = d; }
  }
  return best;
}

const BASS_LO = 33, BASS_HI = 52;

/**
 * A bar of the quartet: walking bass, ride and brushes, a Rhodes comping on each group, now and then a vibraphone
 * note. Drums mark the meter: a soft kick on the downbeat, a rim click on every later group, the hi-hat on each
 * group's second pulse, and the ride louder at group starts.
 */
export function jazzBar(m: Meter, chord: Chord, next: Chord, rng: Rng, prevBass = 43): NoteEvent[] {
  const ev: NoteEvent[] = [];
  const acc = accentPattern(m);
  const starts = groupStarts(m);
  const k = KINDS[chord.kind];
  const pcs = k.tones.map((t) => (chord.root + t) % 12);
  const swing = m.swing ? 2 / 3 : 0.5;

  // bass: every pulse in x/4, every group start in 11/8 (a dotted-crotchet lope)
  const bassAt = m.unit === 4 ? Array.from({ length: m.pulses }, (_, i) => i) : starts;
  let last = prevBass;
  bassAt.forEach((at, j) => {
    let n: number;
    const isLast = j === bassAt.length - 1;
    if (j === 0) n = nearest(last, [chord.root % 12], BASS_LO, BASS_HI);
    else if (isLast && bassAt.length > 1) {
      const target = nearest(last, [next.root % 12], BASS_LO + 1, BASS_HI - 1);
      n = target + (rng() < 0.5 ? 1 : -1); // chromatic approach to the next root
    } else {
      const choices = pcs.filter((p) => p !== ((last % 12) + 12) % 12);
      const pc = choices[Math.floor(rng() * choices.length)];
      n = nearest(last + (rng() < 0.5 ? 3 : -3), [pc], BASS_LO, BASS_HI);
    }
    const dur = (bassAt[j + 1] ?? m.pulses) - at;
    ev.push({ voice: 'bass', at, dur: dur * 0.92, vel: 0.55 + 0.35 * acc[at], notes: [n] });
    last = n;
  });

  // drums
  for (let i = 0; i < m.pulses; i++) {
    ev.push({ voice: 'ride', at: i, dur: 1, vel: 0.25 + 0.55 * acc[i] });
    ev.push({ voice: 'brush', at: i, dur: 1, vel: 0.3 + 0.4 * acc[i] });
  }
  starts.forEach((s, gi) => {
    const len = m.groups[gi];
    if (gi === 0) ev.push({ voice: 'kick', at: 0, dur: 1, vel: 0.7 });
    else ev.push({ voice: 'rim', at: s, dur: 1, vel: 0.6 });
    if (len >= 2) ev.push({ voice: 'chick', at: s + 1, dur: 1, vel: 0.45 });
    // the ride's skip note ("ding, ding-a") on the swung quaver after the group's second pulse
    if (m.unit === 4 && len >= 2) ev.push({ voice: 'ride', at: s + 1 + swing, dur: 0.5, vel: 0.3 });
  });

  // keys: one chord per group, sometimes anticipated by a quaver, sometimes left out for air
  const voicing = k.voicing.map((t) => inRange(chord.root, 48) + t).map((n) => (n > 74 ? n - 12 : n));
  starts.forEach((s, gi) => {
    if (gi > 0 && rng() < 0.15) return;
    const push = gi > 0 && m.unit === 4 && rng() < 0.25 ? -(1 - swing) : 0;
    ev.push({ voice: 'keys', at: Math.max(0, s + push), dur: m.groups[gi] * 0.85, vel: 0.45 + 0.4 * acc[s], notes: voicing });
  });

  // a few vibraphone notes over the top
  if (rng() < 0.4) {
    const top = k.voicing.map((t) => inRange(chord.root, 67) + t);
    const count = 1 + Math.floor(rng() * 3);
    for (let i = 0; i < count; i++) {
      const at = Math.floor(rng() * m.pulses) + (m.unit === 4 && rng() < 0.4 ? swing : 0);
      if (at >= m.pulses) continue;
      ev.push({ voice: 'lead', at, dur: 1.5, vel: 0.35 + 0.3 * rng(), notes: [top[Math.floor(rng() * top.length)]] });
    }
  }
  return ev.sort((a, b) => a.at - b.at);
}

/** A bar of the chamber group: a sustained string chord and bass, and a harpsichord arpeggio in quavers. */
export function baroqueBar(m: Meter, chord: Chord, _next: Chord, rng: Rng): NoteEvent[] {
  const ev: NoteEvent[] = [];
  const acc = accentPattern(m);
  const k = KINDS[chord.kind];
  const triad = k.tones.slice(0, 3).map((t) => inRange(chord.root, 53) + t);
  ev.push({ voice: 'pad', at: 0, dur: m.pulses, vel: 0.6, notes: triad });
  ev.push({ voice: 'bass', at: 0, dur: m.pulses, vel: 0.55, notes: [inRange(chord.root, 38)] });
  // broken chord up and back, two quavers a pulse; the shape changes a little from bar to bar
  const arp = [...k.tones.slice(0, 3), 12, 12 + k.tones[1], 12 + k.tones[2]].map((t) => inRange(chord.root, 62) + t);
  const shape = rng() < 0.5 ? [0, 1, 2, 3, 2, 1] : [0, 2, 1, 3, 4, 3];
  for (let i = 0; i < m.pulses * 2; i++) {
    const pulse = Math.floor(i / 2);
    ev.push({ voice: 'harpsi', at: i / 2, dur: 0.5, vel: (i % 2 ? 0.35 : 0.3 + 0.5 * acc[pulse]), notes: [arp[shape[i % shape.length]]] });
  }
  return ev;
}

export function barFor(spec: ScoreSpec, barIndex: number, rng: Rng, prevBass?: number): NoteEvent[] {
  const m = METERS[spec.meter];
  const chord = spec.changes[barIndex % spec.changes.length];
  const next = spec.changes[(barIndex + 1) % spec.changes.length];
  return spec.style === 'jazz' ? jazzBar(m, chord, next, rng, prevBass) : baroqueBar(m, chord, next, rng);
}

export const midiToHz = (n: number) => 440 * 2 ** ((n - 69) / 12);
export const pulseSeconds = (spec: ScoreSpec) => 60 / spec.bpm;
