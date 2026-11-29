import type { TutorialScript } from '@/tutorial/types';
import type { Puzzle } from './engine';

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
/** squares left empty for the lesson: (row, column) */
const HOLES: [number, number][] = [[0, 0], [4, 3], [4, 5], [6, 6], [7, 2]];

export const TUTORIAL_PUZZLE: Puzzle = {
  seed: 0,
  difficulty: 'easy',
  solution: SOLUTION,
  givens: SOLUTION.map((v, i) => (HOLES.some(([r, c]) => r * 9 + c === i) ? 0 : v)),
  clues: 81 - HOLES.length,
  level: 1,
};

export const tutorial: TutorialScript = {
  title: 'How to play Sudoku',
  steps: [
    { say: 'Sudoku. Nine rows, nine columns, nine boxes. No arithmetic. Small mercies.', pose: 'wave' },
    { say: 'Every row, column and 3 by 3 box holds 1 to 9, once each. No repeats. Life has plenty.', target: '[data-tut="board"]' },
    { say: 'Thick lines mark the boxes. Here is the middle one, sulking.', target: '[data-tut="box-4"]' },
    { say: 'The top row is missing only a 5. Tap its empty square, top left.', target: '[data-tut="cell-0-0"]', waitFor: 'select-0-0', hint: 'Tap the glowing square' },
    { say: 'Now tap 5. Ink, I am afraid. Permanent, like most regrets.', target: '[data-tut="pad"]', waitFor: 'placed-0-0-5', hint: 'Tap 5' },
    { say: 'Correct. The small number shows how many of each digit are left. Faded means done.', target: '[data-tut="pad"]', pose: 'cheer' },
    { say: 'Unsure? Use pencil marks. Everyone is unsure; few admit it. Tap Notes.', target: '[data-tut="notes"]', waitFor: 'notes-on', hint: 'Tap Notes' },
    { say: 'The pad now writes small grey reminders. Tap Notes again for ink.', target: '[data-tut="notes"]', waitFor: 'notes-off', hint: 'Tap Notes again' },
    { say: 'Undo takes back a move. Erase clears a square. Mistakes shows errors in red, for those who like bad news early.', target: '[data-tut="undo"]' },
    { say: 'The middle box needs 3 and 8. Column 4 already has a 3, so its gap is 8. Tap it.', target: '[data-tut="cell-4-3"]', waitFor: 'select-4-3', hint: 'Tap the glowing square' },
    { say: 'Write 8. Keyboards work too: digits to write, arrows to move.', target: '[data-tut="pad"]', waitFor: 'placed-4-3-8', hint: 'Tap 8' },
    { say: 'Stuck? The lightbulb summons a hint. I will explain, and sigh only slightly.', target: '[data-tut="hint"]' },
    { say: 'Now fill the last three squares yourself. Every row, column and box needs each digit once.', target: '[data-tut="board"]', waitFor: 'won', hint: 'Fill the empty squares' },
    { say: 'Solved. Real puzzles get steadily worse, like the weather. I keep your best times.', pose: 'cheer' },
  ],
};
