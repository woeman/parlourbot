import { CELLS, EMPTY, SIZE, type State } from './engine';

/** A fixed little board for Podrick's tutorial: four Claret marbles waiting for a fifth. */
const grid: number[] = Array(CELLS).fill(EMPTY);
const put = (r: number, c: number, colour: number) => (grid[r * SIZE + c] = colour);
[0, 1, 2, 3].forEach((c) => put(4, c, 0));
put(8, 8, 0);
put(1, 6, 2);
put(2, 2, 3);
put(6, 5, 1);
put(7, 1, 4);
put(0, 0, 5);

export const TUTORIAL_STATE: State = {
  level: 'classic', grid, next: [2, 3, 1], score: 0, moves: 0, lines: 0, biggest: 0, rng: 20261217, over: false,
};
