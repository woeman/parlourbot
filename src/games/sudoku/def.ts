import type { GameDef } from '@/core/registry';
import { ICONS } from '../_icons';

const def: GameDef = {
  id: 'sudoku',
  room: 'puzzle',
  name: 'Sudoku',
  tagline: 'Nine boxes, nine digits, one answer',
  icon: ICONS.sudoku,
  status: 'ready',
  difficulties: [
    { id: 'easy', label: 'Easy', blurb: 'Plenty of clues. Every square can be found by looking along a row, column or box.' },
    { id: 'medium', label: 'Medium', blurb: 'You will need pencil marks, pairs and pointing pairs.' },
    { id: 'hard', label: 'Hard', blurb: 'Triples, X-Wings and XY-Wings. A proper workout.' },
    { id: 'expert', label: 'Expert', blurb: 'Swordfish, colouring and chains. For the truly devoted.' },
  ],
  load: () => import('./index'),
};
export default def;
