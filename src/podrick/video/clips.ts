/**
 * The filmed Podrick: which clip he plays next, and when. Pure (no DOM), so it is testable.
 *
 * The clips are Will's Veo films of Podrick on green, keyed and packed by tools/podrick-video (colour on top,
 * alpha underneath, one H.264 MP4 each, in public/art/podrick/video/). Every gesture starts and ends on the
 * idle loop's first frame, so the player can cut between them with a short crossfade.
 */
import { pickFrom, pickWeighted, RECENT_MS, DOZE_AFTER, type LastResult, type Rng } from '../3d/life';

export type ClipId = 'idle' | 'bow' | 'wave' | 'eyeroll' | 'tea' | 'doze' | 'sigh' | 'clap';

/** every gesture that ships. Tea is left out: Will's take morphs half-way and ends still holding the cup. */
export const GESTURES: readonly ClipId[] = ['bow', 'wave', 'eyeroll', 'doze', 'sigh', 'clap'];
export const clipPath = (c: ClipId) => `art/podrick/video/${c}.mp4`;

/** what he does on his own, and how often (eye rolls and sighs, as requested) */
export const IDLE_WEIGHTS: Readonly<Record<string, number>> = { eyeroll: 3, sigh: 3, bow: 1, clap: 1, wave: 1 };
export const IDLE_GESTURES = Object.keys(IDLE_WEIGHTS) as ClipId[];
export const TAP_GESTURES: readonly ClipId[] = ['bow', 'wave', 'eyeroll', 'sigh', 'clap'];
export const ROOM_GESTURE: ClipId = 'wave';
export const DOZE: ClipId = 'doze';
/** seconds of plain breathing between one gesture ending and the next starting on its own */
export const GAP_MIN = 7;
export const GAP_MAX = 14;
export const gapAfter = (rng: Rng) => GAP_MIN + rng() * (GAP_MAX - GAP_MIN);

/** the greeting when the home screen opens */
export function openingGesture(o: { seenThisVisit: boolean; last: LastResult | null; now: number }): ClipId {
  if (o.last && o.now - o.last.at < RECENT_MS) {
    if (o.last.outcome === 'win') return 'clap';
    if (o.last.outcome === 'loss') return 'sigh';
  }
  return o.seenThisVisit ? 'wave' : 'bow';
}

/** the next gesture of his own accord: a doze after a long quiet stretch (once per stretch), else a weighted pick */
export function nextGesture(o: { have: readonly ClipId[]; prev: ClipId | null; quietFor: number; dozedThisStretch: boolean }, rng: Rng): ClipId | null {
  if (o.have.includes(DOZE) && !o.dozedThisStretch && o.quietFor >= DOZE_AFTER) return DOZE;
  const pool = IDLE_GESTURES.filter((c) => o.have.includes(c));
  return pool.length ? (pickWeighted(pool, o.prev, rng, IDLE_WEIGHTS) as ClipId) : null;
}

/** a tap: something random that he has, never the same twice running */
export function tapGesture(have: readonly ClipId[], prev: ClipId | null, rng: Rng): ClipId | null {
  const pool = TAP_GESTURES.filter((c) => have.includes(c));
  return pool.length ? pickFrom(pool, prev, rng) : null;
}

/** crossfade weight of the gesture over the idle loop, `t` seconds into a gesture lasting `dur` */
export const FADE_IN = 0.22;
export const FADE_OUT = 0.18;
export function gestureMix(t: number, dur: number): number {
  if (!(dur > 0) || t <= 0) return 0;
  const inW = Math.min(1, t / FADE_IN);
  const outW = Math.min(1, Math.max(0, (dur - t) / FADE_OUT));
  return Math.min(inW, outW);
}
