import type { GameDef } from '@/core/registry';
import { ICONS } from '../_icons';

const def: GameDef = {
  id: 'ribbons',
  room: 'puzzle',
  name: 'Ribbons',
  tagline: 'Join the matching dots, fill every square',
  icon: ICONS.ribbons,
  status: 'ready',
  difficulties: [
    { id: 'easy', label: 'Easy', blurb: 'A 5 by 5 garden path.' },
    { id: 'medium', label: 'Medium', blurb: 'A 7 by 7 tangle.' },
    { id: 'hard', label: 'Hard', blurb: 'A 9 by 9 maze of ribbons.' },
    { id: 'expert', label: 'Expert', blurb: 'An 11 by 11 haberdashery.' },
  ],
  load: () => import('./index'),
};
export default def;
