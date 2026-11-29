/** What the radio's controls do to the settings (the engine follows the settings). */
import { settingsStore, updateSettings, type Settings } from '@/core/settings';
import { createStore } from '@/core/store';
import { say } from '@/podrick/speech';
import { stationById, type StationId } from './stations';

/** Whether the radio panel is open (one panel for the whole app, mounted by RadioHost). */
export const radioPanelOpen = createStore(false);

type RadioPatch = Partial<Pick<Settings, 'radioOn' | 'radioStation' | 'radioVolume' | 'radioMuted' | 'radioLofi' | 'radioEffect' | 'radioPauseHidden'>>;

/** The settings change for a radio control. Switching on (or unmuting) also turns Sounds on: that is what you meant. */
export function radioPatch(s: Settings, patch: RadioPatch): Partial<Settings> {
  const out: Partial<Settings> = { ...patch };
  if ((patch.radioOn || patch.radioMuted === false) && !s.sound) out.sound = true;
  if (patch.radioStation && s.radioMuted && patch.radioStation !== s.radioStation) out.radioMuted = false;
  if (patch.radioVolume != null && patch.radioVolume > 0 && s.radioMuted) out.radioMuted = false;
  return out;
}

export function setRadio(patch: RadioPatch) {
  updateSettings(radioPatch(settingsStore.get(), patch));
}

export function setRadioPower(on: boolean) {
  setRadio({ radioOn: on });
}

/** Tune to a station (switching the set on if need be). Podrick has a view, unless he has been asked to keep quiet. */
export function tuneTo(id: StationId, opts: { quip?: boolean } = {}) {
  const s = settingsStore.get();
  if (id === s.radioStation && s.radioOn) return;
  setRadio({ radioStation: id, radioOn: true });
  if (opts.quip !== false && s.chattiness !== 'quiet') say(stationById(id).quip, 'radio', { timeoutMs: 4200 });
}
