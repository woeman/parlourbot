import type { TutorialScript } from '@/tutorial/types';
import { fromSequence, type FourState } from './engine';

/** Fixed tutorial positions (0-based column sequences). Claret (you) to move in both. */
export const TUTORIAL_POSITIONS: (() => FourState)[] = [
  // claret has three along the bottom in columns 2-4: column 1 or 5 wins
  () => fromSequence([1, 1, 2, 2, 3, 6]),
  // ochre has three stacked in column 4: you must block it
  () => fromSequence([2, 3, 4, 3, 4, 3]),
];

export const tutorial: TutorialScript = {
  title: 'How to play Four in a Row',
  steps: [
    { say: 'Four in a Row. Drop discs in turn. First to line up four wins. Brief, like summer.', pose: 'wave' },
    { say: 'Seven columns, six rows. A disc falls to the lowest empty hole. Gravity always wins.', target: '[data-tut="board"]' },
    { say: 'Four may run across, up and down, or slanting. Slanting ones sneak up on people.' },
    { say: 'You are claret, plain. Ochre wears a little four-leaf mark, so nobody mixes them up.', target: '[data-tut="players"]' },
    { say: 'You have three along the bottom. Tap column 1 or column 5 to make four.', target: '[data-tut="board"]', waitFor: 'won', hint: 'Tap column 5, just right of your three' },
    { say: 'Four in a row. Splendid. Now a new board: ochre has three stacked in column 4.', target: '[data-tut="col-3"]' },
    { say: 'Block it. Tap column 4 to drop your disc on top of theirs.', target: '[data-tut="board"]', waitFor: 'drop-3', hint: 'Tap column 4, the middle one' },
    { say: 'Blocked. Always check for their three first. Now drop anywhere you like.', target: '[data-tut="board"]', waitFor: 'drop', hint: 'Wait for ochre, then tap any column' },
    { say: 'Stuck? The lightbulb picks a column and says why. Try it.', target: '[data-tut="hint"]', waitFor: 'hint', hint: 'Tap the lightbulb at the top' },
    { say: 'On a keyboard, keys 1 to 7 drop a disc in that column. Mice may hover to preview.' },
    { say: 'New game chooses an opponent, your colour, or pass-and-play for two people.', target: '[data-tut="new"]' },
    { say: 'Rated games count toward your rating. Unrated ones allow Undo. Mercy, at a price.', pose: 'bow' },
  ],
};
