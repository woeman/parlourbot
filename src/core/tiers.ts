/**
 * Ranking tiers: every game gets a below-stairs rank for each profile, from Scullery Hand to
 * Grand Pigeon of the House. Pure functions of a profile's data and the game definitions; see docs/TIERS.md.
 *
 * Rated games (bots, Glicko-2) rank by rating, gated by games played and rating deviation (RD).
 * Unrated games (puzzles, solitaire, cash tables) rank by "service points": wins weighted by difficulty,
 * daily puzzles, streaks and difficulties cleared, with mastery gates on the top two tiers.
 */
import type { GameDef } from './registry';
import type { GameStats, ProfileData } from './profiles';

export type TierId = 'scullery' | 'footman' | 'under-butler' | 'butler' | 'head-butler' | 'majordomo' | 'grand-pigeon';

export interface TierDef {
  id: TierId;
  /** 0 (lowest) to 6 */
  index: number;
  name: string;
  /** the glum note on promotion */
  line: string;
}

export const TIERS: TierDef[] = [
  { id: 'scullery', index: 0, name: 'Scullery Hand', line: 'Welcome below stairs. Mind the potatoes.' },
  { id: 'footman', index: 1, name: 'Footman', line: 'Congratulations. You may now carry things.' },
  { id: 'under-butler', index: 2, name: 'Under-Butler', line: 'Above the spoons. Beneath everyone else.' },
  { id: 'butler', index: 3, name: 'Butler', line: 'You may now sigh professionally.' },
  { id: 'head-butler', index: 4, name: 'Head Butler', line: 'The silver fears you. Nobody else does.' },
  { id: 'majordomo', index: 5, name: 'Majordomo', line: 'All the keys. None of the doors lead out.' },
  { id: 'grand-pigeon', index: 6, name: 'Grand Pigeon of the House', line: 'The summit. The view is mostly rain.' },
];
export const TOP_TIER = TIERS.length - 1;
export const tierAt = (i: number): TierDef => TIERS[Math.max(0, Math.min(TOP_TIER, Math.round(i)))];

// ---------------- rated games ----------------

/** Rating needed for each tier, and the games / RD it takes before that tier counts. */
export const RATED_THRESHOLDS: { rating: number; minGames: number; maxRd: number }[] = [
  { rating: -Infinity, minGames: 0, maxRd: Infinity }, // Scullery Hand
  { rating: 800, minGames: 1, maxRd: Infinity }, // Footman
  { rating: 1050, minGames: 3, maxRd: Infinity }, // Under-Butler
  { rating: 1300, minGames: 5, maxRd: 150 }, // Butler
  { rating: 1550, minGames: 10, maxRd: 110 }, // Head Butler
  { rating: 1800, minGames: 20, maxRd: 90 }, // Majordomo
  { rating: 2000, minGames: 30, maxRd: 80 }, // Grand Pigeon
];
/** A rated tier is kept until the rating falls this far below its threshold (gentle demotion). */
export const DEMOTION_GRACE = 75;

// ---------------- points games ----------------

/** Service points needed for each tier. */
export const POINT_THRESHOLDS = [0, 10, 100, 300, 700, 1500, 3000];
export const POINTS = {
  /** per win, times the difficulty weight (1 easiest .. 4 hardest) */
  win: 10,
  /** per daily puzzle finished (on top of its win) */
  daily: 15,
  /** per day of the best daily streak, capped */
  dailyStreakDay: 10,
  dailyStreakCap: 30,
  /** per win of the best winning streak, capped */
  streakWin: 5,
  streakCap: 20,
  /** per difficulty cleared (a best time or score set), times its weight */
  cleared: 25,
};
/** Mastery gates for unrated games. */
export const POINT_GATES = {
  /** Majordomo: at least one win at a hard difficulty (weight 3 or more) */
  majordomoWeight: 3,
  /** Grand Pigeon: a win at the hardest difficulty, and a 10-win streak or a 14-day daily streak */
  grandStreak: 10,
  grandDailyStreak: 14,
};

const SKIP = /^(custom|default)$/;

/** Difficulty ids in order, easiest first, without 'custom'. */
function levels(def: GameDef | undefined): string[] {
  return (def?.difficulties ?? []).map((d) => d.id).filter((id) => !SKIP.test(id));
}

/** Weight of a difficulty key: 1 (easiest) to 4 (hardest). Unknown keys weigh 1, single-level games 2. */
export function difficultyWeight(def: GameDef | undefined, key: string | undefined): number {
  const ids = levels(def);
  const k = key ?? 'default';
  let w = 1;
  // daily/practice games (Inkwell): the daily counts double
  if (ids.includes('daily') && ids.includes('practice')) w = k === 'daily' ? 2 : 1;
  else {
    const i = ids.indexOf(k);
    if (ids.length === 1) w = i === 0 || k === 'default' ? 2 : 1;
    else if (i >= 0) w = 1 + (3 * i) / (ids.length - 1);
  }
  if (/hard|expert/.test(k)) w = Math.max(w, 3);
  return Math.round(w * 4) / 4;
}

function topKey(def: GameDef | undefined): string | null {
  const ids = levels(def).filter((id) => id !== 'practice');
  return ids.length ? ids[ids.length - 1] : null;
}

export interface PointsBreakdown {
  wins: number;
  daily: number;
  streaks: number;
  cleared: number;
  total: number;
  /** heaviest difficulty weight with a win */
  bestWeight: number;
  /** won at the hardest level (or at all, for single-level games) */
  topCleared: boolean;
}

/** Service points for an unrated game. Wins come from the result log by difficulty; older wins count at weight 1. */
export function pointsFor(def: GameDef | undefined, gameId: string, d: ProfileData): PointsBreakdown {
  const s: Partial<GameStats> = d.games[gameId] ?? {};
  const log = (d.log ?? []).filter((e) => e.g === gameId && e.o === 'win');
  let wins = 0, bestWeight = 0;
  const wonKeys = new Set<string>();
  for (const e of log) {
    const w = difficultyWeight(def, e.d);
    wins += w;
    bestWeight = Math.max(bestWeight, w);
    wonKeys.add(e.d ?? 'default');
  }
  const unlogged = Math.max(0, (s.won ?? 0) - log.length);
  wins += unlogged;
  if (unlogged) bestWeight = Math.max(bestWeight, 1);
  const keys = new Set([...Object.keys(s.bestTimes ?? {}), ...Object.keys(s.bestScores ?? {})]);
  // a best time is only set by a win, so it also proves a difficulty was won
  for (const k of Object.keys(s.bestTimes ?? {})) { wonKeys.add(k); bestWeight = Math.max(bestWeight, difficultyWeight(def, k)); }
  let cleared = 0;
  for (const k of keys) cleared += difficultyWeight(def, k);
  const dr = d.daily?.[gameId];
  const dailyDone = dr ? Object.values(dr.history ?? {}).filter((h) => h.outcome === 'win').length : 0;
  const daily = dailyDone * POINTS.daily + Math.min(POINTS.dailyStreakCap, dr?.bestStreak ?? 0) * POINTS.dailyStreakDay;
  const streaks = Math.min(POINTS.streakCap, s.bestStreak ?? 0) * POINTS.streakWin;
  const top = topKey(def);
  const topCleared = top == null ? (s.won ?? 0) > 0 : wonKeys.has(top) || (top === 'daily' && (dr?.bestStreak ?? 0) > 0);
  const w = Math.round(wins * POINTS.win);
  const c = Math.round(cleared * POINTS.cleared);
  return { wins: w, daily, streaks, cleared: c, total: w + daily + streaks + c, bestWeight, topCleared };
}

// ---------------- the tier of one game ----------------

export interface TierInfo {
  gameId: string;
  /** 0..6 */
  tier: number;
  method: 'rated' | 'points';
  /** rating (rated) or service points (points) */
  value: number;
  /** played at least one game */
  played: boolean;
  /** next tier, unless at the top */
  next: number | null;
  /** 0..1 progress towards the next tier's number */
  progress: number;
  /** what the number still needs, e.g. "112 rating points" */
  toGo: string;
  /** what else holds the next tier back (games, RD, mastery), if anything */
  gate: string | null;
}

/** Is this game ranked by rating for this profile? */
export function isRated(def: GameDef | undefined, gameId: string, d: ProfileData): boolean {
  return !!(def?.bots?.length || d.ratings?.[gameId]);
}

function ratedTier(rating: number, games: number, rd: number): number {
  let t = 0;
  for (let i = 1; i < RATED_THRESHOLDS.length; i++) {
    const th = RATED_THRESHOLDS[i];
    if (rating >= th.rating && games >= th.minGames && rd <= th.maxRd) t = i; else break;
  }
  return t;
}

/**
 * A game's tier for one profile. `peak` is the highest tier already reached (ProfileData.tierPeak):
 * a rated tier is kept while the rating stays within DEMOTION_GRACE of that tier's threshold.
 */
export function tierFor(def: GameDef | undefined, gameId: string, d: ProfileData, peak = 0): TierInfo {
  const played = (d.games[gameId]?.played ?? 0) > 0;
  if (isRated(def, gameId, d)) {
    const g = d.ratings?.[gameId];
    const rating = g?.rating ?? 1500, rd = g?.rd ?? 350, games = g?.games ?? 0;
    let tier = g ? ratedTier(rating, games, rd) : 0;
    if (g && peak > tier) {
      // gentle: hold the peak tier (gates were already met) until the rating clearly slips
      for (let p = Math.min(peak, TOP_TIER); p > tier; p--) {
        if (rating >= RATED_THRESHOLDS[p].rating - DEMOTION_GRACE) { tier = p; break; }
      }
    }
    const next = tier < TOP_TIER ? tier + 1 : null;
    let progress = 1, toGo = '', gate: string | null = null;
    if (next != null) {
      const lo = tier === 0 ? 400 : RATED_THRESHOLDS[tier].rating;
      const th = RATED_THRESHOLDS[next];
      progress = g ? clamp01((rating - lo) / (th.rating - lo)) : 0;
      const need = Math.ceil(th.rating - rating);
      toGo = !g ? 'one rated game' : need > 0 ? `${need} rating point${need === 1 ? '' : 's'}` : '';
      const moreGames = th.minGames - games;
      if (g && moreGames > 0) gate = `${moreGames} more game${moreGames === 1 ? '' : 's'}`;
      else if (g && rd > th.maxRd) gate = 'a steadier rating (play a few more)';
      if (!toGo && gate) progress = Math.min(progress, 0.95);
    }
    return { gameId, tier, method: 'rated', value: Math.round(rating), played, next, progress, toGo, gate };
  }
  const p = pointsFor(def, gameId, d);
  let tier = 0;
  for (let i = 1; i < POINT_THRESHOLDS.length; i++) {
    if (p.total < POINT_THRESHOLDS[i]) break;
    if (i === 5 && p.bestWeight < POINT_GATES.majordomoWeight && levels(def).length > 1) break;
    if (i === 6 && !grandMastery(p, gameId, d)) break;
    tier = i;
  }
  const next = tier < TOP_TIER ? tier + 1 : null;
  let progress = 1, toGo = '', gate: string | null = null;
  if (next != null) {
    const lo = POINT_THRESHOLDS[tier], hi = POINT_THRESHOLDS[next];
    progress = clamp01((p.total - lo) / (hi - lo));
    const need = hi - p.total;
    toGo = need > 0 ? `${need} service point${need === 1 ? '' : 's'}` : '';
    if (next === 5 && p.bestWeight < POINT_GATES.majordomoWeight && levels(def).length > 1) gate = 'a win at a hard level';
    if (next === 6 && !grandMastery(p, gameId, d)) gate = !p.topCleared ? 'a win at the hardest level' : `a ${POINT_GATES.grandStreak}-win streak or a ${POINT_GATES.grandDailyStreak}-day daily run`;
    if (!toGo && gate) progress = Math.min(progress, 0.95);
  }
  return { gameId, tier, method: 'points', value: p.total, played, next, progress, toGo, gate };
}

function grandMastery(p: PointsBreakdown, gameId: string, d: ProfileData): boolean {
  const s = d.games[gameId];
  return p.topCleared && ((s?.bestStreak ?? 0) >= POINT_GATES.grandStreak || (d.daily?.[gameId]?.bestStreak ?? 0) >= POINT_GATES.grandDailyStreak);
}
const clamp01 = (x: number) => (Number.isFinite(x) ? Math.max(0, Math.min(1, x)) : 0);

// ---------------- the house tier ----------------

/** Games at or above a tier needed for that house tier: Footman 1, Under-Butler 2 ... Grand Pigeon 6. */
export const HOUSE_NEED = [0, 1, 2, 3, 4, 5, 6];
/** Key for the house tier in ProfileData.tierPeak. */
export const HOUSE_KEY = '_house';

/** Tiers of every game this profile has played. */
export function allTiers(games: GameDef[], d: ProfileData): TierInfo[] {
  return games
    .filter((g) => g.status === 'ready' && (d.games[g.id]?.played ?? 0) > 0)
    .map((g) => tierOf(g, d));
}

/** The house tier from the spread of game tiers: the highest t with at least HOUSE_NEED[t] games at t or above. */
export function houseTierFromTiers(tiers: number[]): { tier: number; next: number | null; have: number; need: number } {
  let tier = 0;
  for (let t = 1; t <= TOP_TIER; t++) if (tiers.filter((x) => x >= t).length >= HOUSE_NEED[t]) tier = t;
  const next = tier < TOP_TIER ? tier + 1 : null;
  return { tier, next, have: next == null ? 0 : tiers.filter((x) => x >= next).length, need: next == null ? 0 : HOUSE_NEED[next] };
}
export function houseTier(games: GameDef[], d: ProfileData) {
  return houseTierFromTiers(allTiers(games, d).map((t) => t.tier));
}

// ---------------- promotions ----------------

export interface Promotion {
  /** a game id, or HOUSE_KEY */
  key: string;
  from: number;
  to: number;
}

/**
 * Compare a profile's tiers with its stored peaks. Returns promotions beyond the peak (only those are
 * announced) and the new peak table. Demotions are never announced.
 */
export function findPromotions(games: GameDef[], d: ProfileData, only?: string): { promotions: Promotion[]; peaks: Record<string, number> } {
  const old = d.tierPeak ?? {};
  const peaks = { ...old };
  const promotions: Promotion[] = [];
  const list = allTiers(games, d);
  for (const t of list) {
    const was = old[t.gameId] ?? 0;
    if (t.tier > was) {
      peaks[t.gameId] = t.tier;
      if (!only || only === t.gameId) promotions.push({ key: t.gameId, from: was, to: t.tier });
    }
  }
  const h = houseTierFromTiers(list.map((t) => t.tier)).tier;
  if (h > (old[HOUSE_KEY] ?? 0)) {
    promotions.push({ key: HOUSE_KEY, from: old[HOUSE_KEY] ?? 0, to: h });
    peaks[HOUSE_KEY] = h;
  }
  return { promotions, peaks };
}

/** A game's tier for a profile, honouring its stored peak (the usual way to ask). */
export function tierOf(def: GameDef, d: ProfileData): TierInfo {
  return tierFor(def, def.id, d, d.tierPeak?.[def.id] ?? 0);
}
