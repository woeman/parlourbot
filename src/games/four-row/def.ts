import type { GameDef } from '@/core/registry';
import { ICONS } from '../_icons';

const def: GameDef = {
  id: 'four-row',
  room: 'board',
  name: 'Four in a Row',
  tagline: 'Drop discs, line up four',
  icon: ICONS['four-row'],
  status: 'ready',
  twoPlayer: true,
  bots: [
    { id: 'pip', name: 'Pip the Page-boy', rating: 500, blurb: 'Drops discs wherever looks shiny. Misses things. A kind first opponent.' },
    { id: 'thimble', name: 'Miss Thimble', rating: 850, blurb: 'Blocks the obvious, mostly. Knits between moves.' },
    { id: 'crowe', name: 'Mr Crowe', rating: 1250, blurb: 'Looks six moves ahead and sighs at all of them.' },
    { id: 'vicar', name: 'The Vicar', rating: 1600, blurb: 'Counts threats on odd and even rows. Forgives nothing.' },
    { id: 'oracle', name: 'The Brass Oracle', rating: 2000, blurb: 'A clockwork solver. Late in the game it is never wrong.' },
  ],
  load: () => import('./index'),
};
export default def;
