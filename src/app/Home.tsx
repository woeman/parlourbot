import { ROOMS, gamesInRoom } from '@/core/registry';
import { useStore } from '@/core/store';
import { activeIdStore, profilesStore } from '@/core/profiles';
import { Podrick } from '@/podrick/Podrick';
import { TopBar } from '@/ui/TopBar';
import { ArtImage } from '@/ui/ArtImage';
import { IconChart, IconCog } from '@/ui/icons';
import { HeroScene, DoorDecor, timeOfDay } from './HomeArt';
import { go } from './router';

/** Home greetings, one per day. The gloom is in the jokes; the instruction at the end stays plain. */
const DAY_LINES = [
  'It is raining. It is always raining. Choose a door below.',
  'I have lit the lamp and lowered my expectations. Choose a door below.',
  'The tea is cold. The games are not. Choose a door below.',
  'The portrait disapproves of you. Ignore him. Choose a door below.',
  'Another day, much like the last. Choose a door below.',
];
const LATE_LINE = 'It is very late. Sensible people are asleep. Choose a door below.';

export function Home() {
  const id = useStore(activeIdStore);
  const p = useStore(profilesStore).find((x) => x.id === id);
  const hour = new Date().getHours();
  const greet = hour < 5 ? 'Good evening' : hour < 12 ? 'Good morning' : hour < 18 ? 'Good afternoon' : 'Good evening';
  const late = hour >= 22 || hour < 5;
  return (
    <div class="screen screen--home">
      <TopBar
        title="Parlour Bot"
        right={
          <>
            <button class="iconbtn" aria-label="Records and stats" title="Records" onClick={() => go('stats')}><IconChart /></button>
            <button class="iconbtn" aria-label="Settings" title="Settings" onClick={() => go('settings')}><IconCog /></button>
          </>
        }
      />
      <main class="content">
        <section class="home-hero" aria-label="Welcome">
          <HeroScene time={timeOfDay(hour)} />
          <ArtImage src="art/home.jpg" class="home-hero__art" />
          <div class="home-hero__shade" />
          <div class="home-hero__front">
            <div class="home-hero__podrick"><Podrick pose="bow" size={116} /></div>
            <div class="bubble home-hero__bubble">
              <strong class="home-hero__greet">{greet}{p ? `, ${p.name}` : ''}.</strong>
              {' '}{late ? LATE_LINE : DAY_LINES[new Date().getDate() % DAY_LINES.length]}
            </div>
          </div>
        </section>

        <h2 class="sr-only">Rooms</h2>
        <div class="room-grid">
          {ROOMS.map((r) => {
            const games = gamesInRoom(r.id);
            const ready = games.filter((g) => g.status === 'ready').length;
            const coming = games.length - ready;
            const status = ready
              ? `${ready} game${ready === 1 ? '' : 's'} ready${coming ? ` · ${coming} coming` : ''}`
              : 'Opening soon';
            return (
              <a class="room-door" data-door={r.id} href={`#/room/${r.id}`} aria-label={`${r.name}. ${r.tagline}. ${status}`}>
                <span class="room-door__decor"><DoorDecor room={r.id} /></span>
                <ArtImage src={`art/rooms/${r.id}.jpg`} class="room-door__art" />
                <span class="room-door__knob" aria-hidden="true" />
                <span class="room-door__text">
                  <span class="room-door__name">{r.name}</span>
                  <span class="room-door__tag">{r.tagline}</span>
                  <span class="room-door__status">{status}</span>
                </span>
              </a>
            );
          })}
        </div>
        <p class="center home-foot">
          <a class="link-on-bg" href="#/ratings">How do ratings work? Podrick explains, at length</a>
        </p>
      </main>
    </div>
  );
}
