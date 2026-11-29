import type { TutorialScript } from '@/tutorial/types';
import { boardFrom, fromPosition, type CkState } from './engine';

/** Fixed tutorial positions; you play Dark (moving up the screen) in all three. */
export const TUTORIAL_POSITIONS: (() => CkState)[] = [
  // a single compulsory jump: 18 x 25
  () => fromPosition(boardFrom({ dm: [1, 3, 18], lm: [22, 27, 31] }), 0),
  // a double jump: 10 x 19 x 26
  () => fromPosition(boardFrom({ dm: [1, 2, 10], lm: [15, 23, 28, 32] }), 0),
  // one step from the crown row
  () => fromPosition(boardFrom({ dm: [2, 26], lm: [12, 16] }), 0),
];

export const tutorial: TutorialScript = {
  title: 'How to play Checkers',
  steps: [
    { say: 'Checkers. Twelve pieces each, on the dark squares only. Dark moves first. It always has.', pose: 'wave' },
    { say: 'Men move one square diagonally forward, always on the dark squares. Never backwards. Like time.', target: '[data-tut="board"]' },
    { say: 'If you can jump an enemy piece, you must. Glowing rings mark pieces that must jump.', target: '[data-tut="board"]' },
    { say: 'Your turn. Tap your ringed piece, then the empty square beyond theirs.', target: '[data-tut="board"]', waitFor: 'captured', hint: 'Tap the ringed piece, then the dot' },
    { say: 'Taken. Now another board. If a jump lands where another jump is possible, keep going.', pose: 'point' },
    { say: 'Make the double jump: tap the piece, then each landing square in turn.', target: '[data-tut="board"]', waitFor: 'multi', hint: 'Follow the dots, one square at a time' },
    { say: 'Reach the far row and your man is crowned king. Crowning ends the move, even mid-jump.' },
    { say: 'Crown this one: move it onto the top row.', target: '[data-tut="board"]', waitFor: 'crowned', hint: 'Tap the front piece, then a top-row dot' },
    { say: 'A king. Kings move and jump backwards too. Promotion, at last. Someone had to.', pose: 'cheer' },
    { say: 'Now play a move of your choice. Any glowing piece will do.', target: '[data-tut="board"]', waitFor: 'moved', hint: 'Tap one of your pieces, then a dot' },
    { say: 'Stuck? The lightbulb suggests a move and says why.', target: '[data-tut="hint"]', waitFor: 'hint', hint: 'Tap the lightbulb at the top' },
    { say: 'You win by taking every enemy piece, or leaving them no move at all.', target: '[data-tut="players"]' },
    { say: 'New game picks an opponent or pass-and-play. Offer draw and Resign are there for low moments.', target: '[data-tut="new"]' },
    { say: 'Forty moves each with no jump and no man moved is a draw. Patience has limits.', pose: 'bow' },
  ],
};
