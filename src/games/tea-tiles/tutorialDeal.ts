import { LESSON } from './layouts';

const at = (x: number, y: number, z: number) => LESSON.positions.findIndex((p) => p.x === x && p.y === y && p.z === z);

// Faces by position. Positions (half-tile units, after normalising): wings at x 0 and 10, rows at x 2..8, top pair at x 4 and 6.
const F: [number, number, number, number][] = [
  [4, 1, 1, 2], // teacup 3 on top
  [6, 1, 1, 2], // teacup 3 on top
  [0, 1, 0, 34], // rose (a flower)
  [10, 1, 0, 35], // lily (a flower)
  [2, 0, 0, 13], // key 5
  [4, 0, 0, 32], // crow
  [6, 0, 0, 19], // quill 2
  [8, 0, 0, 13], // key 5
  [2, 2, 0, 32], // crow
  [4, 2, 0, 19], // quill 2
  [6, 2, 0, 27], // north
  [8, 2, 0, 27], // north
];

const faces = new Array(LESSON.positions.length).fill(-1);
for (const [x, y, z, f] of F) faces[at(x, y, z)] = f;

export const TUTORIAL = {
  layout: 'lesson',
  faces,
  /** the free pair the lesson asks for first */
  first: [at(4, 1, 1), at(6, 1, 1)] as [number, number],
  /** the two flowers */
  flowers: [at(0, 1, 0), at(10, 1, 0)] as [number, number],
  /** a blocked tile to point at */
  blocked: at(4, 0, 0),
};
