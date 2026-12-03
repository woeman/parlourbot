/**
 * The house band's book: four composed pieces for The Odd Hours, in odd meters, with extended harmony (9ths, 11ths,
 * 13ths, altered dominants, tritone subs, a major-thirds cycle), heads that repeat, and improvised solos that get
 * steadily less polite. Pure (no DOM, no Web Audio): `compilePiece` turns a piece into bars of NoteEvents, which
 * src/ui/radio/synth.ts plays. The heads are fixed (seeded by the piece), and the solos are new every time.
 *
 *   Quintuple Indignity                5/4, cool jazz: alto, piano trio, a drum solo over the vamp
 *   Thirteen Ways to Annoy a Pigeon    7/4 + 6/4 (13 beats), major-thirds post-bop: tenor, piano, trading twos
 *   Eleven Eighths of Insolence        11/8 (3+3+3+2), Balkan hard bop: trumpet and alto, shout chorus, drums
 *   Mopsley Falls Down the Stairs      7/8 + 9/8, a chromatic piano trio with a descending-stairs cadence
 *
 * All four are original. Times are in pulses from the start of the bar (a crotchet in x/4, a quaver in x/8).
 */
import { hashString, mulberry32, type Rng } from '@/core/rng';
import type { NoteEvent, Voice } from './score';

// ---------- meters (any grouping; a bar carries its own) ----------

export interface BarMeter {
  label: string;
  pulses: number;
  unit: 4 | 8;
  groups: number[];
  swing: boolean;
}
const meter = (label: string, unit: 4 | 8, groups: number[], swing = unit === 4): BarMeter =>
  ({ label, unit, groups, pulses: groups.reduce((a, b) => a + b, 0), swing });

export const M = {
  five: meter('5/4', 4, [3, 2]),
  seven: meter('7/4', 4, [4, 3]),
  six: meter('6/4', 4, [3, 3]),
  sevenEight: meter('7/8', 8, [2, 2, 3]),
  nineEight: meter('9/8', 8, [2, 2, 2, 3]),
  eleven: meter('11/8', 8, [3, 3, 3, 2]),
} as const;

export function starts(m: BarMeter): number[] {
  const out: number[] = [];
  let at = 0;
  for (const g of m.groups) { out.push(at); at += g; }
  return out;
}

// ---------- harmony ----------

export type JKind =
  | 'm9' | 'm11' | 'm69' | 'mMaj9' | 'm9b5' | 'dom9' | 'dom13' | '13#11' | '13b9' | '7#9' | '7alt' | '7sus13'
  | 'maj9' | 'maj7#11' | 'maj7#5';

const DOR = [0, 2, 3, 5, 7, 9, 10];
const MEL = [0, 2, 3, 5, 7, 9, 11];
const LOC2 = [0, 2, 3, 5, 6, 8, 10];
const MIX = [0, 2, 4, 5, 7, 9, 10];
const LYD_DOM = [0, 2, 4, 6, 7, 9, 10];
const HW = [0, 1, 3, 4, 6, 7, 9, 10];
const ALT = [0, 1, 3, 4, 6, 8, 10];
const ION = [0, 2, 4, 5, 7, 9, 11];
const LYD = [0, 2, 4, 6, 7, 9, 11];
const LYD_AUG = [0, 2, 4, 6, 8, 9, 11];

interface KindInfo {
  /** chord tones the bass and the soloist land on (intervals) */
  tones: number[];
  /** colour tones the soloist may land on too: the 9ths, 11ths and 13ths */
  colour: number[];
  scale: number[];
  /** rootless piano voicings, intervals above the root, low to high */
  voicings: number[][];
}

export const KINDS: Record<JKind, KindInfo> = {
  m9: { tones: [0, 3, 7, 10], colour: [14], scale: DOR, voicings: [[3, 7, 10, 14], [10, 14, 15, 19]] },
  m11: { tones: [0, 3, 7, 10], colour: [14, 17], scale: DOR, voicings: [[3, 10, 14, 17], [5, 10, 14, 19], [10, 14, 17, 22]] },
  m69: { tones: [0, 3, 7, 9], colour: [14], scale: DOR, voicings: [[3, 9, 14, 19], [9, 14, 15, 19]] },
  mMaj9: { tones: [0, 3, 7, 11], colour: [14], scale: MEL, voicings: [[3, 7, 11, 14], [11, 14, 15, 19]] },
  m9b5: { tones: [0, 3, 6, 10], colour: [14], scale: LOC2, voicings: [[3, 6, 10, 14], [10, 14, 15, 18]] },
  dom9: { tones: [0, 4, 7, 10], colour: [14], scale: MIX, voicings: [[4, 10, 14, 19], [10, 14, 16, 19]] },
  dom13: { tones: [0, 4, 7, 10], colour: [14, 21], scale: MIX, voicings: [[4, 9, 10, 14], [10, 14, 16, 21]] },
  '13#11': { tones: [0, 4, 7, 10], colour: [14, 18, 21], scale: LYD_DOM, voicings: [[4, 10, 14, 18], [10, 16, 18, 21]] },
  '13b9': { tones: [0, 4, 7, 10], colour: [13, 21], scale: HW, voicings: [[4, 9, 10, 13], [10, 13, 16, 21]] },
  '7#9': { tones: [0, 4, 7, 10], colour: [15], scale: ALT, voicings: [[4, 10, 15, 19], [10, 15, 16, 22]] },
  // with an upper-structure triad on the flat sixth: 3 and 7 below, b13-root-#9 above
  '7alt': { tones: [0, 4, 8, 10], colour: [13, 15, 18], scale: ALT, voicings: [[4, 10, 15, 20], [10, 16, 20, 24, 27], [4, 10, 13, 18]] },
  '7sus13': { tones: [0, 5, 7, 10], colour: [14, 21], scale: MIX, voicings: [[5, 10, 14, 21], [10, 14, 17, 21]] },
  maj9: { tones: [0, 4, 7, 11], colour: [14], scale: ION, voicings: [[4, 7, 11, 14], [11, 14, 16, 19]] },
  'maj7#11': { tones: [0, 4, 7, 11], colour: [14, 18], scale: LYD, voicings: [[4, 11, 14, 18], [7, 11, 14, 18], [11, 16, 18, 21]] },
  'maj7#5': { tones: [0, 4, 8, 11], colour: [14, 18], scale: LYD_AUG, voicings: [[4, 8, 11, 14], [11, 14, 16, 20]] },
};

export interface JChord { root: number; kind: JKind }
/** A bar: its meter and one or two chords (the second from pulse `at`). */
export interface BarPlan { meter: BarMeter; chords: { at: number; chord: JChord }[] }

const NOTE: Record<string, number> = {
  C: 0, 'C#': 1, Db: 1, D: 2, 'D#': 3, Eb: 3, E: 4, F: 5, 'F#': 6, Gb: 6, G: 7, 'G#': 8, Ab: 8, A: 9, 'A#': 10, Bb: 10, B: 11,
};
/** the usual shorthand: a bare 9 or 13 is a dominant */
const ALIAS: Record<string, JKind> = { '9': 'dom9', '13': 'dom13' };
/** "Cm11" -> { root 0, kind m11 } */
export function ch(sym: string): JChord {
  const m = /^([A-G][b#]?)(.*)$/.exec(sym);
  const kind = m ? (ALIAS[m[2]] ?? m[2]) : '';
  if (!m || !(m[1] in NOTE) || !(kind in KINDS)) throw new Error(`bad chord ${sym}`);
  return { root: NOTE[m[1]], kind: kind as JKind };
}

/** "Cm11 | Fm9 Bb13 | ..." with a meter: one chord per bar, or two (the second at the bar's last group). */
export function changes(text: string, meters: BarMeter | BarMeter[]): BarPlan[] {
  const bars = text.split('|').map((s) => s.trim()).filter(Boolean);
  return bars.map((b, i) => {
    const mt = Array.isArray(meters) ? meters[i % meters.length] : meters;
    const syms = b.split(/\s+/);
    const st = starts(mt);
    const second = st[st.length - 1];
    return { meter: mt, chords: syms.map((s, k) => ({ at: k === 0 ? 0 : second, chord: ch(s) })) };
  });
}

export const pcOf = (n: number) => ((n % 12) + 12) % 12;
function nearestPc(target: number, pcs: number[], lo: number, hi: number): number {
  let best = Math.max(lo, Math.min(hi, target)), bestD = Infinity;
  for (let n = lo; n <= hi; n++) {
    if (!pcs.includes(pcOf(n))) continue;
    const d = Math.abs(n - target);
    if (d < bestD) { best = n; bestD = d; }
  }
  return best;
}
const chordAt = (bar: BarPlan, at: number): JChord => {
  let c = bar.chords[0].chord;
  for (const x of bar.chords) if (x.at <= at + 1e-9) c = x.chord;
  return c;
};

// ---------- the pieces ----------

export type Soloist = 'alto' | 'tenor' | 'trumpet' | 'piano';
export type SectionKind = 'intro' | 'head' | 'solo' | 'trade' | 'drums' | 'shout' | 'tag' | 'fermata';
export interface Section {
  kind: SectionKind;
  /** 'A', 'B'...: sections with the same letter play the same head melody */
  letter?: string;
  plan: BarPlan[];
  soloist?: Soloist;
  /** the soloist's heat at the start and end of the section, 0 (cool) to 1 (unhinged) */
  heat?: [number, number];
  /** trade: soloist bars then drum bars, repeating */
  tradeBars?: number;
  /** who plays the head (unison if more than one) */
  front?: Soloist[];
  /** the band drops out under a drum solo, or keeps the vamp going */
  vampUnderDrums?: boolean;
  /** fermata: how many pulses to hold */
  hold?: number;
}
export interface Piece {
  id: string;
  title: string;
  /** the meters, for the panel ("5/4", "7/4 + 6/4") */
  meterLabel: string;
  /** pulses per minute */
  bpm: number;
  /** bass ostinato instead of a walking line: [pulse, interval from the root, length in pulses] */
  riff?: [number, number, number][];
  feel: 'swing' | 'straight';
  sections: Section[];
}

const rep = <T,>(xs: T[], n: number): T[] => Array.from({ length: n }, () => xs).flat();

// 1. Quintuple Indignity: a vamp in five, split 3+2 between Cm11 and Abmaj7#11; the bridge falls through tritone subs
const QI_A = changes('Cm11 Abmaj7#11 | Cm11 Abmaj7#11 | Cm11 Abmaj7#11 | Cm11 Abmaj7#11 | Fm9 Bb13 | Ebmaj9 Abmaj7#11 | Dm9b5 G7alt | Cm11 Db13#11', M.five);
const QI_B = changes('Gbmaj7#11 | Fm9 | E13#11 | Ebmaj9 | Dm9b5 | Db13#11 | Cm69 Ab13#11 | G7alt', M.five);
const QI_VAMP = changes('Cm11 Abmaj7#11', M.five);
const quintuple: Piece = {
  id: 'quintuple-indignity', title: 'Quintuple Indignity', meterLabel: '5/4', bpm: 172, feel: 'swing',
  riff: [[0, 0, 1.5], [1.5, 7, 0.5], [2, 10, 1], [3, -4, 1], [4, 3, 1]],
  sections: [
    { kind: 'intro', plan: rep(QI_VAMP, 4) },
    { kind: 'head', letter: 'A', plan: QI_A, front: ['alto'] },
    { kind: 'head', letter: 'A', plan: QI_A, front: ['alto'] },
    { kind: 'head', letter: 'B', plan: QI_B, front: ['alto'] },
    { kind: 'head', letter: 'A', plan: QI_A, front: ['alto'] },
    { kind: 'solo', soloist: 'alto', plan: [...QI_A, ...QI_A, ...QI_B, ...QI_A], heat: [0.3, 0.8] },
    { kind: 'solo', soloist: 'piano', plan: [...QI_A, ...QI_B], heat: [0.35, 0.75] },
    { kind: 'drums', plan: rep(QI_VAMP, 12), heat: [0.4, 1], vampUnderDrums: true },
    { kind: 'head', letter: 'A', plan: QI_A, front: ['alto'] },
    { kind: 'tag', plan: rep(changes('Dm9b5 G7alt | Cm11 Db13#11', M.five), 3), soloist: 'alto', heat: [0.6, 0.9] },
    { kind: 'fermata', plan: changes('Dbmaj7#11', M.five), hold: 5 },
    { kind: 'fermata', plan: changes('CmMaj9', M.five), hold: 8 },
  ],
};

// 2. Thirteen Ways to Annoy a Pigeon: 7/4 then 6/4 (thirteen beats a pair); major-thirds cycles in 13ths
const TW = [M.seven, M.six];
const TW_A = changes('Bmaj9 D13 | Gmaj9 Bb13 | Ebmaj7#11 | Am9 D7alt | Gmaj9 Bb13 | Ebmaj9 F#13b9 | Bmaj7#11 | Fm9 Bb7alt', TW);
const TW_B = changes('Ebmaj7#5 | Am9 D13#11 | Gmaj7#11 | C#m9b5 F#7alt | Bmaj9 | Fm9 Bb13b9 | Ebmaj7#11 | Am9 D7alt', TW);
const thirteen: Piece = {
  id: 'thirteen-ways', title: 'Thirteen Ways to Annoy a Pigeon', meterLabel: '7/4 + 6/4', bpm: 208, feel: 'swing',
  sections: [
    { kind: 'intro', plan: changes('E7sus13 | E7sus13 | E7sus13 | E7alt', TW) },
    { kind: 'head', letter: 'A', plan: TW_A, front: ['tenor'] },
    { kind: 'head', letter: 'B', plan: TW_B, front: ['tenor'] },
    { kind: 'solo', soloist: 'tenor', plan: [...TW_A, ...TW_B, ...TW_A, ...TW_B, ...TW_A, ...TW_B], heat: [0.35, 1] },
    { kind: 'solo', soloist: 'piano', plan: [...TW_A, ...TW_B], heat: [0.4, 0.9] },
    { kind: 'trade', soloist: 'tenor', plan: [...TW_A, ...TW_B], tradeBars: 2, heat: [0.8, 1] },
    { kind: 'head', letter: 'A', plan: TW_A, front: ['tenor'] },
    { kind: 'head', letter: 'B', plan: TW_B, front: ['tenor'] },
    { kind: 'fermata', plan: changes('E7#9', M.seven), hold: 6 },
    { kind: 'fermata', plan: changes('Bbmaj7#11', M.seven), hold: 10 },
  ],
};

// 3. Eleven Eighths of Insolence: 3+3+3+2, a phrygian-dominant riff, unison horns, a shout chorus, a deflated ending
const EL = M.eleven;
const EL_A = changes('D7sus13 | D7sus13 | Eb13#11 | D7alt | Gm11 | Gm11 | Ebmaj7#11 A7alt | D7sus13', EL);
const EL_B = changes('Bbmaj9 | Ab13#11 | Gm11 | Gb13#11 | Fmaj7#5 | E7alt | Eb13#11 | D7alt', EL);
const eleven: Piece = {
  id: 'eleven-eighths', title: 'Eleven Eighths of Insolence', meterLabel: '11/8', bpm: 330, feel: 'straight',
  riff: [[0, 0, 2], [3, 1, 2], [6, 0, 1], [7, 7, 1], [8, 10, 1], [9, 1, 1], [10, 0, 1]],
  sections: [
    { kind: 'intro', plan: rep(changes('D7sus13', EL), 4) },
    { kind: 'head', letter: 'A', plan: EL_A, front: ['trumpet', 'alto'] },
    { kind: 'head', letter: 'A', plan: EL_A, front: ['trumpet', 'alto'] },
    { kind: 'head', letter: 'B', plan: EL_B, front: ['trumpet', 'alto'] },
    { kind: 'solo', soloist: 'trumpet', plan: [...EL_A, ...EL_B, ...EL_A, ...EL_B], heat: [0.4, 1] },
    { kind: 'solo', soloist: 'alto', plan: [...EL_A, ...EL_B], heat: [0.5, 1] },
    { kind: 'shout', letter: 'S', plan: EL_B, front: ['trumpet', 'alto'] },
    { kind: 'drums', plan: rep(changes('D7sus13', EL), 8), heat: [0.5, 1], vampUnderDrums: false },
    { kind: 'head', letter: 'A', plan: EL_A, front: ['trumpet', 'alto'] },
    { kind: 'fermata', plan: changes('Eb13b9', EL), hold: 4 },
    { kind: 'fermata', plan: changes('DmMaj9', EL), hold: 12 },
  ],
};

// 4. Mopsley Falls Down the Stairs: 7/8 then 9/8; every cadence falls a semitone at a time
const ST = [M.sevenEight, M.nineEight];
const ST_A = changes('Fm11 | Fm11 | Em11 | Ebm11 | Dm9b5 | Db13#11 | Cm69 | G7alt', ST);
const ST_B = changes('Abmaj7#11 | G13b9 | Gbmaj7#11 | F13#11 | Emaj7#5 | Eb13 | Dm9b5 Db13#11 | C7alt', ST);
const stairs: Piece = {
  id: 'mopsley-stairs', title: 'Mopsley Falls Down the Stairs', meterLabel: '7/8 + 9/8', bpm: 300, feel: 'straight',
  riff: [[0, 0, 1], [2, 7, 1], [4, 12, 1], [5, 11, 1], [6, 10, 1]],
  sections: [
    { kind: 'intro', plan: rep(changes('Fm11', ST), 4) },
    { kind: 'head', letter: 'A', plan: ST_A, front: ['piano'] },
    { kind: 'head', letter: 'B', plan: ST_B, front: ['piano', 'alto'] },
    { kind: 'head', letter: 'A', plan: ST_A, front: ['piano'] },
    { kind: 'solo', soloist: 'piano', plan: [...ST_A, ...ST_B, ...ST_A, ...ST_B], heat: [0.3, 1] },
    { kind: 'solo', soloist: 'alto', plan: [...ST_A, ...ST_B], heat: [0.5, 0.95] },
    { kind: 'trade', soloist: 'piano', plan: [...ST_A, ...ST_A], tradeBars: 2, heat: [0.8, 1] },
    { kind: 'head', letter: 'A', plan: ST_A, front: ['piano'] },
    { kind: 'fermata', plan: changes('Gbmaj7#11', M.nineEight), hold: 6 },
    { kind: 'fermata', plan: changes('Fm69', M.nineEight), hold: 12 },
  ],
};

export const PIECES: Piece[] = [quintuple, thirteen, eleven, stairs];

// ---------- the soloist ----------

export const RANGE: Record<Soloist, [number, number]> = { alto: [56, 89], tenor: [46, 82], trumpet: [55, 87], piano: [57, 96] };
const VOICE_OF: Record<Soloist, Voice> = { alto: 'alto', tenor: 'tenor', trumpet: 'trumpet', piano: 'pianoLead' };

interface LineState { cur: number; dir: 1 | -1; breath: number; phrase: number }

/**
 * One bar of improvised line. Heat (0..1) drives everything: note density (swung quavers, then triplets, then
 * semiquavers and sextuplet runs), register, leaps, side-slipping a semitone outside the changes, enclosures into
 * the next chord, and the occasional long scream with a scoop.
 */
export function soloBar(bar: BarPlan, next: BarPlan, who: Soloist, heat: number, st: LineState, rng: Rng): NoteEvent[] {
  const ev: NoteEvent[] = [];
  const m = bar.meter;
  const [lo0, hi0] = RANGE[who];
  // hotter solos climb: the top of the range opens up
  const lo = lo0, hi = Math.round(hi0 - (1 - heat) * 7);
  const gs = starts(m);
  const swing = m.swing ? 2 / 3 : 0.5;
  const voice = VOICE_OF[who];

  // the subdivision for each group
  const divs = m.groups.map(() => {
    const r = rng();
    if (m.unit === 4) {
      if (heat < 0.35) return r < 0.7 ? 2 : r < 0.9 ? 1 : 3;
      if (heat < 0.7) return r < 0.5 ? 2 : r < 0.85 ? 3 : 4;
      return r < 0.25 ? 3 : r < 0.75 ? 4 : 6;
    }
    if (heat < 0.4) return r < 0.75 ? 1 : 2;
    if (heat < 0.75) return r < 0.5 ? 1 : r < 0.9 ? 2 : 3;
    return r < 0.2 ? 1 : r < 0.75 ? 2 : 3;
  });

  // onsets in pulses
  const onsets: { at: number; strong: boolean }[] = [];
  m.groups.forEach((len, gi) => {
    const d = divs[gi];
    for (let p = 0; p < len; p++) {
      for (let k = 0; k < d; k++) {
        let at = gs[gi] + p + k / d;
        if (d === 2 && m.swing) at = gs[gi] + p + (k ? swing : 0);
        onsets.push({ at, strong: p === 0 && k === 0 });
      }
    }
  });

  const outside = heat > 0.7 && rng() < (heat - 0.6) * 0.8 ? Math.floor(rng() * m.groups.length) : -1;
  const nextChord = next.chords[0].chord;
  const target = nearestPc(st.cur, KINDS[nextChord.kind].tones.map((t) => pcOf(nextChord.root + t)), lo, hi);
  let cell: number[] = [];

  for (let i = 0; i < onsets.length; i++) {
    const { at, strong } = onsets[i];
    const end = onsets[i + 1]?.at ?? m.pulses;
    // breathing: phrases of a few bars, then a rest (shorter rests when hot)
    if (st.breath > 0) { st.breath -= end - at; continue; }
    st.phrase -= end - at;
    if (st.phrase <= 0) {
      st.breath = (heat > 0.85 ? 0.5 : 1 + rng() * 2.5) * (m.unit === 8 ? 2 : 1);
      st.phrase = (2 + rng() * (3 + heat * 6)) * (m.unit === 8 ? 2 : 1) * m.groups.length;
      // end a phrase on something long, sometimes with a fall
      continue;
    }
    if (rng() < 0.08 * (1 - heat)) continue; // a little air inside the line

    const chord = chordAt(bar, at);
    const k = KINDS[chord.kind];
    const scalePcs = k.scale.map((s) => pcOf(chord.root + s));
    const landPcs = [...k.tones, ...k.colour].map((t) => pcOf(chord.root + t));
    const remaining = onsets.length - i;
    let n: number;
    if (remaining <= 3 && remaining >= 1 && rng() < 0.75) {
      // enclosure into the next bar's chord tone: above (scale), below (chromatic), then a step off it
      n = remaining === 3 ? nearestPc(target + 2, scalePcs, target + 1, target + 3) : remaining === 2 ? target - 1 : target + (rng() < 0.5 ? 2 : -2);
      if (remaining === 1) n = nearestPc(target + 2, scalePcs, target + 1, target + 3);
    } else if (cell.length) {
      n = cell.shift()!;
    } else if (heat > 0.45 && rng() < 0.18 + heat * 0.2) {
      // a digital pattern from a chord tone: 1-2-3-5 or 5-3-2-1, sequenced
      const base = nearestPc(st.cur, landPcs, lo, hi - 7);
      const up = st.dir === 1;
      const steps = up ? [0, 2, 4, 7] : [7, 4, 2, 0];
      cell = steps.map((s) => nearestPc(base + s, scalePcs, lo, hi));
      n = cell.shift()!;
    } else {
      // a walk with momentum: mostly steps, more leaps when hot; turn round at the edges
      if (st.cur >= hi - 2) st.dir = -1;
      else if (st.cur <= lo + 2) st.dir = 1;
      else if (rng() < 0.18) st.dir = st.dir === 1 ? -1 : 1;
      const leap = rng() < 0.1 + heat * 0.25 ? 3 + Math.floor(rng() * (3 + heat * 5)) : 1 + Math.floor(rng() * 2);
      const want = st.cur + st.dir * leap;
      n = strong ? nearestPc(want, landPcs, lo, hi) : nearestPc(want, scalePcs, lo, hi);
      if (rng() < 0.12) n += st.dir === 1 ? -1 : 1; // a chromatic passing note
    }
    // side-slip: a whole group a semitone up, then back in
    const gi = gs.findIndex((s, j) => at >= s && at < (gs[j + 1] ?? m.pulses));
    if (gi === outside) n += 1;
    n = Math.max(lo, Math.min(hi + 3, n));
    st.cur = n;

    const dur = Math.max(0.12, (end - at) * (rng() < 0.2 ? 0.55 : 0.95));
    const accent = strong ? 0.85 : at % 1 === 0 ? 0.65 : 0.5;
    const e: NoteEvent = { voice, at, dur, vel: Math.min(1, accent * (0.75 + 0.35 * heat) + (rng() - 0.5) * 0.15), notes: [n] };
    if (who !== 'piano' && strong && rng() < 0.25) e.bend = -(1 + Math.floor(rng() * 2)); // scoop up into it
    ev.push(e);
  }

  // the scream: one long high note across the bar, now and then, when the solo is boiling
  if (who !== 'piano' && heat > 0.8 && rng() < (heat - 0.75) * 0.9) {
    const chord = bar.chords[0].chord;
    const top = nearestPc(hi + 1, [...KINDS[chord.kind].colour, ...KINDS[chord.kind].tones].map((t) => pcOf(chord.root + t)), hi - 4, hi + 3);
    return [{ voice, at: 0, dur: m.pulses * 0.95, vel: 1, notes: [top], bend: -2, vibrato: true }];
  }
  // piano solos get left-hand stabs underneath
  if (who === 'piano') {
    for (const s of gs) if (rng() < 0.7) {
      const c = chordAt(bar, s);
      ev.push({ voice: 'keys', at: s + (rng() < 0.3 && s > 0 ? -0.33 : 0), dur: 0.6, vel: 0.5, notes: KINDS[c.kind].voicings[0].slice(0, 3).map((t) => nearestPc(48 + t, [pcOf(c.root + t)], 45, 62)) });
    }
  }
  return ev;
}

// ---------- the head ----------

/**
 * A head melody for one lettered section, fixed for the piece. A motif (a rhythm and a contour) is written once and
 * bent to fit each bar's chords, so the A sections sound like the same tune every time round.
 */
export function headSection(piece: Piece, sec: Section): NoteEvent[][] {
  const rng = mulberry32(hashString(`${piece.id}:${sec.letter}`));
  const who = sec.front?.[0] ?? 'alto';
  const [lo, hi] = RANGE[who];
  const mid = Math.round((lo + hi) / 2) + (sec.kind === 'shout' ? 5 : 0);
  // a motif per group length: onsets within the group and contour steps in scale degrees
  const motifs = new Map<number, { at: number; step: number; dur: number }[]>();
  const motifFor = (len: number, unit: 4 | 8) => {
    if (motifs.has(len)) return motifs.get(len)!;
    const out: { at: number; step: number; dur: number }[] = [];
    const grid = unit === 4 ? [0, 2 / 3, 1, 1 + 2 / 3, 2, 2 + 2 / 3, 3, 3 + 2 / 3] : [0, 0.5, 1, 1.5, 2, 2.5];
    const cands = grid.filter((g) => g < len);
    for (const g of cands) if (g === 0 || rng() < (sec.kind === 'shout' ? 0.75 : 0.5)) out.push({ at: g, step: Math.floor(rng() * 5) - 2, dur: 0 });
    out.forEach((o, i) => { o.dur = ((out[i + 1]?.at ?? len) - o.at) * 0.9; });
    motifs.set(len, out);
    return out;
  };
  let cur = mid;
  return sec.plan.map((bar, bi) => {
    const ev: NoteEvent[] = [];
    const gs = starts(bar.meter);
    // the last bar of each 4 breathes: one long note
    const cadence = bi % 4 === 3;
    bar.meter.groups.forEach((len, gi) => {
      if (cadence && gi > 0) return;
      const mot = motifFor(len, bar.meter.unit);
      for (const o of (cadence ? [{ at: 0, step: 0, dur: bar.meter.pulses * 0.9 }] : mot)) {
        const at = gs[gi] + o.at;
        const c = chordAt(bar, at);
        const k = KINDS[c.kind];
        const pcs = (o.at === 0 ? [...k.tones.slice(1), ...k.colour] : k.scale).map((t) => pcOf(c.root + t));
        // drift back towards the middle so it doesn't wander off
        const want = cur + o.step * 2 + (cur > mid + 5 ? -2 : cur < mid - 5 ? 2 : 0);
        cur = nearestPc(want, pcs, lo + 3, hi - 2);
        for (const f of sec.front ?? ['alto']) {
          // unison: everyone on the same pitch (an octave down for the tenor)
          const n = f === 'tenor' && who !== 'tenor' ? cur - 12 : cur;
          ev.push({ voice: VOICE_OF[f], at, dur: o.dur, vel: (o.at === 0 ? 0.8 : 0.62) + (sec.kind === 'shout' ? 0.15 : 0), notes: [n] });
        }
      }
    });
    return ev;
  });
}

// ---------- the rhythm section ----------

interface Rhythm { prevVoicing: number[]; prevBass: number }

/** Rootless voicing nearest the last one (smooth voice leading), kept between C3 and G5. */
export function voiceChord(c: JChord, prev: number[]): number[] {
  const opts: number[][] = [];
  for (const v of KINDS[c.kind].voicings) {
    for (const oct of [36, 48, 60]) {
      const notes = v.map((t) => oct + pcOf(c.root) + t);
      if (notes[0] >= 47 && notes[notes.length - 1] <= 79) opts.push(notes);
    }
  }
  const centre = (xs: number[]) => xs.reduce((a, b) => a + b, 0) / xs.length;
  const pc = prev.length ? centre(prev) : 60;
  opts.sort((a, b) => Math.abs(centre(a) - pc) - Math.abs(centre(b) - pc));
  return opts[0] ?? KINDS[c.kind].voicings[0].map((t) => 48 + pcOf(c.root) + t);
}

function compBar(bar: BarPlan, heat: number, r: Rhythm, rng: Rng, sparse: boolean): NoteEvent[] {
  const ev: NoteEvent[] = [];
  const m = bar.meter;
  const swing = m.swing ? 2 / 3 : 0.5;
  starts(m).forEach((s, gi) => {
    const c = chordAt(bar, s);
    const changed = bar.chords.some((x) => x.at === s);
    if (!changed && rng() < (sparse ? 0.6 : 0.3)) return;
    const v = voiceChord(c, r.prevVoicing);
    r.prevVoicing = v;
    // anticipate by a (swung) quaver now and then; dig in harder when the soloist does
    const push = gi > 0 && rng() < 0.25 + heat * 0.25 ? -(1 - swing) : 0;
    ev.push({ voice: 'keys', at: Math.max(0, s + push), dur: m.groups[gi] * (rng() < 0.4 ? 0.35 : 0.85), vel: 0.45 + 0.3 * heat + (s === 0 ? 0.1 : 0), notes: v });
    if (!sparse && heat > 0.5 && rng() < heat * 0.4) {
      ev.push({ voice: 'keys', at: s + 1 + (m.swing ? swing : 0.5), dur: 0.3, vel: 0.4 + 0.3 * heat, notes: v });
    }
  });
  return ev.filter((e) => e.at < m.pulses);
}

function bassBar(piece: Piece, bar: BarPlan, next: BarPlan, r: Rhythm, rng: Rng): NoteEvent[] {
  const ev: NoteEvent[] = [];
  const m = bar.meter;
  const LO = 31, HI = 52;
  if (piece.riff && (m.unit === 8 || piece.id === 'quintuple-indignity')) {
    // the ostinato, cut or stretched to this bar's length, on whichever chord is sounding
    for (const [at, iv, dur] of piece.riff) {
      if (at >= m.pulses) continue;
      const c = chordAt(bar, at);
      const n = nearestPc(r.prevBass + (iv > 6 ? 3 : 0), [pcOf(c.root + iv)], LO, HI);
      ev.push({ voice: 'bass', at, dur: Math.min(dur, m.pulses - at) * 0.9, vel: at === 0 ? 0.9 : 0.7, notes: [n] });
    }
    // a 9/8 bar is the 7/8 riff plus a tail
    if (m.pulses > Math.max(...piece.riff.map(([a, , d]) => a + d))) {
      const c = chordAt(bar, m.pulses - 2);
      ev.push({ voice: 'bass', at: m.pulses - 2, dur: 1.8, vel: 0.7, notes: [nearestPc(r.prevBass, [pcOf(c.root + 7)], LO, HI)] });
    }
    r.prevBass = ev[0]?.notes?.[0] ?? r.prevBass;
    return ev;
  }
  // walking: chord tones, approach notes into the next root
  let last = r.prevBass;
  for (let at = 0; at < m.pulses; at++) {
    const c = chordAt(bar, at);
    const pcs = KINDS[c.kind].tones.map((t) => pcOf(c.root + t));
    let n: number;
    const isChange = bar.chords.some((x) => x.at === at);
    const nextIsChange = at === m.pulses - 1 || bar.chords.some((x) => x.at === at + 1);
    const nextRoot = at === m.pulses - 1 ? next.chords[0].chord.root : chordAt(bar, at + 1).root;
    if (isChange) n = nearestPc(last, [pcOf(c.root)], LO, HI);
    else if (nextIsChange) n = nearestPc(last, [pcOf(nextRoot)], LO + 1, HI - 1) + (rng() < 0.5 ? 1 : -1);
    else n = nearestPc(last + (rng() < 0.5 ? 3 : -3), pcs.filter((p) => p !== pcOf(last)), LO, HI);
    ev.push({ voice: 'bass', at, dur: 0.92, vel: 0.62 + (at === 0 ? 0.25 : 0), notes: [n] });
    // a skip note (a triplet ghost) now and then
    if (rng() < 0.08) ev.push({ voice: 'bass', at: at + 2 / 3, dur: 0.3, vel: 0.4, notes: [n] });
    last = n;
  }
  r.prevBass = last;
  return ev;
}

/** Time: ride and hi-hat in swing, or a groove in the odd eighths; a fill at the end of each four bars. */
function drumBar(piece: Piece, m: BarMeter, heat: number, fill: boolean, crash: boolean, rng: Rng): NoteEvent[] {
  const ev: NoteEvent[] = [];
  const gs = starts(m);
  const swing = m.swing ? 2 / 3 : 0.5;
  if (crash) ev.push({ voice: 'crash', at: 0, dur: 2, vel: 0.8 });
  if (piece.feel === 'swing') {
    for (let i = 0; i < m.pulses; i++) {
      const gStart = gs.includes(i);
      ev.push({ voice: 'ride', at: i, dur: 1, vel: 0.35 + (gStart ? 0.35 : 0.1) });
      if (rng() < 0.5 + heat * 0.3) ev.push({ voice: 'ride', at: i + swing, dur: 0.4, vel: 0.28 });
    }
    gs.forEach((s, gi) => {
      if (m.groups[gi] >= 2) ev.push({ voice: 'chick', at: s + 1, dur: 1, vel: 0.5 });
      if (gi === 0) ev.push({ voice: 'kick', at: 0, dur: 1, vel: 0.45 + 0.3 * heat });
      else ev.push({ voice: 'rim', at: s, dur: 1, vel: 0.35 });
    });
    // comping on the snare: ghosts and "bombs", busier when the soloist is
    for (let i = 0; i < m.pulses; i++) {
      if (rng() < heat * 0.35) ev.push({ voice: 'snare', at: i + swing, dur: 0.3, vel: 0.25 + heat * 0.4 * rng() });
      if (heat > 0.6 && rng() < (heat - 0.5) * 0.25) ev.push({ voice: 'kick', at: i + (rng() < 0.5 ? swing : 0), dur: 0.3, vel: 0.6 });
    }
  } else {
    // straight eighths in groups: kick on the bar, snare on the last group, hat on every pulse, rim on group starts
    for (let i = 0; i < m.pulses; i++) ev.push({ voice: 'chick', at: i, dur: 0.5, vel: gs.includes(i) ? 0.55 : 0.3 });
    gs.forEach((s, gi) => {
      if (gi === 0) ev.push({ voice: 'kick', at: s, dur: 1, vel: 0.85 });
      else if (gi === gs.length - 1) ev.push({ voice: 'snare', at: s, dur: 1, vel: 0.75 });
      else ev.push({ voice: gi % 2 ? 'rim' : 'kick', at: s, dur: 1, vel: 0.6 });
    });
    for (let i = 0; i < m.pulses; i++) if (rng() < 0.15 + heat * 0.3) ev.push({ voice: 'snare', at: i + 0.5, dur: 0.25, vel: 0.2 + 0.3 * rng() });
    if (heat > 0.5) for (let i = 0; i < m.pulses; i += 2) ev.push({ voice: 'ride', at: i, dur: 1, vel: 0.35 + 0.2 * heat });
  }
  if (fill) {
    const from = gs[gs.length - 1];
    const sub = m.unit === 4 ? (heat > 0.6 ? 4 : 3) : 2;
    for (let t = from; t < m.pulses - 1e-9; t += 1 / sub) {
      if (rng() < 0.15) continue;
      const voice: Voice = rng() < 0.5 ? 'snare' : 'tom';
      ev.push({ voice, at: t, dur: 0.25, vel: 0.45 + 0.5 * ((t - from) / (m.pulses - from)), notes: voice === 'tom' ? [Math.floor(rng() * 3)] : undefined });
    }
  }
  return ev.filter((e) => e.at < m.pulses);
}

/**
 * A drum solo bar: phrases built on the meter's groups (a tom run, a snare roll into an accent, a kick-snare
 * conversation, a cymbal choke, a gap), with the hi-hat foot always marking the groups so you never lose the bar.
 */
function drumSoloBar(m: BarMeter, heat: number, rng: Rng): NoteEvent[] {
  const ev: NoteEvent[] = [];
  const gs = starts(m);
  gs.forEach((s, gi) => {
    ev.push({ voice: 'chick', at: s, dur: 0.5, vel: 0.5 });
    const len = m.groups[gi];
    const sub = m.unit === 4 ? (heat > 0.75 ? 6 : heat > 0.45 ? 4 : 3) : heat > 0.6 ? 3 : 2;
    const fig = rng();
    if (fig < 0.12 * (1 - heat)) return; // a gap
    if (fig < 0.4) {
      // a tom run down the kit
      const steps = len * sub;
      for (let k = 0; k < steps; k++) ev.push({ voice: 'tom', at: s + k / sub, dur: 0.2, vel: 0.5 + 0.4 * (k / steps), notes: [Math.min(2, Math.floor((k / steps) * 3))] });
    } else if (fig < 0.65) {
      // a snare roll swelling into an accent with a crash
      for (let k = 0; k < len * sub - 1; k++) ev.push({ voice: 'snare', at: s + k / sub, dur: 0.15, vel: 0.2 + 0.6 * (k / (len * sub)) });
      ev.push({ voice: 'crash', at: s + len - 1 / sub, dur: 1, vel: 0.85 });
      ev.push({ voice: 'kick', at: s + len - 1 / sub, dur: 0.5, vel: 0.9 });
    } else if (fig < 0.88) {
      // kick and snare arguing
      for (let k = 0; k < len * 2; k++) ev.push({ voice: k % 2 ? 'snare' : 'kick', at: s + k / 2, dur: 0.3, vel: 0.55 + 0.3 * rng() });
    } else {
      ev.push({ voice: 'crash', at: s, dur: len, vel: 0.9 });
      ev.push({ voice: 'kick', at: s, dur: 0.5, vel: 1 });
    }
  });
  return ev.filter((e) => e.at < m.pulses);
}

// ---------- the whole piece ----------

export interface Bar {
  meter: BarMeter;
  bpm: number;
  events: NoteEvent[];
  /** for the panel and tests */
  section: SectionKind;
  soloist?: Soloist;
}

/** Every bar of the piece, ready to play. The heads are the same every time; the solos are new for each `rng`. */
export function compilePiece(piece: Piece, rng: Rng): Bar[] {
  const out: Bar[] = [];
  const r: Rhythm = { prevVoicing: [], prevBass: 40 };
  const flat = piece.sections.flatMap((s) => s.plan);
  let gi = 0;
  const heads = new Map<string, NoteEvent[][]>();
  for (const sec of piece.sections) {
    const solo: LineState | null = sec.soloist ? { cur: Math.round((RANGE[sec.soloist][0] + RANGE[sec.soloist][1]) / 2) - 4, dir: 1, breath: 0, phrase: 8 } : null;
    let head: NoteEvent[][] | undefined;
    if ((sec.kind === 'head' || sec.kind === 'shout') && sec.letter) {
      if (!heads.has(sec.letter)) heads.set(sec.letter, headSection(piece, sec));
      head = heads.get(sec.letter);
    }
    sec.plan.forEach((bar, bi) => {
      const next = flat[gi + 1] ?? bar;
      const t = sec.plan.length > 1 ? bi / (sec.plan.length - 1) : 0;
      const heat = sec.heat ? sec.heat[0] + (sec.heat[1] - sec.heat[0]) * t : sec.kind === 'shout' ? 0.85 : 0.35;
      const firstOfSection = bi === 0;
      const fill = bi % 4 === 3 || bi === sec.plan.length - 1;
      const ev: NoteEvent[] = [];
      const m = bar.meter;

      if (sec.kind === 'fermata') {
        const c = bar.chords[0].chord;
        const v = voiceChord(c, r.prevVoicing);
        const hold = sec.hold ?? m.pulses;
        ev.push({ voice: 'keys', at: 0, dur: hold, vel: 0.7, notes: v });
        ev.push({ voice: 'bass', at: 0, dur: hold, vel: 0.85, notes: [nearestPc(r.prevBass, [pcOf(c.root)], 31, 45)] });
        ev.push({ voice: 'crash', at: 0, dur: hold, vel: 0.7 });
        for (let k = 0; k < hold * 4 - 4; k++) ev.push({ voice: 'snare', at: k / 4, dur: 0.2, vel: 0.12 + 0.25 * (1 - k / (hold * 4)) });
        const tops = [...KINDS[c.kind].colour, ...KINDS[c.kind].tones].map((x) => pcOf(c.root + x));
        for (const f of piece.sections.find((s) => s.front)?.front ?? ['alto']) {
          if (f === 'piano') continue;
          const [lo, hi] = RANGE[f];
          ev.push({ voice: VOICE_OF[f], at: 0.05, dur: hold * 0.95, vel: 0.75, notes: [nearestPc(hi - 6, tops, lo + 6, hi - 2)], vibrato: true });
        }
        out.push({ meter: { ...m, pulses: hold, groups: [hold] }, bpm: piece.bpm, events: ev, section: 'fermata' });
        r.prevVoicing = v;
        gi++;
        return;
      }

      const drumsOnly = sec.kind === 'drums' || (sec.kind === 'trade' && Math.floor(bi / (sec.tradeBars ?? 2)) % 2 === 1);
      if (drumsOnly) {
        ev.push(...drumSoloBar(m, heat, rng));
        if (sec.kind === 'drums' && sec.vampUnderDrums) {
          ev.push(...compBar(bar, 0.2, r, rng, true));
          ev.push(...bassBar(piece, bar, next, r, rng));
        } else if (firstOfSection || bi % (sec.tradeBars ?? 4) === 0) {
          // the band stabs the downbeat as the drummer takes off
          ev.push({ voice: 'keys', at: 0, dur: 0.4, vel: 0.8, notes: voiceChord(bar.chords[0].chord, r.prevVoicing) });
          ev.push({ voice: 'bass', at: 0, dur: 0.4, vel: 0.9, notes: [nearestPc(r.prevBass, [pcOf(bar.chords[0].chord.root)], 31, 50)] });
        }
      } else {
        ev.push(...bassBar(piece, bar, next, r, rng));
        ev.push(...drumBar(piece, m, heat, fill, firstOfSection && sec.kind !== 'intro', rng));
        const pianoSolo = sec.soloist === 'piano' && (sec.kind === 'solo' || sec.kind === 'trade');
        if (!pianoSolo) ev.push(...compBar(bar, heat, r, rng, sec.kind === 'head' || sec.kind === 'intro'));
        if (head) ev.push(...head[bi]);
        if (sec.soloist && solo && (sec.kind === 'solo' || sec.kind === 'trade' || sec.kind === 'tag')) {
          ev.push(...soloBar(bar, next, sec.soloist, heat, solo, rng));
        }
        if (sec.kind === 'shout') {
          // shout chorus: the whole band hits the group starts with the horns
          for (const s of starts(m)) ev.push({ voice: 'keys', at: s, dur: 0.4, vel: 0.85, notes: voiceChord(chordAt(bar, s), r.prevVoicing) });
        }
      }
      out.push({ meter: m, bpm: piece.bpm, events: ev.sort((a, b) => a.at - b.at), section: sec.kind, soloist: sec.soloist });
      gi++;
    });
  }
  return out;
}

export function pieceSeconds(bars: Bar[]): number {
  return bars.reduce((s, b) => s + (b.meter.pulses * 60) / b.bpm, 0);
}
