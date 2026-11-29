import type { GameDef } from '@/core/registry';
import { ICONS } from '../_icons';

const def: GameDef = {
  id: 'klondike',
  room: 'cards',
  name: 'Solitaire',
  tagline: 'The classic patience',
  icon: ICONS.klondike,
  status: 'ready',
  difficulties: [
    { id: 'draw1', label: 'Draw one', blurb: 'One card at a time from the stock. The gentler way.' },
    { id: 'draw3', label: 'Draw three', blurb: 'Three at a time; only the top one plays. For the stout of heart.' },
  ],
  load: () => import('./index'),
};
export default def;
