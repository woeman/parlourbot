import type { ComponentChildren } from 'preact';
import { go } from '@/app/router';
import { IconBack } from './icons';
import { useStore } from '@/core/store';
import { activeIdStore, profilesStore } from '@/core/profiles';
import { Avatar } from './Avatar';

export function TopBar({ title, backTo, right }: { title: string; backTo?: string; right?: ComponentChildren }) {
  const id = useStore(activeIdStore);
  const profiles = useStore(profilesStore);
  const p = profiles.find((x) => x.id === id) ?? null;
  return (
    <header class="topbar">
      <div class="topbar__inner">
        {backTo != null ? (
          <button class="iconbtn" aria-label="Back" onClick={() => go(backTo)}><IconBack /></button>
        ) : (
          <span style={{ width: 44 }} />
        )}
        <div class="topbar__title">{title}</div>
        {right}
        <button class="iconbtn" aria-label="Switch player" onClick={() => go('profiles')} title={p?.name}>
          <Avatar profile={p} size={32} />
        </button>
      </div>
    </header>
  );
}
