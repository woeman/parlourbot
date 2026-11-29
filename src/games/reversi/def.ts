import type { GameDef } from '@/core/registry';

const icon = `<rect x="6" y="6" width="52" height="52" rx="4" fill="#3d4a3a" stroke="#2a2420" stroke-width="3"/><path d="M19 6v52M32 6v52M45 6v52M6 19h52M6 32h52M6 45h52" stroke="#2a2420" stroke-width="1.2" opacity=".6"/><circle cx="25.5" cy="25.5" r="5.2" fill="#ece2cc" stroke="#2a2420" stroke-width="1.2"/><circle cx="38.5" cy="38.5" r="5.2" fill="#ece2cc" stroke="#2a2420" stroke-width="1.2"/><circle cx="38.5" cy="25.5" r="5.2" fill="#1f1a17" stroke="#2a2420" stroke-width="1.2"/><circle cx="25.5" cy="38.5" r="5.2" fill="#1f1a17" stroke="#2a2420" stroke-width="1.2"/><ellipse cx="51.5" cy="25.5" rx="1.6" ry="5.2" fill="#8a7a5c" stroke="#2a2420" stroke-width="1"/>`;

const def: GameDef = {
  id: 'reversi',
  room: 'board',
  name: 'Reversi',
  tagline: 'Flip the discs, own the board',
  icon,
  status: 'ready',
  twoPlayer: true,
  bots: [
    { id: 'pip', name: 'Pip the Bootboy', rating: 600, blurb: 'Grabs whatever flips the most discs. Gives away corners like sweets.' },
    { id: 'thimble', name: 'Miss Thimble', rating: 1000, blurb: 'Looks one move ahead. Occasionally two, on a good day.' },
    { id: 'crowe', name: 'Mr Crowe', rating: 1350, blurb: 'Knows corners matter. Counts the last few squares exactly.' },
    { id: 'vicar', name: 'The Vicar', rating: 1700, blurb: 'Starves you of moves, then solves the ending. Very Christian.' },
    { id: 'oracle', name: 'Widow Ashgrove', rating: 2050, blurb: 'Reads deep, counts the last sixteen squares to the disc. Unforgiving.' },
  ],
  load: () => import('./index'),
};
export default def;
