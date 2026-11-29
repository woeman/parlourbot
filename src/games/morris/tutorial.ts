import type { TutorialScript } from '@/tutorial/types';

export const tutorial: TutorialScript = {
  title: "How to play Nine Men's Morris",
  steps: [
    { say: "Nine Men's Morris. Played by shepherds, monks and the terminally bored since the Romans. Welcome.", pose: 'wave' },
    { say: 'The board has 24 brass points joined by lines. Three of your men in a row along one line is a mill.', target: '[data-tut="board"]' },
    { say: 'You have nine light men. First, you take turns placing them on empty points.', target: '[data-tut="trays"]' },
    { say: 'Place a man on the top-left corner point. Tap it.', target: '[data-tut="pt-0"]', waitFor: 'placed-0', hint: 'Tap the glowing top-left point' },
    { say: 'Your opponent placed one too. Now place a man on the top middle point.', target: '[data-tut="pt-1"]', waitFor: 'placed-1', hint: 'Tap the glowing top middle point' },
    { say: 'Two in a row. Place the third on the top-right corner to close a mill.', target: '[data-tut="pt-2"]', waitFor: 'mill', hint: 'Tap the glowing top-right point' },
    { say: 'A mill lets you remove one enemy man. Tap one of the glowing dark men.', target: '[data-tut="board"]', waitFor: 'removed', hint: 'Tap a dark man with a glowing ring' },
    { say: 'Gone. Men standing in a mill are protected, unless every man they have is in one.', pose: 'think' },
    { say: 'When all men are placed, you move instead: tap a man, then a neighbouring empty point along a line.', target: '[data-tut="board"]' },
    { say: 'Open a mill and close it again later to take another man. Ruthless, and entirely allowed.' },
    { say: 'Down to three men, a player may fly to any empty point. Down to two, or unable to move, they lose.', target: '[data-tut="status"]' },
    { say: 'The lightbulb suggests a move and explains why. Tap it.', target: '[data-tut="hint"]', waitFor: 'hint', hint: 'Tap the lightbulb at the top' },
    { say: 'Undo takes back your move. New game picks an opponent or pass and play, and turns flying on or off.', target: '[data-tut="newgame"]', pose: 'bow' },
  ],
};
