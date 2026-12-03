import { useEffect, useRef } from 'preact/hooks';
import { startMansionRain, MANSION_FRAMED, MANSION_NIGHT, type MansionVariant } from './mansionRain';
import { useStore } from '@/core/store';
import { prefersReducedMotion, settingsStore } from '@/core/settings';
import './live-mansion.css';

/** Start the rain on a canvas, still when motion is reduced; restarts if that setting changes. */
function useMansionRain(variant: 'framed' | 'night') {
  const ref = useRef<HTMLCanvasElement>(null);
  const motion = useStore(settingsStore).reducedMotion;
  useEffect(() => {
    const v: MansionVariant = variant === 'night' ? MANSION_NIGHT : MANSION_FRAMED;
    return ref.current ? startMansionRain(ref.current, v, { still: prefersReducedMotion() }) : undefined;
  }, [variant, motion]);
  return ref;
}

/**
 * The crooked-mansion painting with live rain over it.
 * <LiveMansion src="art/scenes/splash.jpg" variant="framed" />   splash screen, Almanac cover
 * <LiveMansion src="art/scenes/night.jpg" variant="night" />     late-night home picture
 * The wrapper fills its parent; give the parent a size. Pass class to add your own layout classes.
 */
export function LiveMansion({ src, variant = 'framed', alt = '', class: cls = '' }: {
  src: string; variant?: 'framed' | 'night'; alt?: string; class?: string;
}) {
  const ref = useMansionRain(variant);
  return (
    <div class={`live-mansion ${cls}`}>
      <img class="live-mansion__img" src={src} alt={alt} decoding="async" />
      <canvas class="live-mansion__rain" ref={ref} aria-hidden="true" />
    </div>
  );
}

/** Which rain variant (if any) belongs over an art file: the mansion painting gets live rain wherever it appears. */
export function mansionVariantFor(path: string | null | undefined): 'framed' | 'night' | null {
  if (!path) return null;
  if (path.endsWith('scenes/night.jpg')) return 'night';
  if (path.endsWith('scenes/splash.jpg') || path.endsWith('almanac/cover.jpg')) return 'framed';
  return null;
}

/** Just the rain canvas, for laying over an existing object-fit: cover image that fills the same box. */
export function MansionRainOverlay({ variant, class: cls = '' }: { variant: 'framed' | 'night'; class?: string }) {
  const ref = useMansionRain(variant);
  return <canvas class={`live-mansion__rain ${cls}`} ref={ref} aria-hidden="true" />;
}
