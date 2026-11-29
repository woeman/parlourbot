import type { TutorialScript } from '@/tutorial/types';
import type { Cage, Puzzle } from './engine';

const SOLUTION = [
  5, 3, 4, 6, 7, 8, 9, 1, 2,
  6, 7, 2, 1, 9, 5, 3, 4, 8,
  1, 9, 8, 3, 4, 2, 5, 6, 7,
  8, 5, 9, 7, 6, 1, 4, 2, 3,
  4, 2, 6, 8, 5, 3, 7, 9, 1,
  7, 1, 3, 9, 2, 4, 8, 5, 6,
  9, 6, 1, 5, 3, 7, 2, 8, 4,
  2, 8, 7, 4, 1, 9, 6, 3, 5,
  3, 4, 5, 2, 8, 6, 1, 7, 9,
];
/** fixed cages for the lesson (drawn once from the generator, then frozen) */
const CAGES: Cage[] = [
  { cells: [63, 72], sum: 5 },
  { cells: [64, 73], sum: 12 },
  { cells: [8, 17, 26], sum: 17 },
  { cells: [74, 75], sum: 7 },
  { cells: [36, 45, 54], sum: 20 },
  { cells: [0, 1, 9], sum: 14 },
  { cells: [35, 44], sum: 4 },
  { cells: [76, 77], sum: 14 },
  { cells: [18, 27], sum: 9 },
  { cells: [2, 3, 4], sum: 17 },
  { cells: [7, 16], sum: 5 },
  { cells: [78, 79], sum: 8 },
  { cells: [71, 80], sum: 14 },
  { cells: [5, 6, 15], sum: 20 },
  { cells: [69, 70], sum: 9 },
  { cells: [53, 60, 61, 62], sum: 20 },
  { cells: [25, 34], sum: 8 },
  { cells: [59, 68], sum: 16 },
  { cells: [58, 67], sum: 4 },
  { cells: [13, 14], sum: 14 },
  { cells: [10, 11, 12, 19], sum: 19 },
  { cells: [46, 55], sum: 7 },
  { cells: [56, 65, 66], sum: 12 },
  { cells: [48, 57], sum: 14 },
  { cells: [38, 47], sum: 9 },
  { cells: [28, 29, 37], sum: 16 },
  { cells: [20, 21], sum: 11 },
  { cells: [40, 49], sum: 7 },
  { cells: [30, 31, 39], sum: 21 },
  { cells: [22, 23], sum: 6 },
  { cells: [24, 33], sum: 9 },
  { cells: [32, 41], sum: 4 },
  { cells: [42, 50, 51], sum: 19 },
  { cells: [43, 52], sum: 14 },
];
/** squares left empty for the lesson: (row, column) */
const HOLES: [number, number][] = [[3, 8], [4, 8], [0, 7], [1, 7], [6, 4], [7, 4]];

export const TUTORIAL_PUZZLE: Puzzle = {
  seed: 0,
  difficulty: 'easy',
  cages: CAGES,
  solution: SOLUTION,
  givens: SOLUTION.map((v, i) => (HOLES.some(([r, c]) => r * 9 + c === i) ? 0 : v)),
  level: 1,
};

export const tutorial: TutorialScript = {
  title: 'How to play Killer Sudoku',
  steps: [
    { say: 'Killer Sudoku. Ordinary sudoku, plus arithmetic. As if life were not hard enough.', pose: 'wave' },
    { say: 'Usual rules: every row, column and 3 by 3 box holds 1 to 9 once each.', target: '[data-tut="board"]' },
    { say: 'The dotted shapes are cages. Their digits add up to the small number, and never repeat inside.', target: '[data-tut="cell-3-8"]' },
    { say: 'This cage needs 4 from two squares. Only 1 and 3 do that. Tap its top square.', target: '[data-tut="cell-3-8"]', waitFor: 'select-3-8', hint: 'Tap the glowing square' },
    { say: 'Its row already has a 1, so this one is 3. Tap 3.', target: '[data-tut="pad"]', waitFor: 'placed-3-8-3', hint: 'Tap 3' },
    { say: 'This panel lists every way to make the selected cage. Here, only one. Mercifully.', target: '[data-tut="helper"]' },
    { say: 'The square below must be 4 minus 3. Tap it, then write 1.', target: '[data-tut="cell-4-8"]', waitFor: 'placed-4-8-1', hint: 'Tap the square, then 1' },
    { say: 'Unsure? Pencil marks. Tap Notes.', target: '[data-tut="notes"]', waitFor: 'notes-on', hint: 'Tap Notes' },
    { say: 'The pad now writes small grey reminders. Tap Notes again for ink.', target: '[data-tut="notes"]', waitFor: 'notes-off', hint: 'Tap Notes again' },
    { say: 'Undo takes a move back. Erase clears a square. Mistakes shows errors in red, for those who like bad news early.', target: '[data-tut="undo"]' },
    { say: 'The 45 rule: any row, column or box adds up to 45. Subtract the cages inside to find what is left over.', target: '[data-tut="board"]' },
    { say: 'Stuck? The lightbulb gives a hint and names the trick. I will sigh only slightly.', target: '[data-tut="hint"]' },
    { say: 'Now fill the last four squares. The cages say which pairs; the rows say which way round.', target: '[data-tut="board"]', waitFor: 'won', hint: 'Fill the empty squares' },
    { say: 'Solved. Real puzzles have no printed digits at all. Only sums, and dread.', pose: 'cheer' },
  ],
};
