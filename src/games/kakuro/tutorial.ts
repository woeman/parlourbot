import type { TutorialScript } from '@/tutorial/types';
import type { KakuroPuzzle } from './engine';

/**
 * A 4 x 4 lesson grid (3 x 3 squares to fill):
 *   #  #  #  #
 *   #  1  2  #
 *   #  3  1  2
 *   #  #  4  1
 */
export const TUTORIAL_PUZZLE: KakuroPuzzle = {
  seed: 0,
  difficulty: 'easy',
  size: 4,
  solution: [
    0, 0, 0, 0,
    0, 1, 2, 0,
    0, 3, 1, 2,
    0, 0, 4, 1,
  ],
  level: 1,
};

export const tutorial: TutorialScript = {
  title: 'How to play Kakuro',
  steps: [
    { say: 'Kakuro. A crossword made of sums, for those who found crosswords too cheerful.', pose: 'wave' },
    { say: 'Fill white squares with 1 to 9. Each strip is a run that must add up to its clue.', target: '[data-tut="board"]' },
    { say: 'Top-right number: the run going across. Bottom-left: the run going down. This one says 3.', target: '[data-tut="clue-1-0"]' },
    { say: 'No digit twice in one run, and no zeros. So two squares making 3 must be 1 and 2. No escape.' },
    { say: 'Tap the first square of that run, top left.', target: '[data-tut="cell-1-1"]', waitFor: 'select-1-1', hint: 'Tap the glowing square' },
    { say: 'The helper lists each way to make a run. Across: 1 + 2. Down: 1 + 3. Only 1 fits both.', target: '[data-tut="helper"]' },
    { say: 'So tap 1. Tidy. Nothing else in this house is.', target: '[data-tut="pad"]', waitFor: 'placed-1-1-1', hint: 'Tap 1' },
    { say: 'Across needs 3; you have 1. So the next square is 2. Tap it, then tap 2.', target: '[data-tut="cell-1-2"]', waitFor: 'placed-1-2-2', hint: 'Select the square, then tap 2' },
    { say: 'Notes pencils in reminders. Undo takes back a move. Erase clears. Mistakes shows errors in red, mercilessly.', target: '[data-tut="tools"]', pose: 'cheer' },
    { say: 'Stuck? The lightbulb gets you a hint. It is the least I can do, my speciality.', target: '[data-tut="hint"]' },
    { say: 'Now finish the grid. Every run must add up to its clue, with no repeats.', target: '[data-tut="board"]', waitFor: 'won', hint: 'Fill the empty squares' },
    { say: 'Solved. Real ones are bigger, timed, and I keep your best. Somebody must keep something.', pose: 'cheer' },
  ],
};
