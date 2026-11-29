/**
 * The old-wireless sound laid over every music station: a band-pass "wireless" EQ (about 300 Hz to 4 kHz),
 * gentle valve saturation, slow wow and quicker flutter on a pitch LFO, crackle and hiss, and a burst of tuning static
 * with a dial whistle between stations. `lofiParams` (pure, tested) maps the Effect slider to every setting.
 *
 *   in -> wow/flutter delay -+-> dry ----------------------------------------+-> out
 *                            +-> HP 300 x2 -> LP 4k x2 -> mid bump -> valve --+
 *   hiss loop -> band-pass ---------------------------------------------------> out
 *   crackle loop -> high-pass ------------------------------------------------> out
 */

export interface LofiParams {
  /** 0..1 share of the wireless (filtered, saturated) signal; the rest is clean */
  wet: number;
  hpHz: number;
  lpHz: number;
  /** waveshaper hardness, 1 = barely there */
  drive: number;
  /** pitch wobble depth in cents */
  wowCents: number;
  flutterCents: number;
  /** linear gains of the noise beds */
  hiss: number;
  crackle: number;
  /** level of the tuning burst between stations */
  staticLevel: number;
}

export const WOW_HZ = 0.55;
export const FLUTTER_HZ = 6.3;
const clamp01 = (x: number) => Math.max(0, Math.min(1, Number.isFinite(x) ? x : 0));

export function lofiParams(effect: number): LofiParams {
  const e = clamp01(effect);
  return {
    wet: Math.min(1, e * 1.4),
    hpHz: 300 + 80 * e * e,
    lpHz: 4000 - 1000 * e * e,
    drive: 1 + 3 * e,
    wowCents: 12 * e,
    flutterCents: 3.5 * e,
    hiss: 0.012 * e,
    crackle: 0.09 * e,
    staticLevel: 0.35 + 0.65 * e,
  };
}

/**
 * Level trim for the placeholder band, so a station sounds about as loud with the effect on as off. The band-pass
 * takes the jazz band's weight (its bass) away but makes the strings' mids jump forward. Measured offline.
 */
export function bandTrim(style: 'jazz' | 'baroque', effect: number): number {
  const w = lofiParams(effect).wet;
  return style === 'baroque' ? 2 + (0.62 - 2) * w : 0.85 + (1.33 - 0.85) * w;
}

/** Delay modulation depth (seconds) that gives a pitch swing of `cents` at LFO rate `hz`. */
export function delayDepthFor(cents: number, hz: number): number {
  const ratio = 2 ** (cents / 1200) - 1;
  return ratio / (2 * Math.PI * hz);
}

/** tanh soft clip with unity gain for quiet signals */
export function valveCurve(drive: number, n = 1024): Float32Array<ArrayBuffer> {
  const k = Math.max(1, drive);
  const out = new Float32Array(new ArrayBuffer(n * 4));
  for (let i = 0; i < n; i++) {
    const x = (i / (n - 1)) * 2 - 1;
    out[i] = Math.tanh(k * x) / k;
  }
  return out;
}

// ---------- the graph ----------

export interface LofiChain {
  input: GainNode;
  output: GainNode;
  set(effect: number): void;
  stop(): void;
}

function whiteBuffer(ac: BaseAudioContext, seconds: number): AudioBuffer {
  const len = Math.floor(ac.sampleRate * seconds);
  const b = ac.createBuffer(1, len, ac.sampleRate);
  const d = b.getChannelData(0);
  for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
  return b;
}

/** Sparse record crackle: tiny clicks, a few louder ticks, the odd soft pop. Loops seamlessly (silence at the seam). */
function crackleBuffer(ac: BaseAudioContext, seconds: number): AudioBuffer {
  const sr = ac.sampleRate;
  const len = Math.floor(sr * seconds);
  const b = ac.createBuffer(1, len, sr);
  const d = b.getChannelData(0);
  let t = Math.floor(sr * 0.05);
  while (t < len - sr * 0.05) {
    const r = Math.random();
    const amp = r < 0.03 ? 0.9 : r < 0.2 ? 0.45 : 0.15 + Math.random() * 0.15;
    const w = r < 0.03 ? Math.floor(sr * 0.004) : 2 + Math.floor(Math.random() * 6);
    const sign = Math.random() < 0.5 ? -1 : 1;
    for (let i = 0; i < w && t + i < len; i++) d[t + i] += sign * amp * (1 - i / w) * (i % 2 ? -0.6 : 1);
    t += Math.floor(sr * (0.008 + Math.random() * 0.12));
  }
  return b;
}

function filter(ac: BaseAudioContext, type: BiquadFilterType, hz: number, q = 0.707, gain = 0): BiquadFilterNode {
  const f = ac.createBiquadFilter();
  f.type = type; f.frequency.value = hz; f.Q.value = q; f.gain.value = gain;
  return f;
}

export function buildLofi(ac: BaseAudioContext): LofiChain {
  const input = ac.createGain();
  const output = ac.createGain();
  const wow = ac.createDelay(0.1);
  wow.delayTime.value = 0.015;
  input.connect(wow);

  const dry = ac.createGain();
  wow.connect(dry).connect(output);

  const hp1 = filter(ac, 'highpass', 300), hp2 = filter(ac, 'highpass', 300);
  const lp1 = filter(ac, 'lowpass', 4000), lp2 = filter(ac, 'lowpass', 4000);
  const mid = filter(ac, 'peaking', 1500, 0.8, 4);
  const shaper = ac.createWaveShaper();
  shaper.oversample = '2x';
  const wet = ac.createGain();
  // the band-pass costs some level; make it up so the effect does not just sound quieter
  const makeup = ac.createGain();
  makeup.gain.value = 2.4;
  wow.connect(hp1).connect(hp2).connect(lp1).connect(lp2).connect(mid).connect(shaper).connect(makeup).connect(wet).connect(output);

  const lfoW = ac.createOscillator(); lfoW.frequency.value = WOW_HZ;
  const lfoF = ac.createOscillator(); lfoF.frequency.value = FLUTTER_HZ;
  const depW = ac.createGain(), depF = ac.createGain();
  lfoW.connect(depW).connect(wow.delayTime);
  lfoF.connect(depF).connect(wow.delayTime);

  const hissSrc = ac.createBufferSource(); hissSrc.buffer = whiteBuffer(ac, 3); hissSrc.loop = true;
  const hissG = ac.createGain();
  hissSrc.connect(filter(ac, 'bandpass', 3200, 0.5)).connect(hissG).connect(output);
  const crSrc = ac.createBufferSource(); crSrc.buffer = crackleBuffer(ac, 7.3); crSrc.loop = true;
  const crG = ac.createGain();
  crSrc.connect(filter(ac, 'highpass', 700)).connect(filter(ac, 'lowpass', 6000)).connect(crG).connect(output);

  for (const s of [lfoW, lfoF, hissSrc, crSrc]) s.start();

  let lastDrive = -1;
  const set = (effect: number) => {
    const p = lofiParams(effect);
    const t = ac.currentTime, tc = 0.08;
    dry.gain.setTargetAtTime(Math.cos((p.wet * Math.PI) / 2), t, tc);
    wet.gain.setTargetAtTime(Math.sin((p.wet * Math.PI) / 2), t, tc);
    for (const f of [hp1, hp2]) f.frequency.setTargetAtTime(p.hpHz, t, tc);
    for (const f of [lp1, lp2]) f.frequency.setTargetAtTime(p.lpHz, t, tc);
    depW.gain.setTargetAtTime(delayDepthFor(p.wowCents, WOW_HZ), t, tc);
    depF.gain.setTargetAtTime(delayDepthFor(p.flutterCents, FLUTTER_HZ), t, tc);
    hissG.gain.setTargetAtTime(p.hiss, t, tc);
    crG.gain.setTargetAtTime(p.crackle, t, tc);
    if (Math.abs(p.drive - lastDrive) > 0.05) { shaper.curve = valveCurve(p.drive); lastDrive = p.drive; }
    staticLevel = p.staticLevel;
  };
  let staticLevel = 0.5;
  set(0.5);
  const chain: LofiChain & { staticLevel(): number } = {
    input, output, set,
    staticLevel: () => staticLevel,
    stop() { for (const s of [lfoW, lfoF, hissSrc, crSrc]) { try { s.stop(); } catch { /* gone */ } } output.disconnect(); },
  };
  return chain;
}

/**
 * Tuning between stations: a rush of static whose colour sweeps with the dial, and the falling heterodyne whistle of a
 * carrier sliding past. About 0.9 s.
 */
export function tuningStatic(ac: BaseAudioContext, out: AudioNode, level: number, at = ac.currentTime, dur = 0.9) {
  const src = ac.createBufferSource();
  src.buffer = whiteBuffer(ac, dur + 0.1);
  const bp = filter(ac, 'bandpass', 900, 1.2);
  bp.frequency.setValueAtTime(700, at);
  bp.frequency.exponentialRampToValueAtTime(3400, at + dur * 0.45);
  bp.frequency.exponentialRampToValueAtTime(1100, at + dur);
  const g = ac.createGain();
  const peak = 0.16 * level;
  g.gain.setValueAtTime(0.0001, at);
  g.gain.exponentialRampToValueAtTime(peak, at + 0.06);
  g.gain.setValueAtTime(peak, at + dur * 0.55);
  g.gain.exponentialRampToValueAtTime(0.0001, at + dur);
  src.connect(bp).connect(g).connect(out);
  src.start(at); src.stop(at + dur + 0.05);

  const osc = ac.createOscillator();
  osc.frequency.setValueAtTime(2600, at + 0.05);
  osc.frequency.exponentialRampToValueAtTime(300, at + dur * 0.8);
  const vib = ac.createOscillator(); vib.frequency.value = 9;
  const vibG = ac.createGain(); vibG.gain.value = 25;
  vib.connect(vibG).connect(osc.frequency);
  const og = ac.createGain();
  og.gain.setValueAtTime(0.0001, at);
  og.gain.exponentialRampToValueAtTime(0.03 * level, at + 0.12);
  og.gain.exponentialRampToValueAtTime(0.0001, at + dur * 0.85);
  osc.connect(og).connect(out);
  for (const o of [osc, vib]) { o.start(at); o.stop(at + dur); }
}
