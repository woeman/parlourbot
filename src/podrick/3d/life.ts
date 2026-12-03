/**
 * What keeps the home-screen Podrick alive: which hand-made clip he plays next, and when. Pure (no three.js, no DOM).
 *
 * He always breathes (Idle_Breathe loops underneath). Every FLOURISH_MIN..FLOURISH_MAX seconds he does a small
 * idle flourish, never the same one twice running. He bows the first time he is seen in a visit, welcomes you back
 * after that, cheers after a recent win and sighs or shakes his head after a recent loss. A tap gets a random
 * gesture; pointing at a room gets a Welcome or a Wave.
 */
export const BASE_CLIP = 'Idle_Breathe';
/** quiet things he does on his own */
export const IDLE_FLOURISHES = ['Idle_Sway', 'Monocle_Adjust', 'Look_Around', 'Sigh', 'Foot_Tap', 'Nod', 'Puff_Chest'] as const;
/** everything a tap may produce */
export const TAP_GESTURES = ['Wave', 'Bow', 'Cheer', 'Shrug', 'Puff_Chest', 'Monocle_Adjust', 'Head_Shake', 'Nod', 'Welcome', 'Sigh'] as const;
export const ROOM_GESTURES = ['Welcome', 'Wave'] as const;
export const FLOURISH_MIN = 6;
export const FLOURISH_MAX = 12;
/** a result this recent (ms) still colours his greeting */
export const RECENT_MS = 15 * 60 * 1000;

export type Rng = () => number;

/** pick from `list`, avoiding `prev` when there is any choice */
export function pickFrom<T extends string>(list: readonly T[], prev: string | null, rng: Rng): T {
  const pool = list.length > 1 && prev ? list.filter((x) => x !== prev) : list;
  return pool[Math.min(pool.length - 1, Math.floor(rng() * pool.length))];
}

/** seconds until the next idle flourish */
export const flourishDelay = (rng: Rng) => FLOURISH_MIN + rng() * (FLOURISH_MAX - FLOURISH_MIN);

export interface LastResult {
  outcome: 'win' | 'loss' | 'draw' | 'abandon';
  at: number;
}

/** the greeting when the home screen opens */
export function openingClip(o: { seenThisVisit: boolean; last: LastResult | null; now: number }, rng: Rng): string {
  if (o.last && o.now - o.last.at < RECENT_MS) {
    if (o.last.outcome === 'win') return 'Cheer';
    if (o.last.outcome === 'loss') return rng() < 0.5 ? 'Sigh' : 'Head_Shake';
  }
  return o.seenThisVisit ? 'Welcome' : 'Bow';
}

/** only the clips the model has: unknown names are dropped, so a different GLB degrades quietly */
export function available<T extends string>(list: readonly T[], has: (name: string) => boolean): T[] {
  return list.filter(has);
}
