import { useStore } from '@/core/store';
import { routeStore } from './router';
import { activeIdStore, profilesStore } from '@/core/profiles';
import { Home } from './Home';
import { Room } from './Room';
import { GameScreen } from './GameScreen';
import { Profiles } from './Profiles';
import { Stats } from './Stats';
import { Ratings } from './Ratings';
import { Settings } from './Settings';
import { PodrickDock } from '@/podrick/PodrickDock';
import { HouseTour } from '@/tutorial/HouseTour';
import { TrophyToasts } from '@/ui/TrophyToasts';
import { RadioHost } from '@/ui/radio/RadioHost';
import { Trophies } from './extras/Trophies';
import { Leaderboard } from './extras/Leaderboard';
import { Almanac } from './extras/Almanac';
import { Tournament } from './extras/Tournament';
import { Wardrobe } from './extras/Wardrobe';
import { Changelog } from './extras/Changelog';
import { Credits } from './extras/Credits';
import { Podrick, PODRICK_POSES } from '@/podrick/Podrick';
import { Splash } from '@/ui/art/Splash';

const startedAtHome = !location.hash || location.hash === '#' || location.hash === '#/';

/** Dev-only: every pose at several sizes, at #/dev/podrick */
function PodrickGallery() {
  return (
    <div style={{ background: '#f4ecdd', padding: '16px', display: 'flex', flexWrap: 'wrap', gap: '12px' }}>
      {PODRICK_POSES.map((p) => (
        <div style={{ textAlign: 'center' }}>
          <Podrick pose={p} size={150} animate={false} />
          <div style={{ display: 'flex', gap: '6px', alignItems: 'flex-end', justifyContent: 'center' }}>
            <Podrick pose={p} size={90} animate={false} /><Podrick pose={p} size={90} animate={false} useArt={false} />
          </div>
          <small>{p}</small>
        </div>
      ))}
    </div>
  );
}

export function App() {
  const route = useStore(routeStore);
  const profiles = useStore(profilesStore);
  const active = useStore(activeIdStore);
  let page;
  if (import.meta.env.DEV && location.hash.startsWith('#/dev/podrick')) return <PodrickGallery />;
  if (!profiles.length || !active) page = <Profiles firstRun={!profiles.length} />;
  else
    switch (route.name) {
      case 'room': page = <Room room={route.room} />; break;
      case 'play': page = <GameScreen key={`${route.game}${route.daily ? ':daily' : ''}`} gameId={route.game} startTutorial={route.tutorial} daily={!!route.daily} />; break;
      case 'profiles': page = <Profiles />; break;
      case 'stats': page = <Stats />; break;
      case 'ratings': page = <Ratings />; break;
      case 'settings': page = <Settings />; break;
      case 'trophies': page = <Trophies />; break;
      case 'leaderboard': page = <Leaderboard />; break;
      case 'almanac': page = <Almanac focus={route.game} />; break;
      case 'tournament': page = <Tournament />; break;
      case 'wardrobe': page = <Wardrobe />; break;
      case 'changelog': page = <Changelog />; break;
      case 'credits': page = <Credits />; break;
      default: page = <Home />;
    }
  return (
    <>
      {page}
      <Splash atHome={startedAtHome} />
      <HouseTour />
      <PodrickDock />
      <TrophyToasts />
      <RadioHost />
    </>
  );
}
