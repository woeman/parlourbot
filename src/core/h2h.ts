import { load, save } from './storage';
import { createStore } from './store';
import { profilesStore } from './profiles';

/**
 * Family head-to-head records for pass-and-play games (two people, one device).
 * Stored once for the whole household as pb:h2h, not per profile.
 *
 *   ctx.recordHeadToHead({ players: [whiteProfileId, blackProfileId], winner: whiteProfileId });
 *   ctx.recordHeadToHead({ players: [a, b], winner: 'draw' });
 */
export interface HeadToHeadInput {
  /** the two family profile ids who played (seat order is kept, but tables treat it as a pair) */
  players: [string, string];
  /** a profile id from `players`, or 'draw' (null also means a draw) */
  winner: string | 'draw' | null;
}

export interface H2HRecord {
  t: number;
  gameId: string;
  players: [string, string];
  /** profile id, or 'draw' */
  winner: string;
}

const CAP = 3000;
export const h2hStore = createStore<H2HRecord[]>(load('h2h', [] as H2HRecord[]));
// a restored backup replaces profiles; re-read our key too
profilesStore.subscribe(() => h2hStore.set(load('h2h', [] as H2HRecord[])));

const listeners = new Set<(r: H2HRecord) => void>();
/** Subscribe to every head-to-head result (trophies, tournaments). */
export function onHeadToHead(fn: (r: H2HRecord) => void): () => void {
  listeners.add(fn);
  return () => listeners.delete(fn);
}

export function recordHeadToHead(gameId: string, input: HeadToHeadInput): H2HRecord | null {
  const [a, b] = input.players ?? [];
  if (!a || !b || a === b) return null;
  const winner = input.winner == null || input.winner === 'draw' ? 'draw' : input.winner;
  if (winner !== 'draw' && winner !== a && winner !== b) return null;
  const rec: H2HRecord = { t: Date.now(), gameId, players: [a, b], winner };
  const list = [...h2hStore.get(), rec];
  if (list.length > CAP) list.splice(0, list.length - CAP);
  h2hStore.set(list);
  save('h2h', list);
  listeners.forEach((fn) => {
    try { fn(rec); } catch (err) { console.error(err); }
  });
  return rec;
}

export interface PairRecord {
  /** wins for the first player asked about */
  wins: number;
  losses: number;
  draws: number;
  played: number;
}

/** a's record against b (optionally in one game). */
export function pairRecord(records: H2HRecord[], a: string, b: string, gameId?: string): PairRecord {
  const out: PairRecord = { wins: 0, losses: 0, draws: 0, played: 0 };
  for (const r of records) {
    if (gameId && r.gameId !== gameId) continue;
    if (!r.players.includes(a) || !r.players.includes(b)) continue;
    out.played++;
    if (r.winner === 'draw') out.draws++;
    else if (r.winner === a) out.wins++;
    else out.losses++;
  }
  return out;
}

/** Totals per profile across every opponent (optionally one game). */
export function h2hTotals(records: H2HRecord[], gameId?: string): Record<string, PairRecord> {
  const out: Record<string, PairRecord> = {};
  const get = (id: string) => (out[id] ??= { wins: 0, losses: 0, draws: 0, played: 0 });
  for (const r of records) {
    if (gameId && r.gameId !== gameId) continue;
    for (const p of r.players) {
      const x = get(p);
      x.played++;
      if (r.winner === 'draw') x.draws++;
      else if (r.winner === p) x.wins++;
      else x.losses++;
    }
  }
  return out;
}

/** Game ids that have at least one head-to-head record. */
export function h2hGames(records: H2HRecord[]): string[] {
  return [...new Set(records.map((r) => r.gameId))];
}
