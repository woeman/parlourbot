import { ROOMS, gamesInRoom, type RoomId } from '@/core/registry';
import { TopBar } from '@/ui/TopBar';
import { getStats, getRating } from '@/core/profiles';
import { useStore } from '@/core/store';
import { dataStore } from '@/core/profiles';
import { settingsStore } from '@/core/settings';
import { displayRating } from '@/core/ratings';
import { fmtTime } from '@/ui/format';
import { ArtImage } from '@/ui/ArtImage';
import { GameVignette } from '@/ui/art/Art';
import { StaffPortrait } from '@/ui/art/StaffPortrait';
import { ROOM_HOST, STAFF } from '@/ui/art/paths';
import { tierOf, tierAt } from '@/core/tiers';
import { TierBadge } from '@/ui/TierBadge';

export function Room({ room }: { room: string }) {
  const def = ROOMS.find((r) => r.id === room) ?? ROOMS[0];
  const data = useStore(dataStore);
  const quiet = useStore(settingsStore).chattiness === 'quiet';
  const games = gamesInRoom(def.id as RoomId);
  const host = STAFF[ROOM_HOST[def.id]];
  return (
    <div class="screen screen--room" data-room={def.id}>
      <ArtImage src={`art/rooms/${def.id}.jpg`} class="room-backdrop" />
      <TopBar title={def.name} backTo="" />
      <main class="content">
        <div class="podrick-says host-says">
          <span class="host-says__who">
            <StaffPortrait id={host.id} pose="greet" size={76} />
            <span class="host-says__name">{host.name}</span>
          </span>
          <div class="bubble">{quiet ? def.tagline + '.' : host.line}</div>
        </div>
        <ul class="game-grid" aria-label={`Games in ${def.name}`}>
          {games.map((g) => {
            const s = getStats(g.id);
            const ready = g.status === 'ready';
            const best = Object.values(s.bestTimes);
            const rated = data.ratings[g.id] ? displayRating(getRating(g.id)) : null;
            const line = !ready ? 'Coming soon'
              : s.played
                ? `Played ${s.played}${s.won ? ` · won ${s.won}` : ''}${rated ? ` · rated ${rated.value}${rated.provisional ? '?' : ''}` : best.length ? ` · best ${fmtTime(Math.min(...best))}` : ''}`
                : g.tagline;
            const inner = (
              <>
                <span class="game-tile__icon" aria-hidden="true"><GameVignette game={g} /></span>
                <strong>{g.name}</strong>
                <small>{line}</small>
                {!ready && <span class="game-tile__soon">Soon</span>}
                {ready && s.played > 0 && (() => { const t = tierOf(g, data).tier; return <TierBadge tier={t} size={22} class="game-tile__tier" label={`Rank: ${tierAt(t).name}`} />; })()}
              </>
            );
            return (
              <li>
                {ready
                  ? <a class="game-tile" href={`#/play/${g.id}`}>{inner}</a>
                  : <div class="game-tile" aria-disabled="true">{inner}</div>}
              </li>
            );
          })}
        </ul>
      </main>
    </div>
  );
}
