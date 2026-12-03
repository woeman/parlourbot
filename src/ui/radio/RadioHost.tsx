import { useEffect, useRef, useState } from 'preact/hooks';
import { useStore } from '@/core/store';
import { settingsStore } from '@/core/settings';
import { Podrick } from '@/podrick/Podrick';
import { Segmented } from '@/ui/Segmented';
import { IconClose } from '@/ui/icons';
import { AMBIENCE_OPTIONS, setAmbience } from '@/ui/ambience';
import { radioStatus, startRadio } from './engine';
import { radioPanelOpen, setRadio, setRadioPower, tuneTo } from './prefs';
import { RadioArt } from './RadioArt';
import { STATIONS, stationAtDial, stationById, stepStation } from './stations';
import './radio.css';

/** Mounted once in App: keeps the engine running and shows the tuning panel when it is opened. */
export function RadioHost() {
  useEffect(() => { startRadio(); }, []);
  const open = useStore(radioPanelOpen);
  return open ? <RadioPanel /> : null;
}

function nowPlaying(phase: string, source: string | null, title: string | undefined, meters: string[], soundOff: boolean): string {
  if (soundOff) return 'Sounds are off in Settings. The wireless respects that, grudgingly.';
  switch (phase) {
    case 'off': return 'Switched off. Silence, the house’s natural state.';
    case 'waiting': return 'Tap anywhere and the valves will warm up.';
    case 'warming': return 'Warming the valves…';
    case 'tuning': return 'Tuning…';
    case 'paused': return 'Paused while you are away.';
  }
  if (source === 'recording' && title) return `Now playing: ${title}`;
  if (source === 'synth' && title) return `The house band: ${title}. Nobody requested it.`;
  if (source === 'synth') return `The stand-in band${meters.length ? `, in ${meters.join(', ')}` : ''}. The real one is delayed.`;
  if (source === 'ambience') return 'Rain at the window, the fire doing its best.';
  return 'Off the air.';
}

function RadioPanel() {
  const s = useStore(settingsStore);
  const status = useStore(radioStatus);
  const ref = useRef<HTMLDivElement>(null);
  const st = stationById(s.radioStation);
  const on = s.radioOn && s.sound;
  const close = () => radioPanelOpen.set(false);

  useEffect(() => {
    const outside = (e: Event) => {
      const t = e.target as Element | null;
      if (!ref.current?.contains(t as Node) && !t?.closest?.('.radio-toggle')) close();
    };
    const esc = (e: KeyboardEvent) => e.key === 'Escape' && close();
    addEventListener('pointerdown', outside, true);
    addEventListener('keydown', esc);
    ref.current?.querySelector<HTMLElement>('.radio-knob')?.focus({ preventScroll: true });
    return () => { removeEventListener('pointerdown', outside, true); removeEventListener('keydown', esc); };
  }, []);

  // the tuning knob: drag it sideways (or round), arrow keys, or tap to step along
  const drag = useRef<{ x: number; pos: number; moved: boolean } | null>(null);
  const [preview, setPreview] = useState<number | null>(null);
  const dial = preview ?? st.dial;
  const onKnobDown = (e: PointerEvent) => {
    (e.currentTarget as HTMLElement).setPointerCapture?.(e.pointerId);
    drag.current = { x: e.clientX, pos: st.dial, moved: false };
  };
  const onKnobMove = (e: PointerEvent) => {
    const d = drag.current;
    if (!d) return;
    const dx = e.clientX - d.x;
    if (Math.abs(dx) > 4) d.moved = true;
    if (d.moved) setPreview(Math.max(0, Math.min(1, d.pos + dx / 160)));
  };
  const onKnobUp = () => {
    const d = drag.current;
    drag.current = null;
    if (!d) return;
    if (d.moved && preview != null) tuneTo(stationAtDial(preview));
    else tuneTo(stepStation(st.id, 1));
    setPreview(null);
  };
  const onKnobKey = (e: KeyboardEvent) => {
    const k = e.key;
    if (k === 'ArrowRight' || k === 'ArrowUp') { e.preventDefault(); tuneTo(stepStation(st.id, 1)); }
    else if (k === 'ArrowLeft' || k === 'ArrowDown') { e.preventDefault(); tuneTo(stepStation(st.id, -1)); }
    else if (k === 'Home') { e.preventDefault(); tuneTo(STATIONS[0].id); }
    else if (k === 'End') { e.preventDefault(); tuneTo(STATIONS[STATIONS.length - 1].id); }
  };

  const tuning = status.phase === 'tuning' || preview != null;
  const music = st.kind === 'music';
  return (
    <div id="radio-panel" class="radio-panel" role="dialog" aria-label="The wireless" ref={ref}>
      <div class="radio-panel__head">
        <Podrick pose="radio" size={52} label="" />
        <div class="radio-panel__title">
          <strong>The Wireless</strong>
          <span>{on ? st.name : 'Off'}</span>
        </div>
        <button class="iconbtn radio-panel__close" aria-label="Close the radio panel" onClick={close}><IconClose /></button>
      </div>

      <div class="radio-panel__set">
        <RadioArt on={on} dial={dial} tuning={on && tuning} />
        <button type="button" class="radio-knob" role="slider" aria-label="Tuning dial" aria-valuemin={0} aria-valuemax={STATIONS.length - 1}
          aria-valuenow={STATIONS.findIndex((x) => x.id === st.id)} aria-valuetext={st.name}
          onPointerDown={onKnobDown} onPointerMove={onKnobMove} onPointerUp={onKnobUp} onPointerCancel={() => { drag.current = null; setPreview(null); }}
          onKeyDown={onKnobKey} title="Turn to tune" />
        <button type="button" class={`radio-switch ${on ? 'is-on' : ''}`} aria-pressed={on} onClick={() => setRadioPower(!on)}
          aria-label={on ? 'Switch the radio off' : 'Switch the radio on'} title={on ? 'Off' : 'On'} />
      </div>

      <div class="radio-presets" role="radiogroup" aria-label="Stations">
        {STATIONS.map((x) => (
          <button type="button" role="radio" aria-checked={x.id === st.id} class="radio-preset" onClick={() => tuneTo(x.id)}>
            {x.name.replace(/^The /, '')}
          </button>
        ))}
      </div>

      <p class="radio-panel__blurb"><em>{st.blurb}</em></p>
      <p class="radio-panel__status" role="status">{nowPlaying(status.phase, status.source, status.title, st.meters, !s.sound && s.radioOn)}</p>

      <div class="radio-panel__row">
        <button type="button" class={`btn btn--small ${on ? '' : 'btn--primary'}`} onClick={() => setRadioPower(!on)}>{on ? 'Switch off' : 'Switch on'}</button>
        <button type="button" class="btn btn--small" aria-pressed={s.radioMuted} onClick={() => setRadio({ radioMuted: !s.radioMuted })} disabled={!on}>
          {s.radioMuted ? 'Unmute' : 'Mute'}
        </button>
      </div>
      <label class="radio-slider">
        <span>Volume</span>
        <input type="range" min={0} max={100} step={5} value={Math.round(s.radioVolume * 100)} aria-label="Radio volume"
          onInput={(e) => setRadio({ radioVolume: +(e.target as HTMLInputElement).value / 100 })} />
      </label>
      {music && (
        <>
          <label class="radio-slider">
            <span>Old wireless</span>
            <span class="switch radio-panel__switch">
              <input type="checkbox" role="switch" checked={s.radioLofi} aria-label="Old wireless effect" onChange={(e) => setRadio({ radioLofi: (e.target as HTMLInputElement).checked })} />
              <span class="switch__track" aria-hidden="true"><span class="switch__thumb" /></span>
            </span>
            <input type="range" min={0} max={100} step={5} value={Math.round(s.radioEffect * 100)} disabled={!s.radioLofi} aria-label="How old the wireless sounds"
              onInput={(e) => setRadio({ radioEffect: +(e.target as HTMLInputElement).value / 100 })} />
          </label>
          <div class="radio-slider radio-slider--stack">
            <span>Rain and fire underneath</span>
            <Segmented label="Rain and fire under the music" value={s.ambience} onChange={(v) => setAmbience({ ambience: v })} options={AMBIENCE_OPTIONS} />
            {s.ambience !== 'off' && (
              <input type="range" min={0} max={100} step={5} value={Math.round(s.ambienceVolume * 100)} aria-label="Rain and fire level"
                onInput={(e) => setAmbience({ ambienceVolume: +(e.target as HTMLInputElement).value / 100 })} />
            )}
          </div>
        </>
      )}
    </div>
  );
}
