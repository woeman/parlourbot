import type { GameDef } from '@/core/registry';

const ink = '#2a2420';
/** four free cells above two fanned columns */
const icon = `<g fill="none" stroke="${ink}" stroke-width="2"><rect x="6" y="6" width="11" height="15" rx="2" stroke-dasharray="3 2"/><rect x="19.5" y="6" width="11" height="15" rx="2" stroke-dasharray="3 2"/><rect x="33.5" y="6" width="11" height="15" rx="2" fill="#f3ead6"/><rect x="47" y="6" width="11" height="15" rx="2" stroke-dasharray="3 2"/></g><g stroke="${ink}" stroke-width="2"><rect x="12" y="26" width="17" height="23" rx="2.5" fill="#f3ead6"/><rect x="12" y="33" width="17" height="23" rx="2.5" fill="#efe4cc"/><rect x="35" y="26" width="17" height="23" rx="2.5" fill="#f3ead6"/><rect x="35" y="33" width="17" height="23" rx="2.5" fill="#efe4cc"/></g><path d="M20.5 41.5c-2-2.6-4.4-3.6-4.4-5.6a2.2 2.2 0 0 1 4.4-.6 2.2 2.2 0 0 1 4.4.6c0 2-2.4 3-4.4 5.6z" fill="#7b3940"/><path d="M43.5 37l4 5-4 5-4-5z" fill="#2a2420"/>`;

const def: GameDef = {
  id: 'freecell',
  room: 'cards',
  name: 'FreeCell',
  tagline: 'Patience where almost every deal can be won',
  icon,
  status: 'ready',
  difficulties: [{ id: 'standard', label: 'Standard', blurb: 'Four free cells, a million numbered deals, all checked winnable.' }],
  load: () => import('./index'),
};
export default def;
