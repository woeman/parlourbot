import type { GameDef } from '@/core/registry';
import { ICONS } from '../_icons';

const def: GameDef = {
  id: 'minefield',
  room: 'puzzle',
  name: 'Minefield',
  tagline: 'Clear the field by logic alone',
  icon: ICONS.minefield,
  status: 'ready',
  difficulties: [
    { id: 'beginner', label: 'Beginner', blurb: '9 by 9, ten mines. A gentle stroll.' },
    { id: 'intermediate', label: 'Intermediate', blurb: '16 by 16, forty mines.' },
    { id: 'expert', label: 'Expert', blurb: '30 by 16, ninety-nine mines. Steady nerves.' },
    { id: 'custom', label: 'Custom', blurb: 'A field of your own design.' },
  ],
  load: () => import('./index'),
};
export default def;
