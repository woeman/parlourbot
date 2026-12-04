/**
 * The house mixing desk: ONE AudioContext for everything (radio, ambience, game effects), summed
 * into a master bus with a brick-wall limiter in front of the speakers.
 *
 * Before this, effects and the radio ran in two separate AudioContexts. Each had its own limiter,
 * but nothing limited their sum, and two contexts double the audio-thread work on a phone.
 *
 *   radio ─► music ─┐
 *                   ├─► master ─► limiter ─► speakers
 *   effects ► sfx ──┘
 */

/** Headroom: each bus peaks around -6 dBFS after its own compressor; these trims keep the sum under the limiter most of the time. */
export const MUSIC_TRIM = 0.9;
export const SFX_TRIM = 0.75;

export interface MasterChain {
  music: GainNode;
  sfx: GainNode;
  master: GainNode;
  limiter: DynamicsCompressorNode;
}

/** Build the master section on any context (live, or offline for tests). */
export function buildMaster(ac: BaseAudioContext): MasterChain {
  const music = ac.createGain(); music.gain.value = MUSIC_TRIM;
  const sfx = ac.createGain(); sfx.gain.value = SFX_TRIM;
  const master = ac.createGain(); master.gain.value = 1;
  // a limiter, not a squasher: it only touches peaks above -3 dBFS, quickly and briefly
  const limiter = ac.createDynamicsCompressor();
  limiter.threshold.value = -3;
  limiter.knee.value = 0;
  limiter.ratio.value = 20;
  limiter.attack.value = 0.001;
  limiter.release.value = 0.1;
  music.connect(master);
  sfx.connect(master);
  master.connect(limiter).connect(ac.destination);
  return { music, sfx, master, limiter };
}

export interface Mixer extends MasterChain { ac: AudioContext }

let m: Mixer | null = null;

/** The shared live mixer, made on first use. Null where Web Audio is unavailable. */
export function mixer(): Mixer | null {
  if (m) return m;
  if (typeof window === 'undefined') return null;
  const AC = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (!AC) return null;
  let ac: AudioContext;
  try {
    // 'balanced': a slightly bigger buffer than 'interactive' so a busy page doesn't underrun, yet taps still feel instant
    ac = new AC({ latencyHint: 'balanced' });
  } catch {
    try { ac = new AC(); } catch { return null; }
  }
  m = { ac, ...buildMaster(ac) };
  return m;
}

/** The mixer if it already exists (never creates one). */
export const existingMixer = (): Mixer | null => m;
