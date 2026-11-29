import type { GameDef } from '@/core/registry';
import { ICONS } from '../_icons';
import { BOTS } from './bot';

const def: GameDef = {
  id: 'holdem',
  room: 'cards',
  name: "Texas Hold'em",
  tagline: 'Poker against the club regulars',
  icon: ICONS.holdem,
  status: 'ready',
  bots: BOTS.map(({ id, name, rating, blurb }) => ({ id, name, rating, blurb })),
  twoPlayer: true,
  load: () => import('./index'),
};
export default def;
