import type { GameDef } from '@/core/registry';
import { ICONS } from '../_icons';

const def: GameDef = {
  id: 'nonogram',
  room: 'puzzle',
  name: 'Nonograms',
  tagline: 'Number clues paint a hidden picture',
  icon: ICONS.nonogram,
  status: 'ready',
  difficulties: [
    { id: 'easy', label: 'Easy', blurb: 'A 5 by 5 sketch.' },
    { id: 'medium', label: 'Medium', blurb: 'A 10 by 10 picture.' },
    { id: 'hard', label: 'Hard', blurb: 'A 15 by 15 picture.' },
    { id: 'expert', label: 'Expert', blurb: 'A 20 by 20 ink blot.' },
  ],
  load: () => import('./index'),
};
export default def;
