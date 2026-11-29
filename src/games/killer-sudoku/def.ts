import type { GameDef } from '@/core/registry';

const ink = '#2b2520';
const icon = `<rect x="8" y="8" width="48" height="48" rx="4" fill="#fffdf8" stroke="${ink}" stroke-width="3"/><path d="M24 8v48M40 8v48M8 24h48M8 40h48" stroke="${ink}" stroke-width="1.2" opacity=".55"/><path d="M12 12h24v8h-8v8h-16z" fill="none" stroke="#7b3940" stroke-width="1.6" stroke-dasharray="3 2"/><text x="14.5" y="18.5" font-size="6.5" font-family="Georgia" fill="${ink}">17</text><path d="M28 44h24v8h-24z" fill="none" stroke="#7b3940" stroke-width="1.6" stroke-dasharray="3 2"/><text x="30.5" y="50.5" font-size="6.5" font-family="Georgia" fill="${ink}">9</text><text x="32" y="37" font-size="11" text-anchor="middle" font-family="Georgia" fill="#2c3550">8</text>`;

const def: GameDef = {
  id: 'killer-sudoku',
  room: 'puzzle',
  name: 'Killer Sudoku',
  tagline: 'Sudoku with sums in dotted cages',
  icon,
  status: 'ready',
  difficulties: [
    { id: 'easy', label: 'Easy', blurb: 'Small cages and a few printed digits. Cage sums and singles will do.' },
    { id: 'medium', label: 'Medium', blurb: 'No printed digits. You will need the 45 rule.' },
    { id: 'hard', label: 'Hard', blurb: 'The 45 rule across several rows, and two-square innies.' },
    { id: 'expert', label: 'Expert', blurb: 'Bigger cages and the hard tricks, again and again.' },
  ],
  load: () => import('./index'),
};
export default def;
