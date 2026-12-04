/**
 * The Parlour wireless engine. Owns one AudioContext (made only after a user gesture) and follows the settings.
 *
 *   recordings (player.ts) or placeholder band (synth.ts)
 *        -> musicBus -> old-wireless effect (lofi.ts) -> musicGain --+
 *   rain and fire layers (ambience.ts) -------------> ambGain ------+-> duckGain -> volume -> limiter -> speakers
 *   tuning static and dial whistle (lofi.ts) --------> staticGain ---+
 *
 * The Rain and Fire station is the ambience alone at full level; on music stations the ambience sits underneath at
 * settings.ambienceVolume. Pauses while the tab is hidden (if settings.radioPauseHidden), ducks under game sounds via
 * duck.ts, and is silent whenever settings.sound is off.
 */
import { mixer } from '../mixer';
import { settingsStore, type Settings } from '@/core/settings';
import { createStore } from '@/core/store';
import { randomSeed, mulberry32 } from '@/core/rng';
import { ambienceLayer, type Layer } from '../ambience';
import { stationById, stepStation, type Station, type StationId } from './stations';
import { SCORES } from './score';
import { bandTrim, buildLofi, lofiParams, tuningStatic, type LofiChain } from './lofi';
import { createBand, createBandFrom, pieceSource, type Band } from './synth';
import { PIECES } from './jazzbook';
import { allKnownMissing, canPlayOpus, createLoopPlayer, createTrackPlayer, type TrackPlayer } from './player';
import { duck as duckRadio, onDuck } from './duck';
import { onSound } from '../sound';

export type RadioPhase = 'off' | 'waiting' | 'warming' | 'tuning' | 'playing' | 'paused';
export interface RadioStatus {
  phase: RadioPhase;
  station: StationId;
  /** what is actually coming out: a recording, the placeholder band, or rain and fire */
  source: 'recording' | 'synth' | 'ambience' | null;
  /** the recording's title, when one is playing */
  title?: string;
}
export const radioStatus = createStore<RadioStatus>({ phase: 'off', station: 'gloomy-jazz', source: null });

/** The Effect slider, or nothing when the wireless effect is switched off. */
export const effectAmount = (s: Pick<Settings, 'radioLofi' | 'radioEffect'>) => (s.radioLofi ? s.radioEffect : 0);

const WARM_S = 1.4;
const TUNE_S = 0.9;
/** how far ahead the band's notes are scheduled, in seconds */
export const LOOKAHEAD_S = 2.5;

let ac: AudioContext | null = null;
let g: {
  musicBus: GainNode; lofi: LofiChain; musicGain: GainNode; ambGain: GainNode; ambRec: GainNode; staticGain: GainNode;
  duck: GainNode; volume: GainNode;
} | null = null;
let tuned: StationId | null = null;
let band: Band | null = null;
let player: TrackPlayer | null = null;
let bandTimer: ReturnType<typeof setInterval> | undefined;
const layers: Partial<Record<'rain' | 'fire', Layer>> = {};
let waitingForGesture = false;
let warmedAt = 0;
let suspendTimer: ReturnType<typeof setTimeout> | undefined;
let tuneTimer: ReturnType<typeof setTimeout> | undefined;
const rng = mulberry32(randomSeed());

const hidden = () => typeof document !== 'undefined' && document.visibilityState === 'hidden';
const setStatus = (p: Partial<RadioStatus>) => radioStatus.set({ ...radioStatus.get(), ...p });

/** Should sound be coming out right now? */
export function radioWanted(s: Settings, isHidden = hidden()): boolean {
  return s.sound && s.radioOn && !(isHidden && s.radioPauseHidden);
}

/** How far the radio dips under an effect of this duck level (0 = not at all). */
export const DUCK_FROM = 0.3;
export const duckFor = (level: number) => (level >= DUCK_FROM ? Math.min(0.4, level * 0.5) : 0);

/** Perceptual volume curve: the slider feels even, and full is comfortably below clipping. */
export const volumeGain = (v: number, muted: boolean) => (muted ? 0 : Math.max(0, Math.min(1, v)) ** 2 * 0.9);

function hasGesture(): boolean {
  const ua = (navigator as Navigator & { userActivation?: { hasBeenActive: boolean } }).userActivation;
  return ua ? ua.hasBeenActive : false;
}

function waitForGesture() {
  if (waitingForGesture) return;
  waitingForGesture = true;
  setStatus({ phase: 'waiting' });
  // touch pointerdown is not a user activation; click, touchend and keydown are
  const evs = ['click', 'touchend', 'keydown'] as const;
  const go = () => {
    waitingForGesture = false;
    for (const e of evs) removeEventListener(e, go, true);
    syncRadio(true);
  };
  for (const e of evs) addEventListener(e, go, true);
}

function context(): AudioContext | null {
  if (ac) return ac;
  // the house mixer: one context shared with the game effects, one master limiter for the lot
  const mx = mixer();
  if (!mx) return null;
  ac = mx.ac;
  // the radio's own bus compressor: gentle, so a clap of thunder doesn't suck the music down with it
  const limiter = ac.createDynamicsCompressor();
  limiter.threshold.value = -4; limiter.knee.value = 6; limiter.ratio.value = 6; limiter.attack.value = 0.005; limiter.release.value = 0.15;
  const volume = ac.createGain(); volume.gain.value = 0;
  const duck = ac.createGain();
  const musicBus = ac.createGain();
  const lofi = buildLofi(ac);
  const musicGain = ac.createGain();
  const ambGain = ac.createGain(); ambGain.gain.value = 0;
  const staticGain = ac.createGain();
  const ambRec = ac.createGain(); ambRec.gain.value = 0.8;
  ambRec.connect(duck);
  musicBus.connect(lofi.input);
  lofi.output.connect(musicGain).connect(duck);
  ambGain.connect(duck);
  staticGain.connect(duck);
  duck.connect(volume).connect(limiter).connect(mx.music);
  g = { musicBus, lofi, musicGain, ambGain, ambRec, staticGain, duck, volume };
  onDuck((depth, ms) => {
    if (!ac || !g || ac.state !== 'running') return;
    const t = ac.currentTime, p = g.duck.gain;
    p.cancelScheduledValues(t);
    p.setTargetAtTime(1 - depth, t, 0.01); // ~30 ms down
    p.setTargetAtTime(1, t + ms / 1000, 0.08); // ~250 ms back up
  });
  return ac;
}

function stopMusic(fade = 0.5) {
  clearInterval(bandTimer);
  band?.stop(fade); band = null;
  player?.stop(fade); player = null;
}

/** the band being started, so a piece announcing itself late can tell it is still the current one */
let b0: Band | null = null;
function startBand(st: Station, at: number) {
  if (!ac || !g || !st.meters.length) return;
  // start somewhere different in the rotation each time (The Odd Hours has four meters)
  const k = Math.floor(rng() * st.meters.length);
  const specs = [...st.meters.slice(k), ...st.meters.slice(0, k)].map((m) => SCORES[m]);
  // The Odd Hours gets the house band's book: whole composed pieces with solos, rather than a loop of changes
  band = st.id === 'odd-hours'
    ? createBandFrom(ac, g.musicBus, pieceSource(PIECES, rng, (p) => { if (band === b0) setStatus({ source: 'synth', title: `${p.title} (${p.meterLabel})` }); }), 'jazz', rng, at)
    : createBand(ac, g.musicBus, specs, rng, at);
  const b = band;
  b0 = b;
  b.setTrim(bandTrim(specs[0].style, effectAmount(settingsStore.get())));
  // schedule well ahead: a bot thinking or a big redraw can hold the page for a second or more,
  // and with a short horizon the band simply stops playing until the page lets go
  const tick = () => { if (ac && band === b && ac.state === 'running') b.scheduleUntil(ac.currentTime + LOOKAHEAD_S); };
  tick();
  bandTimer = setInterval(tick, 200);
  if (st.id !== 'odd-hours') setStatus({ source: 'synth', title: undefined });
}

/** Rain and Fire with no recordings: the synthesised rain and fire (see syncAmbienceLayers). */
function startSynthAmbience() {
  setStatus({ source: 'ambience', title: undefined });
  syncAmbienceLayers(settingsStore.get(), stationById(tuned ?? undefined));
}

function startStation(st: Station, at: number) {
  if (!ac || !g) return;
  const urls = st.tracks.map((t) => t.url);
  const fallback = () => (st.kind === 'ambience' ? startSynthAmbience() : startBand(st, at));
  if (!urls.length || allKnownMissing(urls) || !canPlayOpus()) { fallback(); return; }
  const onTrack = (url: string) => setStatus({ source: 'recording', title: st.tracks.find((t) => t.url === url)?.title });
  const onEmpty = () => {
    if (tuned !== st.id || band) return;
    player = null;
    if (st.kind === 'ambience') startSynthAmbience(); else startBand(st, ac!.currentTime + 0.05);
  };
  // ambience recordings skip the wireless effect: they are the room, not the radio
  player = st.loop
    ? createLoopPlayer(ac, st.kind === 'ambience' ? g.ambRec : g.musicBus, urls, rng, onEmpty, onTrack)
    : createTrackPlayer(ac, st.kind === 'ambience' ? g.ambRec : g.musicBus, urls, rng, onEmpty, onTrack);
}

/** Turn the dial: static and a whistle, the old station fades, the new one fades in. */
function tune(st: Station, withStatic: boolean) {
  if (!ac || !g) return;
  stopMusic(0.35);
  tuned = st.id;
  const t = ac.currentTime;
  if (withStatic) {
    tuningStatic(ac, g.staticGain, lofiParams(effectAmount(settingsStore.get())).staticLevel, t, TUNE_S);
    setStatus({ phase: 'tuning', station: st.id, source: null, title: undefined });
    clearTimeout(tuneTimer);
    tuneTimer = setTimeout(() => { if (radioStatus.get().phase === 'tuning') setStatus({ phase: 'playing' }); }, TUNE_S * 1000);
  } else setStatus({ station: st.id, source: null, title: undefined });
  startStation(st, t + (withStatic ? TUNE_S * 0.6 : 0.1));
  updateMediaSession(st);
}

function syncAmbienceLayers(s: Settings, st: Station) {
  if (!ac || !g) return;
  const alone = st.kind === 'ambience';
  // Rain and Fire alone: synthesised only while no recording is playing; under music: whatever the mix says
  const mix = alone ? (radioStatus.get().source === 'recording' || player ? 'off' : s.ambience === 'off' ? 'both' : s.ambience) : s.ambience;
  const want = { rain: mix === 'rain' || mix === 'both', fire: mix === 'fire' || mix === 'both' };
  const level = alone ? 0.55 : 0.5 * s.ambienceVolume ** 2;
  g.ambGain.gain.setTargetAtTime(want.rain || want.fire ? level : 0, ac.currentTime, 0.4);
  for (const k of ['rain', 'fire'] as const) {
    if (want[k] && !layers[k]) layers[k] = ambienceLayer(ac, g.ambGain, k);
    else if (!want[k] && layers[k]) { layers[k]!.stop(); delete layers[k]; }
  }
}

/** Bring the sound in line with the settings. `gesture` is true when called from inside a user gesture. */
export function syncRadio(gesture = false) {
  if (typeof window === 'undefined') return;
  const s = settingsStore.get();
  const st = stationById(s.radioStation);
  if (!radioWanted(s)) {
    if (radioStatus.get().phase !== 'off' || ac) setStatus({ phase: s.radioOn && s.sound ? 'paused' : 'off', station: st.id });
    if (!ac || !g) return;
    g.volume.gain.setTargetAtTime(0, ac.currentTime, 0.15);
    player?.pause();
    clearTimeout(suspendTimer);
    suspendTimer = setTimeout(() => {
      if (!radioWanted(settingsStore.get())) {
        // switched off (not just hidden): let the next switch-on warm up and tune in afresh
        if (!settingsStore.get().radioOn || !settingsStore.get().sound) { stopMusic(0.1); tuned = null; for (const k of ['rain', 'fire'] as const) { layers[k]?.stop(); delete layers[k]; } }
        // the context is shared with the game effects: only sleep it when they can't be heard either
        const now = settingsStore.get();
        if (!now.sound || hidden()) void ac?.suspend().catch(() => {});
      }
    }, 700);
    setMediaState('paused');
    return;
  }
  if (!ac && !gesture && !hasGesture()) { waitForGesture(); return; }
  const a = context();
  if (!a || !g) return;
  clearTimeout(suspendTimer);
  if (a.state !== 'running') {
    void a.resume().then(() => {
      if (radioStatus.get().phase === 'waiting') setStatus({ phase: 'playing' });
      if (radioWanted(settingsStore.get())) syncRadio();
    }).catch(() => {});
    // only a page that has never been tapped needs to wait; otherwise resume() is allowed
    if (a.state === 'suspended' && !gesture && !hasGesture()) waitForGesture();
  }
  const t = a.currentTime;
  const fresh = tuned == null;
  if (fresh) {
    // valves warming: the volume swells in over a second or so
    warmedAt = t;
    setStatus({ phase: 'warming', station: st.id });
    g.volume.gain.cancelScheduledValues(t);
    g.volume.gain.setValueAtTime(0, t);
    g.volume.gain.linearRampToValueAtTime(volumeGain(s.radioVolume, s.radioMuted), t + WARM_S);
    setTimeout(() => { if (radioStatus.get().phase === 'warming') setStatus({ phase: 'playing' }); }, WARM_S * 1000);
  } else if (t - warmedAt > WARM_S) {
    g.volume.gain.setTargetAtTime(volumeGain(s.radioVolume, s.radioMuted), t, 0.08);
  }
  g.lofi.set(effectAmount(s));
  if (band) band.setTrim(bandTrim(SCORES[st.meters[0]]?.style ?? 'jazz', effectAmount(s)));
  if (tuned !== st.id) tune(st, !fresh);
  else if (radioStatus.get().phase === 'paused') { setStatus({ phase: 'playing' }); player?.resume(); }
  syncAmbienceLayers(s, st);
  setMediaState('playing');
}

// ---------- Media Session (lock screen, headphones, car) ----------

function updateMediaSession(st: Station) {
  if (typeof navigator === 'undefined' || !('mediaSession' in navigator) || typeof MediaMetadata === 'undefined') return;
  try {
    navigator.mediaSession.metadata = new MediaMetadata({
      title: st.name, artist: 'The Parlour Wireless', album: 'Parlour Bot',
      artwork: [{ src: 'icons/parlour-512.png', sizes: '512x512', type: 'image/png' }],
    });
  } catch { /* old browsers */ }
}
function setMediaState(state: 'playing' | 'paused') {
  try { if ('mediaSession' in navigator) navigator.mediaSession.playbackState = state; } catch { /* fine */ }
}
function mediaHandlers(update: (p: Partial<Settings>) => void) {
  if (typeof navigator === 'undefined' || !('mediaSession' in navigator)) return;
  const set = (a: MediaSessionAction, h: MediaSessionActionHandler) => { try { navigator.mediaSession.setActionHandler(a, h); } catch { /* unsupported action */ } };
  set('play', () => update({ radioOn: true }));
  set('pause', () => update({ radioOn: false }));
  set('stop', () => update({ radioOn: false }));
  set('nexttrack', () => update({ radioStation: stepStation(stationById(settingsStore.get().radioStation).id, 1) }));
  set('previoustrack', () => update({ radioStation: stepStation(stationById(settingsStore.get().radioStation).id, -1) }));
}

let started = false;
/** Called once at start-up (via startAmbience in main.tsx). */
export function startRadio() {
  if (started || typeof document === 'undefined') return;
  started = true;
  settingsStore.subscribe(() => syncRadio());
  // dip under the big moments only (chimes, fanfares, a shuffle). Dipping under every card and piece made
  // the music pump in and out all through a busy game; the master limiter now keeps the sum clean instead.
  onSound((e) => { const d = duckFor(e.level); if (d > 0) duckRadio(d, Math.max(250, e.duration * 1000)); });
  document.addEventListener('visibilitychange', () => syncRadio());
  void import('@/core/settings').then((m) => mediaHandlers(m.updateSettings));
  const st = stationById(settingsStore.get().radioStation);
  setStatus({ station: st.id });
  updateMediaSession(st);
  syncRadio();
}

/** For tests and the dev page: what the engine is holding. */
export const _debug = () => ({ ac, tuned, band: !!band, player: !!player, layers: Object.keys(layers) });
