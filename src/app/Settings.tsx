import { useRef, useState } from 'preact/hooks';
import { TopBar } from '@/ui/TopBar';
import { Segmented } from '@/ui/Segmented';
import { useStore } from '@/core/store';
import { settingsStore, updateSettings, reloadSettings } from '@/core/settings';
import { exportAll, importAll } from '@/core/storage';
import { reloadProfiles, resetTutorials, profilesStore } from '@/core/profiles';
import { Podrick, PODRICK_POSES } from '@/podrick/Podrick';
import { say } from '@/podrick/speech';
import { playSound } from '@/ui/sound';
import { todayKey } from '@/core/rng';
import { Modal } from '@/ui/Modal';

const VERSION = import.meta.env.VITE_APP_VERSION ?? '0.1.0';

export function Settings() {
  const s = useStore(settingsStore);
  const profiles = useStore(profilesStore);
  const fileRef = useRef<HTMLInputElement>(null);
  const [msg, setMsg] = useState<string | null>(null);
  const [pendingRestore, setPendingRestore] = useState<{ data: Record<string, unknown>; players: number } | null>(null);

  const backup = () => {
    const data = { app: 'parlour-bot', version: VERSION, exported: new Date().toISOString(), data: exportAll() };
    const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = `parlour-bot-backup-${todayKey()}.json`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 2000);
    setMsg('Backup saved. Keep it somewhere safe, such as your email or cloud drive.');
  };

  const pickFile = async (e: Event) => {
    const input = e.target as HTMLInputElement;
    const f = input.files?.[0];
    input.value = '';
    if (!f) return;
    try {
      const json = JSON.parse(await f.text());
      const data = (json && typeof json === 'object' && 'data' in json ? json.data : json) as Record<string, unknown>;
      const keys = Object.keys(data ?? {}).filter((k) => k.startsWith('pb:'));
      if (!keys.length) throw new Error('none');
      const players = Array.isArray(data['pb:profiles']) ? (data['pb:profiles'] as unknown[]).length : 0;
      setPendingRestore({ data, players });
    } catch {
      setMsg('Sorry, that file does not look like a Parlour Bot backup.');
    }
  };

  const doRestore = () => {
    if (!pendingRestore) return;
    importAll(pendingRestore.data);
    reloadSettings();
    reloadProfiles();
    setPendingRestore(null);
    setMsg('All restored. Every score and streak is back where it belongs.');
  };

  return (
    <div class="screen">
      <TopBar title="Settings" backTo="" />
      <main class="content content--narrow stack">
        <section class="panel settings-group" aria-labelledby="set-comfort">
          <h2 id="set-comfort">Comfort</h2>
          <Toggle
            label="Large text"
            desc="Makes all writing bigger and easier to read."
            checked={s.largeText}
            onChange={(v) => updateSettings({ largeText: v })}
          />
          <div class="setting">
            <div class="setting__text">
              <strong id="lbl-motion">Animations</strong>
              <span class="muted">Fewer animations can be gentler on the eyes.</span>
            </div>
            <Segmented
              label="Animations"
              value={s.reducedMotion}
              onChange={(v) => updateSettings({ reducedMotion: v })}
              options={[{ id: 'system', label: 'Auto' }, { id: 'off', label: 'Full' }, { id: 'on', label: 'Reduced' }]}
            />
          </div>
          <Toggle
            label="Sounds"
            desc="Soft clicks and chimes."
            checked={s.sound}
            onChange={(v) => { updateSettings({ sound: v }); if (v) playSound('chime'); }}
          />
          <div class="setting">
            <div class="setting__text">
              <strong>Podrick's chattiness</strong>
              <span class="muted">Quiet: he only speaks when you ask for a hint, or at the end of a game.</span>
            </div>
            <Segmented
              label="Podrick's chattiness"
              value={s.chattiness}
              onChange={(v) => {
                updateSettings({ chattiness: v });
                say(v === 'quiet' ? 'Very good. I shall be as quiet as a church mouse. A pigeon mouse.' : 'Delighted to be of service. Do call on me any time.', v === 'quiet' ? 'bow' : 'wave');
              }}
              options={[{ id: 'quiet', label: 'Quiet' }, { id: 'normal', label: 'Normal' }]}
            />
          </div>
        </section>

        <section class="panel settings-group" aria-labelledby="set-lessons">
          <h2 id="set-lessons">Lessons</h2>
          <div class="setting">
            <div class="setting__text">
              <strong>Show the tutorials again</strong>
              <span class="muted">Podrick will offer each game's lesson again, for every player.</span>
            </div>
            <button class="btn" onClick={() => { resetTutorials(); setMsg('Done. Podrick will offer each lesson again.'); }}>Reset tutorials</button>
          </div>
        </section>

        <section class="panel settings-group" aria-labelledby="set-data">
          <h2 id="set-data">Your records</h2>
          <p class="muted" style={{ marginTop: '0' }}>
            Everything is kept on this device only: {profiles.length} player{profiles.length === 1 ? '' : 's'}, their scores, streaks and ratings.
            Make a backup to move to a new phone or computer.
          </p>
          <div class="row">
            <button class="btn btn--primary" onClick={backup}>Back up to a file</button>
            <button class="btn" onClick={() => fileRef.current?.click()}>Restore from a file</button>
            <input ref={fileRef} type="file" accept="application/json,.json" hidden onChange={pickFile} aria-label="Choose backup file" />
          </div>
        </section>

        {msg && <p class="panel settings-msg" role="status">{msg}</p>}

        <section class="panel settings-group" aria-labelledby="set-about">
          <h2 id="set-about">About Parlour Bot</h2>
          <div class="about-head">
            <Podrick pose="bow" size={72} />
            <p style={{ margin: '0' }}>
              <strong>Parlour Bot</strong> version {VERSION}<br />
              <span class="muted">A cosy family games room, hosted by Podrick the Pigeon. Works offline once loaded.</span>
            </p>
          </div>
          <div class="wardrobe" aria-label="Podrick's poses">
            {PODRICK_POSES.map((p) => (
              <figure>
                <Podrick pose={p} size={64} animate={false} label="" />
                <figcaption>{p}</figcaption>
              </figure>
            ))}
          </div>
          <h3>Credits</h3>
          <ul class="about-list">
            <li>Design, games and Podrick: the Parlour Bot household.</li>
            <li>Built with Preact, Vite and Workbox (MIT licence).</li>
            <li>Ratings use Mark Glickman's Glicko-2 system.</li>
          </ul>
          <h3>Fonts</h3>
          <ul class="about-list">
            <li><strong>Playfair Display</strong> by Claus Eggers Sørensen, SIL Open Font License 1.1.</li>
            <li><strong>Lora</strong> by Cyreal, SIL Open Font License 1.1.</li>
          </ul>
        </section>
      </main>

      {pendingRestore && (
        <Modal onClose={() => setPendingRestore(null)} label="Restore backup">
          <div class="modal__podrick"><Podrick pose="think" size={90} /></div>
          <h2>Restore this backup?</h2>
          <p class="center">
            It holds {pendingRestore.players} player{pendingRestore.players === 1 ? '' : 's'}.
            Restoring replaces everything on this device with the backup.
          </p>
          <div class="modal__actions">
            <button class="btn" onClick={() => setPendingRestore(null)}>Cancel</button>
            <button class="btn btn--primary" onClick={doRestore}>Replace and restore</button>
          </div>
        </Modal>
      )}
    </div>
  );
}

function Toggle({ label, desc, checked, onChange }: { label: string; desc?: string; checked: boolean; onChange: (v: boolean) => void }) {
  return (
    <label class="setting">
      <span class="setting__text">
        <strong>{label}</strong>
        {desc && <span class="muted">{desc}</span>}
      </span>
      <span class="switch">
        <input type="checkbox" role="switch" checked={checked} onChange={(e) => onChange((e.target as HTMLInputElement).checked)} />
        <span class="switch__track" aria-hidden="true"><span class="switch__thumb" /></span>
      </span>
    </label>
  );
}
