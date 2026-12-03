import { useState } from 'preact/hooks';
import { useStore } from '@/core/store';
import { profilesStore, activeIdStore, createProfile, switchProfile, deleteProfile, updateProfile, readData, AVATAR_COLOURS, type Profile } from '@/core/profiles';
import { TopBar } from '@/ui/TopBar';
import { Avatar } from '@/ui/Avatar';
import { Podrick } from '@/podrick/Podrick';
import { Scene } from '@/ui/art/Art';
import { scenePath } from '@/ui/art/paths';
import { Modal } from '@/ui/Modal';
import { say } from '@/podrick/speech';
import { go, routeStore } from './router';
import { trophyList } from '@/core/trophies';
import type { Trophy } from '@/core/achievements';
import { TrophyMedal } from '@/ui/TrophyMedal';
import { allGames } from '@/core/registry';
import { houseTier, tierAt } from '@/core/tiers';
import { TierBadge } from '@/ui/TierBadge';
import { evaluate, levelAt, registerOf, vowLabel } from '@/core/register';

const COLOUR_NAMES: Record<string, string> = {
  '#7b3940': 'Dusty claret', '#34584a': 'Bottle green', '#3a4a6b': 'Ink blue', '#8a6a2e': 'Tarnished brass',
  '#5a4865': 'Bruised violet', '#4a5e34': 'Moss', '#6a4a32': 'Conker', '#4a5258': 'Slate',
  '#8c2f39': 'Claret', '#2f5d50': 'Bottle green', '#2b4c7e': 'Navy', '#a8741a': 'Mustard',
  '#5b3a6e': 'Plum', '#3f6e2a': 'Moss', '#7a4a2a': 'Conker', '#45535e': 'Slate',
};

function playAs(p: Profile, isNew = false) {
  switchProfile(p.id);
  // from the Players page, go home; from the welcome gate on a deep link (an invite, a daily puzzle), stay on it
  if (routeStore.get().name === 'profiles') go('');
  const back = [
    `Ah, ${p.name}. You came back. They usually do.`,
    `Welcome back, ${p.name}. Nothing has changed. Nothing ever does.`,
    `${p.name}. I had almost given up hope. My natural state.`,
  ];
  setTimeout(() => say(isNew
    ? `Charmed, ${p.name}. Pick a room. I shall keep score, and my opinions to myself. Mostly.`
    : back[Math.floor(Math.random() * back.length)], isNew ? 'bow' : 'wave'), 60);
}

export function Profiles({ firstRun = false }: { firstRun?: boolean }) {
  const profiles = useStore(profilesStore);
  const active = useStore(activeIdStore);
  const [editing, setEditing] = useState<Profile | 'new' | null>(null);
  const trophies = trophyList();

  if (firstRun) {
    return (
      <div class="screen screen--profiles">
        <TopBar title="Parlour Bot" hideProfile />
        <main class="content content--narrow">
          <Scene paths={[scenePath('welcome'), scenePath('splash')]} class="welcome-scene" label="The house on the hill, in the rain" />
          <div class="welcome">
            <Podrick pose="wave" size={150} />
            <div class="bubble welcome__bubble">
              <strong class="home-hero__greet">Good day. I am Podrick,</strong> butler of this house, such as it is.
              Type your name, pick a colour, and press <em>Take a seat</em>.
            </div>
          </div>
          <div class="panel">
            <ProfileForm submitLabel="Take a seat" onSave={(name, colour) => playAs(createProfile(name, 0, colour), true)} />
          </div>
          <p class="center muted-on-bg small">You can add more players later. It all stays on this device. No one will ever know.</p>
        </main>
      </div>
    );
  }

  return (
    <div class="screen">
      <TopBar title="Who's playing?" backTo={active ? '' : undefined} hideProfile={!active} />
      <main class="content content--narrow">
        <div class="podrick-says">
          <Podrick pose="wave" size={90} />
          <div class="bubble">
            {active ? 'Tap your place card to play. Tap Edit to change it. I have no favourites. Officially.' : 'Who is playing? Tap your place card. The rest of us will wait.'}
          </div>
        </div>
        <ul class="place-cards" aria-label="Players">
          {profiles.map((p) => {
            const isActive = p.id === active;
            const d = readData(p.id);
            const played = Object.values(d.games).reduce((n, s) => n + (s?.played ?? 0), 0);
            const tro = Object.entries(d.trophies ?? {}).sort((a, b) => b[1] - a[1]);
            const house = played ? houseTier(allGames(), d).tier : null;
            const reg = d.register ? evaluate(registerOf(d)) : null;
            const recent = tro.slice(0, 3).map(([tid]) => trophies.find((t) => t.id === tid)).filter((t): t is Trophy => !!t);
            return (
              <li class={`place-card ${isActive ? 'is-active' : ''}`}>
                <button class="place-card__main" onClick={() => (isActive ? go('') : playAs(p))} aria-label={isActive ? `${p.name}, playing now. Go to the games room` : `Play as ${p.name}`}>
                  <Avatar profile={p} size={52} />
                  <span class="place-card__text">
                    <span class="place-card__name">{p.name}</span>
                    <span class="place-card__meta">{isActive ? 'Playing now' : played ? `${played} game${played === 1 ? '' : 's'} played` : 'No games yet. Lucky them.'}</span>
                    {house != null && (
                      <span class="place-card__tier"><TierBadge tier={house} size={20} label={false} />House tier: {tierAt(house).name}</span>
                    )}
                    {reg && (reg.vow || reg.points > 0) && (
                      <span class="place-card__tier">Register: {levelAt(reg.level).name}{reg.vow ? ` · ${vowLabel(reg.vow).toLowerCase()}` : ''}</span>
                    )}
                    {tro.length > 0 && (
                      <span class="place-card__trophies" title={recent.map((t) => t.title).join(', ')}>
                        {recent.map((t) => <TrophyMedal trophy={t} unlocked size={20} />)}
                        <span>{tro.length} troph{tro.length === 1 ? 'y' : 'ies'}</span>
                      </span>
                    )}
                  </span>
                </button>
                <button class="btn btn--small btn--ghost place-card__edit" onClick={() => setEditing(p)} aria-label={`Edit ${p.name}`}>Edit</button>
              </li>
            );
          })}
        </ul>
        <button class="btn add-player" onClick={() => setEditing('new')}>+ Add a player</button>
      </main>
      {editing && (
        <Modal onClose={() => setEditing(null)} label={editing === 'new' ? 'No games yet. Lucky them.' : 'Edit player'}>
          <h2>{editing === 'new' ? 'No games yet. Lucky them.' : 'Edit player'}</h2>
          <ProfileForm
            profile={editing === 'new' ? null : editing}
            submitLabel={editing === 'new' ? 'Add and play' : 'Save'}
            onCancel={() => setEditing(null)}
            onSave={(name, colour) => {
              if (editing === 'new') {
                setEditing(null);
                playAs(createProfile(name, 0, colour), true);
              } else {
                updateProfile(editing.id, { name, colour });
                setEditing(null);
              }
            }}
            onDelete={editing === 'new' ? undefined : () => { deleteProfile(editing.id); setEditing(null); }}
          />
        </Modal>
      )}
    </div>
  );
}

function ProfileForm({ profile = null, onSave, onCancel, onDelete, submitLabel }: {
  profile?: Profile | null; onSave: (name: string, colour: string) => void; onCancel?: () => void; onDelete?: () => void; submitLabel: string;
}) {
  const [name, setName] = useState(profile?.name ?? '');
  const [colour, setColour] = useState(profile?.colour ?? AVATAR_COLOURS[profilesStore.get().length % AVATAR_COLOURS.length]);
  const [confirm, setConfirm] = useState(false);
  const preview: Profile = { id: 'preview', name: name.trim() || '?', avatar: 0, colour, createdAt: 0 };
  return (
    <form class="stack profile-form" onSubmit={(e) => { e.preventDefault(); if (name.trim()) onSave(name.trim(), colour); }}>
      <div class="profile-form__row">
        <Avatar profile={preview} size={56} />
        <label class="profile-form__name">
          <span>Name</span>
          <input class="input" value={name} maxLength={20} autoFocus autoComplete="off" placeholder="e.g. Grandma, Sam"
            onInput={(e) => setName((e.target as HTMLInputElement).value)} />
        </label>
      </div>
      <fieldset class="colour-pick">
        <legend>Colour</legend>
        <div class="row">
          {AVATAR_COLOURS.map((c) => (
            <button type="button" class="colour-swatch" aria-label={COLOUR_NAMES[c] ?? c} aria-pressed={c === colour} onClick={() => setColour(c)} style={{ background: c }} />
          ))}
        </div>
      </fieldset>
      <div class="modal__actions">
        {onDelete && !confirm && <button type="button" class="btn btn--ghost" onClick={() => setConfirm(true)}>Delete</button>}
        {onDelete && confirm && <button type="button" class="btn btn--danger" onClick={onDelete}>Yes, delete {profile?.name} and their records for ever</button>}
        {onCancel && <button type="button" class="btn" onClick={onCancel}>Cancel</button>}
        <button type="submit" class="btn btn--primary" disabled={!name.trim()}>{submitLabel}</button>
      </div>
    </form>
  );
}
