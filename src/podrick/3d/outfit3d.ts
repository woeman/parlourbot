/**
 * The 3D Podrick's waistcoat follows his outfit: the model's colour textures are recoloured the same way as the
 * painted poses (src/podrick/dress.ts), on a canvas, and swapped in. The originals are kept so the house
 * livery puts them back. Hats are not drawn on the 3D model (yet); the painted and drawn Podricks wear them.
 */
import { Source, Texture, type Material, type Mesh, type Object3D } from 'three';
import { recolourCoat } from '../dress';
import type { Outfit } from '../outfits';

type Mapped = Material & { map?: Texture | null };
const originals = new WeakMap<Mapped, Texture>();
/** recoloured copies, per original texture and outfit */
const tinted = new WeakMap<Texture, Map<string, Texture>>();

function recolour(src: Texture, outfit: Outfit): Texture | null {
  const im = src.image as (CanvasImageSource & { width: number; height: number }) | undefined;
  if (!im || !outfit.coat || !im.width || !im.height) return null;
  const cv = document.createElement('canvas');
  cv.width = im.width;
  cv.height = im.height;
  const cx = cv.getContext('2d', { willReadFrequently: true });
  if (!cx) return null;
  cx.drawImage(im, 0, 0);
  const data = cx.getImageData(0, 0, cv.width, cv.height);
  recolourCoat(data.data, cv.width, cv.height, outfit.coat, { wholePicture: true });
  cx.putImageData(data, 0, 0);
  const t = src.clone(); // keeps flipY, colour space, wrapping and filtering
  t.source = new Source(cv); // a clone shares its source; setting .image would repaint the original too
  t.needsUpdate = true;
  return t;
}

/** Put the outfit's waistcoat colour on every textured material of the model. Safe to call repeatedly. */
export function dressModel(model: Object3D, outfit: Outfit): void {
  model.traverse((o) => {
    const mesh = o as Mesh;
    if (!mesh.isMesh) return;
    const mats = (Array.isArray(mesh.material) ? mesh.material : [mesh.material]) as Mapped[];
    for (const m of mats) {
      if (!m || !(m.map || originals.has(m))) continue;
      if (!originals.has(m)) originals.set(m, m.map!);
      const base = originals.get(m)!;
      let next: Texture | null = base;
      if (outfit.coat) {
        let per = tinted.get(base);
        if (!per) tinted.set(base, (per = new Map()));
        next = per.get(outfit.id) ?? null;
        if (!next) {
          try {
            next = recolour(base, outfit);
          } catch {
            next = null; // a tainted or unreadable texture: he keeps the claret
          }
          per.set(outfit.id, next ?? base);
          next = next ?? base;
        }
      }
      if (m.map !== next) {
        m.map = next;
        m.needsUpdate = true;
      }
    }
  });
}

/** Free the recoloured copies (the stage disposes the originals with the model). */
export function undressModel(model: Object3D): void {
  model.traverse((o) => {
    const mesh = o as Mesh;
    if (!mesh.isMesh) return;
    const mats = (Array.isArray(mesh.material) ? mesh.material : [mesh.material]) as Mapped[];
    for (const m of mats) {
      const base = m && originals.get(m);
      if (!base) continue;
      for (const t of tinted.get(base)?.values() ?? []) if (t !== base) t.dispose();
      tinted.delete(base);
      m.map = base;
    }
  });
}
