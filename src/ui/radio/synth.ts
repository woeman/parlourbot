/**
 * The placeholder band: plays src/ui/radio/score.ts with small Web Audio instruments until real recordings arrive.
 * Works on an AudioContext (live, scheduled a little ahead on a timer) or an OfflineAudioContext (scheduled up front).
 *
 *   jazz:    upright bass, Rhodes (two-operator FM), motor vibes, ride, hi-hat, rim, feathered kick, brushes
 *   baroque: string section (detuned saws), harpsichord (bright plucked saw), cello bass
 *   all -> a small room (generated impulse response) -> output
 */
import type { Rng } from '@/core/rng';
import { barFor, BARS_PER_PIECE, METERS, midiToHz, pulseSeconds, type NoteEvent, type ScoreSpec } from './score';

export interface Band {
  output: GainNode;
  /** schedule every bar that starts before time t (seconds on the context clock) */
  scheduleUntil(t: number): void;
  /** level trim (see bandTrim in lofi.ts) */
  setTrim(x: number): void;
  /** fade out and release everything */
  stop(fade?: number): void;
}

function noise(ac: BaseAudioContext, seconds: number, decay = 0): AudioBuffer {
  const len = Math.max(8, Math.floor(ac.sampleRate * seconds));
  const b = ac.createBuffer(1, len, ac.sampleRate);
  const d = b.getChannelData(0);
  for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * (decay ? (1 - i / len) ** decay : 1);
  return b;
}

function roomImpulse(ac: BaseAudioContext, seconds = 1.8): AudioBuffer {
  const len = Math.floor(ac.sampleRate * seconds);
  const b = ac.createBuffer(2, len, ac.sampleRate);
  for (let ch = 0; ch < 2; ch++) {
    const d = b.getChannelData(ch);
    for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * Math.exp((-4.5 * i) / len) * (i < 200 ? i / 200 : 1);
  }
  return b;
}

/**
 * Start the band. With several specs it plays BARS_PER_PIECE bars of each in turn (The Odd Hours: five, seven,
 * seven-eight, eleven), with a bar's rest between pieces.
 */
export function createBand(ac: BaseAudioContext, out: AudioNode, specs: ScoreSpec[], rng: Rng, startAt = ac.currentTime + 0.1): Band {
  let spec = specs[0];
  const output = ac.createGain();
  output.gain.value = 0;
  output.gain.setTargetAtTime(1, startAt, 0.4);
  const trim = ac.createGain();
  output.connect(trim).connect(out);
  const dryBus = ac.createGain();
  const verb = ac.createConvolver();
  verb.buffer = roomImpulse(ac);
  const verbG = ac.createGain();
  verbG.gain.value = spec.style === 'baroque' ? 0.32 : 0.22;
  dryBus.connect(output);
  dryBus.connect(verb).connect(verbG).connect(output);

  const keysBus = ac.createGain();
  const keysLp = ac.createBiquadFilter(); keysLp.type = 'lowpass'; keysLp.frequency.value = 2800;
  keysBus.connect(keysLp).connect(dryBus);

  const buf = { ride: noise(ac, 0.7, 2.5), chick: noise(ac, 0.05, 3), rim: noise(ac, 0.03, 4), brush: noise(ac, 0.25, 0) };
  /** a short-lived LFO per note, so nothing long-lived keeps finished notes alive */
  const lfo = (hz: number, depth: number, t: number, stop: number): GainNode => {
    const o = ac.createOscillator(); o.frequency.value = hz * (0.97 + Math.random() * 0.06);
    const g = ac.createGain(); g.gain.value = depth;
    o.connect(g); o.start(t); o.stop(stop);
    return g;
  };

  const env = (g: AudioParam, t: number, peak: number, attack: number, decay: number, end: number) => {
    g.setValueAtTime(0.0001, t);
    g.exponentialRampToValueAtTime(Math.max(0.0002, peak), t + attack);
    g.setTargetAtTime(0.0001, t + attack, decay);
    g.setTargetAtTime(0, end, 0.03);
  };
  const osc = (type: OscillatorType, hz: number, t: number, stop: number, dest: AudioNode, detune = 0) => {
    const o = ac.createOscillator();
    o.type = type; o.frequency.value = hz; o.detune.value = detune;
    o.connect(dest); o.start(t); o.stop(stop);
    return o;
  };
  const hit = (b: AudioBuffer, t: number, gain: number, f: BiquadFilterType, hz: number, q: number, rate = 1) => {
    const s = ac.createBufferSource(); s.buffer = b; s.playbackRate.value = rate;
    const fl = ac.createBiquadFilter(); fl.type = f; fl.frequency.value = hz; fl.Q.value = q;
    const g = ac.createGain(); g.gain.value = gain;
    s.connect(fl).connect(g).connect(dryBus); s.start(t);
  };

  let P = pulseSeconds(spec);
  const play = (e: NoteEvent, t: number) => {
    const dur = e.dur * P;
    const v = e.vel;
    switch (e.voice) {
      case 'bass': {
        const g = ac.createGain();
        const lp = ac.createBiquadFilter(); lp.type = 'lowpass'; lp.Q.value = 1.5;
        g.connect(dryBus);
        lp.connect(g);
        for (const n of e.notes ?? []) {
          const f = midiToHz(n);
          if (spec.style === 'jazz') {
            lp.frequency.setValueAtTime(1500, t); lp.frequency.setTargetAtTime(420, t, 0.08);
            env(g.gain, t, 0.22 * v, 0.008, Math.min(0.5, dur * 0.6), t + dur);
            osc('triangle', f, t, t + dur + 0.2, lp); osc('sine', f, t, t + dur + 0.2, lp);
          } else {
            lp.frequency.value = 900;
            g.gain.setValueAtTime(0.0001, t);
            g.gain.exponentialRampToValueAtTime(0.14 * v, t + 0.25);
            g.gain.setTargetAtTime(0, t + dur - 0.1, 0.25);
            const o = osc('sawtooth', f, t, t + dur + 1.2, lp);
            lfo(5.2, 5, t, t + dur + 1.2).connect(o.detune);
          }
        }
        break;
      }
      case 'keys': {
        const notes = e.notes ?? [];
        const per = (0.07 * v) / Math.sqrt(notes.length || 1);
        notes.forEach((n, i) => {
          const f = midiToHz(n);
          const at = t + i * 0.012; // a hand never lands all at once
          const g = ac.createGain(); g.connect(keysBus);
          env(g.gain, at, per, 0.006, 0.9, at + dur + 0.25);
          const car = osc('sine', f, at, at + dur + 0.6, g);
          const mod = ac.createOscillator(); mod.frequency.value = f;
          const idx = ac.createGain();
          idx.gain.setValueAtTime(f * 1.4, at); idx.gain.setTargetAtTime(f * 0.15, at, 0.25);
          mod.connect(idx).connect(car.frequency); mod.start(at); mod.stop(at + dur + 0.6);
        });
        break;
      }
      case 'lead': {
        for (const n of e.notes ?? []) {
          const f = midiToHz(n);
          const g = ac.createGain();
          const trem = ac.createGain(); trem.gain.value = 0.75; lfo(4.6, 0.25, t, t + dur + 1.6).connect(trem.gain);
          g.connect(trem).connect(dryBus);
          env(g.gain, t, 0.05 * v, 0.004, 0.7, t + dur + 1.2);
          osc('sine', f, t, t + dur + 1.6, g);
          const h = ac.createGain(); h.gain.value = 0.12; h.connect(g);
          osc('sine', f * 4, t, t + 0.4, h);
        }
        break;
      }
      case 'ride': hit(buf.ride, t, 0.05 * v, 'bandpass', 6800, 1.4); hit(buf.ride, t, 0.025 * v, 'bandpass', 3100, 9, 0.9); break;
      case 'chick': hit(buf.chick, t, 0.06 * v, 'highpass', 6500, 0.7); break;
      case 'rim': hit(buf.rim, t, 0.22 * v, 'bandpass', 1750, 5); break;
      case 'brush': {
        const s = ac.createBufferSource(); s.buffer = buf.brush;
        const bp = ac.createBiquadFilter(); bp.type = 'bandpass'; bp.frequency.value = 2600; bp.Q.value = 0.6;
        const g = ac.createGain();
        g.gain.setValueAtTime(0.0001, t);
        g.gain.exponentialRampToValueAtTime(0.03 * v, t + 0.05);
        g.gain.exponentialRampToValueAtTime(0.0001, t + 0.24);
        s.connect(bp).connect(g).connect(dryBus); s.start(t);
        break;
      }
      case 'kick': {
        const g = ac.createGain(); g.connect(dryBus);
        env(g.gain, t, 0.28 * v, 0.004, 0.08, t + 0.4);
        const o = osc('sine', 85, t, t + 0.45, g);
        o.frequency.setValueAtTime(85, t); o.frequency.exponentialRampToValueAtTime(48, t + 0.2);
        break;
      }
      case 'pad': {
        const notes = e.notes ?? [];
        const g = ac.createGain();
        const lp = ac.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 1500; lp.Q.value = 0.4;
        g.connect(lp).connect(dryBus);
        const peak = (0.075 * v) / Math.sqrt(notes.length || 1);
        g.gain.setValueAtTime(0.0001, t);
        g.gain.exponentialRampToValueAtTime(peak, t + Math.min(0.7, dur * 0.4));
        g.gain.setTargetAtTime(0, t + dur - 0.05, 0.35);
        const vib = lfo(5.2, 5, t, t + dur + 1.8);
        for (const n of notes) for (const d of [-8, 0, 7]) vib.connect(osc('sawtooth', midiToHz(n), t, t + dur + 1.8, g, d).detune);
        break;
      }
      case 'harpsi': {
        for (const n of e.notes ?? []) {
          const f = midiToHz(n);
          const g = ac.createGain();
          const lp = ac.createBiquadFilter(); lp.type = 'lowpass';
          lp.frequency.setValueAtTime(6000, t); lp.frequency.setTargetAtTime(1800, t, 0.06);
          const hp = ac.createBiquadFilter(); hp.type = 'highpass'; hp.frequency.value = 350;
          g.connect(lp).connect(hp).connect(dryBus);
          env(g.gain, t, 0.085 * v, 0.002, 0.22, t + 0.9);
          osc('sawtooth', f, t, t + 1, g);
          const oct = ac.createGain(); oct.gain.value = 0.3; oct.connect(g);
          osc('square', f * 2, t, t + 0.6, oct);
        }
        break;
      }
    }
  };

  let piece = 0;
  let bar = 0;
  let barStart = startAt;
  let prevBass: number | undefined;
  let stopped = false;

  return {
    output,
    scheduleUntil(t: number) {
      while (!stopped && barStart < t) {
        if (specs.length > 1 && bar === BARS_PER_PIECE) {
          // a breath, then the next piece in its own meter
          barStart += METERS[spec.meter].pulses * P;
          piece = (piece + 1) % specs.length;
          spec = specs[piece];
          P = pulseSeconds(spec);
          bar = 0;
          continue;
        }
        const ev = barFor(spec, bar, rng, prevBass);
        for (const e of ev) {
          // a touch of human looseness, but never early on the downbeat
          const jitter = e.at === 0 ? 0 : (rng() - 0.5) * 0.012;
          play(e, barStart + e.at * P + jitter);
          if (e.voice === 'bass' && e.notes) prevBass = e.notes[0];
        }
        bar++;
        barStart += METERS[spec.meter].pulses * P;
      }
    },
    setTrim(x: number) { trim.gain.setTargetAtTime(x, ac.currentTime, 0.1); },
    stop(fade = 0.6) {
      if (stopped) return;
      stopped = true;
      output.gain.cancelScheduledValues(ac.currentTime);
      output.gain.setTargetAtTime(0, ac.currentTime, fade / 3);
      setTimeout(() => { try { output.disconnect(); trim.disconnect(); } catch { /* gone */ } }, (fade + 2.5) * 1000);
    },
  };
}
