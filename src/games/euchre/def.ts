import type { GameDef } from '@/core/registry';

const icon = `<g transform="rotate(-14 26 34)"><rect x="12" y="14" width="26" height="36" rx="3" fill="#f3ecdc" stroke="#3a322c" stroke-width="1.6"/><text x="17" y="26" font-size="10" font-family="Georgia" font-weight="700" fill="#7b3940">J</text><path d="M25 36c-4-3-4-6-2-7 1-.5 2 0 2 1 0-1 1-1.5 2-1 2 1 2 4-2 7z" fill="#7b3940"/></g><g transform="rotate(12 40 34)"><rect x="26" y="14" width="26" height="36" rx="3" fill="#f3ecdc" stroke="#3a322c" stroke-width="1.6"/><text x="31" y="26" font-size="10" font-family="Georgia" font-weight="700" fill="#7b3940">J</text><path d="M39 31l-3.5 4 3.5 4 3.5-4z" fill="#7b3940"/></g>`;

const def: GameDef = {
  id: 'euchre',
  room: 'cards',
  name: 'Euchre',
  tagline: 'Trumps, bowers and a partner to blame',
  icon,
  status: 'ready',
  bots: [
    { id: 'novice', name: 'Parish novices', rating: 900, blurb: 'Order up on a hunch and trump their own partner. Well-meaning.' },
    { id: 'club', name: 'Club regulars', rating: 1300, blurb: 'Weigh their trumps, lead them back for partner, play third hand high.' },
    { id: 'expert', name: 'Old hands', rating: 1500, blurb: 'Count every trump and remember who is out of what.' },
    { id: 'master', name: 'The Masters', rating: 1700, blurb: 'Deal the hidden cards a hundred ways before each choice.' },
  ],
  load: () => import('./index'),
};
export default def;
