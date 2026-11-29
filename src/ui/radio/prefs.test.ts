import { describe, expect, it } from 'vitest';
import { DEFAULT_SETTINGS, normaliseSettings, reloadSettings, settingsStore, updateSettings } from '@/core/settings';
import { load } from '@/core/storage';
import { radioPatch } from './prefs';
import { effectAmount, radioWanted, volumeGain } from './engine';

describe('radio settings', () => {
  it('starts switched off on Gloomy Jazz with the wireless effect on', () => {
    const s = normaliseSettings({});
    expect(s.radioOn).toBe(false);
    expect(s.radioStation).toBe('gloomy-jazz');
    expect(s.radioLofi).toBe(true);
  });
  it('keeps old ambience playing after the update, as the Rain and Fire station', () => {
    const s = normaliseSettings({ ambience: 'rain', ambienceVolume: 0.3 });
    expect(s.radioOn).toBe(true);
    expect(s.radioStation).toBe('rain-and-fire');
    expect(s.ambience).toBe('rain');
    // but a saved radio choice wins
    expect(normaliseSettings({ ambience: 'rain', radioOn: false }).radioOn).toBe(false);
    expect(normaliseSettings({ ambience: 'off' }).radioOn).toBe(false);
  });
  it('clamps levels from damaged saves', () => {
    const s = normaliseSettings({ radioVolume: 4, radioEffect: -1, ambienceVolume: 'loud' as unknown as number });
    expect(s.radioVolume).toBe(1);
    expect(s.radioEffect).toBe(0);
    expect(s.ambienceVolume).toBe(DEFAULT_SETTINGS.ambienceVolume);
  });
  it('saves and restores the choice', () => {
    updateSettings({ radioOn: true, radioStation: 'odd-hours', radioVolume: 0.35, radioMuted: true, radioLofi: false, radioEffect: 0.8, radioPauseHidden: false });
    const saved = load<Record<string, unknown>>('settings', {});
    expect(saved).toMatchObject({ radioOn: true, radioStation: 'odd-hours', radioVolume: 0.35, radioMuted: true, radioLofi: false, radioEffect: 0.8, radioPauseHidden: false });
    settingsStore.set({ ...DEFAULT_SETTINGS });
    reloadSettings();
    expect(settingsStore.get()).toMatchObject({ radioOn: true, radioStation: 'odd-hours', radioMuted: true, radioEffect: 0.8 });
  });
  it('switching on turns Sounds on, and tuning or turning up unmutes', () => {
    const off = { ...DEFAULT_SETTINGS, sound: false };
    expect(radioPatch(off, { radioOn: true })).toEqual({ radioOn: true, sound: true });
    expect(radioPatch(off, { radioOn: false })).toEqual({ radioOn: false });
    const muted = { ...DEFAULT_SETTINGS, radioMuted: true };
    expect(radioPatch(muted, { radioStation: 'odd-hours' })).toMatchObject({ radioMuted: false });
    expect(radioPatch(muted, { radioVolume: 0.5 })).toMatchObject({ radioMuted: false });
    expect(radioPatch(muted, { radioVolume: 0 })).toEqual({ radioVolume: 0 });
  });
  it('plays only with Sounds on, and pauses in the background if asked', () => {
    const s = { ...DEFAULT_SETTINGS, radioOn: true };
    expect(radioWanted(s, false)).toBe(true);
    expect(radioWanted({ ...s, sound: false }, false)).toBe(false);
    expect(radioWanted(s, true)).toBe(false);
    expect(radioWanted({ ...s, radioPauseHidden: false }, true)).toBe(true);
  });
  it('has an even volume curve below clipping, and the effect switch zeroes the effect', () => {
    expect(volumeGain(1, false)).toBeLessThan(1);
    expect(volumeGain(0.5, false)).toBeCloseTo(0.225);
    expect(volumeGain(1, true)).toBe(0);
    expect(effectAmount({ radioLofi: false, radioEffect: 0.9 })).toBe(0);
    expect(effectAmount({ radioLofi: true, radioEffect: 0.9 })).toBe(0.9);
  });
});
