/**
 * One-shot gestures for whichever Podrick is speaking in the dock (the 3D tutor if he is up; the 2D one ignores
 * them). Tutorials cue 'nod' when a step is done, 'wag' at a wrong move, 'think' when a hint is asked for.
 * Kept free of three.js so anything can import it.
 */
import type { Gesture } from './3d/gestures';

type Fn = (g: Gesture) => void;
const subs = new Set<Fn>();

export function cueTutor(g: Gesture) {
  subs.forEach((f) => f(g));
}
export function onTutorCue(fn: Fn) {
  subs.add(fn);
  return () => {
    subs.delete(fn);
  };
}
