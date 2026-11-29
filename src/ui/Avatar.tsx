import type { Profile } from '@/core/profiles';
export function Avatar({ profile, size = 36 }: { profile: Profile | null; size?: number }) {
  const initials = (profile?.name ?? '?').split(/\s+/).map((w) => w[0]).join('').slice(0, 2).toUpperCase();
  return (
    <span class="avatar" style={{ width: `${size}px`, height: `${size}px`, fontSize: `${size * 0.42}px`, background: profile?.colour ?? '#777' }}>
      {initials}
    </span>
  );
}
