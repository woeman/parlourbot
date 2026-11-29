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

export function App() {
  const route = useStore(routeStore);
  const profiles = useStore(profilesStore);
  const active = useStore(activeIdStore);
  let page;
  if (!profiles.length || !active) page = <Profiles firstRun={!profiles.length} />;
  else
    switch (route.name) {
      case 'room': page = <Room room={route.room} />; break;
      case 'play': page = <GameScreen key={route.game} gameId={route.game} startTutorial={route.tutorial} />; break;
      case 'profiles': page = <Profiles />; break;
      case 'stats': page = <Stats />; break;
      case 'ratings': page = <Ratings />; break;
      case 'settings': page = <Settings />; break;
      default: page = <Home />;
    }
  return (
    <>
      {page}
      <PodrickDock />
    </>
  );
}
