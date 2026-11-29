import { useStore } from '@/core/store';
import { settingsStore } from '@/core/settings';
import { Segmented } from '@/ui/Segmented';
import { AMBIENCE_OPTIONS, setAmbience } from '@/ui/ambience';
import { radioPanelOpen, setRadio, tuneTo } from './prefs';
import { STATIONS, stationById, type StationId } from './stations';

/** The wireless rows in Settings (the Comfort group): the same controls as the panel, plus pause-in-background. */
export function RadioSettings() {
  const s = useStore(settingsStore);
  const st = stationById(s.radioStation);
  return (
    <>
      <Switch label="The wireless" desc={`Music from the old set in the top bar. Now on: ${st.name}.${!s.sound && s.radioOn ? ' Silent while Sounds is off.' : ''}`}
        checked={s.radioOn} onChange={(v) => setRadio({ radioOn: v })} />
      <div class="setting">
        <span class="setting__text">
          <strong>Station</strong>
          <span class="muted">{st.blurb} <button type="button" class="radio-linkbtn" onClick={() => radioPanelOpen.set(true)}>Open the dial</button></span>
        </span>
        <select class="radio-select" value={st.id} onChange={(e) => tuneTo((e.target as HTMLSelectElement).value as StationId)} aria-label="Station">
          {STATIONS.map((x) => <option value={x.id}>{x.name}</option>)}
        </select>
      </div>
      <label class="setting">
        <span class="setting__text"><strong>Radio volume</strong><span class="muted">Loud enough to brood. Quiet enough to think.</span></span>
        <input class="amb-range" type="range" min={0} max={100} step={5} value={Math.round(s.radioVolume * 100)} aria-label="Radio volume"
          onInput={(e) => setRadio({ radioVolume: +(e.target as HTMLInputElement).value / 100 })} />
      </label>
      <Switch label="Old wireless sound" desc="Crackle, hiss and a wobble in the valves. Turn off for the plain recording."
        checked={s.radioLofi} onChange={(v) => setRadio({ radioLofi: v })} />
      {s.radioLofi && (
        <label class="setting">
          <span class="setting__text"><strong>How old</strong><span class="muted">From a nice set to one rescued from a skip.</span></span>
          <input class="amb-range" type="range" min={0} max={100} step={5} value={Math.round(s.radioEffect * 100)} aria-label="How old the wireless sounds"
            onInput={(e) => setRadio({ radioEffect: +(e.target as HTMLInputElement).value / 100 })} />
        </label>
      )}
      <div class="setting">
        <div class="setting__text">
          <strong>Rain and fire under the music</strong>
          <span class="muted">Weather at the window while the band plays. The Rain and Fire station has them on their own.</span>
        </div>
        <Segmented label="Rain and fire under the music" value={s.ambience} onChange={(v) => setAmbience({ ambience: v })} options={AMBIENCE_OPTIONS} />
      </div>
      {s.ambience !== 'off' && (
        <label class="setting">
          <span class="setting__text"><strong>Rain and fire level</strong><span class="muted">How much weather, relative to the band.</span></span>
          <input class="amb-range" type="range" min={0} max={100} step={5} value={Math.round(s.ambienceVolume * 100)} aria-label="Rain and fire level"
            onInput={(e) => setAmbience({ ambienceVolume: +(e.target as HTMLInputElement).value / 100 })} />
        </label>
      )}
      <Switch label="Pause in the background" desc="The wireless stops when you leave the app. Off: it plays on, like a lodger."
        checked={s.radioPauseHidden} onChange={(v) => setRadio({ radioPauseHidden: v })} />
    </>
  );
}

function Switch({ label, desc, checked, onChange }: { label: string; desc: string; checked: boolean; onChange: (v: boolean) => void }) {
  return (
    <label class="setting">
      <span class="setting__text"><strong>{label}</strong><span class="muted">{desc}</span></span>
      <span class="switch">
        <input type="checkbox" role="switch" checked={checked} onChange={(e) => onChange((e.target as HTMLInputElement).checked)} />
        <span class="switch__track" aria-hidden="true"><span class="switch__thumb" /></span>
      </span>
    </label>
  );
}
