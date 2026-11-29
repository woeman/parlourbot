import { describe, expect, it } from 'vitest';
import manifest from './stations.json';
import { buildStations, dialImageIndex, stationAtDial, stationById, STATIONS, stepStation, trackUrl, DEFAULT_STATION } from './stations';
import { METERS, SCORES } from './score';

describe('station manifest', () => {
  it('has the four stations, one on each painted dial position', () => {
    expect(STATIONS.map((s) => s.id)).toEqual(['rain-and-fire', 'regal-strings', 'gloomy-jazz', 'odd-hours']);
    expect(STATIONS.map((s) => dialImageIndex(s.dial))).toEqual([1, 2, 3, 4]);
  });
  it('takes names, blurbs and every track from stations.json', () => {
    for (const m of manifest.stations) {
      const s = stationById(m.id);
      expect(s.name).toBe(m.name);
      expect(s.blurb).toBe(m.blurb);
      expect(s.loop).toBe(!!m.loop);
      expect(s.tracks.map((t) => t.title)).toEqual(m.tracks.map((t) => t.title));
    }
    expect(STATIONS.reduce((n, s) => n + s.tracks.length, 0)).toBe(31);
  });
  it('serves tracks as relative .ogg paths under audio/radio/<station>/', () => {
    for (const s of STATIONS) for (const t of s.tracks) {
      expect(t.url).toMatch(new RegExp(`^audio/radio/${s.id}/[a-z0-9-]+\\.ogg$`));
    }
    expect(trackUrl('odd-hours', 'x.opus')).toBe('audio/radio/odd-hours/x.ogg');
  });
  it('gives every music station a placeholder band in real meters, and The Odd Hours several odd ones', () => {
    for (const s of STATIONS.filter((x) => x.kind === 'music')) {
      expect(s.meters.length).toBeGreaterThan(0);
      for (const m of s.meters) { expect(METERS[m]).toBeTruthy(); expect(SCORES[m].meter).toBe(m); }
    }
    expect(stationById('odd-hours').meters).toEqual(['5/4', '7/4', '7/8', '11/8']);
    expect(stationById('rain-and-fire').kind).toBe('ambience');
  });
  it('the Odd Hours recordings claim the meters the band plays', () => {
    const meters = new Set(stationById('odd-hours').tracks.map((t) => t.meter));
    expect([...meters].sort()).toEqual([...stationById('odd-hours').meters].sort());
  });
  it('each station has a short Podrick quip', () => {
    for (const s of STATIONS) { expect(s.quip.length).toBeGreaterThan(10); expect(s.quip.split(/\s+/).length).toBeLessThanOrEqual(20); }
  });
  it('steps round the dial and finds the nearest station', () => {
    expect(stepStation('odd-hours', 1)).toBe('rain-and-fire');
    expect(stepStation('rain-and-fire', -1)).toBe('odd-hours');
    expect(stationAtDial(0.05)).toBe('rain-and-fire');
    expect(stationAtDial(0.6)).toBe('gloomy-jazz');
    expect(stationAtDial(2)).toBe('odd-hours');
  });
  it('falls back to the default station for unknown ids', () => {
    expect(stationById('the-shipping-forecast').id).toBe(DEFAULT_STATION);
    expect(stationById(undefined).id).toBe(DEFAULT_STATION);
  });
  it('maps needle positions onto the four paintings', () => {
    expect([0, 0.16, 0.17, 0.5, 0.84, 1, -3, 9, NaN].map(dialImageIndex)).toEqual([1, 1, 2, 3, 4, 4, 1, 4, 1]);
  });
  it('still offers every station if the manifest forgets one, and ignores ones it does not know', () => {
    const s = buildStations({ stations: [{ id: 'mystery', name: 'M', blurb: '', tracks: [] }] });
    expect(s.map((x) => x.id)).toEqual(['rain-and-fire', 'regal-strings', 'gloomy-jazz', 'odd-hours']);
    expect(s.every((x) => x.tracks.length === 0)).toBe(true);
  });
});
