import { useEffect, useRef, useState } from 'preact/hooks';
import { useStore } from '@/core/store';
import { settingsStore } from '@/core/settings';
import { AMBIENCE_OPTIONS, setAmbience } from './ambience';
import { Segmented } from './Segmented';

const IconAmbience = ({ on }: { on: boolean }) => (
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
    <path d="M4 9h4l5-4v14l-5-4H4z" />
    {on ? <><path d="M16.5 8.5a5 5 0 0 1 0 7" /><path d="M19 6a8.5 8.5 0 0 1 0 12" /></> : <path d="M17 9l5 6M22 9l-5 6" />}
  </svg>
);

/** Top-bar control for the rain and fire ambience: tap to open; Off / Rain / Fire / Both and a volume slider. */
export function AmbienceButton() {
  const s = useStore(settingsStore);
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  const on = s.sound && s.ambience !== 'off';
  useEffect(() => {
    if (!open) return;
    const close = (e: Event) => { if (!ref.current?.contains(e.target as Node)) setOpen(false); };
    const esc = (e: KeyboardEvent) => e.key === 'Escape' && setOpen(false);
    addEventListener('pointerdown', close, true);
    addEventListener('keydown', esc);
    return () => { removeEventListener('pointerdown', close, true); removeEventListener('keydown', esc); };
  }, [open]);
  return (
    <div class="amb" ref={ref}>
      <button class="iconbtn" aria-label={on ? 'Ambience on. Change or mute' : 'Ambience: rain and fire sounds'} aria-expanded={open}
        title="Ambience" onClick={() => setOpen(!open)}><IconAmbience on={on} /></button>
      {open && (
        <div class="amb__pop" role="dialog" aria-label="Ambience">
          <strong class="amb__title">Ambience</strong>
          <Segmented label="Ambience" value={s.ambience} onChange={(v) => setAmbience({ ambience: v })} options={AMBIENCE_OPTIONS} />
          <label class="amb__vol">
            <span>Volume</span>
            <input type="range" min={0} max={100} step={5} value={Math.round((s.ambienceVolume ?? 0.5) * 100)} disabled={s.ambience === 'off'}
              onInput={(e) => setAmbience({ ambienceVolume: +(e.target as HTMLInputElement).value / 100 })} aria-label="Ambience volume" />
          </label>
          <span class="amb__note">{s.ambience === 'off' ? 'Rain at the window, or a fire. Both depressing.' : !s.sound ? 'Sounds are off in Settings.' : s.ambience === 'rain' ? 'Rain, forever. As promised.' : s.ambience === 'fire' ? 'A fire. Warm at the front, at least.' : 'Rain outside, fire within. Peak melancholy.'}</span>
        </div>
      )}
    </div>
  );
}
