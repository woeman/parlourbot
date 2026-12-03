/**
 * Card motion helpers (shared by every Card Table game). All respect reduced motion.
 *
 * 1) FLIP movement: cards glide from where they were to where the new render put them.
 *
 *    const boardRef = useRef<HTMLDivElement>(null);
 *    const flip = useFlip(boardRef);           // after every render, moved [data-flip-id] elements animate
 *    ...
 *    // when a drag ends, the dragged cards are wherever the finger left them: record that first,
 *    // so they glide from the drop point instead of from their old pile.
 *    flip.capture();  setState(next);
 *
 *    PlayingCard puts data-flip-id={card.id} on its root, so cards are tracked automatically.
 *    Options: { duration = 220, easing, selector = '[data-flip-id]', disabled }.
 *    flip.skipNext() suppresses animation for the next render (e.g. after a resize or a new deal).
 *
 * 2) bounceCascade(elements, opts): the classic end-of-solitaire celebration. Each element is cloned
 *    into a fixed overlay and bounces off the bottom of the screen with a short fading trail.
 *    The originals are hidden as their copies leave (hideSource, default true) and stay hidden until stop().
 *    Returns { done: Promise, stop() }: done resolves when the last card has left (at once with reduced motion).
 *
 * Elements are measured relative to the container, so page scrolling never triggers stray animations.
 */
import { useLayoutEffect, useRef } from 'preact/hooks';
import type { RefObject } from 'preact';
import { prefersReducedMotion } from '@/core/settings';

type Rect = { x: number; y: number };

export function snapshot(root: Element, selector = '[data-flip-id]'): Map<string, Rect> {
  const base = root.getBoundingClientRect();
  const out = new Map<string, Rect>();
  root.querySelectorAll<HTMLElement>(selector).forEach((el) => {
    const id = el.getAttribute('data-flip-id');
    if (!id) return;
    const r = el.getBoundingClientRect();
    out.set(id, { x: r.left - base.left, y: r.top - base.top });
  });
  return out;
}

export interface FlipOptions {
  duration?: number;
  easing?: string;
  selector?: string;
  disabled?: boolean;
}

export interface FlipHandle {
  /** Measure the current on-screen positions now (call before a state change, e.g. at drag end). */
  capture(): void;
  /** Don't animate the next render. */
  skipNext(): void;
}

export function useFlip(ref: RefObject<HTMLElement | null>, opts: FlipOptions = {}): FlipHandle {
  const { duration = 220, easing = 'cubic-bezier(.25,.8,.35,1)', selector = '[data-flip-id]', disabled } = opts;
  const prev = useRef<Map<string, Rect>>(new Map());
  const captured = useRef(false);
  const skip = useRef(false);
  const handle = useRef<FlipHandle>({
    capture() {
      const root = ref.current;
      if (!root) return;
      prev.current = snapshot(root, selector);
      captured.current = true;
    },
    skipNext() {
      skip.current = true;
    },
  });
  useLayoutEffect(() => {
    const root = ref.current;
    if (!root) return;
    const els = root.querySelectorAll<HTMLElement>(selector);
    const base = root.getBoundingClientRect();
    // A render can land mid-glide (a resize, a Podrick remark, a timer). Remember where each gliding
    // card is on screen right now, so it carries on from there instead of snapping to its new spot.
    const inFlight = new Map<string, { at: Rect; left: number }>();
    if (!captured.current) {
      els.forEach((el) => {
        const running = el.getAnimations?.().filter((a) => a.id === 'pc-flip') ?? [];
        if (!running.length) return;
        const id = el.getAttribute('data-flip-id');
        if (id && !el.hasAttribute('data-dragging')) {
          const r = el.getBoundingClientRect();
          const t = Number(running[0].currentTime ?? 0);
          inFlight.set(id, { at: { x: r.left - base.left, y: r.top - base.top }, left: Math.max(0, duration - t) });
        }
        running.forEach((a) => a.cancel());
      });
    }
    captured.current = false;
    const next = new Map<string, Rect>();
    const animate = !disabled && !skip.current && !prefersReducedMotion() && typeof Element !== 'undefined' && 'animate' in Element.prototype;
    skip.current = false;
    els.forEach((el) => {
      const id = el.getAttribute('data-flip-id');
      if (!id || el.hasAttribute('data-dragging')) return;
      const r = el.getBoundingClientRect();
      const now = { x: r.left - base.left, y: r.top - base.top };
      next.set(id, now);
      const fly = inFlight.get(id);
      const p = fly?.at ?? prev.current.get(id);
      if (!animate || !p) return;
      const dx = p.x - now.x;
      const dy = p.y - now.y;
      if (Math.abs(dx) < 1 && Math.abs(dy) < 1) return;
      // same target as before: finish the glide in the time it had left; a new target gets a full glide
      const old = prev.current.get(id);
      const sameTarget = fly && old && Math.abs(old.x - now.x) < 1 && Math.abs(old.y - now.y) < 1;
      const ms = sameTarget ? Math.max(60, fly.left) : duration;
      // lift the card above the rest while it moves; z-index lives in the keyframes so nothing needs restoring
      const a = el.animate([
        { transform: `translate(${dx}px, ${dy}px)`, zIndex: 400 },
        { transform: 'translate(0, 0)', zIndex: 400 },
      ], { duration: ms, easing: sameTarget ? 'cubic-bezier(.2,.6,.35,1)' : easing });
      a.id = 'pc-flip';
    });
    prev.current = next;
  });
  return handle.current;
}

export interface CascadeHandle {
  done: Promise<void>;
  stop(): void;
}

/** Bounce copies of `elements` across the screen (classic solitaire win). */
export function bounceCascade(elements: HTMLElement[], opts: { stagger?: number; trail?: number; hideSource?: boolean } = {}): CascadeHandle {
  if (prefersReducedMotion() || typeof document === 'undefined' || !elements.length || !('animate' in Element.prototype)) {
    return { done: Promise.resolve(), stop() {} };
  }
  const { stagger = 140, trail = 4, hideSource = true } = opts;
  const timers: number[] = [];
  const layer = document.createElement('div');
  layer.setAttribute('aria-hidden', 'true');
  layer.style.cssText = 'position:fixed;inset:0;pointer-events:none;z-index:900;overflow:hidden';
  document.body.appendChild(layer);
  const W = window.innerWidth;
  const H = window.innerHeight;
  const anims: Animation[] = [];
  let stopped = false;
  elements.forEach((src, i) => {
    const r = src.getBoundingClientRect();
    // simple physics: horizontal drift, gravity, bounces losing energy at the bottom
    const dir = (i % 2 ? -1 : 1) * (0.6 + ((i * 37) % 10) / 10);
    let x = r.left, y = r.top, vx = dir * 5.5, vy = -2 - ((i * 13) % 5);
    const frames: Keyframe[] = [];
    for (let t = 0; t < 140; t++) {
      frames.push({ transform: `translate(${x - r.left}px, ${y - r.top}px)` });
      vy += 0.7;
      x += vx;
      y += vy;
      if (y + r.height > H) { y = H - r.height; vy = -vy * 0.72; }
      if (x < -r.width - 10 || x > W + 10) break;
    }
    const dur = frames.length * 16;
    if (hideSource) timers.push(window.setTimeout(() => { src.style.visibility = 'hidden'; }, i * stagger));
    for (let k = trail; k >= 0; k--) {
      const c = src.cloneNode(true) as HTMLElement;
      c.removeAttribute('data-flip-id');
      c.removeAttribute('data-tut');
      c.style.cssText = `position:fixed;left:${r.left}px;top:${r.top}px;width:${r.width}px;height:${r.height}px;margin:0;opacity:0;--card-w:${r.width}px`;
      layer.appendChild(c);
      const a = c.animate(frames.map((f, j) => ({ ...f, opacity: j === frames.length - 1 ? 0 : k ? 0.55 - k * 0.1 : 1 })), {
        duration: dur, delay: i * stagger + k * 45, easing: 'linear', fill: 'both',
      });
      anims.push(a);
    }
  });
  const restore = () => { timers.forEach(clearTimeout); if (hideSource) elements.forEach((el) => { el.style.visibility = ''; }); };
  const done = Promise.all(anims.map((a) => a.finished.catch(() => undefined))).then(() => { layer.remove(); });
  return {
    done,
    stop() {
      if (stopped) return;
      stopped = true;
      anims.forEach((a) => a.cancel());
      layer.remove();
      restore();
    },
  };
}
