/**
 * Ducking hook for game sound effects. Tiny on purpose (no audio code), so src/ui/sound.ts can import it freely:
 *
 *   import { duck } from '@/ui/radio/duck';
 *   duck();            // dip the radio for a moment under a chime or a win fanfare
 *   duck(0.6, 900);    // deeper (0..1) and longer (ms)
 *
 * Does nothing while the radio is off.
 */
type Listener = (depth: number, ms: number) => void;
let listener: Listener | null = null;

export function duck(depth = 0.45, ms = 500): void {
  try { listener?.(Math.max(0, Math.min(0.95, depth)), Math.max(50, ms)); } catch { /* never break a game for the radio */ }
}

/** The radio engine registers here. */
export function onDuck(l: Listener | null) { listener = l; }
