// What one player shares with an online group, and the group's combined tally (the House Cup).
// Pure: no storage, no network, so it is easy to test.
import type { GameDef } from '@/core/registry';
import type { ProfileData } from '@/core/profiles';
import { tierOf, houseTier } from '@/core/tiers';
import { personalDailyStreak } from '@/core/daily';
import { evaluate, registerOf, levelAt } from '@/core/register';

/** One game's line on the board (short keys keep the upload small). */
export interface GameLine {
  /** played, won, lost, drawn, best winning run */
  p: number; w: number; l: number; d: number; bs: number;
  /** tier 0..6 */
  t: number;
  /** ranked by rating ('r') or service points ('p') */
  m: 'r' | 'p';
  /** the rating or the service points */
  v: number;
  /** rating not settled yet */
  pv?: 1;
  /** best (lowest) time in ms by difficulty */
  bt?: Record<string, number>;
  /** best score by difficulty */
  sc?: Record<string, number>;
}

export interface OverallLine {
  /** house tier 0..6 */
  house: number;
  wins: number;
  played: number;
  trophies: number;
  /** current daily-puzzle run */
  daily: number;
  /** Attendance Register level (0 = no vow) and its name */
  reg: number;
  regName?: string;
  /** app version that sent it */
  v?: string;
}

export interface Snapshot { overall: OverallLine; games: Record<string, GameLine> }

const clean = (o: Record<string, number> | undefined) => {
  const out: Record<string, number> = {};
  for (const [k, v] of Object.entries(o ?? {})) if (/^[a-z0-9:_-]{1,32}$/i.test(k) && Number.isFinite(v)) out[k] = Math.round(v);
  return Object.keys(out).length ? out : undefined;
};

export function buildSnapshot(games: GameDef[], d: ProfileData, version?: string): Snapshot {
  const out: Record<string, GameLine> = {};
  let wins = 0, played = 0;
  for (const g of games) {
    const s = d.games[g.id];
    if (!s?.played || g.status !== 'ready' || !/^[a-z0-9-]{1,32}$/.test(g.id)) continue;
    wins += s.won ?? 0;
    played += s.played;
    const t = tierOf(g, d);
    const line: GameLine = { p: s.played, w: s.won ?? 0, l: s.lost ?? 0, d: s.drawn ?? 0, bs: s.bestStreak ?? 0, t: t.tier, m: t.method === 'rated' ? 'r' : 'p', v: Math.round(t.value) };
    if (t.method === 'rated' && (d.ratings?.[g.id]?.rd ?? 350) > 110) line.pv = 1;
    const bt = clean(s.bestTimes), sc = clean(s.bestScores);
    if (bt) line.bt = bt;
    if (sc) line.sc = sc;
    out[g.id] = line;
  }
  const reg = d.register?.vow ? evaluate(registerOf(d)) : null;
  return {
    overall: {
      house: houseTier(games, d).tier, wins, played,
      trophies: Object.keys(d.trophies ?? {}).length,
      daily: personalDailyStreak(d),
      reg: reg ? reg.level : 0, ...(reg ? { regName: levelAt(reg.level).name } : {}),
      ...(version ? { v: version } : {}),
    },
    games: out,
  };
}

// ---------------- the board as it comes back ----------------

export interface BoardPlayer {
  id: string;
  name: string;
  colour: string | null;
  avatar: number | null;
  overall: Partial<OverallLine>;
  updatedAt: string;
  games: Record<string, Partial<GameLine>>;
}
export interface Board { code: string; name: string; players: BoardPlayer[] }

/** Points for 1st, 2nd, 3rd ... in each game; everyone further down who played gets the last value. */
export const CUP_POINTS = [10, 7, 5, 4, 3, 2, 1];

/** A game's headline number, bigger = better. Rated games rank by rating, the rest by service points. */
export function headline(line: Partial<GameLine> | undefined): number {
  if (!line?.p) return -Infinity;
  return line.v ?? 0;
}

export interface CupRow {
  id: string;
  points: number;
  /** games where this player is top of the group */
  firsts: number;
  /** games that counted (played by at least two people in the group) */
  counted: number;
}

/**
 * The House Cup: in every game at least two members have played, rank them by its headline number
 * and hand out CUP_POINTS (ties share the better place). Sum over games. Rated and unrated games
 * count alike, so the cup rewards being good at many things rather than grinding one.
 */
export function houseCup(players: BoardPlayer[]): CupRow[] {
  const rows = new Map<string, CupRow>(players.map((p) => [p.id, { id: p.id, points: 0, firsts: 0, counted: 0 }]));
  const gameIds = new Set(players.flatMap((p) => Object.keys(p.games ?? {})));
  for (const gid of gameIds) {
    const ranked = players.filter((p) => (p.games?.[gid]?.p ?? 0) > 0)
      .map((p) => ({ id: p.id, v: headline(p.games[gid]) }))
      .sort((a, b) => b.v - a.v);
    if (ranked.length < 2) continue;
    let place = 0;
    ranked.forEach((r, i) => {
      if (i > 0 && r.v < ranked[i - 1].v) place = i;
      const row = rows.get(r.id)!;
      row.points += CUP_POINTS[Math.min(place, CUP_POINTS.length - 1)];
      row.counted++;
      if (place === 0) row.firsts++;
    });
  }
  return [...rows.values()];
}

/** Players ranked for the overall table: House Cup points, then firsts, then house tier, then wins. */
export function overallOrder(players: BoardPlayer[]): { p: BoardPlayer; cup: CupRow }[] {
  const cup = new Map(houseCup(players).map((c) => [c.id, c]));
  return players.map((p) => ({ p, cup: cup.get(p.id)! }))
    .sort((a, b) => b.cup.points - a.cup.points || b.cup.firsts - a.cup.firsts || (b.p.overall.house ?? 0) - (a.p.overall.house ?? 0) || (b.p.overall.wins ?? 0) - (a.p.overall.wins ?? 0));
}

/** Group codes: 6 characters, no 0/O/1/I. Accepts lower case and stray spaces or dashes. */
export function normaliseCode(s: string): string | null {
  const c = s.toUpperCase().replace(/[\s-]/g, '');
  return /^[A-HJ-NP-Z2-9]{6}$/.test(c) ? c : null;
}
