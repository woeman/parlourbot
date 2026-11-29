import type { GameDef } from '@/core/registry';
import { ICONS } from '../_icons';

const def: GameDef = {
  id: 'dominoes',
  room: 'board',
  name: 'Dominoes',
  tagline: 'Match the ends, empty your hand',
  icon: ICONS.dominoes,
  status: 'ready',
  bots: [
    { id: 'beginner', name: 'Beginners', rating: 800, blurb: 'Play the first tile that fits. Hoard their heavy doubles. Lovely people.' },
    { id: 'regular', name: 'Club regulars', rating: 1150, blurb: 'Shed heavy tiles, keep a spread of numbers, grab easy fives.' },
    { id: 'expert', name: 'The old guard', rating: 1500, blurb: 'Count every tile, remember who passed, and block you on purpose.' },
  ],
  load: () => import('./index'),
};
export default def;
