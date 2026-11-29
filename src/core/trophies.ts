/**
 * The live trophy cabinet: listens to results, head-to-head records and tournaments, works out what each
 * profile has newly earned, saves it (ProfileData.trophies) and queues a toast.
 * Call startTrophyWatch() once at start-up.
 */
import { allGames } from './registry';
import { activeIdStore, onResult, profilesStore, readData, updateProfileData, dataStore, type ProfileData } from './profiles';
import { h2hStore, onHeadToHead } from './h2h';
import { tournamentHistoryStore, tournamentRecord, onTournamentFinished } from './tournament';
import { allTrophies, earnedTrophies, type Trophy, type TrophyContext } from './achievements';
import { createStore } from './store';

export interface TrophyToast {
  id: number;
  profileId: string;
  trophy: Trophy;
  /** more unlocked at the same moment */
  more: number;
}
export const trophyToastStore = createStore<TrophyToast[]>([]);
let toastN = 0;

export function trophyList(): Trophy[] {
  return allTrophies(allGames());
}

export function contextFor(profileId: string, data: ProfileData = profileId === activeIdStore.get() ? dataStore.get() : readData(profileId)): TrophyContext {
  const rec = tournamentRecord(tournamentHistoryStore.get(), profileId);
  return {
    profileId,
    data,
    games: allGames(),
    h2h: h2hStore.get(),
    others: profilesStore.get().map((p) => p.id).filter((id) => id !== profileId),
    tournamentsPlayed: rec.played,
    tournamentsWon: rec.won,
    unlockedCount: Object.keys(data.trophies ?? {}).length,
  };
}

/** Unlocked trophy ids -> time, for any profile. */
export function unlockedFor(profileId: string): Record<string, number> {
  const d = profileId === activeIdStore.get() ? dataStore.get() : readData(profileId);
  return d.trophies ?? {};
}

/**
 * Check one profile and record anything new. The first check for a profile (no trophies saved yet)
 * back-fills silently, so a household with old records isn't buried in toasts.
 */
export function checkTrophies(profileId: string, { silent = false } = {}): Trophy[] {
  const list = trophyList();
  const ctx = contextFor(profileId);
  const had = ctx.data.trophies;
  const earned = earnedTrophies(list, ctx);
  const fresh = list.filter((t) => earned.has(t.id) && !had?.[t.id]);
  if (!fresh.length && had) return [];
  const now = Date.now();
  updateProfileData(profileId, (d) => {
    const tr = (d.trophies ??= {});
    for (const t of fresh) tr[t.id] ??= now;
  });
  if (!had || silent || !fresh.length) return fresh;
  const t: TrophyToast = { id: ++toastN, profileId, trophy: fresh[0], more: fresh.length - 1 };
  trophyToastStore.set((q) => [...q, t].slice(-4));
  return fresh;
}

export function dismissToast(id: number) {
  trophyToastStore.set((q) => q.filter((t) => t.id !== id));
}

let started = false;
export function startTrophyWatch() {
  if (started) return;
  started = true;
  onResult((e) => { if (e.profileId) checkTrophies(e.profileId); });
  onHeadToHead((r) => r.players.forEach((p) => checkTrophies(p)));
  onTournamentFinished((t) => t.entrants.forEach((e) => e.profileId && checkTrophies(e.profileId)));
  // back-fill everyone quietly at start-up (and whenever the profile list changes, e.g. after a restore)
  const all = () => profilesStore.get().forEach((p) => checkTrophies(p.id, { silent: true }));
  setTimeout(all, 0);
  profilesStore.subscribe(() => setTimeout(all, 0));
}
