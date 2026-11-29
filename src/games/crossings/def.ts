import type { GameDef } from '@/core/registry';

const tile = (x: number, y: number, l: string) =>
  `<rect x="${x}" y="${y}" width="14" height="14" rx="2" fill="#e6dac0" stroke="#5c4a36" stroke-width="1.2"/><text x="${x + 7}" y="${y + 11}" font-family="Georgia,serif" font-size="10" font-weight="700" text-anchor="middle" fill="#2a2018">${l}</text>`;
const icon = `<rect x="4" y="4" width="56" height="56" rx="5" fill="#5a2228" stroke="#2a1214" stroke-width="2.5"/><rect x="8.5" y="8.5" width="47" height="47" rx="2" fill="none" stroke="#a88a4e" stroke-width="1.2" opacity=".8"/><rect x="11" y="11" width="9" height="9" fill="#7c3a3a" opacity=".8"/><rect x="44" y="44" width="9" height="9" fill="#7c3a3a" opacity=".8"/><rect x="44" y="11" width="9" height="9" fill="#3d4f5c" opacity=".8"/>${tile(11, 25, 'W')}${tile(25, 25, 'O')}${tile(39, 25, 'E')}${tile(25, 11, 'L')}${tile(25, 39, 'D')}`;

const def: GameDef = {
  id: 'crossings',
  room: 'word',
  name: 'Crossings',
  tagline: 'Letter tiles on a crossword board',
  icon,
  status: 'ready',
  twoPlayer: true,
  bots: [
    { id: 'dora', name: 'Dora the Scullery Maid', rating: 700, blurb: 'Knows short, common words. Saves nothing, plans nothing. Sighs a great deal.' },
    { id: 'lugg', name: 'Mr Lugg the Coachman', rating: 1000, blurb: 'Plays what comes to mind. Rarely the best. Smells faintly of horse.' },
    { id: 'grimshaw', name: 'Mrs Grimshaw the Cook', rating: 1300, blurb: 'A solid vocabulary and an eye for the big squares. Bitter about the soup.' },
    { id: 'fennimore', name: 'Miss Fennimore the Governess', rating: 1600, blurb: 'Reads everything. Keeps a tidy rack. Corrects your spelling silently.' },
    { id: 'dankworth', name: 'Mrs Dankworth the Housekeeper', rating: 1900, blurb: 'Knows every word in the book, and which tiles to keep. Has never smiled.' },
  ],
  load: () => import('./index'),
};
export default def;
