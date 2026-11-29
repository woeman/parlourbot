import './art.css';
import { useEffect, useState } from 'preact/hooks';
import { Podrick } from '@/podrick/Podrick';
import { Scene } from './Art';
import { Corners } from './Ornaments';
import { scenePath } from './paths';
import { prefersReducedMotion } from '@/core/settings';

const SEEN = 'pb:splash-seen';
function seen(): boolean {
  try { return sessionStorage.getItem(SEEN) === '1'; } catch { return false; }
}

/**
 * The way in: the house on its hill, once per session, when the app opens at the front door (home).
 * Tap to skip. Never shown on deep links (a game, a page), nor to automated browsers unless ?splash is in the URL.
 */
export function Splash({ atHome }: { atHome: boolean }) {
  const [show, setShow] = useState(() => {
    if (!atHome || seen()) return false;
    if (typeof navigator !== 'undefined' && navigator.webdriver && !/[?&]splash\b/.test(location.search)) return false;
    return true;
  });
  const [leaving, setLeaving] = useState(false);
  const leave = () => {
    try { sessionStorage.setItem(SEEN, '1'); } catch { /* private mode: show again next time, no harm */ }
    setLeaving(true);
    setTimeout(() => setShow(false), prefersReducedMotion() ? 0 : 500);
  };
  useEffect(() => {
    if (!show) return;
    const t = setTimeout(leave, 2600);
    const k = (e: KeyboardEvent) => (e.key === 'Escape' || e.key === 'Enter' || e.key === ' ') && leave();
    window.addEventListener('keydown', k);
    return () => { clearTimeout(t); window.removeEventListener('keydown', k); };
  }, [show]);
  if (!show) return null;
  return (
    <div class={`splash ${leaving ? 'is-leaving' : ''}`} onClick={leave} role="dialog" aria-label="Parlour Bot">
      <div class="splash__inner">
        <Scene paths={[scenePath('splash'), scenePath('loading')]} label="A crooked house on a hill, in the rain">
          <div class="splash__plain">
            <Corners />
            <h1 class="splash__title">Parlour Bot</h1>
            <Podrick pose="tea" size={110} label="" class="splash__podrick" />
          </div>
        </Scene>
        <p class="splash__tap">Tap to come in. Wipe your feet.</p>
      </div>
    </div>
  );
}
