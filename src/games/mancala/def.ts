import type { GameDef } from '@/core/registry';

const icon = `<rect x="4" y="18" width="56" height="28" rx="13" fill="#7a5233" stroke="#2a2420" stroke-width="2.5"/><ellipse cx="10.5" cy="32" rx="4" ry="9" fill="#3b2617"/><ellipse cx="53.5" cy="32" rx="4" ry="9" fill="#3b2617"/><g fill="#3b2617"><circle cx="21" cy="25.5" r="4"/><circle cx="32" cy="25.5" r="4"/><circle cx="43" cy="25.5" r="4"/><circle cx="21" cy="38.5" r="4"/><circle cx="32" cy="38.5" r="4"/><circle cx="43" cy="38.5" r="4"/></g><g stroke="#2a2420" stroke-width=".6"><circle cx="20" cy="25" r="1.6" fill="#a7b3a0"/><circle cx="22.4" cy="26.4" r="1.6" fill="#c9b28a"/><circle cx="32" cy="38" r="1.6" fill="#8e5a4a"/><circle cx="53" cy="30" r="1.6" fill="#c9b28a"/><circle cx="54.4" cy="34" r="1.6" fill="#a7b3a0"/><circle cx="43" cy="25" r="1.6" fill="#8e5a4a"/></g>`;

const def: GameDef = {
  id: 'mancala',
  room: 'board',
  name: 'Mancala',
  tagline: 'Sow seeds, capture stones',
  icon,
  status: 'ready',
  twoPlayer: true,
  bots: [
    { id: 'pip', name: 'Little Wren', rating: 600, blurb: 'Picks a pit because it looks nice. Often it does.' },
    { id: 'thimble', name: 'Aunt Hester', rating: 1000, blurb: 'Never misses a free turn. Misses most other things.' },
    { id: 'crowe', name: 'Mr Sallow', rating: 1350, blurb: 'Counts seeds a few moves ahead. Guards his houses.' },
    { id: 'vicar', name: 'The Bursar', rating: 1700, blurb: 'Plans chains of free turns. Pockets the difference.' },
    { id: 'oracle', name: 'The Seed Merchant', rating: 2050, blurb: 'Sees to the end of most games. Near-perfect, entirely joyless.' },
  ],
  load: () => import('./index'),
};
export default def;
