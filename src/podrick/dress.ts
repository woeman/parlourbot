/**
 * Dresses the painted Podrick poses in an outfit, in the browser: the claret waistcoat is recoloured pixel by
 * pixel (only claret pixels in the waistcoat's band of the picture), and the outfit's hat is drawn on his head.
 * The result is a blob URL, cached per pose and outfit. Any failure (no canvas, a tainted canvas, a missing file)
 * rejects, and the caller shows the plain painting instead. The pure pixel functions are exported for tests.
 */
import { HAT_BOX, HAT_TOP, hatDocument } from './hats';
import type { Outfit } from './outfits';

const smooth = (e0: number, e1: number, x: number) => {
  const t = Math.max(0, Math.min(1, (x - e0) / (e1 - e0)));
  return t * t * (3 - 2 * t);
};

/** The painted claret: hue about 350 degrees, saturation about 0.42, lightness about 0.33. */
const SRC = { h: 350, s: 0.42, l: 0.33 };

function rgbToHsl(r: number, g: number, b: number): [number, number, number] {
  const max = Math.max(r, g, b), min = Math.min(r, g, b);
  const l = (max + min) / 2;
  if (max === min) return [0, 0, l];
  const d = max - min;
  const s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
  let h = max === r ? (g - b) / d + (g < b ? 6 : 0) : max === g ? (b - r) / d + 2 : (r - g) / d + 4;
  return [h * 60, s, l];
}

function hslToRgb(h: number, s: number, l: number): [number, number, number] {
  const k = (n: number) => (n + h / 30) % 12;
  const a = s * Math.min(l, 1 - l);
  const f = (n: number) => l - a * Math.max(-1, Math.min(k(n) - 3, Math.min(9 - k(n), 1)));
  return [f(0), f(8), f(4)];
}

/** Rows that hold anything opaque: [top, bottom], or null for an empty picture. */
export function opaqueRows(data: Uint8ClampedArray, w: number, h: number): [number, number] | null {
  let top = -1, bottom = -1;
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      if (data[(y * w + x) * 4 + 3] > 128) {
        if (top < 0) top = y;
        bottom = y;
        break;
      }
    }
  }
  return top < 0 ? null : [top, bottom];
}

/**
 * Recolour claret pixels to the outfit's colour, keeping the painting's light and shade. Feet (also pinkish)
 * and the head's sheen are protected by only working in the middle band of the figure.
 */
export function recolourCoat(data: Uint8ClampedArray, w: number, h: number, coat: { h: number; s: number; l: number }, opts: { wholePicture?: boolean } = {}): void {
  const rows = opaqueRows(data, w, h);
  if (!rows) return;
  const [top, bottom] = rows;
  const span = Math.max(1, bottom - top);
  for (let y = 0; y < h; y++) {
    const fy = (y - top) / span;
    // a texture atlas (the 3D model's) has no top and bottom, so it is recoloured all over
    const band = opts.wholePicture ? 1 : smooth(0.12, 0.2, fy) * (1 - smooth(0.82, 0.88, fy));
    if (band <= 0) continue;
    for (let x = 0; x < w; x++) {
      const i = (y * w + x) * 4;
      if (data[i + 3] < 10) continue;
      const r = data[i] / 255, g = data[i + 1] / 255, b = data[i + 2] / 255;
      const [hh, s, l] = rgbToHsl(r, g, b);
      const dh = Math.min(Math.abs(hh - SRC.h), 360 - Math.abs(hh - SRC.h));
      const wgt = (1 - smooth(12, 22, dh)) * smooth(0.14, 0.26, s) * (1 - smooth(0.5, 0.62, l)) * band;
      if (wgt <= 0) continue;
      const [nr, ng, nb] = hslToRgb(coat.h, Math.min(1, (s * coat.s) / SRC.s), Math.min(1, (l * coat.l) / SRC.l));
      data[i] = Math.round(data[i] + (nr * 255 - data[i]) * wgt);
      data[i + 1] = Math.round(data[i + 1] + (ng * 255 - data[i + 1]) * wgt);
      data[i + 2] = Math.round(data[i + 2] + (nb * 255 - data[i + 2]) * wgt);
    }
  }
}

/**
 * Where his head is: the top of the figure, and the head's left edge and width a little below it. The monocle
 * and raised props sit to the viewer's right, so the left edge is trusted and the width is capped.
 * Returns null when the top of the picture does not look like a head (a prop held overhead), so no hat is drawn.
 */
export function headAnchor(data: Uint8ClampedArray, w: number, h: number): { x: number; top: number; width: number } | null {
  const rows = opaqueRows(data, w, h);
  if (!rows) return null;
  const top = rows[0];
  const a = (x: number, y: number) => data[(y * w + x) * 4 + 3] > 128;
  let sum = 0, n = 0;
  for (let x = 0; x < w; x++) if (a(x, top)) { sum += x; n++; }
  const cx = Math.round(sum / n);
  const y = Math.min(h - 1, top + Math.round(0.07 * h));
  if (!a(cx, y)) return null;
  let l = cx, r = cx;
  while (l > 0 && a(l - 1, y)) l--;
  while (r < w - 1 && a(r + 1, y)) r++;
  const width = Math.min(r - l, 0.225 * h);
  if (top > 0.2 * h || width < 0.12 * h) return null;
  return { x: l + width / 2, top, width };
}

/** Brim position below the top of the head, as a share of head width; hat size as a share of head width. */
export const BRIM_DROP = 0.28;
export const HAT_SCALE = 1.15;

const cache = new Map<string, Promise<string>>();
const done = new Map<string, string>();

const key = (path: string, outfit: Outfit) => `${outfit.id}|${path}`;

/** A finished dressing, if there is one already (so a re-render can show it without waiting). */
export function dressedNow(path: string, outfit: Outfit): string | null {
  return done.get(key(path, outfit)) ?? null;
}

/** True when the outfit leaves the painting as it is. */
export const isPlain = (o: Outfit) => !o.coat && !o.hat;

function loadImage(src: string): Promise<HTMLImageElement> {
  return new Promise((res, rej) => {
    const im = new Image();
    im.decoding = 'async';
    im.onload = () => res(im);
    im.onerror = () => rej(new Error('image failed: ' + src.slice(0, 60)));
    im.src = src;
  });
}

/**
 * Room for a hat: the dressed picture is 1.1 times as tall as it is wide, the same shape as the <img> box, so the
 * figure stands exactly where the square painting stood (centred, 5% from the bottom) and the hat gets the 5% above.
 * A tall hat that still does not fit shrinks the figure a touch (to about 90% for the witch's hat).
 */
export function hatFit(w: number, head: { top: number; width: number }, rise: number): { k: number; canvasH: number } {
  const above = rise * ((head.width * HAT_SCALE) / 100) - BRIM_DROP * head.width - head.top; // hat top above the picture's top
  const k = Math.min(1, (1.05 * w - 2) / (w + Math.max(0, above)));
  return { k, canvasH: Math.round(1.1 * w) };
}

async function dress(path: string, outfit: Outfit): Promise<string> {
  const im = await loadImage(path);
  const w = im.naturalWidth, h = im.naturalHeight;
  const cv = document.createElement('canvas');
  cv.width = w;
  cv.height = h;
  const cx = cv.getContext('2d', { willReadFrequently: true });
  if (!cx) throw new Error('no canvas');
  cx.drawImage(im, 0, 0);
  const img = cx.getImageData(0, 0, w, h);
  const head = outfit.hat && w === h ? headAnchor(img.data, w, h) : null;
  if (outfit.coat) {
    recolourCoat(img.data, w, h, outfit.coat);
    cx.putImageData(img, 0, 0);
  }
  let out = cv;
  if (outfit.hat && head) {
    const { id, ...opts } = outfit.hat;
    const hat = await loadImage('data:image/svg+xml;charset=utf-8,' + encodeURIComponent(hatDocument(id, opts, 'hat-' + outfit.id)));
    const { k, canvasH } = hatFit(w, head, HAT_TOP[id]);
    const big = document.createElement('canvas');
    big.width = w;
    big.height = canvasH;
    const bx = big.getContext('2d');
    if (!bx) throw new Error('no canvas');
    // the figure, bottom 5% of the width above the foot of the picture, centred
    const ox = (w - k * w) / 2;
    const oy = 1.05 * w - k * h;
    bx.drawImage(cv, ox, oy, k * w, k * h);
    const unit = (head.width * HAT_SCALE * k) / 100;
    const hx = ox + head.x * k;
    const hy = oy + (head.top + head.width * BRIM_DROP) * k;
    bx.drawImage(hat, hx + HAT_BOX.x * unit, hy + HAT_BOX.y * unit, HAT_BOX.w * unit, HAT_BOX.h * unit);
    out = big;
  }
  const blob = await new Promise<Blob | null>((res) => out.toBlob(res, 'image/png'));
  if (!blob) throw new Error('no blob');
  return URL.createObjectURL(blob);
}

/** The pose dressed in the outfit, as a URL; the plain path for the house livery. Cached. */
export function dressedUrl(path: string, outfit: Outfit): Promise<string> {
  if (isPlain(outfit)) return Promise.resolve(path);
  const k = key(path, outfit);
  let p = cache.get(k);
  if (!p) {
    p = dress(path, outfit).then((url) => {
      done.set(k, url);
      return url;
    });
    p.catch(() => undefined); // a failure stays cached: the plain painting is shown, and we do not retry
    cache.set(k, p);
  }
  return p;
}
