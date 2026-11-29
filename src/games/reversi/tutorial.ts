import type { TutorialScript } from '@/tutorial/types';

export const tutorial: TutorialScript = {
  title: 'How to play Reversi',
  steps: [
    { say: 'Reversi. Two colours, sixty-four squares, and a great deal of changing sides. Like Parliament.', pose: 'wave' },
    { say: 'You play the dark discs and move first. Whoever owns the most discs at the end wins.', target: '[data-tut="plates"]' },
    { say: 'A move must trap light discs in a straight line between your new disc and one of yours. Trapped discs flip to dark.', target: '[data-tut="board"]' },
    { say: 'The dots mark legal squares. Tap d3, just above the middle. It traps one light disc.', target: '[data-tut="sq-d3"]', waitFor: 'placed-d3', hint: 'Tap the square d3' },
    { say: 'Flipped. Lines can run across, down or diagonally, and one move can flip several lines at once.', target: '[data-tut="board"]' },
    { say: 'Your opponent has replied. Now play any dotted square you like.', target: '[data-tut="board"]', waitFor: 'placed', hint: 'Tap any square with a dot' },
    { say: 'Corners matter most: a corner disc can never be flipped. Avoid the squares beside an empty corner; they hand it over.', target: '[data-tut="sq-a1"]', pose: 'think' },
    { say: 'No legal move? You must pass, and I shall say so. When neither player can move, the game ends.', target: '[data-tut="status"]' },
    { say: 'The lightbulb suggests a move and explains why. Tap it now.', target: '[data-tut="hint"]', waitFor: 'hint', hint: 'Tap the lightbulb at the top' },
    { say: 'Undo takes back your last move. I disapprove, quietly.', target: '[data-tut="undo"]' },
    { say: 'New game picks an opponent, from Pip the Bootboy upwards, or pass and play with a friend. Off you go.', target: '[data-tut="newgame"]', pose: 'bow' },
  ],
};
