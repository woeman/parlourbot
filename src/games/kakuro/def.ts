import type { GameDef } from '@/core/registry';
import { ICONS } from '../_icons';

const def: GameDef = {
  id: 'kakuro',
  room: 'puzzle',
  name: 'Kakuro',
  tagline: 'A crossword made of sums',
  icon: ICONS.kakuro,
  status: 'ready',
  difficulties: [
    { id: 'easy', label: 'Easy', blurb: 'A small grid of short runs. Most sums can only be made one way.' },
    { id: 'medium', label: 'Medium', blurb: 'A larger grid with longer runs to weigh up.' },
    { id: 'hard', label: 'Hard', blurb: 'Plenty of runs with several ways to make them. Pencil marks advised.' },
    { id: 'expert', label: 'Expert', blurb: 'A big grid that needs careful fitting, and the occasional bold "what if".' },
  ],
  load: () => import('./index'),
};
export default def;
