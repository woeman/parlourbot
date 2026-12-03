/**
 * What keeps the home-screen Podrick alive: which hand-made clip he plays next, and when. Pure (no three.js, no DOM).
 *
 * He always breathes (Idle_Breathe loops underneath). Every FLOURISH_MIN..FLOURISH_MAX seconds he does a small
 * idle flourish, never the same one twice running. He bows the first time he is seen in a visit, welcomes you back
 * after that, cheers after a recent win and sighs or shakes his head after a recent loss. A tap gets a random
 * gesture; pointing at a room gets a Welcome or a Wave.
 */
export const BASE_CLIP = 'Idle_Breathe';
/** quiet things he does on his own, with how often (Will asked for more drumming, muttering, eye rolls and sighs) */
export const IDLE_WEIGHTS: Readonly<Record<string, number>> = {
  Wing_Drum: 3, Mutter: 3, Eye_Roll: 3, Sigh: 3,
  Idle_Sway: 2, Monocle_Adjust: 2, Look_Around: 2, Side_Drum: 2, Tut_Tut: 2, Harrumph: 2,
  Foot_Tap: 1, Nod: 1, Puff_Chest: 1, Head_Shake_Slow: 1, Yawn: 1, Check_Watch: 1, Scoff: 1, Ponder: 1, Shrug: 1,
};
export const IDLE_FLOURISHES = Object.keys(IDLE_WEIGHTS);
/** everything a tap may produce */
export const TAP_GESTURES = ['Wave', 'Bow', 'Cheer', 'Shrug', 'Puff_Chest', 'Monocle_Adjust', 'Head_Shake', 'Nod', 'Welcome', 'Sigh', 'Eye_Roll', 'Scoff', 'Harrumph', 'Tut_Tut'] as const;
/** left alone this long (s), he nods off once; a tap while he dozes makes him start */
export const DOZE_AFTER = 30;
export const DOZE_CLIP = 'Doze';
export const DOZE_SECONDS = 4.5;
export const STARTLE_CLIP = 'Startle';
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

/** a weighted pick from `names` (weights from IDLE_WEIGHTS, default 1), avoiding `prev` when there is any choice */
export function pickWeighted(names: readonly string[], prev: string | null, rng: Rng, weights: Readonly<Record<string, number>> = IDLE_WEIGHTS): string {
  const pool = names.length > 1 && prev ? names.filter((x) => x !== prev) : names;
  const total = pool.reduce((t, n) => t + (weights[n] ?? 1), 0);
  let r = rng() * total;
  for (const n of pool) {
    r -= weights[n] ?? 1;
    if (r < 0) return n;
  }
  return pool[pool.length - 1];
}

/** the next idle flourish: a doze after a long quiet stretch (once per stretch), otherwise a weighted pick */
export function nextIdle(o: { names: readonly string[]; prev: string | null; quietFor: number; dozedThisStretch: boolean; canDoze: boolean }, rng: Rng): string {
  if (o.canDoze && !o.dozedThisStretch && o.quietFor >= DOZE_AFTER) return DOZE_CLIP;
  return pickWeighted(o.names, o.prev, rng);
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
