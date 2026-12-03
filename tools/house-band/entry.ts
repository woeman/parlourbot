/** The house band, on its own: a tiny player page (and an offline renderer for tests). Not part of the app build. */
import { mulberry32, randomSeed } from '@/core/rng';
import { compilePiece, PIECES, pieceSeconds } from '@/ui/radio/jazzbook';
import { createBandFrom, type BarSource } from '@/ui/radio/synth';
import { bandTrim, buildLofi } from '@/ui/radio/lofi';

function onePiece(i: number, seed: number): BarSource {
  const bars = compilePiece(PIECES[i], mulberry32(seed));
  let k = 0;
  return { next: () => { const b = bars[k++]; return b ? { pulses: b.meter.pulses, pulseS: 60 / b.bpm, style: 'jazz', events: b.events } : { pulses: 4, pulseS: 0.5, style: 'jazz', events: [] }; } };
}

/** Render one piece to a stereo buffer (for the listen-through MP3). */
export async function render(i: number, seed: number, lofi: number, from = 0, len = 1e9, sampleRate = 44100): Promise<{ left: Float32Array; right: Float32Array; seconds: number }> {
  const seconds = Math.min(len, pieceSeconds(compilePiece(PIECES[i], mulberry32(seed))) + 3 - from);
  const ac = new OfflineAudioContext(2, Math.ceil(seconds * sampleRate), sampleRate);
  const chain = buildLofi(ac); chain.set(lofi);
  const master = ac.createGain(); master.gain.value = 0.9;
  const lim = ac.createDynamicsCompressor(); lim.threshold.value = -6; lim.ratio.value = 8;
  chain.output.connect(master).connect(lim).connect(ac.destination);
  // skip ahead by dropping bars before `from` (scheduled at negative times, which the context ignores cheaply)
  const src = onePiece(i, seed);
  let skipped = 0;
  while (skipped < from) { const b = src.next(); skipped += b.pulses * b.pulseS; }
  const band = createBandFrom(ac, chain.input, src, 'jazz', mulberry32(seed + 1), 0.05 + skipped - from);
  band.setTrim(bandTrim('jazz', lofi));
  band.scheduleUntil(seconds - 0.5);
  const buf = await ac.startRendering();
  return { left: buf.getChannelData(0), right: buf.getChannelData(1), seconds };
}

// ---------- the player page ----------
let ac: AudioContext | null = null;
let stopCur: (() => void) | null = null;
function play(i: number, lofi: number) {
  stopCur?.();
  ac ??= new AudioContext();
  const a = ac;
  void a.resume();
  const chain = buildLofi(a); chain.set(lofi);
  const out = a.createGain(); out.gain.value = 0.9;
  chain.output.connect(out).connect(a.destination);
  const band = createBandFrom(a, chain.input, onePiece(i, randomSeed()), 'jazz', mulberry32(randomSeed()), a.currentTime + 0.1);
  band.setTrim(bandTrim('jazz', lofi));
  const timer = setInterval(() => band.scheduleUntil(a.currentTime + 0.6), 120);
  stopCur = () => { clearInterval(timer); band.stop(0.4); setTimeout(() => out.disconnect(), 3000); stopCur = null; };
}
(globalThis as unknown as { houseBand: unknown }).houseBand = { render, length: (i: number, seed: number) => pieceSeconds(compilePiece(PIECES[i], mulberry32(seed))), play, stop: () => stopCur?.(), pieces: PIECES.map((p) => ({ title: p.title, meter: p.meterLabel, bpm: p.bpm })) };
