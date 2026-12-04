import { updateSettings, settingsStore, type Settings } from '@/core/settings';
import { startRadio, syncRadio } from './radio/engine';

/**
 * Rain at the window and a crackling fire, synthesised with Web Audio (no files):
 *   rain at the window: a soft hiss with gusts, a low rumble and scattered droplets on the glass, and thunder
 *                       after each lightning strike on the house pictures (the 'pb:lightning' event, storm.ts)
 *   a crackling fire:   a low roar that breathes, with crackles and the odd pop
 * These are now part of the Parlour wireless (src/ui/radio/): the "Rain and Fire" station plays them alone, and
 * settings.ambience ('off' | 'rain' | 'fire' | 'both') with settings.ambienceVolume lays them quietly under any music.
 * The radio owns the AudioContext; this file only builds the layers.
 */
export type Layer = { stop(): void };

function noiseBuffer(a: AudioContext, seconds: number, colour: 'white' | 'pink' | 'brown'): AudioBuffer {
  const len = Math.floor(a.sampleRate * seconds);
  const buf = a.createBuffer(1, len, a.sampleRate);
  const d = buf.getChannelData(0);
  let b0 = 0, b1 = 0, b2 = 0, last = 0;
  for (let i = 0; i < len; i++) {
    const w = Math.random() * 2 - 1;
    if (colour === 'white') d[i] = w;
    else if (colour === 'pink') {
      b0 = 0.997 * b0 + w * 0.029591; b1 = 0.985 * b1 + w * 0.032534; b2 = 0.95 * b2 + w * 0.048056;
      d[i] = (b0 + b1 + b2 + w * 0.05) * 2.2;
    } else {
      last = (last + 0.02 * w) / 1.02;
      d[i] = last * 3.5;
    }
  }
  // soften the loop seam
  const fade = Math.min(2000, len / 4);
  for (let i = 0; i < fade; i++) { const k = i / fade; d[i] *= k; d[len - 1 - i] *= k; }
  return buf;
}

function loop(a: AudioContext, buf: AudioBuffer, out: AudioNode): AudioBufferSourceNode {
  const s = a.createBufferSource();
  s.buffer = buf;
  s.loop = true;
  s.connect(out);
  s.start();
  return s;
}

/** slow random wobble on a gain param */
function wobble(a: AudioContext, param: AudioParam, base: number, depth: number, every: number): () => void {
  const t = setInterval(() => {
    param.setTargetAtTime(base * (1 - depth + Math.random() * depth * 2), a.currentTime, every / 2000);
  }, every);
  return () => clearInterval(t);
}

function burst(a: AudioContext, out: AudioNode, at: number, buf: AudioBuffer, freq: number, q: number, gain: number, type: BiquadFilterType = 'bandpass') {
  const s = a.createBufferSource();
  s.buffer = buf;
  const f = a.createBiquadFilter();
  f.type = type;
  f.frequency.value = freq;
  f.Q.value = q;
  const g = a.createGain();
  g.gain.value = gain;
  s.connect(f).connect(g).connect(out);
  s.start(at);
}

function decayBuffer(a: AudioContext, ms: number, power = 3): AudioBuffer {
  const len = Math.max(8, Math.floor((a.sampleRate * ms) / 1000));
  const buf = a.createBuffer(1, len, a.sampleRate);
  const d = buf.getChannelData(0);
  for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / len) ** power;
  return buf;
}

/** One roll of thunder: a crack (close strikes only), then a long low grumble that wanders and dies away. */
function thunder(a: AudioContext, out: AudioNode, buf: AudioBuffer, at: number, near: number) {
  const src = a.createBufferSource();
  src.buffer = buf;
  src.loop = true;
  const f = a.createBiquadFilter();
  f.type = 'lowpass';
  f.frequency.setValueAtTime(260 + near * 500, at);
  f.frequency.exponentialRampToValueAtTime(90, at + 4.5);
  const g = a.createGain();
  const peak = 0.35 + near * 0.35, len = 4 + (1 - near) * 2.5;
  g.gain.setValueAtTime(0.0001, at);
  g.gain.exponentialRampToValueAtTime(peak, at + 0.08 + (1 - near) * 0.5);
  g.gain.setTargetAtTime(peak * 0.55, at + 0.6, 0.4);
  g.gain.setTargetAtTime(peak * 0.8, at + 1.4, 0.3);
  g.gain.setTargetAtTime(0.0001, at + 2, len / 4);
  src.connect(f).connect(g).connect(out);
  src.start(at, Math.random() * 2);
  src.stop(at + len + 1);
  if (near > 0.6) burst(a, out, at, decayBuffer(a, 260, 3), 900, 0.7, 0.25 * near, 'lowpass');
}

function rain(a: AudioContext, out: AudioNode): Layer {
  const bus = a.createGain();
  bus.gain.value = 0.9;
  bus.connect(out);
  // steady hiss on the glass
  const hiss = a.createBiquadFilter();
  hiss.type = 'bandpass'; hiss.frequency.value = 2400; hiss.Q.value = 0.5;
  const hissG = a.createGain(); hissG.gain.value = 0.22;
  hiss.connect(hissG).connect(bus);
  const s1 = loop(a, noiseBuffer(a, 5, 'pink'), hiss);
  // low rumble of rain on the roof
  const low = a.createBiquadFilter();
  low.type = 'lowpass'; low.frequency.value = 380;
  const lowG = a.createGain(); lowG.gain.value = 0.35;
  low.connect(lowG).connect(bus);
  const s2 = loop(a, noiseBuffer(a, 6, 'brown'), low);
  const stopGust = wobble(a, hissG.gain, 0.22, 0.35, 2600);
  // droplets
  const drops = [decayBuffer(a, 6, 4), decayBuffer(a, 12, 5), decayBuffer(a, 20, 6)];
  let next = a.currentTime;
  const sched = setInterval(() => {
    const horizon = a.currentTime + 0.8; // generous, so a busy page doesn't leave gaps in the rain
    if (next < a.currentTime) next = a.currentTime; // after a stall, carry on rather than firing a backlog at once
    while (next < horizon) {
      next += 0.02 + Math.random() * 0.09;
      const big = Math.random() < 0.06;
      burst(a, bus, next, drops[big ? 2 : Math.random() < 0.5 ? 0 : 1], big ? 1800 + Math.random() * 900 : 3500 + Math.random() * 3500, big ? 6 : 2, big ? 0.5 : 0.12 + Math.random() * 0.14);
    }
  }, 100);
  // thunder: a roll of filtered brown noise, after a delay that says how far off the strike was
  const rumble = noiseBuffer(a, 6, 'brown');
  const onStrike = (e: Event) => {
    const near = Math.max(0, Math.min(1, (e as CustomEvent<{ near?: number }>).detail?.near ?? 0.5));
    thunder(a, bus, rumble, a.currentTime + 2.6 - near * 2, near);
  };
  window.addEventListener('pb:lightning', onStrike);
  return {
    stop() {
      window.removeEventListener('pb:lightning', onStrike);
      clearInterval(sched); stopGust();
      bus.gain.setTargetAtTime(0, a.currentTime, 0.3);
      setTimeout(() => { try { s1.stop(); s2.stop(); bus.disconnect(); } catch { /* gone */ } }, 1500);
    },
  };
}

function fire(a: AudioContext, out: AudioNode): Layer {
  const bus = a.createGain();
  bus.gain.value = 0.9;
  bus.connect(out);
  // the roar: brown noise, low-passed, breathing
  const roar = a.createBiquadFilter();
  roar.type = 'lowpass'; roar.frequency.value = 520;
  const roarG = a.createGain(); roarG.gain.value = 0.5;
  roar.connect(roarG).connect(bus);
  const s1 = loop(a, noiseBuffer(a, 7, 'brown'), roar);
  const stopBreath = wobble(a, roarG.gain, 0.5, 0.3, 1400);
  // a faint hiss of gas from the logs
  const hiss = a.createBiquadFilter();
  hiss.type = 'highpass'; hiss.frequency.value = 5000;
  const hissG = a.createGain(); hissG.gain.value = 0.025;
  hiss.connect(hissG).connect(bus);
  const s2 = loop(a, noiseBuffer(a, 3, 'white'), hiss);
  // crackles come in little clusters; pops are rarer and lower
  const clicks = [decayBuffer(a, 2, 2), decayBuffer(a, 4, 3), decayBuffer(a, 9, 4)];
  const pop = decayBuffer(a, 40, 5);
  let next = a.currentTime + 0.2;
  const sched = setInterval(() => {
    const horizon = a.currentTime + 0.8;
    if (next < a.currentTime) next = a.currentTime; // after a stall, carry on rather than firing a backlog at once
    while (next < horizon) {
      next += Math.random() < 0.7 ? 0.015 + Math.random() * 0.06 : 0.25 + Math.random() * 0.9;
      if (Math.random() < 0.04) burst(a, bus, next, pop, 300 + Math.random() * 400, 1.2, 0.7);
      else burst(a, bus, next, clicks[Math.floor(Math.random() * 3)], 1500 + Math.random() * 4500, 1, 0.15 + Math.random() * 0.45, 'highpass');
    }
  }, 100);
  return {
    stop() {
      clearInterval(sched); stopBreath();
      bus.gain.setTargetAtTime(0, a.currentTime, 0.3);
      setTimeout(() => { try { s1.stop(); s2.stop(); bus.disconnect(); } catch { /* gone */ } }, 1500);
    },
  };
}

/** Build one ambience layer into `out`. */
export function ambienceLayer(a: AudioContext, out: AudioNode, kind: 'rain' | 'fire'): Layer {
  return kind === 'rain' ? rain(a, out) : fire(a, out);
}

/** Kept for older callers: the radio now does the syncing. */
export function syncAmbience() { syncRadio(); }

/** Set the rain and fire mix and its level (and save them). Choosing some also turns sound on. */
export function setAmbience(patch: Partial<Pick<Settings, 'ambience' | 'ambienceVolume'>>) {
  const extra = patch.ambience && patch.ambience !== 'off' && !settingsStore.get().sound ? { sound: true } : {};
  updateSettings({ ...patch, ...extra });
}

/** Called once from main.tsx; starts the wireless, which now owns all background sound. */
export function startAmbience() { startRadio(); }

export const AMBIENCE_OPTIONS: { id: Settings['ambience']; label: string }[] = [
  { id: 'off', label: 'Off' },
  { id: 'rain', label: 'Rain' },
  { id: 'fire', label: 'Fire' },
  { id: 'both', label: 'Both' },
];
