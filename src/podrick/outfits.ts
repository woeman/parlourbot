/**
 * Podrick's outfits: a waistcoat colour plus, usually, a hat. Pure data and choice logic (no DOM).
 * The painted poses are recoloured and hatted at runtime by dress.ts; the drawn Podrick reads the same data.
 * By default he changes each visit (never the same twice running) and dresses for the season when one is on.
 */
import type { SeasonId } from '@/ui/seasonal/seasons';
import type { HatId, HatOpts } from './hats';

export interface Outfit {
  id: string;
  name: string;
  /** Podrick's one glum line about it */
  line: string;
  /** waistcoat colour as HSL: hue in degrees, saturation and lightness 0-1. null = the painted claret, untouched */
  coat: { h: number; s: number; l: number } | null;
  hat?: { id: HatId } & HatOpts;
  /** worn automatically while this season is on */
  season?: SeasonId;
}

export const OUTFITS: Outfit[] = [
  { id: 'livery', name: 'House Livery', coat: null,
    line: 'The usual claret. Worn thin at the elbows, which is impressive for a pigeon.' },
  { id: 'mourning', name: 'Deep Mourning', coat: { h: 330, s: 0.06, l: 0.12 }, hat: { id: 'tophat', weeper: true, band: '#1f1b1c' },
    line: 'Black crepe and a weeper. Nobody has died. He likes to be ready.' },
  { id: 'sunday', name: 'Sunday Best', coat: { h: 24, s: 0.32, l: 0.24 }, hat: { id: 'bowler' },
    line: 'For church, or for looking as though one might go.' },
  { id: 'night', name: 'Night Porter', coat: { h: 222, s: 0.32, l: 0.22 }, hat: { id: 'nightcap' },
    line: 'On duty till dawn. Awake is another matter.' },
  { id: 'country', name: 'Country Weekend', coat: { h: 40, s: 0.42, l: 0.34 }, hat: { id: 'deerstalker' },
    line: 'Tweed, for shooting. He has never hit anything, least of all the point.' },
  { id: 'storm', name: 'Inclement Weather', coat: { h: 205, s: 0.1, l: 0.3 }, hat: { id: 'souwester' },
    line: 'Oilskins, indoors. The roof has opinions.' },
  { id: 'opera', name: 'Opera Night', coat: { h: 288, s: 0.26, l: 0.26 }, hat: { id: 'tophat', band: '#5c3a66' },
    line: 'Three hours of someone dying in Italian. He weeps at the interval prices.' },
  { id: 'regatta', name: 'Regatta', coat: { h: 178, s: 0.3, l: 0.26 }, hat: { id: 'boater', band: '#7a2f3a' },
    line: 'A boater, for boating. In this weather. Optimism, briefly.' },
  // dressed for the season, worn automatically while it lasts
  { id: 'festive', name: 'Festive Obligation', coat: { h: 140, s: 0.3, l: 0.2 }, hat: { id: 'crown' }, season: 'christmas',
    line: 'A paper crown from a cracker. The joke inside was worse.' },
  { id: 'newyear', name: 'Another Year', coat: { h: 44, s: 0.48, l: 0.32 }, hat: { id: 'party' }, season: 'newyear',
    line: 'A party hat. He is celebrating the end of the last one.' },
  { id: 'hallows', name: 'All Hallows', coat: { h: 24, s: 0.55, l: 0.3 }, hat: { id: 'witch' }, season: 'halloween',
    line: 'A witch’s hat. Nobody was frightened. Several people were sorry for him.' },
  { id: 'bonfire', name: 'Bonfire Night', coat: { h: 12, s: 0.45, l: 0.22 }, hat: { id: 'bowler', fill: '#3a302a', band: '#8a3a22' }, season: 'bonfire',
    line: 'Smoke-proof, he was promised. He smells of it regardless.' },
  { id: 'romantic', name: 'Hopeless Romantic', coat: { h: 345, s: 0.3, l: 0.42 }, hat: { id: 'boater', band: '#8d3b45', flower: '#9c3040' }, season: 'valentine',
    line: 'A rose in the band. It wilted on the way downstairs.' },
  { id: 'easter', name: 'Easter Parade', coat: { h: 80, s: 0.18, l: 0.36 }, hat: { id: 'boater', band: '#b49aae', flower: '#d6c08a' }, season: 'easter',
    line: 'Spring colours. The spring has not been told.' },
];

export const DEFAULT_OUTFIT = 'livery';

/**
 * Hand-painted outfit art that has been delivered, at public/art/podrick/outfits/<outfit>/<pose>.png
 * (prompts in chatgpt-art-prompts-outfits.md). A listed pose shows that painting as it is; every other pose
 * is dressed in code. Add a pose here when its file lands.
 */
export const OUTFIT_ART: Record<string, string[]> = {};

export const outfitArtPath = (outfit: string, pose: string) => `art/podrick/outfits/${outfit}/${pose}.png`;
/** 'rotate' = a new one each visit (seasonal ones in season); otherwise a pinned outfit's id */
export type OutfitSetting = 'rotate' | string;

export const outfitById = (id: string | null | undefined): Outfit =>
  OUTFITS.find((o) => o.id === id) ?? OUTFITS.find((o) => o.id === DEFAULT_OUTFIT)!;

/** The everyday outfits the visit rotation draws from (seasonal ones only appear in season or when pinned). */
export const EVERYDAY = OUTFITS.filter((o) => !o.season);

/**
 * Pure: what Podrick wears this visit. A pinned outfit wins. In season he wears the season's outfit every other
 * visit (a season can last a month, and one paper crown for a month is too much even for him). Otherwise any
 * everyday outfit except the one he wore last time.
 */
export function pickOutfit(setting: OutfitSetting | undefined, season: SeasonId | null, last: string | null, rand: () => number = Math.random): string {
  if (setting && setting !== 'rotate' && OUTFITS.some((o) => o.id === setting)) return setting;
  const seasonal = season ? OUTFITS.find((o) => o.season === season) : undefined;
  if (seasonal && last !== seasonal.id) return seasonal.id;
  const pool = EVERYDAY.map((o) => o.id).filter((id) => id !== last);
  return pool[Math.min(pool.length - 1, Math.floor(rand() * pool.length))];
}
