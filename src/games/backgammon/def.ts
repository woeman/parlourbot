import type { GameDef } from '@/core/registry';
import { ICONS } from '../_icons';

const def: GameDef = {
  id: 'backgammon',
  room: 'board',
  name: 'Backgammon',
  tagline: 'Race your men home',
  icon: ICONS.backgammon,
  status: 'ready',
  twoPlayer: true,
  bots: [
    { id: 'novice', name: 'Master Tobias Wren', rating: 850, blurb: 'The vicar\'s nephew. Moves whatever is nearest. Doubles when excited.' },
    { id: 'casual', name: 'Mrs Hesketh', rating: 1150, blurb: 'Plays by feel. The feel is often wrong, but never dull.' },
    { id: 'club', name: 'Colonel Fothergill', rating: 1450, blurb: 'Sound instincts, trained in a thousand quiet evenings.' },
    { id: 'expert', name: 'Dr Mortlake', rating: 1700, blurb: 'Looks one roll ahead, every single time. Exhausting company.' },
    { id: 'master', name: 'The Countess', rating: 1900, blurb: 'Looks two rolls ahead. Has not smiled since 1887.' },
  ],
  load: () => import('./index'),
};
export default def;
