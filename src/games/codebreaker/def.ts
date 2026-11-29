import type { GameDef } from '@/core/registry';

const ink = '#2a2420';
const icon = `<rect x="8" y="6" width="48" height="52" rx="6" fill="#5a4334" stroke="${ink}" stroke-width="2.5"/><g stroke="${ink}" stroke-width="1.5"><circle cx="18" cy="18" r="5" fill="#8e3b42"/><circle cx="30" cy="18" r="5" fill="#d0a03f"/><circle cx="42" cy="18" r="5" fill="#2f4677"/><circle cx="18" cy="32" r="5" fill="#4d7652"/><circle cx="30" cy="32" r="5" fill="#8e3b42"/><circle cx="42" cy="32" r="5" fill="#ece2c8"/><circle cx="18" cy="46" r="5" fill="#e9dfca" opacity=".35"/><circle cx="30" cy="46" r="5" fill="#e9dfca" opacity=".35"/><circle cx="42" cy="46" r="5" fill="#e9dfca" opacity=".35"/></g><circle cx="51" cy="16" r="2" fill="#141110"/><circle cx="51" cy="21" r="2" fill="#f3ecdc"/><circle cx="51" cy="30" r="2" fill="#141110"/><circle cx="51" cy="35" r="2" fill="#141110"/>`;

const def: GameDef = {
  id: 'codebreaker',
  room: 'puzzle',
  name: 'Codebreaker',
  tagline: 'Crack the secret code of coloured pegs',
  icon,
  status: 'ready',
  daily: true,
  difficulties: [
    { id: 'easy', label: 'Easy', blurb: 'Four pegs, six colours, no repeats.' },
    { id: 'classic', label: 'Classic', blurb: 'Four pegs, six colours, ten tries.' },
    { id: 'hard', label: 'Hard', blurb: 'Five pegs, eight colours, twelve tries.' },
  ],
  load: () => import('./index'),
};
export default def;
