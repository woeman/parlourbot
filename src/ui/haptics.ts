import { settingsStore, prefersReducedMotion } from '@/core/settings';

/**
 * Small vibration patterns paired with key sound effects (see sound.ts), on devices that support
 * navigator.vibrate (most Android phones; iPhones ignore it). Off when Settings > Haptics is off.
 *
 *   tick:   a tiny tap when a piece or tile is placed
 *   double: two quick taps for a capture or a mistake
 *   win:    a short flourish for a win (a single pulse under reduced motion)
 */
export type HapticName = 'tick' | 'double' | 'win';

const PATTERNS: Record<HapticName, number[]> = {
  tick: [8],
  double: [14, 50, 14],
  win: [24, 70, 24, 70, 60],
};

let last = 0;

export function hapticsSupported(): boolean {
  return typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function';
}

/** The pattern that would play, or null when haptics are off or unsupported. Exposed for tests. */
export function hapticPattern(name: HapticName): number[] | null {
  if (!settingsStore.get().haptics || !hapticsSupported()) return null;
  if (name === 'win' && prefersReducedMotion()) return [30];
  return PATTERNS[name];
}

export function haptic(name: HapticName): void {
  const p = hapticPattern(name);
  if (!p) return;
  // A burst of placements (sowing seeds, dealing) should not become a continuous buzz.
  const now = typeof performance !== 'undefined' ? performance.now() : Date.now();
  if (name === 'tick' && now - last < 60) return;
  last = now;
  try {
    navigator.vibrate(p);
  } catch {
    /* a nicety; never break the game */
  }
}
