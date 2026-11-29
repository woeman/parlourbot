import { render } from 'preact';
import '@fontsource/playfair-display/latin-700.css';
import '@fontsource/playfair-display/latin-400.css';
import '@fontsource/lora/latin-400.css';
import '@fontsource/lora/latin-600.css';
import '@fontsource/lora/latin-400-italic.css';
import './styles/base.css';
import './styles/storybook.css';
import './games';
import { App } from './app/App';
import { applySettings } from './core/settings';
import { playSound } from './ui/sound';

applySettings();
// A soft click for shell buttons. Games can call playSound() themselves for richer feedback.
document.addEventListener('click', (e) => {
  const el = (e.target as HTMLElement | null)?.closest?.('.btn, .iconbtn, .seg button, .room-door, .game-tile, .place-card__main');
  if (el && !(el as HTMLButtonElement).disabled && !el.hasAttribute('data-silent')) playSound('click');
}, { capture: true });

render(<App />, document.getElementById('app')!);
