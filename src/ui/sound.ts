import { settingsStore } from '@/core/settings';

/**
 * Tiny synthesised sound effects (Web Audio, no files). Silent when the user has turned sound off.
 *
 *   import { playSound } from '@/ui/sound';
 *   playSound('click');   // button / tile tap
 *   playSound('place');   // placing a digit, piece or card
 *   playSound('flip');    // card flip / tile turn
 *   playSound('chime');   // something good (a line complete)
 *   playSound('win');     // game won: rising arpeggio
 *   playSound('oops');    // gentle "not quite"
 *
 * Browsers only allow audio after a user gesture; calls before that are ignored quietly.
 */
export type SoundName = 'click' | 'tap' | 'place' | 'flip' | 'chime' | 'win' | 'oops';

let ctx: AudioContext | null = null;
function audio(): AudioContext | null {
  if (typeof window === 'undefined') return null;
  const AC = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (!AC) return null;
  try {
    ctx ??= new AC();
    if (ctx.state === 'suspended') void ctx.resume();
    return ctx;
  } catch {
    return null;
  }
}

function tone(ac: AudioContext, freq: number, at: number, dur: number, opts: { type?: OscillatorType; gain?: number; to?: number } = {}) {
  const t0 = ac.currentTime + at;
  const osc = ac.createOscillator();
  const g = ac.createGain();
  osc.type = opts.type ?? 'sine';
  osc.frequency.setValueAtTime(freq, t0);
  if (opts.to) osc.frequency.exponentialRampToValueAtTime(opts.to, t0 + dur);
  const peak = opts.gain ?? 0.12;
  g.gain.setValueAtTime(0.0001, t0);
  g.gain.exponentialRampToValueAtTime(peak, t0 + 0.008);
  g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
  osc.connect(g).connect(ac.destination);
  osc.start(t0);
  osc.stop(t0 + dur + 0.02);
}

function noise(ac: AudioContext, dur: number, gain: number, freq: number) {
  const len = Math.floor(ac.sampleRate * dur);
  const buf = ac.createBuffer(1, len, ac.sampleRate);
  const d = buf.getChannelData(0);
  for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / len) ** 3;
  const src = ac.createBufferSource();
  src.buffer = buf;
  const f = ac.createBiquadFilter();
  f.type = 'bandpass';
  f.frequency.value = freq;
  const g = ac.createGain();
  g.gain.value = gain;
  src.connect(f).connect(g).connect(ac.destination);
  src.start();
}

export function playSound(name: SoundName = 'click'): void {
  if (!settingsStore.get().sound) return;
  const ac = audio();
  if (!ac) return;
  try {
    switch (name) {
      case 'click': noise(ac, 0.03, 0.5, 2400); tone(ac, 1800, 0, 0.03, { type: 'triangle', gain: 0.04 }); break;
      case 'tap': tone(ac, 660, 0, 0.06, { type: 'triangle', gain: 0.06 }); break;
      case 'place': noise(ac, 0.05, 0.6, 900); tone(ac, 220, 0, 0.08, { type: 'sine', gain: 0.1, to: 160 }); break;
      case 'flip': noise(ac, 0.07, 0.35, 3200); break;
      case 'chime': tone(ac, 1046.5, 0, 0.5, { gain: 0.08 }); tone(ac, 1568, 0.07, 0.6, { gain: 0.05 }); break;
      case 'win': [523.25, 659.25, 783.99, 1046.5].forEach((f, i) => tone(ac, f, i * 0.11, 0.55, { type: 'triangle', gain: 0.08 })); break;
      case 'oops': tone(ac, 330, 0, 0.18, { type: 'sine', gain: 0.08, to: 247 }); break;
    }
  } catch {
    /* audio is a nicety; never break the game */
  }
}
