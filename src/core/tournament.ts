/**
 * Family tournament nights: pure bracket logic (round robin or knockout) plus a little storage.
 * Matches are played in the real games (pass and play, or against a bot) or entered by hand.
 */
import { load, save } from './storage';
import { createStore } from './store';
import { eloExpected } from './ratings';

export type Format = 'round-robin' | 'knockout';

export interface Entrant {
  /** unique within the tournament: profile id, or 'bot:<n>' */
  key: string;
  kind: 'profile' | 'bot';
  name: string;
  profileId?: string;
  /** bots only: rough strength, used when two bots play each other */
  rating?: number;
}

export type MatchResult = 'a' | 'b' | 'draw';

export interface TMatch {
  id: string;
  round: number;
  /** entrant keys; null = bye */
  a: string | null;
  b: string | null;
  gameId: string;
  result?: MatchResult;
  /** how the result arrived */
  via?: 'auto' | 'manual' | 'bye' | 'sim';
}

export interface Tournament {
  id: string;
  created: number;
  name: string;
  format: Format;
  entrants: Entrant[];
  games: string[];
  matches: TMatch[];
  finished?: number;
  /** entrant keys of the champion(s) */
  champions?: string[];
}

export const HOUSE_BOTS: { name: string; rating: number; blurb: string }[] = [
  { name: 'The Portrait', rating: 900, blurb: 'Hangs about. Plays badly. Judges everyone.' },
  { name: 'Aunt Mildred', rating: 1300, blurb: 'Sensible, tidy and quietly ruthless.' },
  { name: 'The Major', rating: 1650, blurb: 'Remembers every move and every slight.' },
];

/** Rounds of pairings by the circle method. Odd counts get a bye (null). */
export function roundRobinRounds<T>(items: T[]): [T | null, T | null][][] {
  const list: (T | null)[] = [...items];
  if (list.length % 2) list.push(null);
  const n = list.length;
  const rounds: [T | null, T | null][][] = [];
  for (let r = 0; r < n - 1; r++) {
    const pairs: [T | null, T | null][] = [];
    for (let i = 0; i < n / 2; i++) {
      const x = list[i], y = list[n - 1 - i];
      pairs.push(r % 2 ? [y, x] : [x, y]);
    }
    rounds.push(pairs);
    // rotate everything but the first
    list.splice(1, 0, list.pop()!);
  }
  return rounds;
}

/** Standard seeding order for a bracket of size n (power of two): 1 v n, 2 v n-1, arranged so top seeds meet last. */
export function bracketOrder(n: number): number[] {
  let order = [0];
  while (order.length < n) {
    const m = order.length * 2;
    order = order.flatMap((s) => [s, m - 1 - s]);
  }
  return order;
}

let uidN = 0;
const uid = () => Date.now().toString(36) + (uidN++).toString(36) + Math.random().toString(36).slice(2, 6);

export function createTournament(opts: { name?: string; format: Format; entrants: Entrant[]; games: string[] }): Tournament {
  const { format, entrants, games } = opts;
  if (entrants.length < 2) throw new Error('A tournament needs at least two players.');
  if (!games.length) throw new Error('Pick at least one game.');
  const t: Tournament = { id: uid(), created: Date.now(), name: opts.name || 'Tournament night', format, entrants, games, matches: [] };
  let k = 0;
  const gameFor = () => games[k++ % games.length];
  if (format === 'round-robin') {
    roundRobinRounds(entrants.map((e) => e.key)).forEach((pairs, r) => {
      for (const [a, b] of pairs) if (a && b) t.matches.push({ id: uid(), round: r + 1, a, b, gameId: gameFor() });
    });
  } else {
    let size = 1;
    while (size < entrants.length) size *= 2;
    const seeds = bracketOrder(size).map((i) => entrants[i]?.key ?? null);
    for (let i = 0; i < size; i += 2) {
      const a = seeds[i], b = seeds[i + 1];
      const m: TMatch = { id: uid(), round: 1, a, b, gameId: gameFor() };
      if (!a || !b) { m.result = a ? 'a' : 'b'; m.via = 'bye'; }
      t.matches.push(m);
    }
    advance(t, gameFor);
  }
  return t;
}

export function winnerOf(m: TMatch): string | null {
  if (m.result === 'a') return m.a;
  if (m.result === 'b') return m.b;
  return null;
}

/** Knockout: when every match in the latest round has a winner, create the next round. */
function advance(t: Tournament, gameFor?: () => string) {
  if (t.format !== 'knockout') return;
  let k = t.matches.length;
  const pick = gameFor ?? (() => t.games[k++ % t.games.length]);
  for (;;) {
    const last = Math.max(...t.matches.map((m) => m.round));
    const round = t.matches.filter((m) => m.round === last);
    if (round.some((m) => !winnerOf(m))) return;
    if (round.length === 1) return; // final decided
    for (let i = 0; i < round.length; i += 2) {
      const a = winnerOf(round[i]), b = winnerOf(round[i + 1]);
      t.matches.push({ id: uid(), round: last + 1, a, b, gameId: pick() });
    }
  }
}

/** Set (or change) a result. Knockout draws are refused: someone must go through. Returns a new tournament. */
export function setResult(t0: Tournament, matchId: string, result: MatchResult | undefined, via: TMatch['via'] = 'manual'): Tournament {
  const t: Tournament = structuredClone(t0);
  const m = t.matches.find((x) => x.id === matchId);
  if (!m || m.via === 'bye') return t0;
  if (t.format === 'knockout' && result === 'draw') return t0;
  if (t.format === 'knockout') {
    // changing an earlier result drops the later rounds that depended on it
    const later = t.matches.filter((x) => x.round > m.round);
    if (later.length && m.result !== result) t.matches = t.matches.filter((x) => x.round <= m.round);
  }
  m.result = result;
  m.via = result ? via : undefined;
  advance(t);
  t.finished = undefined;
  t.champions = undefined;
  if (isComplete(t)) { t.finished = Date.now(); t.champions = champions(t); }
  return t;
}

export function isComplete(t: Tournament): boolean {
  if (!t.matches.length || t.matches.some((m) => !m.result)) return false;
  if (t.format === 'knockout') {
    const last = Math.max(...t.matches.map((m) => m.round));
    return t.matches.filter((m) => m.round === last).length === 1;
  }
  return true;
}

export interface Standing {
  key: string;
  played: number;
  won: number;
  drawn: number;
  lost: number;
  /** 2 for a win, 1 for a draw */
  points: number;
}

export function standings(t: Tournament): Standing[] {
  const rows = new Map<string, Standing>(t.entrants.map((e) => [e.key, { key: e.key, played: 0, won: 0, drawn: 0, lost: 0, points: 0 }]));
  for (const m of t.matches) {
    if (!m.result || m.via === 'bye' || !m.a || !m.b) continue;
    const A = rows.get(m.a)!, B = rows.get(m.b)!;
    A.played++; B.played++;
    if (m.result === 'draw') { A.drawn++; B.drawn++; A.points++; B.points++; }
    else {
      const [w, l] = m.result === 'a' ? [A, B] : [B, A];
      w.won++; w.points += 2; l.lost++;
    }
  }
  // knockout: how far each entrant went counts first
  const reach = new Map<string, number>();
  if (t.format === 'knockout') for (const m of t.matches) for (const k of [m.a, m.b]) if (k) reach.set(k, Math.max(reach.get(k) ?? 0, m.round + (winnerOf(m) === k && isFinal(t, m) ? 1 : 0)));
  const order = t.entrants.map((e) => e.key);
  return [...rows.values()].sort((x, y) => (reach.get(y.key) ?? 0) - (reach.get(x.key) ?? 0) || y.points - x.points || y.won - x.won || order.indexOf(x.key) - order.indexOf(y.key));
}

function isFinal(t: Tournament, m: TMatch) {
  const last = Math.max(...t.matches.map((x) => x.round));
  return m.round === last && t.matches.filter((x) => x.round === last).length === 1;
}

/** The winner (knockout) or everyone tied on top points and wins (round robin). */
export function champions(t: Tournament): string[] {
  if (!isComplete(t)) return [];
  if (t.format === 'knockout') {
    const fin = t.matches.find((m) => isFinal(t, m));
    const w = fin && winnerOf(fin);
    return w ? [w] : [];
  }
  const s = standings(t);
  return s.filter((r) => r.points === s[0].points && r.won === s[0].won).map((r) => r.key);
}

/** Bot v bot: Podrick rolls for it, weighted by rating. */
export function simulate(a: Entrant, b: Entrant, rng: () => number = Math.random): MatchResult {
  const ea = eloExpected(a.rating ?? 1200, b.rating ?? 1200);
  const x = rng();
  if (x < ea * 0.9) return 'a';
  if (x > 1 - (1 - ea) * 0.9) return 'b';
  return 'draw';
}

/** Next unplayed match (playable: both seats filled). */
export function nextMatch(t: Tournament): TMatch | undefined {
  return t.matches.find((m) => !m.result && m.a && m.b);
}

// ---- storage ----
export const tournamentStore = createStore<Tournament | null>(load('tournament', null as Tournament | null));
export const tournamentHistoryStore = createStore<Tournament[]>(load('tournaments', [] as Tournament[]));

export function saveTournament(t: Tournament | null) {
  tournamentStore.set(t);
  save('tournament', t);
}
/** Move a finished tournament to the history (keeps the last 30). */
export function archiveTournament(t: Tournament) {
  const list = [...tournamentHistoryStore.get().filter((x) => x.id !== t.id), t].slice(-30);
  tournamentHistoryStore.set(list);
  save('tournaments', list);
  listeners.forEach((fn) => { try { fn(t); } catch (e) { console.error(e); } });
}
const listeners = new Set<(t: Tournament) => void>();
export function onTournamentFinished(fn: (t: Tournament) => void): () => void {
  listeners.add(fn);
  return () => listeners.delete(fn);
}

/** Finished tournaments played / won by a profile. */
export function tournamentRecord(history: Tournament[], profileId: string): { played: number; won: number } {
  let played = 0, won = 0;
  for (const t of history) {
    const e = t.entrants.find((x) => x.profileId === profileId);
    if (!e) continue;
    played++;
    if (t.champions?.includes(e.key)) won++;
  }
  return { played, won };
}
