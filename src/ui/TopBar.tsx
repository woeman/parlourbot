import type { ComponentChildren } from 'preact';
import { go } from '@/app/router';
import { IconBack } from './icons';
import { useStore } from '@/core/store';
import { activeIdStore, profilesStore } from '@/core/profiles';
import { Avatar } from './Avatar';
import { AmbienceButton } from './AmbienceButton';
import { settingsStore } from '@/core/settings';

export function TopBar({ title, backTo, right, hideProfile = false, ambience, lead }: {
  title: string;
  /** small picture before the title (e.g. a game's vignette) */
  lead?: ComponentChildren;
  backTo?: string;
  right?: ComponentChildren;
  /** hide the player chip (first-run screen) */
  hideProfile?: boolean;
  /** show the ambience control; by default it only shows while ambience is playing (so it can be muted) */
  ambience?: boolean;
}) {
  const s = useStore(settingsStore);
  const showAmb = ambience ?? s.ambience !== 'off';
  const id = useStore(activeIdStore);
  const profiles = useStore(profilesStore);
  const p = profiles.find((x) => x.id === id) ?? null;
  return (
    <header class="topbar">
      <div class="topbar__inner">
        {backTo != null ? (
          <button class="iconbtn" aria-label="Back" onClick={() => go(backTo)}><IconBack /></button>
        ) : (
          <span class="topbar__spacer" aria-hidden="true" />
        )}
        {lead}
        <h1 class="topbar__title">{title}</h1>
        {right}
        {showAmb && <AmbienceButton />}
        {hideProfile ? (
          <span class="topbar__spacer" aria-hidden="true" />
        ) : (
          <button class="iconbtn" aria-label={p ? `Playing as ${p.name}. Switch player` : 'Choose player'} onClick={() => go('profiles')} title={p ? `${p.name} (switch player)` : 'Choose player'}>
            <Avatar profile={p} size={32} />
          </button>
        )}
      </div>
    </header>
  );
}
