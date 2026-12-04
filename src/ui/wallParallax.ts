// The hall's wallpaper drifts up at a fraction of the page's speed as you scroll (Will, 4 Dec 2026: "trippy").
//
// How: the wall is painted on a viewport-sized `position: fixed` layer (.screen:not([data-room])::before in
// textures.css) that is a little taller than the screen. Scrolling only moves that layer with a GPU transform,
// so nothing repaints per frame and iOS Safari (which ignores background-attachment: fixed) glides too. Once the
// layer has slid by its spare height, the pattern itself is shifted by the same amount (one repaint) and the
// layer jumps back, which looks identical. Off when reduced motion is on: the wall then scrolls with the page.
import { prefersReducedMotion, settingsStore } from '../core/settings';

/** The wall moves at this fraction of the scroll speed. */
export const WALL_RATE = 0.4;
/** Spare height of the wall layer, px. Must match --wall-slack in textures.css. */
export const WALL_SLACK = 480;

/** For a scroll position: how far to slide the layer (`move`, 0..slack) and how far the pattern is shifted (`base`). */
export function wallShift(scrollY: number, rate = WALL_RATE, slack = WALL_SLACK): { move: number; base: number } {
  const offset = Math.max(0, scrollY) * rate;
  const base = Math.floor(offset / slack) * slack;
  return { move: offset - base, base };
}

let started = false;

export function startWallParallax() {
  if (started || typeof window === 'undefined') return;
  started = true;
  const root = document.documentElement;
  let frame = 0;
  let lastBase = NaN;
  let on = false;

  const paint = () => {
    frame = 0;
    const { move, base } = wallShift(window.scrollY);
    root.style.setProperty('--wall-move', `${-move}px`);
    if (base !== lastBase) {
      lastBase = base;
      root.style.setProperty('--wall-base', `${-base}px`);
    }
  };
  const onScroll = () => {
    if (!frame) frame = requestAnimationFrame(paint);
  };
  const sync = () => {
    const want = !prefersReducedMotion();
    if (want === on) return;
    on = want;
    root.toggleAttribute('data-parallax', on);
    if (on) {
      window.addEventListener('scroll', onScroll, { passive: true });
      lastBase = NaN;
      paint();
    } else {
      window.removeEventListener('scroll', onScroll);
      if (frame) cancelAnimationFrame(frame);
      frame = 0;
    }
  };
  settingsStore.subscribe(sync);
  window.matchMedia?.('(prefers-reduced-motion: reduce)').addEventListener?.('change', sync);
  sync();
}
