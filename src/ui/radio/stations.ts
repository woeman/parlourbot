/**
 * The Parlour wireless: its stations, their recordings and where each sits on the dial. Pure (no DOM).
 *
 * The station map comes from the music thread as stations.json (a copy of parlourbot/audio/stations.json; replace the
 * file to change tracks). Recordings are Opus in Ogg, served from public/audio/radio/<station>/<file>.ogg, fetched
 * only when played and kept by a runtime cache (vite.config.ts) so anything played once works offline.
 * Any file that is missing, or that this browser cannot play, is skipped silently; a station with nothing playable
 * falls back to its synthesised placeholder (src/ui/radio/synth.ts).
 */
import manifest from './stations.json';
import type { MeterId } from './score';

export type StationId = 'rain-and-fire' | 'regal-strings' | 'gloomy-jazz' | 'odd-hours';

export interface Track {
  /** relative to the app root (base './'), so it works on any static host */
  url: string;
  title: string;
  meter?: string;
  /** 1 = the first batch to download; 2 = extras */
  priority: number;
}

export interface Station {
  id: StationId;
  name: string;
  /** a line under the name in the panel */
  blurb: string;
  /** 'music' goes through the wireless effect; 'ambience' is the room itself (rain and fire, no music) */
  kind: 'music' | 'ambience';
  /** seamless loops (played from memory, looped), rather than whole pieces */
  loop: boolean;
  tracks: Track[];
  /** where the needle sits, 0 (far left) to 1 (far right) */
  dial: number;
  /** the number printed on the dial glass, purely for show */
  mark: string;
  /** the short name printed on the dial glass */
  dialLabel: string;
  /** the meters the placeholder band plays, in turn */
  meters: MeterId[];
  /** Podrick, on tuning in */
  quip: string;
}

interface ManifestTrack { file: string; title: string; meter?: string; priority?: number }
interface ManifestStation { id: string; name: string; blurb: string; loop?: boolean; tracks: ManifestTrack[] }

/** audio/<station>/<file> under public/audio/radio/. Older manifests named files .opus; hosts want .ogg (same bytes). */
export function trackUrl(station: string, file: string): string {
  return `audio/radio/${station}/${file.replace(/\.opus$/i, '.ogg')}`;
}

/** What the manifest does not say: dial order, the placeholder's meters, and Podrick's opinion. */
const LOCAL: Record<StationId, { dial: number; mark: string; dialLabel: string; meters: MeterId[]; quip: string; kind: Station['kind'] }> = {
  'rain-and-fire': { dial: 0, mark: '200', dialLabel: 'Rain & Fire', meters: [], kind: 'ambience', quip: 'Rain and a fire. The sound of a house giving up slowly.' },
  'regal-strings': { dial: 1 / 3, mark: '330', dialLabel: 'Strings', meters: ['3/4'], kind: 'music', quip: 'A minuet. For dancing politely towards the grave.' },
  'gloomy-jazz': { dial: 2 / 3, mark: '660', dialLabel: 'Jazz', meters: ['4/4'], kind: 'music', quip: 'Late-night jazz. Like a mood, but with brushes.' },
  'odd-hours': { dial: 1, mark: '1100', dialLabel: 'Odd Hours', meters: ['5/4', '7/4', '7/8', '11/8'], kind: 'music', quip: 'Five beats, then seven, then eleven. Nobody asked.' },
};

export function buildStations(m: { stations: ManifestStation[] }): Station[] {
  const out: Station[] = [];
  for (const s of m.stations) {
    const local = LOCAL[s.id as StationId];
    if (!local) continue; // a station we have no dial position for yet
    out.push({
      id: s.id as StationId, name: s.name, blurb: s.blurb, loop: !!s.loop, ...local,
      tracks: s.tracks.map((t) => ({ url: trackUrl(s.id, t.file), title: t.title, meter: t.meter, priority: t.priority ?? 1 })),
    });
  }
  // any station the manifest forgot still gets a placeholder
  for (const id of Object.keys(LOCAL) as StationId[]) {
    if (!out.some((s) => s.id === id)) out.push({ id, name: id, blurb: '', loop: id === 'rain-and-fire', tracks: [], ...LOCAL[id] });
  }
  return out.sort((a, b) => a.dial - b.dial);
}

export const STATIONS: Station[] = buildStations(manifest as { stations: ManifestStation[] });

export const DEFAULT_STATION: StationId = 'gloomy-jazz';

export function stationById(id: string | undefined): Station {
  return STATIONS.find((s) => s.id === id) ?? STATIONS.find((s) => s.id === DEFAULT_STATION)!;
}

/** The next (+1) or previous (-1) station along the dial, wrapping round. */
export function stepStation(id: StationId, dir: 1 | -1): StationId {
  const i = STATIONS.findIndex((s) => s.id === id);
  return STATIONS[(i + dir + STATIONS.length) % STATIONS.length].id;
}

/** The station nearest a needle position (0..1), for turning the knob. */
export function stationAtDial(pos: number): StationId {
  let best = STATIONS[0];
  for (const s of STATIONS) if (Math.abs(s.dial - pos) < Math.abs(best.dial - pos)) best = s;
  return best.id;
}

/**
 * Painted dials: public/art/radio/dial-1.png to dial-4.png show the needle at far left, one third, two thirds and far
 * right. A needle position picks the nearest painting (1..4); the four stations sit exactly on them.
 */
export function dialImageIndex(pos: number): 1 | 2 | 3 | 4 {
  const p = Math.max(0, Math.min(1, Number.isFinite(pos) ? pos : 0));
  return (Math.round(p * 3) + 1) as 1 | 2 | 3 | 4;
}

export const RADIO_ART = {
  off: 'art/radio/off.png',
  dial: (n: 1 | 2 | 3 | 4) => `art/radio/dial-${n}.png`,
  static: 'art/radio/static.png',
  icon: 'art/radio/icon.png',
} as const;
