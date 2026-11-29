import type { GameDef } from '@/core/registry';
import { ICONS } from '../_icons';

const def: GameDef = {
  id: 'checkers',
  room: 'board',
  name: 'Checkers',
  tagline: 'Jump, crown and clear the board',
  icon: ICONS.checkers,
  status: 'ready',
  twoPlayer: true,
  bots: [
    { id: 'pip', name: 'Pip the Page-boy', rating: 550, blurb: 'Pushes pieces about cheerfully. Often leaves one hanging. A kind first opponent.' },
    { id: 'thimble', name: 'Miss Thimble', rating: 900, blurb: 'Takes what is offered and guards her back row. Mostly.' },
    { id: 'crowe', name: 'Mr Crowe', rating: 1300, blurb: 'Sees six moves ahead. Sets small traps. Sighs.' },
    { id: 'vicar', name: 'The Vicar', rating: 1650, blurb: 'Deep, patient and fond of two-for-one shots.' },
    { id: 'oracle', name: 'The Brass Oracle', rating: 2000, blurb: 'Clockwork. Searches very deep. Rarely makes a mistake.' },
  ],
  load: () => import('./index'),
};
export default def;
