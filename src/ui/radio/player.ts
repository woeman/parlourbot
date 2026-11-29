/**
 * Plays a station's recordings in shuffled order with crossfades. Each file is fetched whole (so it comes from the
 * service-worker precache when offline, with no range-request trouble on Safari), then played from a blob URL through
 * a MediaElementAudioSourceNode, which streams instead of decoding the whole file into memory.
 * Missing or undecodable files are skipped silently and remembered for the session; when none are left,
 * `onEmpty` is called and the engine falls back to the synthesised band.
 */
import type { Rng } from '@/core/rng';
import { ShuffleQueue } from './shuffle';

export const CROSSFADE_S = 3;
const missing = new Set<string>();
export const knownMissing = (url: string) => missing.has(url);
export const allKnownMissing = (urls: string[]) => urls.every((u) => missing.has(u));

export interface TrackPlayer {
  pause(): void;
  resume(): void;
  stop(fade?: number): void;
}

interface Deck { el: HTMLAudioElement; gain: GainNode; node: MediaElementAudioSourceNode; url: string; index: number }

async function fetchTrack(url: string): Promise<string | null> {
  if (missing.has(url)) return null;
  try {
    const res = await fetch(url);
    const type = res.headers.get('content-type') ?? '';
    // a dev server or a host's 404 page can answer 200 with HTML
    if (!res.ok || /text\/html|json/.test(type)) { missing.add(url); return null; }
    const blob = await res.blob();
    if (blob.size < 2048) { missing.add(url); return null; }
    return URL.createObjectURL(blob);
  } catch {
    missing.add(url);
    return null;
  }
}

export function createTrackPlayer(ac: AudioContext, out: AudioNode, tracks: string[], rng: Rng, onEmpty: () => void, onTrack?: (url: string) => void): TrackPlayer {
  const queue = new ShuffleQueue(tracks.length, rng);
  tracks.forEach((u, i) => missing.has(u) && queue.markMissing(i));
  let current: Deck | null = null;
  let fadingOut: Deck[] = [];
  let stopped = false;
  let paused = false;
  let advancing = false;
  let next: Promise<{ url: string; index: number; blob: string } | null> | null = null;

  const fetchNext = async (): Promise<{ url: string; index: number; blob: string } | null> => {
    for (;;) {
      const i = queue.next();
      if (i == null) return null;
      const blob = await fetchTrack(tracks[i]);
      if (blob) return { url: tracks[i], index: i, blob };
      queue.markMissing(i);
    }
  };

  const release = (d: Deck) => {
    try { d.el.pause(); d.node.disconnect(); d.gain.disconnect(); } catch { /* gone */ }
    URL.revokeObjectURL(d.el.src);
  };

  const advance = async () => {
    if (advancing || stopped) return;
    advancing = true;
    const got = await (next ?? fetchNext());
    next = null;
    advancing = false;
    if (stopped) { if (got) URL.revokeObjectURL(got.blob); return; }
    if (!got) { if (!current) onEmpty(); return; }
    const el = new Audio();
    el.preload = 'auto';
    el.src = got.blob;
    const gain = ac.createGain();
    let node: MediaElementAudioSourceNode;
    try { node = ac.createMediaElementSource(el); } catch { URL.revokeObjectURL(got.blob); queue.markMissing(got.index); void advance(); return; }
    node.connect(gain).connect(out);
    const t = ac.currentTime;
    const first = !current;
    gain.gain.setValueAtTime(first ? 0 : 0.0001, t);
    gain.gain.linearRampToValueAtTime(1, t + (first ? 0.8 : CROSSFADE_S));
    const deck: Deck = { el, gain, node, url: got.url, index: got.index };
    el.onerror = () => {
      missing.add(got.url); queue.markMissing(got.index);
      if (current === deck) { release(deck); current = null; void advance(); }
    };
    el.onended = () => { if (current === deck) { release(deck); current = null; void advance(); } };
    if (current) {
      const old = current;
      old.gain.gain.cancelScheduledValues(t);
      old.gain.gain.setValueAtTime(old.gain.gain.value, t);
      old.gain.gain.linearRampToValueAtTime(0.0001, t + CROSSFADE_S);
      fadingOut.push(old);
      setTimeout(() => { release(old); fadingOut = fadingOut.filter((d) => d !== old); }, CROSSFADE_S * 1000 + 300);
    }
    current = deck;
    onTrack?.(got.url);
    if (!paused) void el.play().catch(() => { /* will retry on resume */ });
  };

  // watch for the end of the current track: preload the next, then crossfade into it
  const poll = setInterval(() => {
    if (!current || paused || stopped) return;
    const { el } = current;
    if (!Number.isFinite(el.duration) || el.duration <= 0) return;
    const left = el.duration - el.currentTime;
    if (left < CROSSFADE_S + 12 && !next) next = fetchNext();
    if (left < CROSSFADE_S + 0.2) void advance();
  }, 250);

  void advance();

  return {
    pause() { paused = true; current?.el.pause(); for (const d of fadingOut) d.el.pause(); },
    resume() { paused = false; void current?.el.play().catch(() => {}); if (!current && !advancing) void advance(); },
    stop(fade = 0.6) {
      if (stopped) return;
      stopped = true;
      clearInterval(poll);
      const t = ac.currentTime;
      for (const d of [current, ...fadingOut]) {
        if (!d) continue;
        d.gain.gain.cancelScheduledValues(t);
        d.gain.gain.setTargetAtTime(0, t, fade / 3);
        setTimeout(() => release(d), fade * 1000 + 400);
      }
      void next?.then((n) => n && URL.revokeObjectURL(n.blob));
      current = null;
    },
  };
}

/** The recordings are Opus in Ogg. Older Safari cannot play them, so those devices keep the placeholder band. */
export function canPlayOpus(): boolean {
  try {
    return typeof Audio !== 'undefined' && new Audio().canPlayType('audio/ogg; codecs=opus') !== '';
  } catch {
    return false;
  }
}

export const LOOP_HOLD_S = [150, 300] as const;
export const LOOP_XFADE_S = 2.5;

/**
 * Seamless ambience loops (13 to 17 s each): decoded into memory and looped sample-accurately, changing to another
 * loop every few minutes with a slow crossfade.
 */
export function createLoopPlayer(ac: AudioContext, out: AudioNode, tracks: string[], rng: Rng, onEmpty: () => void, onTrack?: (url: string) => void): TrackPlayer {
  const queue = new ShuffleQueue(tracks.length, rng);
  tracks.forEach((u, i) => missing.has(u) && queue.markMissing(i));
  const decoded = new Map<number, AudioBuffer>();
  let current: { src: AudioBufferSourceNode; gain: GainNode } | null = null;
  let stopped = false;
  let timer: ReturnType<typeof setTimeout> | undefined;

  const load = async (): Promise<{ i: number; buf: AudioBuffer } | null> => {
    for (;;) {
      const i = queue.next();
      if (i == null) return null;
      const have = decoded.get(i);
      if (have) return { i, buf: have };
      const url = tracks[i];
      try {
        const res = await fetch(url);
        const type = res.headers.get('content-type') ?? '';
        if (!res.ok || /text\/html|json/.test(type)) throw new Error('missing');
        const buf = await ac.decodeAudioData(await res.arrayBuffer());
        decoded.set(i, buf);
        return { i, buf };
      } catch {
        missing.add(url);
        queue.markMissing(i);
      }
    }
  };

  const swap = async () => {
    const got = await load();
    if (stopped) return;
    if (!got) { if (!current) onEmpty(); return; }
    const src = ac.createBufferSource();
    src.buffer = got.buf; src.loop = true;
    const gain = ac.createGain();
    src.connect(gain).connect(out);
    const t = ac.currentTime;
    gain.gain.setValueAtTime(0.0001, t);
    gain.gain.linearRampToValueAtTime(1, t + (current ? LOOP_XFADE_S : 0.8));
    src.start(t);
    if (current) {
      const old = current;
      old.gain.gain.setValueAtTime(old.gain.gain.value, t);
      old.gain.gain.linearRampToValueAtTime(0.0001, t + LOOP_XFADE_S);
      try { old.src.stop(t + LOOP_XFADE_S + 0.1); } catch { /* gone */ }
    }
    current = { src, gain };
    onTrack?.(tracks[got.i]);
    if (queue.alive() > 1) {
      const hold = LOOP_HOLD_S[0] + rng() * (LOOP_HOLD_S[1] - LOOP_HOLD_S[0]);
      timer = setTimeout(() => void swap(), hold * 1000);
    }
  };
  void swap();

  return {
    pause() { /* the engine suspends the context; buffers loop on from where they were */ },
    resume() { /* as above */ },
    stop(fade = 0.6) {
      if (stopped) return;
      stopped = true;
      clearTimeout(timer);
      if (current) {
        const { src, gain } = current;
        gain.gain.cancelScheduledValues(ac.currentTime);
        gain.gain.setTargetAtTime(0, ac.currentTime, fade / 3);
        try { src.stop(ac.currentTime + fade + 0.3); } catch { /* gone */ }
      }
      current = null;
    },
  };
}
