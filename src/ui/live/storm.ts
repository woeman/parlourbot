/**
 * The weather over the crooked mansion: one storm for the whole app, so every picture of the house (and the
 * parlour window) shares the same gusts and the same lightning. Pure and seeded; the clock is passed in.
 *
 *   intensity  how hard it is raining, 0.55 to 1.2. Never stops: it is always raining at that house.
 *   angle      lean of the rain from vertical in radians (falls down and to the left). Gusts push it over.
 *   speed      fall-speed multiplier, up in gusts.
 *   storm      0..1, a squall that builds every few minutes: heavier rain, more lightning.
 *   flash      0..1, how lit the sky is right now (0 almost always).
 *
 * Photosensitivity: every strike is at most two soft pulses (a 60 ms rise and a slower fall) inside half a
 * second, and strikes are at least 6 s apart, so nothing ever flashes more than twice in any second
 * (WCAG 2.3.1 allows three). The renderers cap how bright a flash gets. Reduced motion: renderers draw no flashes.
 */

export interface Pulse { at: number; peak: number }
export interface Strike {
  /** seconds on the storm clock */
  at: number;
  pulses: Pulse[];
  /** draw a visible fork (otherwise it is sheet lightning behind the clouds) */
  bolt: boolean;
  /** 0..1, where in the sky it lands, and a seed for the fork's shape */
  x: number;
  seed: number;
  /** 0..1: 1 is close (bright, quick thunder), 0 is far off */
  near: number;
}
export interface WeatherSample { intensity: number; angle: number; speed: number; storm: number; flash: number; strike: Strike | null; age: number }
interface Gust { at: number; dur: number; power: number }
interface Squall { at: number; dur: number }

export const MIN_STRIKE_GAP = 6;
const RISE = 0.06;
const FALL = 0.32;
const BASE_ANGLE = (14 * Math.PI) / 180; // the painted streaks' lean
const DEG = Math.PI / 180;

export function rng(seed: number) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** One pulse: quick rise, softer fall. */
export function pulseAt(dt: number): number {
  if (dt < 0) return 0;
  if (dt < RISE) return dt / RISE;
  const f = (dt - RISE) / FALL;
  return f >= 1 ? 0 : (1 - f) * (1 - f);
}

/** A smooth hump 0 -> 1 -> 0 over [0, 1]. */
const hump = (u: number) => (u <= 0 || u >= 1 ? 0 : Math.sin(Math.PI * u) ** 2);

export function createStorm(seed: number, opts: { firstStrike?: number } = {}) {
  const r = rng(seed);
  const ph = [r(), r(), r(), r(), r()].map((p) => p * Math.PI * 2);
  const gusts: Gust[] = [];
  const squalls: Squall[] = [];
  const strikes: Strike[] = [];
  let gustT = 2 + r() * 4;
  let squallT = 70 + r() * 60;
  let strikeT = opts.firstStrike ?? 1.6 + r() * 0.8;

  function stormAt(t: number): number {
    while (squallT < t + 120) { const dur = 45 + r() * 35; squalls.push({ at: squallT, dur }); squallT += dur + 90 + r() * 120; }
    let s = 0;
    for (const q of squalls) if (t >= q.at && t <= q.at + q.dur) s = Math.max(s, hump((t - q.at) / q.dur));
    return s;
  }
  function gustAt(t: number): number {
    while (gustT < t + 20) {
      const dur = 2 + r() * 3;
      gusts.push({ at: gustT, dur, power: 0.35 + r() * 0.65 });
      gustT += dur + 4 + r() * 10 * (1 - 0.5 * stormAt(gustT));
    }
    let g = 0;
    for (const q of gusts) if (t >= q.at && t <= q.at + q.dur) g = Math.max(g, q.power * hump((t - q.at) / q.dur));
    return g;
  }
  function fill(t: number) {
    while (strikeT < t + 60) {
      const near = r();
      const pulses: Pulse[] = [{ at: 0, peak: 0.75 + 0.25 * near }];
      if (r() < 0.6) pulses.push({ at: 0.18 + r() * 0.14, peak: pulses[0].peak * (0.5 + r() * 0.35) });
      strikes.push({ at: strikeT, pulses, bolt: r() < 0.55, x: r(), seed: (r() * 1e9) | 0, near });
      const s = stormAt(strikeT);
      strikeT += Math.max(MIN_STRIKE_GAP, 22 + r() * 26 - s * (15 + r() * 14));
    }
  }

  /** The strikes that begin in (a, b]: for thunder, so each one is heard once. */
  function strikesBetween(a: number, b: number): Strike[] {
    fill(b);
    return strikes.filter((s) => s.at > a && s.at <= b);
  }

  function sample(t: number): WeatherSample {
    fill(t);
    const storm = stormAt(t);
    const gust = gustAt(t);
    const n1 = Math.sin(t / 37 * 2 * Math.PI + ph[0]) * 0.6 + Math.sin(t / 13 * 2 * Math.PI + ph[1]) * 0.4;
    const n2 = Math.sin(t / 9 * 2 * Math.PI + ph[2]) * 0.6 + Math.sin(t / 3.7 * 2 * Math.PI + ph[3]) * 0.4;
    const intensity = Math.max(0.55, Math.min(1.2, 0.72 + 0.12 * n1 + 0.32 * storm + 0.12 * gust));
    const angle = BASE_ANGLE + 2.5 * DEG * n2 + (9 + 4 * storm) * DEG * gust;
    const speed = 1 + 0.3 * gust + 0.12 * storm;
    let flash = 0, strike: Strike | null = null, age = 0;
    for (let i = strikes.length - 1; i >= 0; i--) {
      const s = strikes[i];
      if (s.at > t) continue;
      if (t - s.at > 1.2) break;
      strike = s; age = t - s.at;
      for (const p of s.pulses) flash = Math.max(flash, p.peak * pulseAt(age - p.at));
      break;
    }
    // forget the far past so a long session does not grow these lists
    if (gusts.length > 64) gusts.splice(0, gusts.length - 32);
    if (strikes.length > 64) strikes.splice(0, strikes.length - 32);
    if (squalls.length > 16) squalls.splice(0, squalls.length - 8);
    return { intensity, angle, speed, storm, flash, strike, age };
  }

  return { sample, strikesBetween };
}

// ---------- the one storm the whole app shares ----------
let shared: { storm: ReturnType<typeof createStorm>; t0: number; heard: number } | null = null;
const clock = () => (typeof performance !== 'undefined' ? performance.now() : Date.now()) / 1000;

/** Sample the shared storm now. Also announces new strikes once (window event 'pb:lightning') for the thunder. */
export function weatherNow(): WeatherSample {
  if (!shared) shared = { storm: createStorm((Math.random() * 2 ** 31) | 0), t0: clock(), heard: 0 };
  const t = clock() - shared.t0;
  if (t > shared.heard) {
    for (const s of shared.storm.strikesBetween(shared.heard, t)) {
      if (t - s.at < 0.5 && typeof window !== 'undefined') {
        window.dispatchEvent(new CustomEvent('pb:lightning', { detail: { near: s.near } }));
      }
    }
    shared.heard = t;
  }
  return shared.storm.sample(t);
}
