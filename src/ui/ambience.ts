import { settingsStore, updateSettings, type Settings } from '@/core/settings';

/**
 * Optional background ambience, synthesised with Web Audio (no files):
 *   rain at the window: a soft hiss with gusts, a low rumble and scattered droplets on the glass
 *   a crackling fire:   a low roar that breathes, with crackles and the odd pop
 * Controlled by settings.ambience ('off' | 'rain' | 'fire' | 'both') and settings.ambienceVolume (0..1).
 * Silent whenever settings.sound is off, and paused while the page is hidden.
 * Browsers need a user gesture first, so we wait for the first tap if necessary.
 */
type Layer = { stop(): void };

let ac: AudioContext | null = null;
let master: GainNode | null = null;
let layers: Partial<Record<'rain' | 'fire', Layer>> = {};
let waitingForGesture = false;

function ctx(): AudioContext | null {
  if (typeof window === 'undefined') return null;
  const AC = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (!AC) return null;
  try {
    if (!ac) {
      ac = new AC();
      master = ac.createGain();
      master.gain.value = 0;
      master.connect(ac.destination);
    }
    return ac;
  } catch {
    return null;
  }
}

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
    const horizon = a.currentTime + 0.25;
    while (next < horizon) {
      next += 0.02 + Math.random() * 0.09;
      const big = Math.random() < 0.06;
      burst(a, bus, next, drops[big ? 2 : Math.random() < 0.5 ? 0 : 1], big ? 1800 + Math.random() * 900 : 3500 + Math.random() * 3500, big ? 6 : 2, big ? 0.5 : 0.12 + Math.random() * 0.14);
    }
  }, 100);
  return {
    stop() {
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
    const horizon = a.currentTime + 0.3;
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

function wanted(s: Settings): { rain: boolean; fire: boolean } {
  const on = s.sound && s.ambience !== 'off' && (typeof document === 'undefined' || document.visibilityState !== 'hidden');
  return { rain: on && (s.ambience === 'rain' || s.ambience === 'both'), fire: on && (s.ambience === 'fire' || s.ambience === 'both') };
}

/** Bring the running layers in line with the settings. */
export function syncAmbience() {
  const s = settingsStore.get();
  const w = wanted(s);
  if (!w.rain && !w.fire && !ac) return;
  const a = ctx();
  if (!a || !master) return;
  if (a.state === 'suspended') {
    void a.resume().catch(() => {});
    if (!waitingForGesture && (w.rain || w.fire)) {
      waitingForGesture = true;
      const go = () => { waitingForGesture = false; removeEventListener('pointerdown', go, true); removeEventListener('keydown', go, true); void a.resume().then(syncAmbience); };
      addEventListener('pointerdown', go, true);
      addEventListener('keydown', go, true);
    }
  }
  const vol = Math.max(0, Math.min(1, s.ambienceVolume ?? 0.5));
  master.gain.setTargetAtTime((w.rain || w.fire) ? vol * vol * 0.6 : 0, a.currentTime, 0.4);
  for (const k of ['rain', 'fire'] as const) {
    if (w[k] && !layers[k]) layers[k] = (k === 'rain' ? rain : fire)(a, master);
    else if (!w[k] && layers[k]) { layers[k]!.stop(); delete layers[k]; }
  }
}

/** Set the ambience and volume (and save them). Turning ambience on also turns sound on. */
export function setAmbience(patch: Partial<Pick<Settings, 'ambience' | 'ambienceVolume'>>) {
  const extra = patch.ambience && patch.ambience !== 'off' && !settingsStore.get().sound ? { sound: true } : {};
  updateSettings({ ...patch, ...extra });
}

let started = false;
export function startAmbience() {
  if (started || typeof document === 'undefined') return;
  started = true;
  settingsStore.subscribe(syncAmbience);
  document.addEventListener('visibilitychange', syncAmbience);
  syncAmbience();
}

export const AMBIENCE_OPTIONS: { id: Settings['ambience']; label: string }[] = [
  { id: 'off', label: 'Off' },
  { id: 'rain', label: 'Rain' },
  { id: 'fire', label: 'Fire' },
  { id: 'both', label: 'Both' },
];
