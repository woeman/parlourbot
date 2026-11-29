import type { GameDef } from '@/core/registry';

const ink = '#2b2520';
const isl = (x: number, y: number, n: number) => `<circle cx="${x}" cy="${y}" r="8" fill="#fffdf8" stroke="${ink}" stroke-width="2.2"/><text x="${x}" y="${y + 4}" font-size="11" text-anchor="middle" font-family="Georgia" fill="${ink}">${n}</text>`;
const icon = `<path d="M18 16h28M18 20h28" stroke="#5e544b" stroke-width="2.2"/><path d="M14 22v24" stroke="#5e544b" stroke-width="2.2"/><path d="M48 24v22" stroke="#5e544b" stroke-width="2.2"/>${isl(14, 18, 3)}${isl(48, 18, 3)}${isl(14, 50, 1)}${isl(48, 50, 1)}`;

const def: GameDef = {
  id: 'bridges',
  room: 'puzzle',
  name: 'Bridges',
  tagline: 'Link the islands with the right number of bridges',
  icon,
  status: 'ready',
  difficulties: [
    { id: 'easy', label: 'Easy', blurb: '7 by 7. Counting is enough.' },
    { id: 'medium', label: 'Medium', blurb: '9 by 9. Mind you don’t cut any islands off.' },
    { id: 'hard', label: 'Hard', blurb: '12 by 12. A great many islands, a great many bridges.' },
    { id: 'expert', label: 'Expert', blurb: '15 by 15. Some bridges you will only find by trying.' },
  ],
  load: () => import('./index'),
};
export default def;
