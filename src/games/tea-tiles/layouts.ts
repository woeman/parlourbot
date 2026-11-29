/**
 * Tile layouts. Coordinates are in half-tile units: a tile at (x, y) covers x..x+2 by y..y+2 on layer z.
 * This lets tiles sit half a tile out of line (the turtle's end tiles, the cap stone).
 */
export interface Pos {
  x: number;
  y: number;
  z: number;
}
export interface Layout {
  id: string;
  name: string;
  blurb: string;
  /** suitable for phones in portrait */
  phone: boolean;
  positions: Pos[];
}

/** a w-by-h block of tiles whose top-left tile is at tile coordinates (tx, ty) */
function block(tx: number, ty: number, w: number, h: number, z: number): Pos[] {
  const out: Pos[] = [];
  for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) out.push({ x: Math.round((tx + i) * 2), y: Math.round((ty + j) * 2), z });
  return out;
}
const row = (tx: number, ty: number, w: number, z: number) => block(tx, ty, w, 1, z);

/** The classic 144-tile "turtle" arrangement. */
const turtle: Pos[] = [
  ...row(1, 0, 12, 0),
  ...row(3, 1, 8, 0),
  ...row(2, 2, 10, 0),
  ...row(1, 3, 12, 0),
  ...row(1, 4, 12, 0),
  ...row(2, 5, 10, 0),
  ...row(3, 6, 8, 0),
  ...row(1, 7, 12, 0),
  { x: 0, y: 7, z: 0 },
  { x: 26, y: 7, z: 0 },
  { x: 28, y: 7, z: 0 },
  ...block(4, 1, 6, 6, 1),
  ...block(5, 2, 4, 4, 2),
  ...block(6, 3, 2, 2, 3),
  { x: 13, y: 7, z: 4 },
];

/** 56 tiles: a stepped pyramid, six wide. */
const pyramid: Pos[] = [...block(0, 0, 6, 6, 0), ...block(1, 1, 4, 4, 1), ...block(2, 2, 2, 2, 2)];

/** 64 tiles: two raised piers joined by a single raised road, eight wide. */
const bridge: Pos[] = [
  ...block(0, 0, 8, 5, 0),
  ...block(0, 1, 2, 3, 1),
  ...block(6, 1, 2, 3, 1),
  ...row(2, 2, 4, 1),
  ...block(0, 1.5, 2, 2, 2),
  ...block(6, 1.5, 2, 2, 2),
];

/** 72 tiles: tall and narrow, six wide. */
const spire: Pos[] = [...block(0, 0, 6, 8, 0), ...block(1, 1, 4, 5, 1), ...row(2, 2, 2, 2), ...row(2, 4, 2, 2)];

/** 88 tiles: a tea tray with a raised rim and a heap in the middle, eight wide. */
const tray: Pos[] = [...block(0, 0, 8, 7, 0), ...block(1, 1, 6, 4, 1), ...block(2, 1.5, 4, 2, 2)];

/** shift so the smallest x and y are 0 */
function norm(ps: Pos[]): Pos[] {
  const mx = Math.min(...ps.map((p) => p.x));
  const my = Math.min(...ps.map((p) => p.y));
  return ps.map((p) => ({ x: p.x - mx, y: p.y - my, z: p.z }));
}

export const LAYOUTS: Layout[] = [
  { id: 'pyramid', name: 'Pyramid', blurb: '56 tiles in a stepped heap. Short and not very sweet.', phone: true, positions: norm(pyramid) },
  { id: 'bridge', name: 'Bridge', blurb: '64 tiles: two piers and a raised road. Mind the gap.', phone: true, positions: norm(bridge) },
  { id: 'spire', name: 'Spire', blurb: '72 tiles, tall and narrow, like the house.', phone: true, positions: norm(spire) },
  { id: 'tray', name: 'Tea Tray', blurb: '88 tiles on a tray with a heap in the middle.', phone: true, positions: norm(tray) },
  { id: 'turtle', name: 'Tortoise', blurb: 'The full 144-tile classic. Slow, ancient and unhurried.', phone: false, positions: norm(turtle) },
];
/** The tutorial's little table: twelve tiles, two rows, a pair on top and two wings. */
export const LESSON: Layout = {
  id: 'lesson',
  name: 'Lesson',
  blurb: 'Twelve tiles for practice.',
  phone: true,
  positions: norm([
    ...row(0, 0, 4, 0),
    ...row(0, 1, 4, 0),
    ...row(1, 0.5, 2, 1),
    ...row(-1, 0.5, 1, 0),
    ...row(4, 0.5, 1, 0),
  ]),
};
export const layoutById = (id: string): Layout => (id === 'lesson' ? LESSON : LAYOUTS.find((l) => l.id === id) ?? LAYOUTS[0]);
