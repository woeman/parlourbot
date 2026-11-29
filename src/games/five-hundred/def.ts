import type { GameDef } from '@/core/registry';
import { ICONS } from '../_icons';

const def: GameDef = {
  id: 'five-hundred',
  room: 'cards',
  name: '500',
  tagline: 'Bid, trump and the joker',
  icon: ICONS['five-hundred'],
  status: 'ready',
  bots: [
    { id: 'novice', name: 'Hopefuls', rating: 900, blurb: 'Bid on hope, trump their own partner. Cheerful about it.' },
    { id: 'club', name: 'Club regulars', rating: 1300, blurb: 'Honest bids, sound play. Second hand low, third hand high.' },
    { id: 'expert', name: 'Old hands', rating: 1500, blurb: 'Count the trumps and read their partner’s discards.' },
    { id: 'master', name: 'The Masters', rating: 1700, blurb: 'Think every hand through, many times over.' },
  ],
  load: () => import('./index'),
};
export default def;
