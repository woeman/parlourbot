import { useEffect } from 'preact/hooks';
import type { RefObject } from 'preact';
import { useStore } from '@/core/store';
import { prefersReducedMotion, settingsStore } from '@/core/settings';
import { weatherNow } from './storm';

/**
 * Light SVG/HTML elements with the shared storm's lightning: each ref's opacity follows the flash, times its max.
 * For drawn scenes that show the same weather as the mansion pictures (the parlour window). Nothing under reduced
 * motion; pauses with the tab.
 */
export function useStormFlash(targets: [RefObject<Element | null>, number][]) {
  const motion = useStore(settingsStore).reducedMotion;
  useEffect(() => {
    if (prefersReducedMotion()) return;
    let raf = 0, last = -1;
    const tick = () => {
      raf = requestAnimationFrame(tick);
      if (document.hidden) return;
      const f = Math.round(weatherNow().flash * 100) / 100;
      if (f === last) return;
      last = f;
      for (const [ref, max] of targets) (ref.current as SVGElement | HTMLElement | null)?.style.setProperty('opacity', String(f * max));
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [motion]);
}
