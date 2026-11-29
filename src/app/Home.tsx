import { ROOMS, gamesInRoom } from '@/core/registry';
import { useStore } from '@/core/store';
import { activeIdStore, profilesStore } from '@/core/profiles';
import { Podrick } from '@/podrick/Podrick';
import { TopBar } from '@/ui/TopBar';
import { ArtImage } from '@/ui/ArtImage';
import { IconChart, IconCog } from '@/ui/icons';
import { go } from './router';

const DOOR_BG: Record<string, string> = {
  puzzle: 'linear-gradient(160deg, #f7f1e3 0%, #d9ceb4 100%)',
  cards: 'radial-gradient(ellipse at 50% 30%, #2d7a52, #123a26)',
  board: 'repeating-linear-gradient(92deg, rgba(255,220,170,.07) 0 3px, transparent 3px 11px), linear-gradient(160deg, #7a4626, #3e2010)',
  word: 'radial-gradient(ellipse at 50% 20%, #3c5c51, #18291f)',
};

export function Home() {
  const id = useStore(activeIdStore);
  const p = useStore(profilesStore).find((x) => x.id === id);
  const hour = new Date().getHours();
  const greet = hour < 12 ? 'Good morning' : hour < 18 ? 'Good afternoon' : 'Good evening';
  return (
    <div class="screen">
      <TopBar
        title="Parlour Bot"
        right={
          <>
            <button class="iconbtn" aria-label="Stats" onClick={() => go('stats')}><IconChart /></button>
            <button class="iconbtn" aria-label="Settings" onClick={() => go('settings')}><IconCog /></button>
          </>
        }
      />
      <main class="content">
        <section class="home-hero">
          <ArtImage src="art/home.jpg" class="home-hero__art" />
          <div class="home-hero__podrick"><Podrick pose="bow" size={120} /></div>
          <div class="bubble" style={{ marginBottom: 30, position: 'relative' }}>
            <strong style={{ fontFamily: 'var(--font-display)', fontSize: '1.15rem' }}>
              {greet}{p ? `, ${p.name}` : ''}.
            </strong>
            <br />Welcome to the games room. I am Podrick, your butler. Which room shall it be?
          </div>
        </section>
        <div class="room-grid">
          {ROOMS.map((r) => {
            const games = gamesInRoom(r.id);
            const ready = games.filter((g) => g.status === 'ready').length;
            return (
              <a class="room-door" href={`#/room/${r.id}`} style={{ background: DOOR_BG[r.id], color: r.id === 'puzzle' ? '#1d1a17' : '#fff' }}>
                <ArtImage src={`art/rooms/${r.id}.jpg`} class="room-door__art" />
                <div style={{ position: 'relative' }}>
                  <h2 style={r.id === 'puzzle' ? { textShadow: 'none' } : undefined}>{r.name}</h2>
                  <p style={r.id === 'puzzle' ? { textShadow: 'none' } : undefined}>{r.tagline}</p>
                  <p style={{ fontSize: '0.85rem', marginTop: 4, ...(r.id === 'puzzle' ? { textShadow: 'none' } : {}) }}>
                    {ready ? `${ready} game${ready === 1 ? '' : 's'} ready` : 'Opening soon'}
                    {games.length > ready && ready ? ` · ${games.length - ready} coming` : ''}
                  </p>
                </div>
              </a>
            );
          })}
        </div>
        <p class="center" style={{ marginTop: 20 }}>
          <a href="#/ratings" style={{ color: 'var(--cream-200)' }}>How do ratings work? Podrick explains Elo and Glicko</a>
        </p>
      </main>
    </div>
  );
}
