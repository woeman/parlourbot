// House colour schemes (src/styles/schemes.css): a different regal wallpaper and palette each time the app
// opens, never the same one twice running, unless Settings pins one.
import { load, save } from './storage';

export const SCHEMES = [
  { id: 'claret', name: 'Claret damask' },
  { id: 'emerald', name: 'Emerald trellis' },
  { id: 'midnight', name: 'Midnight damask' },
  { id: 'plum', name: 'Peacock plum' },
  { id: 'regency', name: 'Regency stripe' },
  { id: 'teal', name: 'Teal fleur trellis' },
  { id: 'moth', name: 'Moth and star' },
  { id: 'raven', name: 'Raven and bramble' },
  { id: 'briar', name: 'Briar rose' },
  { id: 'pomegranate', name: 'Pomegranate' },
  { id: 'fret', name: 'Chinoiserie fret' },
  { id: 'cameo', name: 'Keyhole cameo' },
  { id: 'lily', name: 'Wilted lily' },
  { id: 'sunburst', name: 'Tarnished sunburst' },
  { id: 'bats', name: 'Bats at dusk' },
  { id: 'keys', name: 'Skeleton keys' },
  { id: 'watches', name: 'Stopped clocks' },
  { id: 'urns', name: 'Mourning urns' },
  { id: 'webs', name: 'Cobweb lattice' },
  { id: 'harlequin', name: 'Faded harlequin' },
  { id: 'owls', name: 'Owls in the arches' },
  { id: 'willow', name: 'Weeping willow' },
  { id: 'crowns', name: 'Crowns and laurels' },
  { id: 'hourglass', name: 'Winged hourglass' },
  { id: 'feathers', name: 'Crow feathers' },
  { id: 'thistle', name: 'Thistle and thorn' },
  { id: 'toadstools', name: 'Toadstool ring' },
  { id: 'quills', name: 'Quill and inkwell' },
  { id: 'candelabra', name: 'Candelabra stripe' },
  { id: 'suits', name: 'Card-sharp suits' },
  { id: 'gothicrose', name: 'Gothic rose damask' },
] as const;
export type SchemeId = (typeof SCHEMES)[number]['id'];
/** 'rotate' = a new one each visit; otherwise the pinned scheme's id */
export type WallpaperSetting = 'rotate' | SchemeId;

const isScheme = (v: unknown): v is SchemeId => SCHEMES.some((s) => s.id === v);

/** Pure: the scheme for this visit. A pinned scheme wins; otherwise any scheme but the last one. */
export function pickScheme(setting: string | undefined, last: string | null, rand: () => number = Math.random): SchemeId {
  if (isScheme(setting)) return setting;
  const pool = SCHEMES.map((s) => s.id).filter((id) => id !== last);
  return pool[Math.min(pool.length - 1, Math.floor(rand() * pool.length))];
}

let current: SchemeId | null = null;

/** Call once at start-up: picks this visit's scheme and remembers it so the next visit differs. */
export function startScheme(setting: string | undefined): SchemeId {
  current = pickScheme(setting, load<string | null>('scheme:last', null));
  save('scheme:last', current);
  applyScheme(current);
  return current;
}

/** When Settings changes: a pinned scheme shows at once; switching back to rotate keeps tonight's paper. */
export function onWallpaperSetting(setting: string): void {
  if (isScheme(setting)) {
    current = setting;
    save('scheme:last', current);
    applyScheme(current);
  }
}

export function currentScheme(): SchemeId | null {
  return current;
}

function applyScheme(id: SchemeId) {
  if (typeof document !== 'undefined') document.documentElement.setAttribute('data-scheme', id);
}
