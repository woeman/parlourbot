import type { Trophy, TrophyGroup } from '@/core/achievements';
import { getGame } from '@/core/registry';
import { ArtSlot } from './art/Art';
import { trophyChain } from './art/paths';

const GLYPH: Record<TrophyGroup, string> = {
  firsts: 'M32 18l4 9 10 1-7.5 7 2 10L32 40l-8.5 5 2-10L18 28l10-1z',
  stamina: 'M24 20h16v6c0 6-3.5 9-8 10-4.5-1-8-4-8-10zM29 36h6v6h4v4H25v-4h4z',
  streaks: 'M34 16l-12 18h9l-3 14 13-19h-9z',
  club: 'M28 18h8v4l3 3v6h-4l3 13H26l3-13h-4v-6l3-3z',
  puzzles: 'M20 20h11v5a3 3 0 1 0 2 0v-5h11v11h-5a3 3 0 1 0 0 2h5v11H33v-5a3 3 0 1 0-2 0v5H20z',
  daily: 'M21 22h22v22H21zM21 28h22M27 18v6M37 18v6',
  rooms: 'M22 46V22l10-6 10 6v24zM29 46v-9h6v9',
  ranks: 'M22 20l10 6 10-6v8l-10 6-10-6zM22 32l10 6 10-6v8l-10 6-10-6z',
  house: 'M32 18a10 10 0 1 0 10 10 8 8 0 0 1-10-10z',
  family: 'M26 26a4 4 0 1 0 0-.1zM38 26a4 4 0 1 0 0-.1zM18 44c1-6 4-9 8-9s7 3 8 9M30 44c1-6 4-9 8-9s7 3 8 9',
};

/**
 * A trophy's picture: trophies/<id>.png, else its special picture, else trophies/group-<group>.png,
 * else the drawn medal. Greyed while locked.
 */
export function TrophyMedal({ trophy, unlocked, size = 56 }: { trophy: Trophy; unlocked: boolean; size?: number }) {
  const px = `${size}px`;
  return (
    <span class={`medal-art ${unlocked ? 'is-on' : 'is-off'}`} style={{ width: px, height: px }} aria-hidden="true">
      <ArtSlot paths={trophyChain(trophy)} fallback={<DrawnMedal trophy={trophy} unlocked={unlocked} size={size} />} />
    </span>
  );
}

/** A round brass medal, engraved; dull pewter while locked. */
export function DrawnMedal({ trophy, unlocked, size = 56 }: { trophy: Trophy; unlocked: boolean; size?: number }) {
  const game = trophy.gameId ? getGame(trophy.gameId) : undefined;
  return (
    <span class={`medal ${unlocked ? 'medal--on' : 'medal--off'}`} style={{ width: `${size}px`, height: `${size}px` }} aria-hidden="true">
      <svg viewBox="0 0 64 64" width={size} height={size}>
        <circle cx="32" cy="32" r="30" class="medal__rim" />
        <circle cx="32" cy="32" r="25" class="medal__face" />
        <circle cx="32" cy="32" r="22" fill="none" class="medal__ring" stroke-dasharray="1.5 2.5" />
        {game
          ? <g transform="translate(16 16) scale(.5)" class="medal__icon" dangerouslySetInnerHTML={{ __html: game.icon }} />
          : <path d={GLYPH[trophy.group]} class="medal__glyph" />}
      </svg>
    </span>
  );
}
