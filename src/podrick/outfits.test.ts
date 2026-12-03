import { describe, it, expect } from 'vitest';
import { EVERYDAY, OUTFITS, outfitById, pickOutfit } from './outfits';
import { HAT_TILT, hatDocument, type HatId } from './hats';
import { SEASON_IDS } from '@/ui/seasonal/seasons';
import { BRIM_DROP, hatFit, headAnchor, recolourCoat } from './dress';

/** Each start tag's attribute names, so a doubled attribute (which breaks the whole SVG image) is caught. */
function tagsOf(svg: string): string[][] {
  return [...svg.matchAll(/<([a-zA-Z]+)((?:\s+[a-zA-Z:-]+="[^"]*")*)\s*\/?>/g)].map((m) => [...m[2].matchAll(/([a-zA-Z:-]+)="/g)].map((a) => a[1]));
}

describe('outfits', () => {
  it('have unique ids, a line each, and at most one outfit per season', () => {
    const ids = OUTFITS.map((o) => o.id);
    expect(new Set(ids).size).toBe(ids.length);
    for (const o of OUTFITS) expect(o.line.length, o.id).toBeGreaterThan(10);
    for (const s of SEASON_IDS) expect(OUTFITS.filter((o) => o.season === s).length, s).toBeLessThanOrEqual(1);
    expect(outfitById('nonsense').id).toBe('livery');
  });

  it('a pinned outfit wins, whatever the season', () => {
    expect(pickOutfit('opera', 'christmas', null)).toBe('opera');
  });

  it('in season, the seasonal outfit every other visit', () => {
    expect(pickOutfit('rotate', 'christmas', 'opera')).toBe('festive');
    const next = pickOutfit('rotate', 'christmas', 'festive', () => 0.5);
    expect(next).not.toBe('festive');
    expect(EVERYDAY.some((o) => o.id === next)).toBe(true);
  });

  it('out of season, never the same everyday outfit twice running', () => {
    for (let i = 0; i < 40; i++) {
      const last = EVERYDAY[i % EVERYDAY.length].id;
      const r = pickOutfit('rotate', null, last, () => (i * 0.137) % 1);
      expect(r).not.toBe(last);
      expect(OUTFITS.find((o) => o.id === r)?.season).toBeUndefined();
    }
    // an unknown pin falls back to rotating
    expect(EVERYDAY.map((o) => o.id)).toContain(pickOutfit('gone', null, null, () => 0.99));
  });
});

describe('hats', () => {
  it('every hat draws as well-formed SVG with no doubled attributes', () => {
    for (const id of Object.keys(HAT_TILT) as HatId[]) {
      const doc = hatDocument(id, { weeper: true, flower: '#a33', band: '#123', fill: '#456' }, 'x');
      expect(doc.startsWith('<svg xmlns="http://www.w3.org/2000/svg"'), id).toBe(true);
      for (const attrs of tagsOf(doc)) expect(new Set(attrs).size, `${id}: ${attrs.join(' ')}`).toBe(attrs.length);
      expect(doc).not.toMatch(/NaN|undefined/);
    }
  });

  it('every outfit hat is a known hat', () => {
    for (const o of OUTFITS) if (o.hat) expect(HAT_TILT[o.hat.id], o.id).toBeDefined();
  });
});

/** A w x h RGBA picture filled by fn(x, y) -> [r, g, b, a]. */
function picture(w: number, h: number, fn: (x: number, y: number) => number[]): Uint8ClampedArray {
  const d = new Uint8ClampedArray(w * h * 4);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) d.set(fn(x, y), (y * w + x) * 4);
  return d;
}

describe('dressing the painted poses', () => {
  it('recolours claret in the waistcoat band, and leaves pink feet and grey feathers alone', () => {
    const W = 10, H = 100;
    const claret = [137, 56, 69, 255], grey = [130, 125, 120, 255], pink = [225, 140, 130, 255];
    const d = picture(W, H, (x, y) => (y > 90 ? (x < 5 ? claret : pink) : x < 5 ? claret : grey));
    recolourCoat(d, W, H, { h: 222, s: 0.32, l: 0.22 });
    const at = (x: number, y: number) => [...d.slice((y * W + x) * 4, (y * W + x) * 4 + 4)];
    const mid = at(2, 50);
    expect(mid[2]).toBeGreaterThan(mid[0]); // now blue, not red
    expect(at(7, 50)).toEqual(grey);
    expect(at(2, 95)).toEqual(claret); // below the band: feet territory, untouched
    expect(at(7, 95)).toEqual(pink);
  });

  it('finds the head from the top of the figure and ignores a monocle to the right', () => {
    const W = 200, H = 200;
    // a round head of radius 22 centred at (80, 30), and a monocle disc at (120, 20)
    const d = picture(W, H, (x, y) => {
      const head = (x - 80) ** 2 + (y - 30) ** 2 <= 22 * 22;
      const mono = (x - 104) ** 2 + (y - 22) ** 2 <= 8 * 8;
      const body = y > 50 && Math.abs(x - 85) < 50;
      return head || mono || body ? [120, 120, 120, 255] : [0, 0, 0, 0];
    });
    const a = headAnchor(d, W, H)!;
    expect(a.top).toBe(8);
    expect(a.width).toBeLessThanOrEqual(0.225 * H);
    expect(Math.abs(a.x - 80)).toBeLessThan(12);
  });

  it('draws no hat when something is held over his head', () => {
    const W = 100, H = 100;
    // a thin umbrella shaft sticking up from a body that starts low down
    const d = picture(W, H, (x, y) => ((y > 30 && Math.abs(x - 50) < 30) || (x === 50 && y > 2) ? [1, 1, 1, 255] : [0, 0, 0, 0]));
    expect(headAnchor(d, W, H)).toBeNull();
  });

  it('makes room for a tall hat without moving his feet or shrinking him much', () => {
    const fit = hatFit(768, { top: 3, width: 168 }, 106);
    expect(fit.canvasH).toBe(Math.round(768 * 1.1));
    expect(fit.k).toBeGreaterThan(0.85);
    expect(fit.k).toBeLessThan(1);
    // the hat top lands inside the picture
    const above = 106 * ((168 * 1.15) / 100) - BRIM_DROP * 168 - 3;
    expect((1.05 - fit.k) * 768 - fit.k * above).toBeGreaterThanOrEqual(0);
    expect(hatFit(768, { top: 3, width: 168 }, 10).k).toBe(1);
  });
});
