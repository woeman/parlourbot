import type { GameDef } from '@/core/registry';

const ink = '#2a2420';
const m = (x: number, y: number, fill: string) => `<circle cx="${x}" cy="${y}" r="6.2" fill="${fill}" stroke="${ink}" stroke-width="1.4"/><path d="M${x - 3.6} ${y - 1.2}a4 4 0 0 1 3-2.8" stroke="#fff6df" stroke-opacity=".6" stroke-width="1.3" fill="none" stroke-linecap="round"/>`;
const hollow = (x: number, y: number) => `<circle cx="${x}" cy="${y}" r="4" fill="#2a1d15" opacity=".55"/>`;
const icon =
  `<rect x="6" y="6" width="52" height="52" rx="7" fill="#5a4334" stroke="${ink}" stroke-width="2.5"/>` +
  [14, 25, 36, 47].flatMap((y) => [14, 25, 36, 47].map((x) => hollow(x, y))).join('') +
  m(14, 47, '#8e3b42') + m(25, 36, '#8e3b42') + m(36, 25, '#8e3b42') + m(47, 14, '#8e3b42') +
  m(14, 14, '#d0a03f') + m(47, 47, '#2f4677') + m(25, 14, '#4d7652');

const def: GameDef = {
  id: 'marbles',
  room: 'puzzle',
  name: 'Lost Marbles',
  tagline: 'Line up five of a colour before the board fills',
  icon,
  status: 'ready',
  difficulties: [
    { id: 'gentle', label: 'Gentle', blurb: 'Six colours.' },
    { id: 'classic', label: 'Classic', blurb: 'Seven colours, three new marbles a turn.' },
    { id: 'cruel', label: 'Cruel', blurb: 'Eight colours. Lines are rare.' },
  ],
  load: () => import('./index'),
};
export default def;
