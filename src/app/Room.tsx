import { ROOMS, gamesInRoom, type RoomId } from '@/core/registry';
import { TopBar } from '@/ui/TopBar';
import { Podrick } from '@/podrick/Podrick';
import { getStats } from '@/core/profiles';
import { useStore } from '@/core/store';
import { dataStore } from '@/core/profiles';
import { fmtTime } from '@/ui/format';

export function Room({ room }: { room: string }) {
  const def = ROOMS.find((r) => r.id === room) ?? ROOMS[0];
  useStore(dataStore);
  const games = gamesInRoom(def.id as RoomId);
  return (
    <div class="screen" data-room={def.id}>
      <TopBar title={def.name} backTo="" />
      <main class="content">
        <div class="row" style={{ alignItems: 'flex-end', marginBottom: 14, flexWrap: 'nowrap' }}>
          <Podrick pose="point" size={86} />
          <div class="bubble" style={{ marginBottom: 20 }}>{def.podrickLine}</div>
        </div>
        <div class="game-grid">
          {games.map((g) => {
            const s = getStats(g.id);
            const best = Object.values(s.bestTimes);
            const line = g.status !== 'ready' ? 'Coming soon'
              : s.played ? `Played ${s.played}${s.won ? ` · won ${s.won}` : ''}${best.length && !g.bots ? ` · best ${fmtTime(Math.min(...best))}` : ''}`
              : g.tagline;
            return (
              <a class="game-tile" href={g.status === 'ready' ? `#/play/${g.id}` : undefined} aria-disabled={g.status !== 'ready'}>
                <span dangerouslySetInnerHTML={{ __html: `<svg viewBox="0 0 64 64" aria-hidden="true">${g.icon}</svg>` }} />
                <strong>{g.name}</strong>
                <small>{line}</small>
              </a>
            );
          })}
        </div>
      </main>
    </div>
  );
}
