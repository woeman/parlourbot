/**
 * Seasonal decorations: which season (if any) is on for a given date. Pure, so it is easy to test.
 * Dates are local calendar dates. New Year beats Christmas on 31 December.
 */
export type SeasonId = 'christmas' | 'newyear' | 'halloween' | 'bonfire' | 'valentine' | 'easter';

export const SEASON_IDS: SeasonId[] = ['newyear', 'christmas', 'halloween', 'bonfire', 'valentine', 'easter'];

export interface SeasonInfo {
  id: SeasonId;
  name: string;
  /** Podrick's one glum line for the season */
  greeting: string;
  /** muted colours for the drawn fallback garland */
  colours: string[];
  /** fallback garland shape */
  garland: 'bunting' | 'holly' | 'lanterns';
}

export const SEASONS: Record<SeasonId, SeasonInfo> = {
  christmas: { id: 'christmas', name: 'Christmas', garland: 'holly', colours: ['#3f5a3a', '#7a2a22'],
    greeting: 'Merry Christmas. I have hung a garland. That is the extent of my festivity.' },
  newyear: { id: 'newyear', name: 'New Year', garland: 'bunting', colours: ['#a8873e', '#3b3a4a', '#d8c79a'],
    greeting: 'Happy New Year. Same house, same damp, fresh calendar.' },
  halloween: { id: 'halloween', name: 'Halloween', garland: 'lanterns', colours: ['#b0612a', '#2b2422'],
    greeting: 'Halloween. The house is haunted as usual, but tonight it is expected.' },
  bonfire: { id: 'bonfire', name: 'Bonfire Night', garland: 'bunting', colours: ['#a4482a', '#c58a32', '#4a3a30'],
    greeting: 'Remember, remember. Mind the fireworks. I am a pigeon, not a rocket.' },
  valentine: { id: 'valentine', name: "Valentine's Day", garland: 'bunting', colours: ['#8d3b45', '#d9b7a8', '#6a4a52'],
    greeting: 'Valentine’s week. I received no cards. I am told this is normal.' },
  easter: { id: 'easter', name: 'Easter', garland: 'bunting', colours: ['#a7b08a', '#d6c08a', '#b49aae'],
    greeting: 'Happy Easter. The eggs are hidden. Not by me. I have standards.' },
};

/** Easter Sunday (Gregorian), by the Anonymous Gregorian algorithm (Meeus/Jones/Butcher). month is 1-12. */
export function easterSunday(year: number): { month: number; day: number } {
  const a = year % 19;
  const b = Math.floor(year / 100);
  const c = year % 100;
  const d = Math.floor(b / 4);
  const e = b % 4;
  const f = Math.floor((b + 8) / 25);
  const g = Math.floor((b - f + 1) / 3);
  const h = (19 * a + b - d - g + 15) % 30;
  const i = Math.floor(c / 4);
  const k = c % 4;
  const l = (32 + 2 * e + 2 * i - h - k) % 7;
  const m = Math.floor((a + 11 * h + 22 * l) / 451);
  const month = Math.floor((h + l - 7 * m + 114) / 31);
  const day = ((h + l - 7 * m + 114) % 31) + 1;
  return { month, day };
}

const dayNumber = (y: number, m: number, d: number) => Math.round(Date.UTC(y, m - 1, d) / 86400000);

/** The season on for this local date, or null. */
export function seasonFor(date: Date): SeasonId | null {
  const y = date.getFullYear();
  const m = date.getMonth() + 1;
  const d = date.getDate();
  if ((m === 12 && d === 31) || (m === 1 && d <= 2)) return 'newyear';
  if (m === 12) return 'christmas';
  if (m === 10 && d >= 24) return 'halloween';
  if (m === 11 && d <= 6) return 'bonfire';
  if (m === 2 && d >= 12 && d <= 15) return 'valentine';
  const e = easterSunday(y);
  const diff = dayNumber(y, m, d) - dayNumber(y, e.month, e.day);
  if (diff >= -2 && diff <= 1) return 'easter';
  return null;
}

/**
 * Testing override from the address: `?season=halloween` (before or after the #), or `?season=off`.
 * Returns undefined when there is no override.
 */
export function seasonOverride(search: string, hash = ''): SeasonId | null | undefined {
  const fromQuery = (q: string) => new URLSearchParams(q.replace(/^\?/, '')).get('season');
  const v = (fromQuery(search) ?? fromQuery(hash.split('?')[1] ?? ''))?.toLowerCase().trim();
  if (v == null || v === '') return undefined;
  if (v === 'off' || v === 'none') return null;
  return (SEASON_IDS as string[]).includes(v) ? (v as SeasonId) : undefined;
}

export const garlandPath = (s: SeasonId) => `art/seasonal/${s}-garland.png`;
export const seasonalPodrickPath = (s: SeasonId) => `art/seasonal/${s}-podrick.png`;
