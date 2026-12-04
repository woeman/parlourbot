import { render } from 'preact';
import '@fontsource/im-fell-english-sc/latin-400.css';
import '@fontsource/libre-caslon-text/latin-400.css';
import '@fontsource/libre-caslon-text/latin-700.css';
import '@fontsource/libre-caslon-text/latin-400-italic.css';
import '@fontsource/cinzel-decorative/latin-700.css';
import './styles/base.css';
import './styles/storybook.css';
import './styles/extras.css';
import './styles/regal.css';
import './styles/regal-ornate.css';
import './styles/schemes.css';
import './styles/aged.css';
import './styles/textures.css';
import './games';
import { App } from './app/App';
import { applySettings } from './core/settings';
import { playSound } from './ui/sound';
import { startAnnouncer } from './ui/announce';
import { startTrophyWatch } from './core/trophies';
import { startTierWatch } from './core/tierWatch';
import { startRegisterWatch } from './core/registerWatch';
import { initWardrobe } from './core/wardrobe';
import { startAmbience } from './ui/ambience';
import { startTournamentWatch } from './app/extras/tournamentRun';
import { startOnlineSync } from './core/online/link';
import { startSwUpdates } from './core/swUpdate';
import { startScheme } from './core/scheme';
import { startWallParallax } from './ui/wallParallax';
import { settingsStore } from './core/settings';

applySettings();
startScheme(settingsStore.get().wallpaper);
startAnnouncer();
initWardrobe();
startTierWatch(); // before trophies, so tier trophies see the saved peaks
startRegisterWatch();
startTrophyWatch();
startTournamentWatch();
startAmbience();
startOnlineSync();
startSwUpdates();
startWallParallax();
// A soft click for shell buttons. Games can call playSound() themselves for richer feedback.
document.addEventListener('click', (e) => {
  const el = (e.target as HTMLElement | null)?.closest?.('.btn, .iconbtn, .seg button, .room-door, .game-tile, .place-card__main, .house-dir__plate, .pick-chip, .wr-item');
  if (el && !(el as HTMLButtonElement).disabled && !el.hasAttribute('data-silent')) playSound('click');
}, { capture: true });

render(<App />, document.getElementById('app')!);
