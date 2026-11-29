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
import { Podrick, PODRICK_POSES } from '@/podrick/Podrick';

/** Dev-only: every pose at several sizes, at #/dev/podrick */
function PodrickGallery() {
  return (
    <div style={{ background: '#f4ecdd', padding: '16px', display: 'flex', flexWrap: 'wrap', gap: '12px' }}>
      {PODRICK_POSES.map((p) => (
        <div style={{ textAlign: 'center' }}>
          <Podrick pose={p} size={150} animate={false} />
          <div style={{ display: 'flex', gap: '6px', alignItems: 'flex-end', justifyContent: 'center' }}>
            <Podrick pose={p} size={90} animate={false} /><Podrick pose={p} size={60} animate={false} />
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
