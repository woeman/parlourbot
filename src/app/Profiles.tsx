import { useState } from 'preact/hooks';
import { useStore } from '@/core/store';
import { profilesStore, activeIdStore, createProfile, switchProfile, deleteProfile, updateProfile, AVATAR_COLOURS, type Profile } from '@/core/profiles';
import { TopBar } from '@/ui/TopBar';
import { Avatar } from '@/ui/Avatar';
import { Podrick } from '@/podrick/Podrick';
import { Modal } from '@/ui/Modal';
import { go } from './router';

export function Profiles({ firstRun = false }: { firstRun?: boolean }) {
  const profiles = useStore(profilesStore);
  const active = useStore(activeIdStore);
  const [editing, setEditing] = useState<Profile | 'new' | null>(firstRun ? 'new' : null);
  return (
    <div class="screen">
      <TopBar title="Who's playing?" backTo={firstRun ? undefined : ''} />
      <main class="content content--narrow">
        <div class="row" style={{ alignItems: 'flex-end', flexWrap: 'nowrap', marginBottom: 12 }}>
          <Podrick pose="wave" size={90} />
          <div class="bubble" style={{ marginBottom: 22 }}>
            {profiles.length
              ? 'Each member of the household has their own place card. I keep note of everyone’s scores, streaks and ratings.'
              : 'Good day! Before we begin, may I take your name? Each family member can have their own place card.'}
          </div>
        </div>
        <div class="stack">
          {profiles.map((p) => (
            <div class="panel row" style={{ flexWrap: 'nowrap', outline: p.id === active ? '3px solid var(--brass-400)' : undefined }}>
              <Avatar profile={p} size={48} />
              <div style={{ flex: 1, minWidth: 0 }}>
                <strong style={{ fontFamily: 'var(--font-display)', fontSize: '1.2rem' }}>{p.name}</strong>
                {p.id === active && <div class="muted" style={{ fontSize: '0.85rem' }}>Playing now</div>}
              </div>
              <button class="btn btn--small btn--ghost" onClick={() => setEditing(p)}>Edit</button>
              {p.id !== active && (
                <button class="btn btn--small btn--primary" onClick={() => { switchProfile(p.id); go(''); }}>Play</button>
              )}
            </div>
          ))}
          <button class="btn" onClick={() => setEditing('new')}>+ Add a player</button>
        </div>
      </main>
      {editing && (
        <ProfileEditor
          profile={editing === 'new' ? null : editing}
          canDelete={editing !== 'new'}
          onClose={() => setEditing(null)}
          onSave={(name, colour) => {
            if (editing === 'new') {
              const p = createProfile(name, 0, colour);
              switchProfile(p.id);
              setEditing(null);
              go('');
            } else {
              updateProfile(editing.id, { name, colour });
              setEditing(null);
            }
          }}
          onDelete={() => {
            if (editing !== 'new') deleteProfile(editing.id);
            setEditing(null);
          }}
        />
      )}
    </div>
  );
}

function ProfileEditor({ profile, onSave, onClose, onDelete, canDelete }: {
  profile: Profile | null; onSave: (name: string, colour: string) => void; onClose: () => void; onDelete: () => void; canDelete: boolean;
}) {
  const [name, setName] = useState(profile?.name ?? '');
  const [colour, setColour] = useState(profile?.colour ?? AVATAR_COLOURS[profilesStore.get().length % AVATAR_COLOURS.length]);
  const [confirm, setConfirm] = useState(false);
  return (
    <Modal onClose={onClose} label="Player">
      <h2>{profile ? 'Edit player' : 'New player'}</h2>
      <form class="stack" onSubmit={(e) => { e.preventDefault(); if (name.trim()) onSave(name.trim(), colour); }}>
        <label>
          Name
          <input class="input" value={name} maxLength={20} autoFocus onInput={(e) => setName((e.target as HTMLInputElement).value)} />
        </label>
        <div>
          Colour
          <div class="row" style={{ marginTop: 6 }}>
            {AVATAR_COLOURS.map((c) => (
              <button type="button" aria-label={c} aria-pressed={c === colour} onClick={() => setColour(c)}
                style={{ width: 36, height: 36, borderRadius: '50%', background: c, border: c === colour ? '3px solid var(--brass-400)' : '2px solid #fff', cursor: 'pointer', boxShadow: 'var(--shadow-1)' }} />
            ))}
          </div>
        </div>
        <div class="modal__actions">
          {canDelete && !confirm && <button type="button" class="btn btn--ghost" onClick={() => setConfirm(true)}>Delete</button>}
          {confirm && <button type="button" class="btn" style={{ color: 'var(--bad)' }} onClick={onDelete}>Really delete all their records?</button>}
          <button type="submit" class="btn btn--primary" disabled={!name.trim()}>Save</button>
        </div>
      </form>
    </Modal>
  );
}
