import type { GameDef } from '@/core/registry';

const ink = '#2b2520';
let dots = '';
for (let r = 0; r < 4; r++) for (let c = 0; c < 4; c++) dots += `<circle cx="${12 + c * 13.3}" cy="${12 + r * 13.3}" r="1.8" fill="${ink}"/>`;
const icon = `<rect x="6" y="6" width="52" height="52" rx="4" fill="#fffdf8" stroke="${ink}" stroke-width="2"/><path d="M12 12h26.6v13.3h13.3v26.6h-26.6v-13.3h-13.3z" fill="none" stroke="#2c3550" stroke-width="3" stroke-linejoin="round"/>${dots}<text x="32" y="36" font-size="10" text-anchor="middle" font-family="Georgia" fill="${ink}">3</text><text x="45.3" y="22.5" font-size="10" text-anchor="middle" font-family="Georgia" fill="${ink}">1</text><text x="18.6" y="49" font-size="10" text-anchor="middle" font-family="Georgia" fill="${ink}">0</text>`;

const def: GameDef = {
  id: 'slitherlink',
  room: 'puzzle',
  name: 'Slitherlink',
  tagline: 'One loop, drawn round the numbers',
  icon,
  status: 'ready',
  difficulties: [
    { id: 'easy', label: 'Easy', blurb: '5 by 5, plenty of numbers.' },
    { id: 'medium', label: 'Medium', blurb: '7 by 7. Corners and early loops.' },
    { id: 'hard', label: 'Hard', blurb: '8 by 8. Numbers that only make sense in pairs.' },
    { id: 'expert', label: 'Expert', blurb: '10 by 10. Some edges you will only find by trying.' },
  ],
  load: () => import('./index'),
};
export default def;
