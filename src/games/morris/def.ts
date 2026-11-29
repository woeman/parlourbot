import type { GameDef } from '@/core/registry';

const icon = `<rect x="5" y="5" width="54" height="54" rx="5" fill="#5b3524" stroke="#2a2420" stroke-width="2.5"/><g fill="none" stroke="#d8c08a" stroke-width="2"><rect x="11" y="11" width="42" height="42"/><rect x="19" y="19" width="26" height="26"/><rect x="27" y="27" width="10" height="10"/><path d="M32 11v16M32 37v16M11 32h16M37 32h16"/></g><g fill="#bba066" stroke="#3d3118" stroke-width=".8"><circle cx="11" cy="53" r="2.2"/><circle cx="53" cy="11" r="2.2"/><circle cx="45" cy="45" r="2.2"/></g><circle cx="11" cy="11" r="5" fill="#ecdcb6" stroke="#2a2420" stroke-width="1.2"/><circle cx="32" cy="11" r="5" fill="#ecdcb6" stroke="#2a2420" stroke-width="1.2"/><circle cx="53" cy="11" r="1" fill="none"/><circle cx="53" cy="32" r="5" fill="#1f1a17" stroke="#2a2420" stroke-width="1.2"/><circle cx="19" cy="45" r="5" fill="#1f1a17" stroke="#2a2420" stroke-width="1.2"/>`;

const def: GameDef = {
  id: 'morris',
  room: 'board',
  name: "Nine Men's Morris",
  tagline: 'Make mills, remove men',
  icon,
  status: 'ready',
  twoPlayer: true,
  bots: [
    { id: 'pip', name: 'Young Tobias', rating: 600, blurb: 'Places men wherever there is room. Misses mills under his nose.' },
    { id: 'thimble', name: 'Mrs Prickett', rating: 1000, blurb: 'Takes a mill when she sees one. Sees about half of them.' },
    { id: 'crowe', name: 'Sergeant Hobb', rating: 1350, blurb: 'Blocks your mills, builds his own. Drilled, not inspired.' },
    { id: 'vicar', name: 'Canon Mortlake', rating: 1700, blurb: 'Thinks several moves deep. Likes a double mill on a Sunday.' },
    { id: 'oracle', name: 'The Miller', rating: 2000, blurb: 'Has ground men to dust since 1740. Searches deep and smiles rarely.' },
  ],
  load: () => import('./index'),
};
export default def;
