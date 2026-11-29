import type { GameDef } from '@/core/registry';
import { ICONS } from '../_icons';

const def: GameDef = {
  id: 'rummy',
  room: 'cards',
  name: 'Rummy',
  tagline: 'Sets, runs and a tidy hand',
  icon: ICONS.rummy,
  status: 'ready',
  twoPlayer: true,
  bots: [
    { id: 'beginner', name: 'Little Edwin', rating: 900, blurb: 'Keeps cards for sentimental reasons. Forgets to lay off.' },
    { id: 'regular', name: 'Aunt Mildred', rating: 1300, blurb: 'Tidy, sensible, quietly ruthless about high cards.' },
    { id: 'sharp', name: 'The Major', rating: 1650, blurb: 'Remembers every discard. And every slight.' },
  ],
  load: () => import('./index'),
};
export default def;
