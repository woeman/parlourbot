import { render } from 'preact';
import '@fontsource/playfair-display/latin-700.css';
import '@fontsource/playfair-display/latin-400.css';
import '@fontsource/lora/latin-400.css';
import '@fontsource/lora/latin-600.css';
import '@fontsource/lora/latin-400-italic.css';
import './styles/base.css';
import './games';
import { App } from './app/App';

render(<App />, document.getElementById('app')!);
