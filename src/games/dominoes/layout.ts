/**
 * Lays out the line of play so it snakes to fit a board W units wide (one unit = the short side of a tile).
 * Without a spinner: the left arm runs left then turns upward row by row, the right arm runs right then
 * turns downward. With a spinner (All Fives): left and right arms snake within their own half, while the
 * up and down arms run straight up and down the middle.
 */
import type { Arm, Board, Placed, Tile } from './engine';

export interface LTile {
  key: string;
  /** centre, in units */
  x: number;
  y: number;
  vertical: boolean;
  /** value on the left half (or top half when vertical) */
  p: number;
  /** value on the right (or bottom) half */
  q: number;
  n?: number;
  seat?: number;
}

interface Item { inner: number; outer: number; dbl: boolean; key: string; n?: number; seat?: number }

const GAP = 0.15;

function snake(items: Item[], startX: number, y0: number, dx: number, xmin: number, xmax: number, vy: number, prevDbl: boolean): LTile[] {
  const out: LTile[] = [];
  let cx = startX, cy = y0, dir = dx, lastDbl = prevDbl;
  // a narrow region (fewer than three tiles across) reads better as a straight run down the edge
  const straight = xmax - xmin < 6.5;
  let colX: number | null = null, colY = 0;
  for (const it of items) {
    if (colX !== null) {
      out.push({ key: it.key, x: colX, y: colY + vy, vertical: true, p: vy > 0 ? it.inner : it.outer, q: vy > 0 ? it.outer : it.inner, n: it.n, seat: it.seat });
      colY += vy * 2;
      continue;
    }
    const w = it.dbl ? 1 : 2;
    const fits = dir > 0 ? cx + w <= xmax + 1e-9 : cx - w >= xmin - 1e-9;
    if (fits) {
      const x = cx + (dir * w) / 2;
      if (it.dbl) out.push({ key: it.key, x, y: cy, vertical: true, p: it.inner, q: it.inner, n: it.n, seat: it.seat });
      else out.push({ key: it.key, x, y: cy, vertical: false, p: dir > 0 ? it.inner : it.outer, q: dir > 0 ? it.outer : it.inner, n: it.n, seat: it.seat });
      cx += dir * w;
      lastDbl = it.dbl;
    } else {
      // turn the corner: a tile hanging off the end, then the next row runs back the other way
      const x = cx - dir * 0.5;
      const near = cy + vy * ((lastDbl ? 1 : 0.5) + GAP);
      const yc = near + vy;
      out.push({ key: it.key, x, y: yc, vertical: true, p: vy > 0 ? it.inner : it.outer, q: vy > 0 ? it.outer : it.inner, n: it.n, seat: it.seat });
      if (straight) { colX = x; colY = near + vy * 2; continue; }
      cy = near + vy * 1.5;
      cx -= dir;
      dir = -dir;
      lastDbl = false;
    }
  }
  return out;
}

function column(items: Item[], startY: number, vy: number): LTile[] {
  const out: LTile[] = [];
  let cy = startY;
  for (const it of items) {
    const h = it.dbl ? 1 : 2;
    const y = cy + (vy * h) / 2;
    if (it.dbl) out.push({ key: it.key, x: 0, y, vertical: false, p: it.inner, q: it.inner, n: it.n, seat: it.seat });
    else out.push({ key: it.key, x: 0, y, vertical: true, p: vy > 0 ? it.inner : it.outer, q: vy > 0 ? it.outer : it.inner, n: it.n, seat: it.seat });
    cy += vy * h;
  }
  return out;
}

const item = (p: Placed): Item => ({ inner: p.o[0], outer: p.o[1], dbl: p.t[0] === p.t[1], key: `${p.t[0]}-${p.t[1]}`, n: p.n, seat: p.seat });

export interface Extra { arm: Arm; tile: Tile; value: number }

export interface Layout {
  tiles: LTile[];
  extra?: LTile;
  minY: number;
  maxY: number;
}

export function layoutBoard(b: Board, W: number, extra?: Extra): Layout {
  const half = W / 2;
  const tiles: LTile[] = [];
  let ex: LTile | undefined;
  const c = b.center;
  if (!c) {
    if (extra) {
      const dbl = extra.tile[0] === extra.tile[1];
      ex = { key: 'extra', x: 0, y: 0, vertical: dbl, p: extra.tile[0], q: extra.tile[1] };
    }
    return { tiles, extra: ex, minY: -1, maxY: 1 };
  }
  const arms: Record<Arm, Item[]> = { L: b.L.map(item), R: b.R.map(item), U: b.U.map(item), D: b.D.map(item) };
  if (extra) {
    const t = extra.tile;
    arms[extra.arm] = [...arms[extra.arm], { inner: extra.value, outer: t[0] === extra.value ? t[1] : t[0], dbl: t[0] === t[1], key: 'extra' }];
  }
  const cd = c.t[0] === c.t[1];
  const ci = item(c);
  if (b.spinner) {
    tiles.push({ key: ci.key, x: 0, y: 0, vertical: true, p: c.o[0], q: c.o[0], n: c.n, seat: c.seat });
    tiles.push(...snake(arms.L, -0.5, 0, -1, -half, -1.1, -1, true));
    tiles.push(...snake(arms.R, 0.5, 0, 1, 1.1, half, 1, true));
    tiles.push(...column(arms.U, -1, -1));
    tiles.push(...column(arms.D, 1, 1));
  } else {
    const w = cd ? 1 : 2;
    tiles.push({ key: ci.key, x: 0, y: 0, vertical: cd, p: c.o[0], q: c.o[1], n: c.n, seat: c.seat });
    tiles.push(...snake(arms.L, -w / 2, 0, -1, -half, half, -1, cd));
    tiles.push(...snake(arms.R, w / 2, 0, 1, -half, half, 1, cd));
  }
  const i = tiles.findIndex((t) => t.key === 'extra');
  if (i >= 0) ex = tiles.splice(i, 1)[0];
  let minY = -1, maxY = 1;
  for (const t of ex ? [...tiles, ex] : tiles) {
    const h = t.vertical ? 1 : 0.5;
    minY = Math.min(minY, t.y - h);
    maxY = Math.max(maxY, t.y + h);
  }
  return { tiles, extra: ex, minY, maxY };
}
