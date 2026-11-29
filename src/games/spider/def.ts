import type { GameDef } from '@/core/registry';
import { ICONS } from '../_icons';

const def: GameDef = {
  id: 'spider',
  room: 'cards',
  name: 'Spider',
  tagline: 'Eight suits of patience',
  icon: ICONS.spider,
  status: 'ready',
  difficulties: [
    { id: 'one', label: '1 suit', blurb: 'All spades. Gentle, as spiders go.' },
    { id: 'two', label: '2 suits', blurb: 'Spades and hearts. Mind the colours.' },
    { id: 'four', label: '4 suits', blurb: 'All four suits. A proper web.' },
  ],
  load: () => import('./index'),
};
export default def;
