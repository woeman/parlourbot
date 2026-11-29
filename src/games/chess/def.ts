import type { GameDef } from '@/core/registry';
import { ICONS } from '../_icons';

/** Ratings are estimates (see RULES.md "How strong are the club members?"). */
const def: GameDef = {
  id: 'chess',
  room: 'board',
  name: 'Chess',
  tagline: 'With lessons, puzzles and club opponents',
  icon: ICONS.chess,
  status: 'ready',
  twoPlayer: true,
  /** Podrick's Problem: a checkmate puzzle a day on the Today panel (problem.ts) */
  daily: true,
  bots: [
    { id: 'pip', name: 'Pip the Bootboy', rating: 400, blurb: 'Moves whatever is nearest. Sometimes spots a checkmate, then forgets.' },
    { id: 'maud', name: 'Cousin Maud', rating: 800, blurb: 'Looks one move ahead. Leaves pieces about like gloves.' },
    { id: 'curate', name: 'The Curate', rating: 1100, blurb: 'Sees two moves deep. Forgives your blunders, then takes the piece.' },
    { id: 'colonel', name: 'Colonel Hartley', rating: 1400, blurb: 'Three moves deep. Rarely hangs a piece. Rarely.' },
    { id: 'lady', name: 'Lady Grimsby', rating: 1700, blurb: 'Calculates coldly. Has buried three husbands and many bishops.' },
    { id: 'doctor', name: 'Dr Mortlake', rating: 2000, blurb: 'Thinks long and hard. Has not lost since the war. Which war, he won\'t say.' },
  ],
  load: () => import('./index'),
};
export default def;
