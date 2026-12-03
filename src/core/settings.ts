import { load, save } from './storage';
import { createStore } from './store';

/**
 * Device-wide preferences (shared by every profile on this device), stored as pb:settings.
 * Games may read these; e.g. `settingsStore.get().sound` or `prefersReducedMotion()`.
 */
export interface Settings {
  /** Scales the root font size (good for older eyes). */
  largeText: boolean;
  /** 'system' follows the OS setting; 'on' always reduces; 'off' always animates. */
  reducedMotion: 'system' | 'on' | 'off';
  /** Little synthesised clicks and chimes (see src/ui/sound.ts). */
  sound: boolean;
  /** Small vibrations on supporting phones, paired with key sounds (see src/ui/haptics.ts). */
  haptics: boolean;
  /** Stronger ink, plainer backgrounds and firmer outlines (also follows the OS "more contrast" setting). */
  highContrast: boolean;
  /** Quiet: Podrick only speaks when asked (hints, tutorials, results). */
  chattiness: 'quiet' | 'normal';
  /** Rain and fire (src/ui/ambience.ts) laid under the radio's music; the "Rain and Fire" station plays them alone. */
  ambience: 'off' | 'rain' | 'fire' | 'both';
  /** 0..1, the rain and fire level under music */
  ambienceVolume: number;
  /** The Parlour wireless (src/ui/radio/). Silent when `sound` is off. */
  radioOn: boolean;
  /** a StationId from src/ui/radio/stations.ts */
  radioStation: string;
  /** 0..1 */
  radioVolume: number;
  radioMuted: boolean;
  /** The old-wireless sound (band-pass, valve warmth, crackle, wow) over the music. */
  radioLofi: boolean;
  /** 0..1, how heavily the old-wireless effect colours the music */
  radioEffect: number;
  /** Pause the radio while the app is in the background. */
  radioPauseHidden: boolean;
  /** The slowly turning 3D Podrick on the home screen (falls back to 2D on modest devices regardless). */
  podrick3d: boolean;
  /** Seasonal garlands and Podrick's holiday outfits on the home screen (src/ui/seasonal). */
  seasonal: boolean;
  /** House wallpaper and colours (src/core/scheme.ts): 'rotate' picks a new scheme each visit, or a scheme id pins one. */
  wallpaper: string;
}

export const DEFAULT_SETTINGS: Settings = { largeText: false, reducedMotion: 'system', sound: true, haptics: true, highContrast: false, chattiness: 'normal', ambience: 'off', ambienceVolume: 0.5, radioOn: false, radioStation: 'gloomy-jazz', radioVolume: 0.6, radioMuted: false, radioLofi: true, radioEffect: 0.55, radioPauseHidden: true, podrick3d: true, seasonal: true, wallpaper: 'rotate' };

/**
 * Saved settings over the defaults. Saves from before the radio had ambience playing on its own: those now switch the
 * radio on to the Rain and Fire station, so nothing goes quiet after an update.
 */
export function normaliseSettings(raw: Partial<Settings> | null | undefined): Settings {
  const r = raw && typeof raw === 'object' ? raw : {};
  const out = { ...DEFAULT_SETTINGS, ...r };
  if (r.radioOn === undefined && r.ambience && r.ambience !== 'off') {
    out.radioOn = true;
    out.radioStation = 'rain-and-fire';
  }
  for (const k of ['ambienceVolume', 'radioVolume', 'radioEffect'] as const) {
    const v = Number(out[k]);
    out[k] = Number.isFinite(v) ? Math.max(0, Math.min(1, v)) : DEFAULT_SETTINGS[k];
  }
  return out;
}

export const settingsStore = createStore<Settings>(normaliseSettings(load<Partial<Settings>>('settings', {})));

export function updateSettings(patch: Partial<Settings>) {
  const next = { ...settingsStore.get(), ...patch };
  settingsStore.set(next);
  save('settings', next);
  applySettings();
}

/** Re-read pb:settings (after a restore from backup). */
export function reloadSettings() {
  settingsStore.set(normaliseSettings(load<Partial<Settings>>('settings', {})));
  applySettings();
}

/** true when animations should be kept to a minimum (user setting or OS preference). */
export function prefersReducedMotion(): boolean {
  const m = settingsStore.get().reducedMotion;
  if (m !== 'system') return m === 'on';
  return typeof matchMedia !== 'undefined' && matchMedia('(prefers-reduced-motion: reduce)').matches;
}

/** Reflect settings on <html> as data attributes so CSS can respond. */
export function applySettings() {
  if (typeof document === 'undefined') return;
  const s = settingsStore.get();
  const el = document.documentElement;
  el.toggleAttribute('data-large-text', s.largeText);
  const osMore = typeof matchMedia !== 'undefined' && matchMedia('(prefers-contrast: more)').matches;
  el.toggleAttribute('data-high-contrast', s.highContrast || osMore);
  if (s.reducedMotion === 'system') el.removeAttribute('data-motion');
  else el.setAttribute('data-motion', s.reducedMotion === 'on' ? 'reduce' : 'full');
}
