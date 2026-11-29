import type { GameDef } from '@/core/registry';

const icon = `<rect x="6" y="20" width="52" height="24" rx="5" fill="#5a3b24" stroke="#2a1a0f" stroke-width="2"/><g fill="#2a1a0f">${[0, 1, 2, 3, 4, 5, 6, 7, 8].map((i) => `<circle cx="${12 + i * 5}" cy="28" r="1.4"/><circle cx="${12 + i * 5}" cy="36" r="1.4"/>`).join('')}</g><circle cx="27" cy="28" r="3" fill="#e9dfc4" stroke="#3a2a18"/><circle cx="42" cy="36" r="3" fill="#8c2f34" stroke="#3a1215"/><path d="M40 14l8-6 6 8-8 6z" fill="#f3ecdc" stroke="#3a322c" stroke-width="1.4"/><text x="47" y="16" font-size="6" font-family="Georgia" fill="#7b3940" text-anchor="middle" transform="rotate(-37 47 14)">5</text>`;

const def: GameDef = {
  id: 'cribbage',
  room: 'cards',
  name: 'Cribbage',
  tagline: 'Fifteen two, fifteen four, and a peg board',
  icon,
  status: 'ready',
  twoPlayer: true,
  bots: [
    { id: 'beginner', name: 'Little Agnes', rating: 900, blurb: 'Keeps pretty cards, pegs at random and miscounts the odd hand.' },
    { id: 'regular', name: 'The Curate', rating: 1300, blurb: 'Keeps the best average hand and avoids leaving fives.' },
    { id: 'expert', name: 'Colonel Fenwick', rating: 1600, blurb: 'Weighs every cut and every crib; pegs by simulation.' },
  ],
  load: () => import('./index'),
};
export default def;
