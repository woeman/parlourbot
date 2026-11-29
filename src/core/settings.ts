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
  /** Quiet: Podrick only speaks when asked (hints, tutorials, results). */
  chattiness: 'quiet' | 'normal';
  /** Background ambience synthesised in src/ui/ambience.ts. Off by default; silent when `sound` is off. */
  ambience: 'off' | 'rain' | 'fire' | 'both';
  /** 0..1 */
  ambienceVolume: number;
  /** The slowly turning 3D Podrick on the home screen (falls back to 2D on modest devices regardless). */
  podrick3d: boolean;
}

export const DEFAULT_SETTINGS: Settings = { largeText: false, reducedMotion: 'system', sound: true, chattiness: 'normal', ambience: 'off', ambienceVolume: 0.5, podrick3d: true };

export const settingsStore = createStore<Settings>({ ...DEFAULT_SETTINGS, ...load<Partial<Settings>>('settings', {}) });

export function updateSettings(patch: Partial<Settings>) {
  const next = { ...settingsStore.get(), ...patch };
  settingsStore.set(next);
  save('settings', next);
  applySettings();
}

/** Re-read pb:settings (after a restore from backup). */
export function reloadSettings() {
  settingsStore.set({ ...DEFAULT_SETTINGS, ...load<Partial<Settings>>('settings', {}) });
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
  if (s.reducedMotion === 'system') el.removeAttribute('data-motion');
  else el.setAttribute('data-motion', s.reducedMotion === 'on' ? 'reduce' : 'full');
}
