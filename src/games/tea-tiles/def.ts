import type { GameDef } from '@/core/registry';

const ink = '#2a2420';
const tile = (x: number, y: number, inner: string) =>
  `<g transform="translate(${x} ${y})"><rect x="3" y="3" width="20" height="26" rx="3" fill="#7d6846"/><rect x="0" y="0" width="20" height="26" rx="3" fill="#f3ead4" stroke="${ink}" stroke-width="1.6"/>${inner}</g>`;
const icon =
  tile(8, 20, `<path d="M4 11h11v2a5.5 5.5 0 0 1-11 0z" fill="#7b2f36" stroke="${ink}" stroke-width="1"/><path d="M15 12a2.4 2.4 0 0 1 0 4.6" fill="none" stroke="${ink}" stroke-width="1.2"/><path d="M3 19h14" stroke="${ink}" stroke-width="1.4" stroke-linecap="round"/>`) +
  tile(34, 20, `<path d="M4 11h11v2a5.5 5.5 0 0 1-11 0z" fill="#7b2f36" stroke="${ink}" stroke-width="1"/><path d="M15 12a2.4 2.4 0 0 1 0 4.6" fill="none" stroke="${ink}" stroke-width="1.2"/><path d="M3 19h14" stroke="${ink}" stroke-width="1.4" stroke-linecap="round"/>`) +
  tile(21, 8, `<path d="M10 4c3 3.5 3.5 6 0 10c-3.5-4-3-6.5 0-10z" fill="#d0a03f" stroke="#7a5a1e" stroke-width=".8"/><rect x="7" y="14" width="6" height="9" fill="#efe3c4" stroke="${ink}" stroke-width=".9"/>`);

const def: GameDef = {
  id: 'tea-tiles',
  room: 'puzzle',
  name: 'Tea Tiles',
  tagline: 'Match free tiles until the table is clear',
  icon,
  status: 'ready',
  difficulties: [
    { id: 'pyramid', label: 'Pyramid', blurb: '56 tiles in a stepped heap.' },
    { id: 'bridge', label: 'Bridge', blurb: '64 tiles: two piers and a road.' },
    { id: 'spire', label: 'Spire', blurb: '72 tiles, tall and narrow.' },
    { id: 'tray', label: 'Tea Tray', blurb: '88 tiles on a tray.' },
    { id: 'turtle', label: 'Tortoise', blurb: 'The full 144-tile classic.' },
  ],
  load: () => import('./index'),
};
export default def;
