/**
 * Optional artwork: every file under public/art/ may or may not exist yet. We find out by loading it, once,
 * and remember the answer for the rest of the session, so a missing file costs one 404 per page load at most.
 * Probes are lazy (only for slots near the screen), de-duplicated and run a few at a time.
 */
import { useEffect, useRef, useState } from 'preact/hooks';

type Status = 'ok' | 'missing';
const known = new Map<string, Status>();
const inflight = new Map<string, Promise<Status>>();
const waiting: (() => void)[] = [];
let running = 0;
const MAX_PARALLEL = 4;

export const artStatus = (path: string): Status | undefined => known.get(path);
export function markArt(path: string, s: Status) {
  known.set(path, s);
}

function pump() {
  while (running < MAX_PARALLEL && waiting.length) {
    running++;
    waiting.shift()!();
  }
}

/** Load a file once; resolves 'ok' or 'missing'. */
export function probeArt(path: string): Promise<Status> {
  const k = known.get(path);
  if (k) return Promise.resolve(k);
  let p = inflight.get(path);
  if (p) return p;
  p = new Promise<Status>((resolve) => {
    waiting.push(() => {
      const img = new Image();
      img.decoding = 'async';
      const done = (s: Status) => {
        known.set(path, s);
        inflight.delete(path);
        running--;
        resolve(s);
        pump();
      };
      img.onload = () => done(img.naturalWidth > 0 ? 'ok' : 'missing');
      img.onerror = () => done('missing');
      img.src = path;
    });
    pump();
  });
  inflight.set(path, p);
  return p;
}

/** First path in the chain whose file exists, as far as we know without loading anything. */
export function firstKnown(paths: string[]): { path: string | null; pending: string | null } {
  for (const p of paths) {
    const s = known.get(p);
    if (s === 'ok') return { path: p, pending: null };
    if (s !== 'missing') return { path: null, pending: p };
  }
  return { path: null, pending: null };
}

/**
 * Resolve a chain of candidate files to the first one that exists (or null: use the drawn fallback).
 * With `lazy`, nothing loads until the element in `ref` comes near the viewport.
 */
export function useArtChain(paths: string[], opts: { lazy?: boolean; ref?: { current: Element | null } } = {}): string | null {
  const key = paths.join('|');
  const [, bump] = useState(0);
  const [near, setNear] = useState(!opts.lazy);
  const r = firstKnown(paths);
  useEffect(() => {
    if (near || !opts.ref) return;
    const el = opts.ref.current;
    if (!el || typeof IntersectionObserver === 'undefined') { setNear(true); return; }
    const io = new IntersectionObserver((es) => { if (es.some((e) => e.isIntersecting)) { setNear(true); io.disconnect(); } }, { rootMargin: '300px' });
    io.observe(el);
    return () => io.disconnect();
  }, [near, key]);
  const alive = useRef(true);
  useEffect(() => () => { alive.current = false; }, []);
  useEffect(() => {
    if (!near || !r.pending) return;
    probeArt(r.pending).then(() => alive.current && bump((n) => n + 1));
  }, [near, key, r.pending]);
  return r.path;
}
