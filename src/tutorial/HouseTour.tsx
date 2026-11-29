import { useEffect } from 'preact/hooks';
import { useStore } from '@/core/store';
import { activeIdStore, getFlag, setFlag } from '@/core/profiles';
import { routeStore } from '@/app/router';
import { say, hush, speechStore } from '@/podrick/speech';
import { TutorialRunner } from './TutorialRunner';
import { houseTour, tourStore, startTour, endTour, TOUR_FLAG } from './tour';

/**
 * Mounted once by App: runs the tour when it is on, and offers it once to each player the first time they reach
 * the hall (after the welcome and any line Podrick is already saying).
 */
export function HouseTour() {
  const on = useStore(tourStore);
  const route = useStore(routeStore);
  const active = useStore(activeIdStore);

  useEffect(() => {
    if (on || !active || route.name !== 'home' || getFlag(TOUR_FLAG)) return;
    let t: ReturnType<typeof setTimeout>;
    const started = Date.now();
    const tryOffer = () => {
      // wait for the splash and the welcome line to finish (at most ~9 s, then interrupt politely)
      const busy = !!document.querySelector('.splash') || (!!speechStore.get() && Date.now() - started < 9000);
      if (busy || speechStore.get()?.sticky) { t = setTimeout(tryOffer, 400); return; }
      if (tourStore.get() || getFlag(TOUR_FLAG)) return;
      setFlag(TOUR_FLAG);
      say('Shall I show you round the house? Two minutes. The ghosts are extra.', 'bow', {
        actions: [
          { label: 'Not now', onClick: () => { hush(); say('Very well. "Tour of the house" is in Settings, should regret set in.', 'sigh'); } },
          { label: 'Show me round', primary: true, onClick: () => { hush(); startTour(); } },
        ],
      });
    };
    t = setTimeout(tryOffer, 1200);
    return () => clearTimeout(t);
  }, [on, active, route.name]);

  if (!on || !active) return null;
  return <TutorialRunner script={houseTour} onDone={() => endTour()} />;
}
