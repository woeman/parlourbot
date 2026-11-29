import type { GameDef } from '@/core/registry';

const icon = `<rect x="6" y="6" width="52" height="52" rx="3" fill="#e6dcc3" stroke="#2a2420" stroke-width="2"/><path d="M6 19h52M6 32h52M6 45h52M19 6v52M32 6v52M45 6v52" stroke="#5a4a3a" stroke-width="1" opacity=".6"/><path d="M9 26q6-4 12 0t12 0" fill="none" stroke="#3d4f5e" stroke-width="1" opacity=".5"/><path d="M21 37h20q6 0 8 4-2 4-8 4H21q-3-4 0-8z" fill="#cbbd9c" stroke="#2a2420" stroke-width="2"/><path d="M24 39l14 4M28 39l12 3" stroke="#2a2420" stroke-width=".8" opacity=".6"/><path d="M40 14q4-3 7 0 3 3 0 6-3 3-6 1-4-3-1-7z" fill="#4a1a1e"/><circle cx="49" cy="12" r="1.4" fill="#4a1a1e"/><circle cx="38" cy="22" r="1" fill="#4a1a1e"/><circle cx="14" cy="13" r="3" fill="none" stroke="#3d4f5e" stroke-width="1.2"/>`;

const def: GameDef = {
  id: 'broadsides',
  room: 'board',
  name: 'Broadsides',
  tagline: 'Find and sink the hidden fleet',
  icon,
  status: 'ready',
  twoPlayer: true,
  bots: [
    { id: 'beginner', name: 'Midshipman Tibbs', rating: 800, blurb: 'Fires wherever the fancy takes him. Forgets his own hits.' },
    { id: 'regular', name: 'Captain Grue', rating: 1150, blurb: 'Hunts in a checkerboard, then works along a hit until it sinks.' },
    { id: 'expert', name: 'Admiral Fenwick-Dour', rating: 1450, blurb: 'Counts every place your ships could hide. Fires where most fit.' },
  ],
  load: () => import('./index'),
};
export default def;
