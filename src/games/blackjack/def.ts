import type { GameDef } from '@/core/registry';
import { ICONS } from '../_icons';

const def: GameDef = {
  id: 'blackjack',
  room: 'cards',
  name: 'Blackjack',
  tagline: 'Twenty-one against the dealer',
  icon: ICONS.blackjack,
  status: 'ready',
  difficulties: [
    { id: 'learner', label: 'Learner', blurb: 'Podrick suggests the textbook move before you act.' },
    { id: 'normal', label: 'Normal', blurb: 'Podrick speaks up after a mistake.' },
    { id: 'silent', label: 'Silent', blurb: 'No coaching. Just you and the shoe.' },
  ],
  load: () => import('./index'),
};
export default def;
