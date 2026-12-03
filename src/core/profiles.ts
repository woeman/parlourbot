import { load, save, remove } from './storage';
import { createStore } from './store';
import { DEFAULT_GLICKO, Glicko, glickoUpdate } from './ratings';
import { todayKey } from './rng';
import type { RegisterData } from './register';

export interface Profile {
  id: string;
  name: string;
  /** index into AVATARS */
  avatar: number;
  colour: string;
  createdAt: number;
}

export type Outcome = 'win' | 'loss' | 'draw' | 'abandon';

export interface GameStats {
  played: number;
  won: number;
  lost: number;
  drawn: number;
  totalTimeMs: number;
  /** best (lowest) completion time per difficulty key */
  bestTimes: Record<string, number>;
  /** best (highest) score per difficulty key, for score-based games */
  bestScores: Record<string, number>;
  currentStreak: number;
  bestStreak: number;
  lastPlayed: number;
  /** free-form additive counters: e.g. poker handsPlayed / chipsWon, backgammon movesChecked / errors */
  counters: Record<string, number>;
}

export interface DailyRecord {
  /** dateKey -> outcome summary */
  history: Record<string, { outcome: Outcome; score?: number; timeMs?: number; detail?: string }>;
  streak: number;
  bestStreak: number;
  lastDate?: string;
}

export interface ProfileData {
  games: Record<string, GameStats>;
  ratings: Record<string, Glicko>;
  daily: Record<string, DailyRecord>;
  /** tutorials completed / hints seen etc. */
  flags: Record<string, boolean>;
  /** saved in-progress games, by gameId */
  saves: Record<string, unknown>;
  /** rating after each rated game, by gameId (oldest first, capped). Optional: older saves lack it. */
  ratingHistory?: Record<string, RatingPoint[]>;
  /** recent finished games, oldest first, capped (for weekly ledgers, losing streaks, trophies). Optional: older saves lack it. */
  log?: LogEntry[];
  /** trophy id -> unlock time (ms). Optional; see src/core/trophies.ts. */
  trophies?: Record<string, number>;
  /** highest ranking tier reached (0..6), by gameId, plus '_house'. Optional; see src/core/tiers.ts. */
  tierPeak?: Record<string, number>;
  /** the Attendance Register: opt-in vow, attended days, banked points. Optional; see src/core/register.ts. */
  register?: RegisterData;
}

/** One finished game in ProfileData.log (short keys keep backups small). */
export interface LogEntry {
  /** timestamp (ms) */
  t: number;
  /** game id */
  g: string;
  o: Outcome;
  /** difficulty key or bot level */
  d?: string;
  /** time taken (ms) */
  ms?: number;
  /** opponent rating, for rated games */
  r?: number;
  /** daily date key, for daily puzzles */
  dl?: string;
  /** score */
  s?: number;
}
const LOG_CAP = 1000;

export interface RatingPoint {
  /** timestamp (ms) */
  t: number;
  rating: number;
  rd: number;
}
const HISTORY_CAP = 200;

/** Faded storybook colours (dusty claret, bottle green, ink blue, tarnished brass, bruised violet, moss, conker, slate). */
export const AVATAR_COLOURS = ['#7b3940', '#34584a', '#3a4a6b', '#8a6a2e', '#5a4865', '#4a5e34', '#6a4a32', '#4a5258'];

function uid(): string {
  return Math.random().toString(36).slice(2, 10) + Date.now().toString(36).slice(-4);
}

function emptyData(): ProfileData {
  return { games: {}, ratings: {}, daily: {}, flags: {}, saves: {} };
}
export function emptyStats(): GameStats {
  return {
    played: 0, won: 0, lost: 0, drawn: 0, totalTimeMs: 0,
    bestTimes: {}, bestScores: {}, currentStreak: 0, bestStreak: 0, lastPlayed: 0, counters: {},
  };
}

// ---- profile list ----
export const profilesStore = createStore<Profile[]>(load('profiles', [] as Profile[]));
export const activeIdStore = createStore<string | null>(load('activeProfile', null as string | null));
export const dataStore = createStore<ProfileData>(emptyData());

function loadData(id: string | null) {
  dataStore.set(id ? { ...emptyData(), ...load(`profile:${id}`, emptyData()) } : emptyData());
}
loadData(activeIdStore.get());

export function activeProfile(): Profile | null {
  const id = activeIdStore.get();
  return profilesStore.get().find((p) => p.id === id) ?? null;
}

export function createProfile(name: string, avatar = 0, colour = AVATAR_COLOURS[0]): Profile {
  const p: Profile = { id: uid(), name: name.trim() || 'Guest', avatar, colour, createdAt: Date.now() };
  const list = [...profilesStore.get(), p];
  profilesStore.set(list);
  save('profiles', list);
  return p;
}

export function updateProfile(id: string, patch: Partial<Omit<Profile, 'id'>>) {
  const list = profilesStore.get().map((p) => (p.id === id ? { ...p, ...patch } : p));
  profilesStore.set(list);
  save('profiles', list);
}

export function deleteProfile(id: string) {
  const list = profilesStore.get().filter((p) => p.id !== id);
  profilesStore.set(list);
  save('profiles', list);
  remove(`profile:${id}`);
  if (activeIdStore.get() === id) switchProfile(list[0]?.id ?? null);
}

export function switchProfile(id: string | null) {
  activeIdStore.set(id);
  save('activeProfile', id);
  loadData(id);
}

export function readData(id: string): ProfileData {
  return { ...emptyData(), ...load(`profile:${id}`, emptyData()) };
}

function mutate(fn: (d: ProfileData) => void) {
  const id = activeIdStore.get();
  const d: ProfileData = structuredClone(dataStore.get());
  fn(d);
  dataStore.set(d);
  if (id) save(`profile:${id}`, d);
}

// ---- results ----
export interface ResultInput {
  outcome: Outcome;
  difficulty?: string;
  timeMs?: number;
  score?: number;
  /** For rated head-to-head games. Bots have fixed ratings and a small RD. */
  opponent?: { rating: number; rd?: number };
  /** additive counters */
  counters?: Record<string, number>;
  /** for daily puzzles: date key the puzzle belongs to */
  daily?: string;
  dailyDetail?: string;
}

export interface ResultSummary {
  newBestTime: boolean;
  newBestScore: boolean;
  streak: number;
  ratingBefore?: number;
  ratingAfter?: number;
  dailyStreak?: number;
}

/** Fired after every recordResult (on the active profile). */
export interface ResultEvent {
  profileId: string | null;
  gameId: string;
  input: ResultInput;
  summary: ResultSummary;
}
const resultListeners = new Set<(e: ResultEvent) => void>();
/** Subscribe to every recorded result (trophies, tournaments). Returns an unsubscribe function. */
export function onResult(fn: (e: ResultEvent) => void): () => void {
  resultListeners.add(fn);
  return () => resultListeners.delete(fn);
}

export function recordResult(gameId: string, r: ResultInput): ResultSummary {
  const summary: ResultSummary = { newBestTime: false, newBestScore: false, streak: 0 };
  mutate((d) => {
    const log = (d.log ??= []);
    const e: LogEntry = { t: Date.now(), g: gameId, o: r.outcome };
    if (r.difficulty) e.d = r.difficulty;
    if (r.timeMs != null) e.ms = r.timeMs;
    if (r.opponent) e.r = r.opponent.rating;
    if (r.daily) e.dl = r.daily;
    if (r.score != null) e.s = r.score;
    log.push(e);
    if (log.length > LOG_CAP) log.splice(0, log.length - LOG_CAP);
    const s = (d.games[gameId] = { ...emptyStats(), ...d.games[gameId] });
    s.played++;
    s.lastPlayed = Date.now();
    if (r.outcome === 'win') s.won++;
    else if (r.outcome === 'loss' || r.outcome === 'abandon') s.lost++;
    else s.drawn++;
    if (r.timeMs) s.totalTimeMs += r.timeMs;
    const dk = r.difficulty ?? 'default';
    if (r.outcome === 'win' && r.timeMs != null) {
      const prev = s.bestTimes[dk];
      if (prev == null || r.timeMs < prev) {
        s.bestTimes[dk] = r.timeMs;
        summary.newBestTime = true;
      }
    }
    if (r.score != null) {
      const prev = s.bestScores[dk];
      if (prev == null || r.score > prev) {
        s.bestScores[dk] = r.score;
        summary.newBestScore = true;
      }
    }
    if (r.outcome === 'win') s.currentStreak++;
    else if (r.outcome !== 'draw') s.currentStreak = 0;
    s.bestStreak = Math.max(s.bestStreak, s.currentStreak);
    summary.streak = s.currentStreak;
    for (const [k, v] of Object.entries(r.counters ?? {})) s.counters[k] = (s.counters[k] ?? 0) + v;

    if (r.opponent) {
      // resigning ('abandon') counts as a loss for ratings
      const before = d.ratings[gameId] ?? DEFAULT_GLICKO;
      const score = r.outcome === 'win' ? 1 : r.outcome === 'draw' ? 0.5 : 0;
      const after = glickoUpdate(before, [{ rating: r.opponent.rating, rd: r.opponent.rd ?? 60, score }]);
      d.ratings[gameId] = after;
      summary.ratingBefore = before.rating;
      summary.ratingAfter = after.rating;
      const hist = (d.ratingHistory ??= {});
      const h = (hist[gameId] ??= []);
      h.push({ t: Date.now(), rating: Math.round(after.rating * 10) / 10, rd: Math.round(after.rd * 10) / 10 });
      if (h.length > HISTORY_CAP) h.splice(0, h.length - HISTORY_CAP);
    }

    if (r.daily) {
      const dr: DailyRecord = (d.daily[gameId] = d.daily[gameId] ?? { history: {}, streak: 0, bestStreak: 0 });
      if (!dr.history[r.daily]) {
        dr.history[r.daily] = { outcome: r.outcome, score: r.score, timeMs: r.timeMs, detail: r.dailyDetail };
        const yesterday = todayKey(new Date(new Date(r.daily + 'T12:00:00').getTime() - 864e5));
        if (r.outcome === 'win') dr.streak = dr.lastDate === yesterday ? dr.streak + 1 : 1;
        else dr.streak = 0;
        dr.lastDate = r.daily;
        dr.bestStreak = Math.max(dr.bestStreak, dr.streak);
      }
      summary.dailyStreak = dr.streak;
    }
  });
  const ev: ResultEvent = { profileId: activeIdStore.get(), gameId, input: r, summary };
  resultListeners.forEach((fn) => {
    try { fn(ev); } catch (err) { console.error(err); }
  });
  return summary;
}

/** Change any profile's data (the active one or not), saving it and keeping dataStore in step. */
export function updateProfileData(id: string, fn: (d: ProfileData) => void): void {
  if (id === activeIdStore.get()) { mutate(fn); return; }
  const d = readData(id);
  fn(d);
  save(`profile:${id}`, d);
}

export function getStats(gameId: string): GameStats {
  return { ...emptyStats(), ...dataStore.get().games[gameId] };
}
export function getRating(gameId: string): Glicko {
  return dataStore.get().ratings[gameId] ?? DEFAULT_GLICKO;
}
export function getDaily(gameId: string): DailyRecord {
  return dataStore.get().daily[gameId] ?? { history: {}, streak: 0, bestStreak: 0 };
}
export function getFlag(key: string): boolean {
  return !!dataStore.get().flags[key];
}
export function setFlag(key: string, v = true) {
  mutate((d) => {
    d.flags[key] = v;
  });
}
export function getSave<T>(gameId: string): T | undefined {
  return dataStore.get().saves[gameId] as T | undefined;
}
export function putSave(gameId: string, state: unknown | undefined) {
  mutate((d) => {
    if (state === undefined) delete d.saves[gameId];
    else d.saves[gameId] = state;
  });
}

export function getRatingHistory(gameId: string, data: ProfileData = dataStore.get()): RatingPoint[] {
  return data.ratingHistory?.[gameId] ?? [];
}

/** Forget which tutorials have been seen, for every profile, so Podrick offers them again. */
export function resetTutorials(): void {
  for (const p of profilesStore.get()) {
    const d = readData(p.id);
    let changed = false;
    for (const k of Object.keys(d.flags)) if (k.startsWith('tut:')) { delete d.flags[k]; changed = true; }
    if (changed) save(`profile:${p.id}`, d);
  }
  loadData(activeIdStore.get());
}

/** Re-read profiles and the active profile from storage (after restoring a backup). */
export function reloadProfiles(): void {
  profilesStore.set(load('profiles', [] as Profile[]));
  const id = load('activeProfile', null as string | null);
  const valid = profilesStore.get().some((p) => p.id === id) ? id : profilesStore.get()[0]?.id ?? null;
  activeIdStore.set(valid);
  loadData(valid);
}
