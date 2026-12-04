import { settingsStore } from '@/core/settings';
import { haptic, type HapticName } from './haptics';
import { existingMixer, mixer } from './mixer';

/**
 * Synthesised sound effects (Web Audio, no files): muted wood, paper, baize and brass for a damp
 * Victorian parlour. Silent when the user has turned sound off. Every play varies a little in pitch,
 * timing and loudness so repeats don't sound like a machine. Key effects also trigger a small
 * vibration (see haptics.ts) when Settings > Haptics is on.
 *
 *   import { playSound, sfx } from '@/ui/sound';
 *   playSound('piece-place');     // or sfx.piece('place')
 *   sfx.card('deal');             // deal | flick | shuffle | flip | slide | chip
 *   sfx.dice('roll');             // shake | roll
 *   sfx.piece('chess');           // place | slide | capture | chess | marble | disc | tile
 *   sfx.puzzle('stamp');          // pencil | stamp | error
 *   sfx.ui('fanfare');            // click | toggle | success | fail | fanfare | page
 *
 * The original names still work: click, tap, place, flip, chime, win, oops.
 *
 * Music (the radio) can duck under effects with `onSound((e) => duck(e.level, e.duration))`.
 *
 * Browsers only allow audio after a user gesture; calls before that are ignored quietly.
 */
export type CardSound = 'deal' | 'flick' | 'shuffle' | 'flip' | 'slide' | 'chip';
export type DiceSound = 'shake' | 'roll';
export type PieceSound = 'place' | 'slide' | 'capture' | 'chess' | 'marble' | 'disc' | 'tile';
export type PuzzleSound = 'pencil' | 'stamp' | 'error';
export type UiSound = 'click' | 'toggle' | 'success' | 'fail' | 'fanfare' | 'page';
export type LegacySound = 'click' | 'tap' | 'place' | 'flip' | 'chime' | 'win' | 'oops';
export type SoundName =
  | LegacySound
  | `card-${CardSound}`
  | `dice-${DiceSound}`
  | `piece-${PieceSound}`
  | `puzzle-${PuzzleSound}`
  | `ui-${UiSound}`;

export type SoundCategory = 'card' | 'dice' | 'piece' | 'puzzle' | 'ui';

export interface SoundEvent {
  name: SoundName;
  category: SoundCategory;
  /** roughly how long the effect rings, in seconds */
  duration: number;
  /** 0..1: how much music should dip under it (a click barely, a fanfare a lot) */
  level: number;
}

/* ---------------- recipes ---------------- */

type AC = BaseAudioContext;
interface Voice {
  ac: AC;
  out: AudioNode;
  t: number;
  /** pitch multiplier for this play */
  p: number;
  /** gain multiplier for this play */
  g: number;
  r: () => number;
}

const busses = new WeakMap<AC, { bus: GainNode; noise: AudioBuffer }>();
function busFor(ac: AC) {
  let b = busses.get(ac);
  if (!b) {
    // a gentle limiter so stacked effects never clip, and a soft top end: nothing shrill in this house
    const bus = ac.createGain();
    bus.gain.value = 1.5;
    const tone = ac.createBiquadFilter();
    tone.type = 'lowpass';
    tone.frequency.value = 9000;
    tone.Q.value = 0.5;
    const lim = ac.createDynamicsCompressor();
    lim.threshold.value = -8;
    lim.knee.value = 6;
    lim.ratio.value = 12;
    lim.attack.value = 0.002;
    lim.release.value = 0.12;
    // live: into the shared mixer's effects bus (and its master limiter); offline/tests: straight out
    const live = existingMixer();
    bus.connect(tone).connect(lim).connect(live && live.ac === ac ? live.sfx : ac.destination);
    const len = Math.floor(ac.sampleRate * 1.5);
    const noise = ac.createBuffer(1, len, ac.sampleRate);
    const d = noise.getChannelData(0);
    for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
    b = { bus, noise };
    busses.set(ac, b);
  }
  return b;
}

function env(g: GainNode, t0: number, peak: number, a: number, d: number) {
  g.gain.setValueAtTime(0.0001, t0);
  g.gain.exponentialRampToValueAtTime(Math.max(0.0002, peak), t0 + Math.max(0.001, a));
  g.gain.exponentialRampToValueAtTime(0.0001, t0 + a + d);
}

/** an oscillator note: frequency f (optionally gliding to `to`), attack a, decay d, peak gain g */
function osc(v: Voice, o: { f: number; to?: number; type?: OscillatorType; at?: number; a?: number; d: number; g: number; lp?: number; detune?: number }) {
  const { ac } = v;
  const t0 = v.t + (o.at ?? 0);
  const a = o.a ?? 0.004;
  const n = ac.createOscillator();
  n.type = o.type ?? 'sine';
  n.frequency.setValueAtTime(o.f * v.p, t0);
  if (o.to) n.frequency.exponentialRampToValueAtTime(o.to * v.p, t0 + a + o.d);
  if (o.detune) n.detune.value = o.detune;
  const g = ac.createGain();
  env(g, t0, o.g * v.g, a, o.d);
  let src: AudioNode = n;
  if (o.lp) {
    const f = ac.createBiquadFilter();
    f.type = 'lowpass';
    f.frequency.value = o.lp;
    src.connect(f);
    src = f;
  }
  src.connect(g).connect(v.out);
  n.start(t0);
  n.stop(t0 + a + o.d + 0.03);
}

/** a burst of filtered noise */
function nz(v: Voice, o: { f: number; to?: number; type?: BiquadFilterType; q?: number; at?: number; a?: number; d: number; g: number }) {
  const { ac } = v;
  const t0 = v.t + (o.at ?? 0);
  const a = o.a ?? 0.001;
  const src = ac.createBufferSource();
  src.buffer = busFor(ac).noise;
  src.playbackRate.value = 0.94 + v.r() * 0.12;
  const f = ac.createBiquadFilter();
  f.type = o.type ?? 'bandpass';
  f.frequency.setValueAtTime(o.f * v.p, t0);
  if (o.to) f.frequency.exponentialRampToValueAtTime(o.to * v.p, t0 + a + o.d);
  f.Q.value = o.q ?? 1;
  const g = ac.createGain();
  env(g, t0, o.g * v.g, a, o.d);
  src.connect(f).connect(g).connect(v.out);
  const len = a + o.d + 0.03;
  src.start(t0, v.r() * Math.max(0, 1.45 - len), len);
}

/** shift a voice in time / pitch / gain (for multi-hit effects) */
const at = (v: Voice, dt: number, p = 1, g = 1): Voice => ({ ...v, t: v.t + dt, p: v.p * p, g: v.g * g });

/* wood: a knock with a short hollow body ring */
function woodHit(v: Voice, weight = 1) {
  nz(v, { f: 900, q: 1.4, d: 0.045, g: 0.5 * weight });
  nz(v, { f: 430, q: 9, d: 0.11, g: 0.9 * weight });
  osc(v, { f: 210, to: 150, d: 0.08, g: 0.09 * weight });
}
/* a single crisp card / paper edge */
function paperTick(v: Voice, f = 3000, g = 0.25, d = 0.02) {
  nz(v, { f, q: 1.6, d, g });
}
/* a glassy, slightly inharmonic ping (marbles) */
function glass(v: Voice, f: number, g: number) {
  osc(v, { f, d: 0.16, g: 0.055 * g });
  osc(v, { f: f * 2.32, d: 0.09, g: 0.03 * g });
  osc(v, { f: f * 4.25, d: 0.05, g: 0.016 * g });
  nz(v, { f: 4500, type: 'highpass', d: 0.006, g: 0.12 * g });
}
/* a muted brass note: two detuned saws through a swelling lowpass */
function brass(v: Voice, f: number, atT: number, dur: number, g: number) {
  const { ac } = v;
  const t0 = v.t + atT;
  const fl = ac.createBiquadFilter();
  fl.type = 'lowpass';
  fl.Q.value = 0.9;
  fl.frequency.setValueAtTime(450, t0);
  fl.frequency.linearRampToValueAtTime(1900, t0 + 0.06);
  fl.frequency.exponentialRampToValueAtTime(800, t0 + dur);
  const gn = ac.createGain();
  gn.gain.setValueAtTime(0.0001, t0);
  gn.gain.exponentialRampToValueAtTime(g * v.g, t0 + 0.035);
  gn.gain.setValueAtTime(g * v.g * 0.8, t0 + Math.max(0.05, dur - 0.12));
  gn.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
  fl.connect(gn).connect(v.out);
  for (const det of [-7, 6]) {
    const o = ac.createOscillator();
    o.type = 'sawtooth';
    o.frequency.setValueAtTime(f * v.p, t0);
    o.detune.value = det;
    o.connect(fl);
    o.start(t0);
    o.stop(t0 + dur + 0.03);
  }
}

type Recipe = (v: Voice) => void;
interface Def { play: Recipe; len: number; cat: SoundCategory; level: number; haptic?: HapticName }

const chime: Recipe = (v) => {
  osc(v, { f: 1046.5, d: 0.5, g: 0.07 });
  osc(v, { f: 1568, at: 0.07, d: 0.6, g: 0.045 });
  osc(v, { f: 2093, at: 0.07, d: 0.25, g: 0.012 });
};
const cardFlip: Recipe = (v) => {
  nz(v, { f: 3200, q: 0.9, a: 0.004, d: 0.065, g: 0.3 });
  nz(v, { f: 450, type: 'lowpass', at: 0.05, d: 0.03, g: 0.22 });
};
const woodPlace: Recipe = (v) => woodHit(v);
const uiClick: Recipe = (v) => {
  nz(v, { f: 2400, q: 1.2, d: 0.03, g: 0.33 });
  osc(v, { f: 1800, type: 'triangle', a: 0.002, d: 0.03, g: 0.035 });
};

const DEFS: Record<SoundName, Def> = {
  /* ---- the originals (kept, now with variation) ---- */
  click: { play: uiClick, len: 0.05, cat: 'ui', level: 0.05 },
  tap: { play: (v) => osc(v, { f: 660, type: 'triangle', d: 0.06, g: 0.055 }), len: 0.08, cat: 'ui', level: 0.05 },
  place: { play: woodPlace, len: 0.14, cat: 'piece', level: 0.15, haptic: 'tick' },
  flip: { play: cardFlip, len: 0.1, cat: 'card', level: 0.1 },
  chime: { play: chime, len: 0.7, cat: 'ui', level: 0.35 },
  win: {
    play: (v) => [523.25, 659.25, 783.99, 1046.5].forEach((f, i) => osc(v, { f, type: 'triangle', at: i * 0.11 + v.r() * 0.008, d: 0.55, g: 0.07, lp: 3200 })),
    len: 0.95, cat: 'ui', level: 0.7, haptic: 'win',
  },
  oops: { play: (v) => osc(v, { f: 330, to: 247, d: 0.18, g: 0.08, lp: 1400 }), len: 0.2, cat: 'ui', level: 0.25, haptic: 'double' },

  /* ---- cards ---- */
  'card-deal': {
    play: (v) => {
      nz(v, { f: 2600, to: 1200, q: 0.8, a: 0.015, d: 0.06, g: 0.3 });
      nz(v, { f: 700, type: 'lowpass', at: 0.07, d: 0.035, g: 0.32 });
      paperTick(at(v, 0.07), 5000, 0.08, 0.01);
    },
    len: 0.12, cat: 'card', level: 0.1,
  },
  'card-flick': {
    play: (v) => {
      nz(v, { f: 3800, type: 'highpass', d: 0.022, g: 0.25 });
      nz(v, { f: 1800, q: 3, d: 0.02, g: 0.2 });
    },
    len: 0.04, cat: 'card', level: 0.06,
  },
  'card-shuffle': {
    play: (v) => {
      const n = 20 + Math.floor(v.r() * 6);
      const T = 0.52 + v.r() * 0.08;
      for (let i = 0; i < n; i++) {
        const x = i / n;
        const dt = T * x ** 0.85 + v.r() * 0.006;
        paperTick(at(v, dt), 2500 + v.r() * 1700, 0.16 * Math.sin(Math.PI * (x * 0.9 + 0.05)) ** 0.5, 0.012);
      }
      nz(v, { f: 1800, q: 0.7, a: 0.15, d: 0.42, g: 0.1 });
      nz(at(v, T + 0.05), { f: 900, type: 'lowpass', a: 0.01, d: 0.12, g: 0.22 });
    },
    len: 0.8, cat: 'card', level: 0.3,
  },
  'card-flip': { play: cardFlip, len: 0.1, cat: 'card', level: 0.1 },
  'card-slide': {
    play: (v) => {
      nz(v, { f: 2200, to: 900, type: 'lowpass', q: 0.7, a: 0.05, d: 0.15, g: 0.22 });
      paperTick(at(v, 0.17), 2400, 0.14, 0.02);
    },
    len: 0.22, cat: 'card', level: 0.15,
  },
  'card-chip': {
    play: (v) => {
      const clink = (w: Voice) => {
        osc(w, { f: 3150, a: 0.001, d: 0.05, g: 0.045 });
        osc(w, { f: 4640, a: 0.001, d: 0.035, g: 0.028 });
        osc(w, { f: 6050, a: 0.001, d: 0.022, g: 0.016 });
        nz(w, { f: 5000, q: 4, d: 0.01, g: 0.22 });
      };
      clink(v);
      clink(at(v, 0.042 + v.r() * 0.015, 1.06, 0.65));
    },
    len: 0.14, cat: 'card', level: 0.12, haptic: 'tick',
  },

  /* ---- dice ---- */
  'dice-shake': {
    play: (v) => {
      const n = 14 + Math.floor(v.r() * 7);
      for (let i = 0; i < n; i++) {
        const x = v.r();
        const e = Math.sin(Math.PI * x) ** 0.6;
        nz(at(v, x * 0.44), { f: 1500 + v.r() * 1300, q: 3, d: 0.016, g: 0.26 * e });
      }
      nz(v, { f: 320, type: 'lowpass', a: 0.14, d: 0.3, g: 0.16 });
    },
    len: 0.5, cat: 'dice', level: 0.25,
  },
  'dice-roll': {
    play: (v) => {
      const hits = [0, 0.11, 0.2, 0.27, 0.32, 0.355, 0.38];
      const gains = [1, 0.75, 0.6, 0.45, 0.32, 0.22, 0.15];
      for (const [die, off, pm] of [[0, 0, 1], [1, 0.03 + v.r() * 0.02, 1.15]] as const) {
        hits.forEach((h, i) => {
          if (die && i > 4 && v.r() < 0.5) return;
          const w = at(v, off + h * (0.9 + v.r() * 0.2), pm, gains[i]! * (die ? 0.8 : 1));
          nz(w, { f: 2000, q: 2.5, d: 0.02, g: 0.32 });
          osc(w, { f: 720, a: 0.001, d: 0.03, g: 0.025 });
          nz(w, { f: 260, type: 'lowpass', d: 0.04, g: 0.28 });
        });
      }
    },
    len: 0.5, cat: 'dice', level: 0.25, haptic: 'tick',
  },

  /* ---- pieces ---- */
  'piece-place': { play: woodPlace, len: 0.14, cat: 'piece', level: 0.15, haptic: 'tick' },
  'piece-slide': {
    play: (v) => {
      nz(v, { f: 600, to: 950, q: 1.2, a: 0.06, d: 0.17, g: 0.32 });
      woodHit(at(v, 0.21, 1.05, 0.45));
    },
    len: 0.36, cat: 'piece', level: 0.15, haptic: 'tick',
  },
  'piece-capture': {
    play: (v) => {
      const knock = (w: Voice) => {
        osc(w, { f: 260, to: 170, a: 0.002, d: 0.07, g: 0.12 });
        nz(w, { f: 1200, q: 2, d: 0.03, g: 0.42 });
        nz(w, { f: 480, q: 8, d: 0.08, g: 0.6 });
      };
      knock(v);
      knock(at(v, 0.075 + v.r() * 0.015, 0.9, 0.7));
    },
    len: 0.22, cat: 'piece', level: 0.2, haptic: 'double',
  },
  'piece-chess': {
    play: (v) => {
      osc(v, { f: 150, to: 95, a: 0.003, d: 0.14, g: 0.15 });
      nz(v, { f: 600, type: 'lowpass', d: 0.07, g: 0.45 });
      nz(v, { f: 350, q: 8, d: 0.16, g: 0.75 });
      nz(v, { f: 2000, q: 2, d: 0.012, g: 0.1 });
    },
    len: 0.2, cat: 'piece', level: 0.18, haptic: 'tick',
  },
  'piece-marble': {
    play: (v) => {
      glass(v, 1900, 1);
      glass(at(v, 0.07 + v.r() * 0.02, 1.01), 1900, 0.45);
      nz(at(v, 0.1), { f: 3000, q: 6, a: 0.02, d: 0.12, g: 0.05 });
    },
    len: 0.3, cat: 'piece', level: 0.12, haptic: 'tick',
  },
  'piece-disc': {
    play: (v) => {
      nz(v, { f: 1600, q: 1.5, d: 0.03, g: 0.28 });
      osc(v, { f: 900, type: 'triangle', a: 0.002, d: 0.035, g: 0.035 });
      nz(v, { f: 300, type: 'lowpass', d: 0.03, g: 0.25 });
    },
    len: 0.07, cat: 'piece', level: 0.1, haptic: 'tick',
  },
  'piece-tile': {
    play: (v) => {
      const clack = (w: Voice) => {
        nz(w, { f: 2600, q: 5, d: 0.025, g: 0.6 });
        osc(w, { f: 1250, a: 0.001, d: 0.05, g: 0.045 });
        osc(w, { f: 2050, a: 0.001, d: 0.03, g: 0.025 });
      };
      clack(v);
      clack(at(v, 0.016 + v.r() * 0.01, 1.04, 0.4));
    },
    len: 0.1, cat: 'piece', level: 0.12, haptic: 'tick',
  },

  /* ---- puzzles ---- */
  'puzzle-pencil': {
    play: (v) => {
      nz(v, { f: 4500, type: 'highpass', d: 0.012, g: 0.2 });
      nz(v, { f: 6000, q: 1, a: 0.005, d: 0.035, g: 0.06 });
    },
    len: 0.05, cat: 'puzzle', level: 0.04,
  },
  'puzzle-stamp': {
    play: (v) => {
      osc(v, { f: 120, to: 70, a: 0.002, d: 0.11, g: 0.14 });
      nz(v, { f: 900, type: 'lowpass', d: 0.06, g: 0.42 });
      nz(v, { f: 1800, q: 0.7, at: 0.005, d: 0.04, g: 0.11 });
    },
    len: 0.15, cat: 'puzzle', level: 0.12, haptic: 'tick',
  },
  'puzzle-error': {
    play: (v) => {
      osc(v, { f: 170, to: 115, type: 'triangle', a: 0.004, d: 0.14, g: 0.1, lp: 900 });
      nz(v, { f: 400, type: 'lowpass', d: 0.05, g: 0.24 });
    },
    len: 0.17, cat: 'puzzle', level: 0.15, haptic: 'double',
  },

  /* ---- general ---- */
  'ui-click': { play: uiClick, len: 0.05, cat: 'ui', level: 0.05 },
  'ui-toggle': {
    play: (v) => {
      nz(v, { f: 2800, q: 1.5, d: 0.015, g: 0.24 });
      nz(v, { f: 2000, q: 1.5, at: 0.045, d: 0.02, g: 0.2 });
      osc(v, { f: 1200, type: 'triangle', at: 0.045, a: 0.002, d: 0.03, g: 0.028 });
    },
    len: 0.09, cat: 'ui', level: 0.05,
  },
  'ui-success': { play: chime, len: 0.7, cat: 'ui', level: 0.35 },
  'ui-fail': {
    play: (v) => {
      osc(v, { f: 392, type: 'triangle', a: 0.01, d: 0.18, g: 0.065, lp: 1500 });
      osc(v, { f: 311.1, type: 'triangle', at: 0.15, a: 0.01, d: 0.34, g: 0.065, lp: 1200 });
    },
    len: 0.52, cat: 'ui', level: 0.35, haptic: 'double',
  },
  'ui-fanfare': {
    play: (v) => {
      const notes = [392, 523.25, 659.25, 783.99];
      notes.forEach((f, i) => brass(v, f, i * 0.12 + v.r() * 0.01, i === 3 ? 0.75 : 0.16, 0.05));
      brass(v, 523.25, 0.36, 0.75, 0.03);
    },
    len: 1.15, cat: 'ui', level: 0.8, haptic: 'win',
  },
  'ui-page': {
    play: (v) => {
      nz(v, { f: 700, to: 2800, q: 0.9, a: 0.09, d: 0.12, g: 0.22 });
      nz(at(v, 0.2), { f: 2600, to: 1300, q: 0.9, a: 0.01, d: 0.12, g: 0.16 });
      for (let i = 0; i < 5; i++) paperTick(at(v, 0.05 + v.r() * 0.2), 2400 + v.r() * 1200, 0.07, 0.015);
      nz(at(v, 0.3), { f: 700, type: 'lowpass', d: 0.05, g: 0.2 });
    },
    len: 0.4, cat: 'ui', level: 0.12,
  },
};

export const SOUND_NAMES = Object.keys(DEFS) as SoundName[];

/**
 * Schedule a sound on any audio context (live or OfflineAudioContext, for tests).
 * `rand` drives the per-play variation. Returns roughly how long it rings, in seconds.
 */
export function renderSound(ac: AC, name: SoundName, when = ac.currentTime, rand: () => number = Math.random): number {
  const def = DEFS[name] ?? DEFS.click;
  const v: Voice = {
    ac,
    out: busFor(ac).bus,
    t: when + rand() * 0.004,
    p: 1 + (rand() - 0.5) * 0.07,
    g: 0.85 + rand() * 0.25,
    r: rand,
  };
  def.play(v);
  return def.len;
}

/* ---------------- playing ---------------- */

function audio(): AudioContext | null {
  try {
    const ac = mixer()?.ac ?? null;
    if (ac && ac.state === 'suspended') void ac.resume().catch(() => {});
    return ac;
  } catch {
    return null;
  }
}

/* ---------------- voice cap ---------------- */

/** At most this many effects ringing at once; a flurry (a whole deal, a cascade of captures) beyond it is dropped. */
export const MAX_VOICES = 8;
/** ...and at most this many copies of the same effect. */
export const MAX_SAME = 3;
/** Effects this important (wins, fanfares) always get through. */
export const PRIORITY_LEVEL = 0.3;

export interface Ringing { name: SoundName; end: number }

/**
 * May `name` start at `now`, given what is still ringing? Prunes finished voices from `ringing` in place.
 * Pure apart from that, for tests.
 */
export function voiceAllowed(ringing: Ringing[], name: SoundName, now: number, level: number): boolean {
  for (let i = ringing.length - 1; i >= 0; i--) if (ringing[i].end <= now) ringing.splice(i, 1);
  if (level >= PRIORITY_LEVEL) return true;
  if (ringing.length >= MAX_VOICES) return false;
  let same = 0;
  for (const r of ringing) if (r.name === name) same++;
  return same < MAX_SAME;
}
const ringing: Ringing[] = [];

const listeners = new Set<(e: SoundEvent) => void>();
/**
 * Hear about every effect as it plays (e.g. to duck the radio under it). Returns an unsubscribe function.
 * Only fires for sounds that actually play (sound on, audio available).
 */
export function onSound(fn: (e: SoundEvent) => void): () => void {
  listeners.add(fn);
  return () => listeners.delete(fn);
}

const lastAt = new Map<SoundName, number>();

export function playSound(name: SoundName = 'click'): void {
  const def = DEFS[name] ?? DEFS.click;
  if (def.haptic) haptic(def.haptic);
  if (!settingsStore.get().sound) return;
  const ac = audio();
  if (!ac) return;
  try {
    // the same effect fired twice within a few ms only stacks into a louder, phasier copy
    const now = ac.currentTime;
    if (now - (lastAt.get(name) ?? -1) < 0.018) return;
    if (!voiceAllowed(ringing, name, now, def.level)) return;
    lastAt.set(name, now);
    const duration = renderSound(ac, name, now + 0.002);
    ringing.push({ name, end: now + duration });
    const e: SoundEvent = { name, category: def.cat, duration, level: def.level };
    listeners.forEach((fn) => {
      try { fn(e); } catch { /* a listener's problem is its own */ }
    });
  } catch {
    /* audio is a nicety; never break the game */
  }
}

/** Categorised shortcuts: sfx.card('deal'), sfx.piece('chess'), sfx.ui('fanfare')... */
export const sfx = {
  card: (k: CardSound) => playSound(`card-${k}`),
  dice: (k: DiceSound) => playSound(`dice-${k}`),
  piece: (k: PieceSound) => playSound(`piece-${k}`),
  puzzle: (k: PuzzleSound) => playSound(`puzzle-${k}`),
  ui: (k: UiSound) => playSound(`ui-${k}`),
};

/** For tests and the radio: what a sound would report to onSound listeners. */
export function soundInfo(name: SoundName): Omit<SoundEvent, 'name'> & { haptic?: HapticName } {
  const d = DEFS[name];
  return { category: d.cat, duration: d.len, level: d.level, haptic: d.haptic };
}
