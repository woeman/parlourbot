/**
 * A tiny, three.js-free channel to the home Podrick, so the rest of the app can prompt a gesture without loading
 * 3D code: `cuePodrick('room')` when a room is pointed at. Also remembers the last result for his greeting.
 */
import { onResult } from '@/core/profiles';
import type { LastResult } from './life';

export type Cue = 'room' | 'tap';
const listeners = new Set<(c: Cue) => void>();
export function cuePodrick(c: Cue) {
  for (const f of listeners) f(c);
}
export function onPodrickCue(f: (c: Cue) => void): () => void {
  listeners.add(f);
  return () => listeners.delete(f);
}

let last: LastResult | null = null;
let seen = false;
onResult((e) => { last = { outcome: e.input.outcome, at: Date.now() }; });
/** the last finished game this visit, and whether he has already greeted you this visit (marks it so) */
export function greetingContext(): { last: LastResult | null; seenThisVisit: boolean } {
  const out = { last, seenThisVisit: seen };
  seen = true;
  last = null;
  return out;
}
