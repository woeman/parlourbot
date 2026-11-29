import type { GameDef } from '@/core/registry';
import { ICONS } from '../_icons';

const def: GameDef = {
  id: 'dice-cup',
  room: 'board',
  name: 'Dice Cup',
  tagline: 'Five dice, thirteen boxes to fill',
  icon: ICONS['dice-cup'],
  status: 'ready',
  bots: [
    { id: 'beginner', name: 'Cousin Mortimer', rating: 850, blurb: 'Keeps the biggest dice and hopes. Often stops too soon.' },
    { id: 'regular', name: 'Mrs Pettigrew', rating: 1200, blurb: 'Holds sensibly, chases straights, guards the bonus.' },
    { id: 'expert', name: 'The Undertaker', rating: 1500, blurb: 'Works out the odds of every hold. Patient. Very patient.' },
  ],
  load: () => import('./index'),
};
export default def;
