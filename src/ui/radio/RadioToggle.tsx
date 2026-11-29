import { useRef } from 'preact/hooks';
import { useStore } from '@/core/store';
import { settingsStore } from '@/core/settings';
import { useArtChain } from '@/ui/art/probe';
import { radioStatus } from './engine';
import { radioPanelOpen, setRadioPower } from './prefs';
import { MiniRadio } from './RadioArt';
import { RADIO_ART, stationById } from './stations';
import './radio.css';

/**
 * The little wireless in the top bar. Two halves of one set:
 *   the speaker (left): tap to switch on or off; the valves warm up
 *   the dial and knob (right): tap to open the tuning panel
 * A long press anywhere on it also opens the panel. Switching on opens it too, the first time each visit.
 */
let openedThisVisit = false;

export function RadioToggle() {
  const s = useStore(settingsStore);
  const status = useStore(radioStatus);
  const open = useStore(radioPanelOpen);
  const icon = useArtChain([RADIO_ART.icon]);
  const st = stationById(s.radioStation);
  const on = s.radioOn && s.sound;
  const press = useRef<{ t: ReturnType<typeof setTimeout>; long: boolean } | null>(null);

  const down = () => {
    const p = { long: false, t: setTimeout(() => { p.long = true; radioPanelOpen.set(true); }, 500) };
    press.current = p;
  };
  const cancel = () => { if (press.current) clearTimeout(press.current.t); };
  const wasLong = () => { cancel(); const l = !!press.current?.long; press.current = null; return l; };

  const power = () => {
    if (wasLong()) return;
    const next = !on;
    setRadioPower(next);
    if (next && !openedThisVisit) { openedThisVisit = true; radioPanelOpen.set(true); }
    if (!next) radioPanelOpen.set(false);
  };
  const tune = () => { if (wasLong()) return; radioPanelOpen.set(!open); };

  const label = on ? `Radio on: ${st.name}${s.radioMuted ? ' (muted)' : ''}. Switch off` : 'Radio off. Switch on';
  return (
    <div class={`radio-toggle ${on ? 'is-on' : ''} ${status.phase === 'warming' ? 'is-warming' : ''} ${icon ? 'has-art' : ''}`} data-silent>
      {icon ? <img class="radio-toggle__art" src={icon} alt="" /> : <MiniRadio on={on} dial={st.dial} />}
      <span class="radio-toggle__glow" aria-hidden="true" />
      <button type="button" class="radio-toggle__power" aria-pressed={on} aria-label={label} title={on ? 'Switch the radio off' : 'Switch the radio on'}
        onClick={power} onPointerDown={down} onPointerUp={cancel} onPointerLeave={cancel} onContextMenu={(e) => { e.preventDefault(); cancel(); radioPanelOpen.set(true); }} data-silent />
      <button type="button" class="radio-toggle__tune" aria-expanded={open} aria-controls="radio-panel" aria-label="Tune the radio" title="Tune the radio"
        onClick={tune} onPointerDown={down} onPointerUp={cancel} onPointerLeave={cancel} data-silent />
    </div>
  );
}
