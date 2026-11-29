import type { GameDef } from '@/core/registry';
import { ICONS } from '../_icons';

const def: GameDef = {
  id: 'inkwell',
  room: 'puzzle',
  name: 'Inkwell',
  tagline: 'The daily five-letter word, six tries',
  icon: ICONS.inkwell,
  status: 'ready',
  daily: true,
  difficulties: [
    { id: 'daily', label: 'Daily', blurb: 'One word for the whole family each day.' },
    { id: 'practice', label: 'Practice', blurb: 'As many words as you like.' },
  ],
  load: () => import('./index'),
};
export default def;
