import type { GameDef } from './registry';
import type { ProfileData } from './profiles';
import { dailySeed, todayKey } from './rng';

/**
 * Daily puzzles: one shared puzzle per game per day, for the whole family.
 *
 * The shell opens a daily with `#/play/<id>?daily=1` and sets `ctx.daily = true`.
 * A game that supports it generates from `dailyPuzzleSeed(ctx.game.id)` (and, if it likes,
 * `dailyDifficulty(...)`), and records with `daily: todayKey()`. Until a game adopts it the shell
 * fills in `daily` on ctx.record for you, so the family's Today panel still ticks it off.
 */
export function dailyPuzzleSeed(gameId: string, dateKey = todayKey()): number {
  return dailySeed(gameId, dateKey);
}

/**
 * A gentle weekly rhythm: Monday and Tuesday easiest, rising to the hardest on Sunday.
 * Pass the game's difficulty ids, easiest first (leave out 'custom'-style entries).
 */
export function dailyDifficulty(ids: string[], dateKey = todayKey()): string | undefined {
  if (!ids.length) return undefined;
  const dow = (new Date(dateKey + 'T12:00:00').getDay() + 6) % 7; // Monday 0 .. Sunday 6
  const band = [0, 0, 1, 1, 2, 2, 3][dow];
  return ids[Math.min(ids.length - 1, Math.round((band * (ids.length - 1)) / 3))];
}

/** The games offered on the Today panel: ready puzzles, plus anything else that declares def.daily. */
export function dailyGames(games: GameDef[]): GameDef[] {
  return games.filter((g) => g.status === 'ready' && (g.daily || g.room === 'puzzle'));
}

export function dateShift(dateKey: string, days: number): string {
  return todayKey(new Date(new Date(dateKey + 'T12:00:00').getTime() + days * 864e5));
}

export function didDaily(data: ProfileData, gameId: string, dateKey = todayKey()): boolean {
  return !!data.daily?.[gameId]?.history?.[dateKey];
}

/** Every date on which this profile finished at least one daily puzzle. */
export function dailyDates(data: ProfileData): Set<string> {
  const s = new Set<string>();
  for (const dr of Object.values(data.daily ?? {})) for (const k of Object.keys(dr?.history ?? {})) s.add(k);
  return s;
}

/**
 * Consecutive days, ending today (or yesterday, if today isn't done yet), on which `ok(date)` holds.
 */
export function runEndingToday(ok: (date: string) => boolean, today = todayKey(), max = 3660): number {
  let d = ok(today) ? today : dateShift(today, -1);
  let n = 0;
  while (n < max && ok(d)) { n++; d = dateShift(d, -1); }
  return n;
}

/** Days in a row this profile has done at least one daily. */
export function personalDailyStreak(data: ProfileData, today = todayKey()): number {
  const s = dailyDates(data);
  return runEndingToday((d) => s.has(d), today);
}

/** Days in a row on which every family member did at least one daily. */
export function familyDailyStreak(all: ProfileData[], today = todayKey()): number {
  if (!all.length) return 0;
  const sets = all.map(dailyDates);
  return runEndingToday((d) => sets.every((s) => s.has(d)), today);
}

/** Monday 00:00 local of the week containing `now`. */
export function weekStart(now = new Date()): Date {
  const d = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  d.setDate(d.getDate() - ((d.getDay() + 6) % 7));
  return d;
}

export interface LedgerRow {
  id: string;
  wins: number;
  dailies: number;
  played: number;
  /** 3 per win, 1 per draw, 2 per daily done */
  points: number;
}

/** Who's ahead this week: wins, draws and dailies since Monday. Sorted, best first. */
export function weekLedger(all: { id: string; data: ProfileData }[], now = new Date()): LedgerRow[] {
  const start = weekStart(now).getTime();
  const startKey = todayKey(new Date(start));
  const endKey = todayKey(now);
  const rows = all.map(({ id, data }) => {
    let wins = 0, draws = 0, played = 0;
    for (const e of data.log ?? []) {
      if (e.t < start) continue;
      played++;
      if (e.o === 'win') wins++;
      else if (e.o === 'draw') draws++;
    }
    let dailies = 0;
    for (const dr of Object.values(data.daily ?? {}))
      for (const k of Object.keys(dr?.history ?? {})) if (k >= startKey && k <= endKey) dailies++;
    return { id, wins, dailies, played, points: wins * 3 + draws + dailies * 2 };
  });
  return rows.sort((a, b) => b.points - a.points || b.wins - a.wins);
}
