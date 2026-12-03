/**
 * The live Attendance Register: every finished game marks the day attended for that profile,
 * and a level reached for the first time queues a note. Call startRegisterWatch() once at start-up.
 */
import { activeIdStore, dataStore, onResult, readData, updateProfileData } from './profiles';
import { applyAttendance, lastRegisterStore, queueRegisterToast, registerOf, changeVow, type Vow } from './register';

export function startRegisterWatch() {
  onResult((e) => {
    if (!e.profileId) return;
    const d = e.profileId === activeIdStore.get() ? dataStore.get() : readData(e.profileId);
    const { next, keptNow, levelUp } = applyAttendance(d);
    updateProfileData(e.profileId, (x) => { x.register = next; });
    lastRegisterStore.set({ gameId: e.gameId, keptNow: keptNow && !!next.vow, levelUp });
    if (levelUp != null && next.vow) queueRegisterToast(e.profileId, levelUp);
  });
}

/** Take a vow (or renounce it) for the active profile. */
export function setVow(vow: Vow | null) {
  const id = activeIdStore.get();
  if (!id) return;
  updateProfileData(id, (x) => { x.register = changeVow(registerOf(x), vow); });
}
