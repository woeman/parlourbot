import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { renderSound, playSound, onSound, sfx, SOUND_NAMES, soundInfo, type SoundName } from './sound';
import { hapticPattern } from './haptics';
import { settingsStore, DEFAULT_SETTINGS } from '@/core/settings';

/* A tiny stand-in for the Web Audio API that records what each sound schedules. The real rendering
   (peaks, lengths) is checked in Chromium with OfflineAudioContext; this checks the scheduling rules
   that throw in real browsers: exponential ramps must target positive values, times must not run backwards. */
interface ParamLog { events: { kind: string; value: number; time: number }[] }
function param(log: ParamLog[], initial = 0) {
  const p: ParamLog = { events: [] };
  log.push(p);
  const rec = (kind: string) => (value: number, time: number) => {
    if (!Number.isFinite(value) || !Number.isFinite(time)) throw new Error(`${kind}: non-finite ${value} @ ${time}`);
    if (kind === 'exp' && value <= 0) throw new Error(`exponential ramp to ${value}`);
    p.events.push({ kind, value, time });
  };
  return { value: initial, setValueAtTime: rec('set'), linearRampToValueAtTime: rec('lin'), exponentialRampToValueAtTime: rec('exp') };
}
class FakeAC {
  sampleRate = 44100;
  currentTime = 1;
  destination = { connect: () => undefined };
  state = 'running';
  params: ParamLog[] = [];
  starts: { at: number; stop?: number }[] = [];
  resume() { return Promise.resolve(); }
  private node(extra: Record<string, unknown> = {}) {
    return { connect: (n: unknown) => n, ...extra };
  }
  createGain() { return this.node({ gain: param(this.params, 1) }); }
  createBiquadFilter() { return this.node({ type: 'lowpass', frequency: param(this.params, 350), Q: param(this.params, 1) }); }
  createDynamicsCompressor() {
    return this.node({ threshold: param(this.params), knee: param(this.params), ratio: param(this.params), attack: param(this.params), release: param(this.params) });
  }
  createOscillator() {
    const s: { at: number; stop?: number } = { at: -1 };
    this.starts.push(s);
    return this.node({ type: 'sine', frequency: param(this.params, 440), detune: param(this.params), start: (t: number) => { s.at = t; }, stop: (t: number) => { s.stop = t; } });
  }
  createBufferSource() {
    const s: { at: number; stop?: number } = { at: -1 };
    this.starts.push(s);
    return this.node({
      buffer: null, playbackRate: param(this.params, 1),
      start: (t: number, off: number, dur: number) => {
        if (off < 0 || off + dur > 1.5 + 1e-9) throw new Error(`noise slice ${off}+${dur} runs past the buffer`);
        s.at = t; s.stop = t + dur;
      },
    });
  }
  createBuffer(_ch: number, len: number) { const d = new Float32Array(len); return { getChannelData: () => d }; }
}

const seq = (seed: number) => () => ((seed = (seed * 16807) % 2147483647) / 2147483647);

describe('sound effects', () => {
  it('has the original names and the new categories', () => {
    for (const n of ['click', 'tap', 'place', 'flip', 'chime', 'win', 'oops'] as SoundName[]) expect(SOUND_NAMES).toContain(n);
    for (const n of ['card-deal', 'card-shuffle', 'card-chip', 'dice-roll', 'piece-chess', 'piece-marble', 'piece-disc', 'piece-tile', 'puzzle-pencil', 'puzzle-stamp', 'puzzle-error', 'ui-toggle', 'ui-fanfare', 'ui-page'] as SoundName[]) expect(SOUND_NAMES).toContain(n);
  });

  it.each(SOUND_NAMES)('%s schedules valid automation and stops in good time', (name) => {
    for (let k = 0; k < 8; k++) {
      const ac = new FakeAC();
      const len = renderSound(ac as unknown as BaseAudioContext, name, 1, seq(k + 7));
      expect(len).toBeGreaterThan(0.02);
      expect(len).toBeLessThan(1.6);
      expect(ac.starts.length).toBeGreaterThan(0);
      for (const s of ac.starts) {
        expect(s.at).toBeGreaterThanOrEqual(1);
        expect(s.stop!).toBeGreaterThan(s.at);
        expect(s.stop! - 1).toBeLessThan(len + 0.3);
      }
      for (const p of ac.params) {
        for (let i = 1; i < p.events.length; i++) expect(p.events[i]!.time).toBeGreaterThanOrEqual(p.events[i - 1]!.time);
      }
    }
  });

  it('varies from play to play', () => {
    const firstFreq = (seed: number) => {
      const ac = new FakeAC();
      renderSound(ac as unknown as BaseAudioContext, 'piece-place', 1, seq(seed));
      return ac.params.flatMap((p) => p.events).find((e) => e.kind === 'set' && e.value > 100)!.value;
    };
    const fs = new Set([1, 2, 3, 4, 5].map(firstFreq).map((f) => f.toFixed(2)));
    expect(fs.size).toBeGreaterThan(3);
  });

  it('every category has a sensible duck level', () => {
    for (const n of SOUND_NAMES) {
      const i = soundInfo(n);
      expect(i.level).toBeGreaterThan(0);
      expect(i.level).toBeLessThanOrEqual(1);
    }
    expect(soundInfo('ui-fanfare').level).toBeGreaterThan(soundInfo('click').level);
  });
});

describe('playSound, onSound and haptics', () => {
  const vibrate = vi.fn();
  beforeEach(() => {
    vibrate.mockReset();
    vi.stubGlobal('window', { AudioContext: FakeAC });
    vi.stubGlobal('navigator', { vibrate });
    settingsStore.set({ ...DEFAULT_SETTINGS });
  });
  afterEach(() => vi.unstubAllGlobals());

  it('tells listeners what played, and stops when unsubscribed', () => {
    const heard: string[] = [];
    const off = onSound((e) => heard.push(`${e.category}:${e.name}`));
    sfx.card('deal');
    sfx.piece('chess');
    sfx.ui('fanfare');
    off();
    sfx.dice('roll');
    expect(heard).toEqual(['card:card-deal', 'piece:piece-chess', 'ui:ui-fanfare']);
  });

  it('stays silent with sound off but still buzzes with haptics on', () => {
    settingsStore.set({ ...DEFAULT_SETTINGS, sound: false });
    const heard: string[] = [];
    const off = onSound((e) => heard.push(e.name));
    playSound('piece-capture');
    off();
    expect(heard).toEqual([]);
    expect(vibrate).toHaveBeenCalledWith([14, 50, 14]);
  });

  it('pairs haptics with key effects only', () => {
    playSound('click');
    playSound('card-deal');
    expect(vibrate).not.toHaveBeenCalled();
    playSound('ui-fanfare');
    expect(vibrate).toHaveBeenCalledWith([24, 70, 24, 70, 60]);
  });

  it('respects the haptics setting and reduced motion', () => {
    expect(hapticPattern('tick')).toEqual([8]);
    settingsStore.set({ ...DEFAULT_SETTINGS, reducedMotion: 'on' });
    expect(hapticPattern('win')).toEqual([30]);
    settingsStore.set({ ...DEFAULT_SETTINGS, haptics: false });
    expect(hapticPattern('tick')).toBeNull();
    playSound('piece-place');
    expect(vibrate).not.toHaveBeenCalled();
  });
});
