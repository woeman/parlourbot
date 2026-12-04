// The hall's wallpaper drifts up at a fraction of the page's speed as you scroll (Will, 4 Dec 2026: "trippy").
//
// How: the wall is painted on a `position: fixed` layer (div.wall-drift, see textures.css) that only ever moves
// by a GPU transform, so nothing restyles or repaints per frame and iOS Safari (which ignores
// background-attachment: fixed) glides too. Where the browser has scroll timelines the compositor drives it with
// no script at all; elsewhere a passive, rAF-throttled scroll listener sets the layer's transform.
// The layer is as tall as the screen plus the whole drift, painted once. Off when reduced motion is on: the wall
// then scrolls with the page.
import { prefersReducedMotion, settingsStore } from '../core/settings';

/** The wall moves at this fraction of the scroll speed. */
export const WALL_RATE = 0.4;
/** How far the layer must travel for a page this tall (the scroll-timeline path drifts over the whole page). */
export function wallTravel(scrollHeight: number, viewport: number, rate = WALL_RATE): number {
  return Math.max(0, Math.round((scrollHeight - viewport) * rate));
}

/** Compositor-driven scroll timelines: Chrome/Edge 115+, Safari 26+. Elsewhere script moves the layer. */
export const cssScrollTimeline = () =>
  typeof CSS !== 'undefined' && !!CSS.supports?.('animation-timeline: scroll()') && !!CSS.supports?.('selector(:has(*))');

let started = false;

export function startWallParallax() {
  if (started || typeof window === 'undefined') return;
  started = true;
  const root = document.documentElement;
  // The layer is its own element, and everything per-frame is set on it alone. (It used to be a pseudo-element
  // fed by custom properties on <html>, which restyled the whole page on every scrolled frame: 13 fps on a phone.)
  const layer = document.createElement('div');
  layer.className = 'wall-drift';
  layer.setAttribute('aria-hidden', 'true');
  document.body.prepend(layer);
  const css = cssScrollTimeline();
  let frame = 0;
  let lastTravel = -1;
  let on = false;
  let ro: ResizeObserver | null = null;

  const paint = () => {
    frame = 0;
    const y = Math.min(lastTravel, Math.round(Math.max(0, window.scrollY) * WALL_RATE)); // no drift in iOS rubber-banding
    layer.style.transform = `translate3d(0, ${-y}px, 0)`;
  };
  const onScroll = () => {
    if (!frame) frame = requestAnimationFrame(paint);
  };
  const measure = () => {
    const t = wallTravel(root.scrollHeight, window.innerHeight);
    if (t !== lastTravel) {
      lastTravel = t;
      layer.style.setProperty('--wall-travel', `${t}px`);
      if (!css && on) paint();
    }
  };
  const sync = () => {
    const want = !prefersReducedMotion();
    if (want === on) return;
    on = want;
    if (on) root.setAttribute('data-parallax', css ? 'css' : 'js');
    else root.removeAttribute('data-parallax');
    if (on) {
      lastTravel = -1;
      measure();
      ro = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(measure) : null;
      ro?.observe(document.getElementById('app') ?? document.body);
      window.addEventListener('resize', measure, { passive: true });
    } else {
      ro?.disconnect();
      ro = null;
      window.removeEventListener('resize', measure);
    }
    if (css) return;
    if (on) {
      window.addEventListener('scroll', onScroll, { passive: true });
      paint();
    } else {
      window.removeEventListener('scroll', onScroll);
      if (frame) cancelAnimationFrame(frame);
      frame = 0;
      layer.style.removeProperty('transform');
    }
  };
  settingsStore.subscribe(sync);
  window.matchMedia?.('(prefers-reduced-motion: reduce)').addEventListener?.('change', sync);
  sync();
}
