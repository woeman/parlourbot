import type { GameDef } from '@/core/registry';

const ink = '#2a2420';
/** a little pyramid of cards */
const icon = `<g stroke="${ink}" stroke-width="2"><rect x="25" y="6" width="14" height="19" rx="2" fill="#f3ead6"/><rect x="17" y="17" width="14" height="19" rx="2" fill="#f3ead6"/><rect x="33" y="17" width="14" height="19" rx="2" fill="#efe4cc"/><rect x="9" y="29" width="14" height="19" rx="2" fill="#efe4cc"/><rect x="25" y="29" width="14" height="19" rx="2" fill="#f3ead6"/><rect x="41" y="29" width="14" height="19" rx="2" fill="#efe4cc"/></g><text x="32" y="60" font-size="10" font-family="Georgia" font-weight="700" text-anchor="middle" fill="#7b3940">13</text>`;

const def: GameDef = {
  id: 'pyramid',
  room: 'cards',
  name: 'Pyramid',
  tagline: 'Pair cards to thirteen and dismantle the pyramid',
  icon,
  status: 'ready',
  difficulties: [
    { id: 'solvable', label: 'Solvable', blurb: 'Deals I have proven can be cleared.' },
    { id: 'random', label: 'Random', blurb: 'Any shuffle. Many cannot be cleared. Character-building.' },
  ],
  load: () => import('./index'),
};
export default def;
