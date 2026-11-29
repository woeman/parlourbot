import type { GameDef } from '@/core/registry';

const icon = `<rect x="6" y="6" width="52" height="52" rx="4" fill="#c79d5c" stroke="#2a2420" stroke-width="2"/><path d="M14 14v36M24 14v36M34 14v36M44 14v36M14 14h30M14 24h30M14 34h30M14 44h30" stroke="#3a2a1a" stroke-width="1.4"/><circle cx="24" cy="24" r="6.5" fill="#1e1b18"/><circle cx="34" cy="34" r="6.5" fill="#1e1b18"/><circle cx="34" cy="24" r="6.5" fill="#f3ecdc" stroke="#6a5e4a"/><circle cx="24" cy="34" r="6.5" fill="#f3ecdc" stroke="#6a5e4a"/><circle cx="44" cy="44" r="6.5" fill="#1e1b18"/><circle cx="35.5" cy="22.5" r="1.6" fill="#fff" opacity=".7"/>`;

/** Ratings: rough kyu strength on 9x9 mapped to the app scale as 2100 - 55 x kyu (see RULES.md). */
const def: GameDef = {
  id: 'go',
  room: 'board',
  name: 'Go',
  tagline: 'Surround territory on a 9 by 9 board',
  icon,
  status: 'ready',
  twoPlayer: true,
  bots: [
    { id: 'pip', name: 'Pip the Novice', rating: 450, blurb: 'Roughly 30 kyu. Wanders, forgets, abandons stones. A child can beat Pip.' },
    { id: 'novice', name: 'Miss Plover', rating: 725, blurb: 'Roughly 25 kyu. Knows a capture when it sees one. Usually.' },
    { id: 'club', name: 'The Curate', rating: 1100, blurb: 'Roughly 18 kyu on 9x9. Reads fights dimly but counts well. Weaker on 13x13.' },
    { id: 'master', name: 'Old Sexton Moss', rating: 1330, blurb: 'Roughly 14 kyu on 9x9. Patient, grim, thinks for a few seconds. Weaker on 13x13.' },
  ],
  load: () => import('./index'),
};
export default def;
