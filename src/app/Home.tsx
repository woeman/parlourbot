import { ROOMS, gamesInRoom } from '@/core/registry';
import { useStore } from '@/core/store';
import { activeIdStore, profilesStore } from '@/core/profiles';
import { Podrick } from '@/podrick/Podrick';
import { HeroPodrick } from '@/podrick/3d/HeroPodrick';
import { cuePodrick } from '@/podrick/3d/cues';
import { TopBar } from '@/ui/TopBar';
import { ArtImage } from '@/ui/ArtImage';
import { LiveMansion } from '@/ui/live/LiveMansion';
import { IconChart, IconCog, IconTrophy } from '@/ui/icons';
import { dataStore } from '@/core/profiles';
import { mood, daysAwayAndMark } from '@/podrick/moods';
import { currentLosingRun } from '@/core/achievements';
import { TodayPanel } from './extras/TodayPanel';
import { RegisterPanel } from './extras/RegisterPanel';
import { registerMood } from '@/core/register';
import { HouseDirectory } from './extras/HouseDirectory';
import { HeroScene, DoorDecor, timeOfDay } from './HomeArt';
import { go } from './router';
import { OfflineBanner } from '@/ui/art/OfflineBanner';
import { isNight } from '@/ui/art/moments';
import { scenePath } from '@/ui/art/paths';
import { SeasonalHero } from '@/ui/seasonal';

export function Home() {
  const id = useStore(activeIdStore);
  const p = useStore(profilesStore).find((x) => x.id === id);
  const data = useStore(dataStore);
  const hour = new Date().getHours();
  const lastPlayed = Math.max(0, ...Object.values(data.games).map((g) => g?.lastPlayed ?? 0));
  const m0 = mood({ name: p?.name, losingRun: currentLosingRun(data.log ?? []), daysAway: id ? daysAwayAndMark(id, lastPlayed || undefined) : undefined });
  const m = registerMood(m0, data, p?.name);
  return (
    <div class="screen screen--home">
      <TopBar
        title="Parlour Bot"
        ambience
        right={
          <>
            <button class="iconbtn" aria-label="Trophy cabinet" title="Trophies" onClick={() => go('trophies')}><IconTrophy /></button>
            <button class="iconbtn" aria-label="Records and stats" title="Records" onClick={() => go('stats')}><IconChart /></button>
            <button class="iconbtn" aria-label="Settings" title="Settings" onClick={() => go('settings')}><IconCog /></button>
          </>
        }
      />
      <main class="content">
        <OfflineBanner />
        <section class="home-hero" aria-label="Welcome">
          <HeroScene time={timeOfDay(hour)} />
          {isNight(hour)
            ? <LiveMansion src={scenePath('night')} variant="night" class="home-hero__art home-hero__art--night" />
            : <ArtImage src="art/home.jpg" class="home-hero__art" />}
          <div class="home-hero__shade" />
          <SeasonalHero />
          <div class="home-hero__front">
            <HeroPodrick><Podrick pose={m.pose} size={116} /></HeroPodrick>
            <div class="bubble home-hero__bubble">
              <strong class="home-hero__greet">{m.greet}{p ? `, ${p.name}` : ''}.</strong>
              {' '}{m.line}{' '}<span class="home-hero__ask">Choose a door below.</span>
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
              <a class="room-door" data-door={r.id} href={`#/room/${r.id}`} onPointerEnter={() => cuePodrick('room')} onFocus={() => cuePodrick('room')} aria-label={`${r.name}. ${r.tagline}. ${status}`}>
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
        <RegisterPanel />
        <TodayPanel />
        <HouseDirectory />
        <p class="center home-foot">
          <a class="link-on-bg" href="#/ratings">How do ratings work? Podrick explains, at length</a>
        </p>
      </main>
    </div>
  );
}
