import { SCHEMES, onWallpaperSetting } from '@/core/scheme';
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
import { haptic, hapticsSupported } from '@/ui/haptics';
import { todayKey } from '@/core/rng';
import { Modal } from '@/ui/Modal';
import { RadioSettings } from '@/ui/radio/RadioSettings';
import { startTour } from '@/tutorial/tour';
import { NewsDot } from './extras/Changelog';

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
    setMsg('Backup saved. Keep it somewhere safer than the attic.');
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
      setMsg('That is not a Parlour Bot backup. Possibly a shopping list.');
    }
  };

  const doRestore = () => {
    if (!pendingRestore) return;
    importAll(pendingRestore.data);
    reloadSettings();
    reloadProfiles();
    setPendingRestore(null);
    setMsg('All restored. Every score is back, for better or worse.');
  };

  return (
    <div class="screen">
      <TopBar title="Settings" backTo="" />
      <main class="content content--narrow stack">
        <section class="panel settings-group" aria-labelledby="set-comfort">
          <h2 id="set-comfort">Comfort</h2>
          <Toggle
            label="Larger text"
            desc="Bigger writing everywhere. Squinting helps no one."
            checked={s.largeText}
            onChange={(v) => updateSettings({ largeText: v })}
          />
          <Toggle
            label="High contrast"
            desc="Darker ink, plainer walls, firmer outlines. Less atmosphere, more legibility."
            checked={s.highContrast}
            onChange={(v) => updateSettings({ highContrast: v })}
          />
          <div class="setting">
            <div class="setting__text">
              <strong id="lbl-motion">Animations</strong>
              <span class="muted">Fewer things wobbling about. Kinder to the nerves.</span>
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
            desc="Soft clicks and chimes. Nothing jolly."
            checked={s.sound}
            onChange={(v) => { updateSettings({ sound: v }); if (v) playSound('chime'); }}
          />
          <Toggle
            label="Haptics"
            desc={hapticsSupported() ? 'A small buzz when a piece lands or a game is won. On phones that can.' : 'A small buzz when a piece lands or a game is won. This device cannot buzz, which is restful.'}
            checked={s.haptics}
            onChange={(v) => { updateSettings({ haptics: v }); if (v) haptic('double'); }}
          />
          <RadioSettings />
          <div class="setting">
            <div class="setting__text">
              <strong>Podrick's chattiness</strong>
              <span class="muted">Quiet: Podrick only speaks for hints and results. He will sulk silently.</span>
            </div>
            <Segmented
              label="Podrick's chattiness"
              value={s.chattiness}
              onChange={(v) => {
                updateSettings({ chattiness: v });
                say(v === 'quiet' ? 'Very good. I shall stand in the corner, like a coat stand with feelings.' : 'Splendid. The commentary resumes. You were warned.', v === 'quiet' ? 'bow' : 'wave');
              }}
              options={[{ id: 'quiet', label: 'Quiet' }, { id: 'normal', label: 'Normal' }]}
            />
          </div>
          <Toggle
            label="Animated Podrick"
            desc="He fidgets on the front page and gestures through the lessons. Off saves the battery, and his dignity."
            checked={s.podrick3d}
            onChange={(v) => updateSettings({ podrick3d: v })}
          />
          <Toggle
            label="Seasonal decorations"
            desc="Garlands at Christmas, lanterns at Halloween. Podrick dresses up, under protest."
            checked={s.seasonal}
            onChange={(v) => updateSettings({ seasonal: v })}
          />
          <label class="setting">
            <span class="setting__text">
              <strong>Wallpaper</strong>
              <span class="muted">A new paper and palette each time you come in, or keep one. The damp stays either way.</span>
            </span>
            <select
              class="input setting__select"
              value={s.wallpaper}
              onChange={(e) => {
                const v = (e.target as HTMLSelectElement).value;
                updateSettings({ wallpaper: v });
                onWallpaperSetting(v);
              }}
            >
              <option value="rotate">New each visit</option>
              {SCHEMES.map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}
            </select>
          </label>
        </section>

        <section class="panel settings-group" aria-labelledby="set-wardrobe">
          <h2 id="set-wardrobe">Wardrobe</h2>
          <div class="setting">
            <div class="setting__text">
              <strong>Podrick’s outfits, card backs and board styles</strong>
              <span class="muted">He changes each visit, or pin one. Purely cosmetic, like most dignity.</span>
            </div>
            <a class="btn" href="#/wardrobe">Open the wardrobe</a>
          </div>
        </section>

        <section class="panel settings-group" aria-labelledby="set-lessons">
          <h2 id="set-lessons">Lessons</h2>
          <div class="setting">
            <div class="setting__text">
              <strong>Show the tutorials again</strong>
              <span class="muted">Podrick offers every lesson again, to everyone. He is used to repeating himself.</span>
            </div>
            <button class="btn" onClick={() => { resetTutorials(); setMsg('Done. I shall explain everything again. Marvellous.'); }}>Reset tutorials</button>
          </div>
          <div class="setting">
            <div class="setting__text">
              <strong>Tour of the house</strong>
              <span class="muted">Podrick shows you every room and button. Slowly. With commentary.</span>
            </div>
            <button class="btn" data-tut="tour-again" onClick={startTour}>Take the tour</button>
          </div>
        </section>

        <section class="panel settings-group" aria-labelledby="set-data">
          <h2 id="set-data">Your records</h2>
          <p class="muted" style={{ marginTop: '0' }}>
            Everything is kept on this device only: {profiles.length} player{profiles.length === 1 ? '' : 's'}, their scores, streaks and ratings.
            Back up to move to a new device. Devices do not last. Little does.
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
              <span class="muted">A family games room in a damp house, hosted by Podrick the Pigeon. Works offline, unlike the boiler.</span>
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
          <div class="release-links">
            <a class="btn btn--small" href="#/changelog">What’s new<NewsDot /></a>
            <a class="btn btn--small" href="#/credits">Licences and credits</a>
          </div>
          <h3>Credits</h3>
          <ul class="about-list">
            <li>Design, games and Podrick: the Parlour Bot household, who should get out more.</li>
            <li>Built with Preact, Vite and Workbox (MIT licence).</li>
            <li>Music on the wireless made with Suno. The recordings are not open-licensed: all rights reserved.</li>
            <li>Ratings use Mark Glickman's Glicko-2 system.</li>
          </ul>
          <h3>Fonts</h3>
          <ul class="about-list">
            <li><strong>IM Fell English SC</strong> by Igino Marini, SIL Open Font License 1.1.</li>
            <li><strong>Libre Caslon Text</strong> by Pablo Impallari, SIL Open Font License 1.1.</li>
            <li><strong>Cinzel Decorative</strong> by Natanael Gama, SIL Open Font License 1.1.</li>
          </ul>
        </section>
      </main>

      {pendingRestore && (
        <Modal onClose={() => setPendingRestore(null)} label="Restore backup">
          <div class="modal__podrick"><Podrick pose="think" size={90} /></div>
          <h2>Restore this backup?</h2>
          <p class="center">
            It holds {pendingRestore.players} player{pendingRestore.players === 1 ? '' : 's'}.
            This replaces everything on this device. It cannot be undone, like most decisions.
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
