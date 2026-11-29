import type { GameDef } from '@/core/registry';
import { ICONS } from '../_icons';

const def: GameDef = {
  id: 'hearts',
  room: 'cards',
  name: 'Hearts',
  tagline: 'Avoid the hearts and the Queen of Spades',
  icon: ICONS.hearts,
  status: 'ready',
  bots: [
    { id: 'beginner', name: 'Beginners', rating: 900, blurb: 'Play any legal card and throw hearts about. Kindly souls.' },
    { id: 'club', name: 'Club players', rating: 1350, blurb: 'Duck, void suits and handle the Queen with care.' },
    { id: 'shark', name: 'Card sharks', rating: 1750, blurb: 'Count every card, stop the moon and think ahead.' },
  ],
  load: () => import('./index'),
};
export default def;
