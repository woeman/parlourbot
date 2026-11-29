/**
 * The live tier watcher: after every result, works out whether the profile has risen beyond its best
 * tier in that game (or in the house), saves the new peaks (ProfileData.tierPeak) and queues a promotion note.
 * Like trophies, the first check for a profile back-fills silently. Call startTierWatch() once at start-up,
 * before startTrophyWatch(), so tier trophies see the saved peaks.
 */
import { allGames } from './registry';
import { activeIdStore, dataStore, onResult, profilesStore, readData, updateProfileData } from './profiles';
import { findPromotions, type Promotion } from './tiers';
import { createStore } from './store';

export interface TierToast extends Promotion {
  id: number;
  profileId: string;
}
export const tierToastStore = createStore<TierToast[]>([]);
/** The promotion (if any) caused by the latest result, for the result dialog. */
export const lastPromotionStore = createStore<{ gameId: string; promotion: Promotion | null } | null>(null);
let n = 0;

export function checkTiers(profileId: string, { silent = false, gameId }: { silent?: boolean; gameId?: string } = {}): Promotion[] {
  const d = profileId === activeIdStore.get() ? dataStore.get() : readData(profileId);
  const first = !d.tierPeak;
  const { promotions, peaks } = findPromotions(allGames(), d, gameId);
  const changed = first || Object.keys(peaks).some((k) => peaks[k] !== d.tierPeak?.[k]);
  if (changed) updateProfileData(profileId, (x) => { x.tierPeak = { ...x.tierPeak, ...peaks }; });
  if (first || silent || !promotions.length) return first ? [] : promotions;
  const fresh = promotions.map((p) => ({ ...p, id: ++n, profileId }));
  tierToastStore.set((q) => [...q, ...fresh].slice(-3));
  return promotions;
}

export function dismissTierToast(id: number) {
  tierToastStore.set((q) => q.filter((t) => t.id !== id));
}

let started = false;
export function startTierWatch() {
  if (started) return;
  started = true;
  onResult((e) => {
    if (!e.profileId) return;
    const got = checkTiers(e.profileId, { gameId: e.gameId });
    lastPromotionStore.set({ gameId: e.gameId, promotion: got.find((p) => p.key === e.gameId) ?? null });
  });
  const all = () => profilesStore.get().forEach((p) => checkTiers(p.id, { silent: true }));
  setTimeout(all, 0);
  profilesStore.subscribe(() => setTimeout(all, 0));
}
