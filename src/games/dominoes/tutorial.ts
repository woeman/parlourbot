import type { TutorialScript } from '@/tutorial/types';

export const tutorial: TutorialScript = {
  title: 'How to play Dominoes',
  steps: [
    { say: 'Dominoes. Lay tiles end to end, matching numbers. Empty your hand first and you win the hand. Grim but tidy.', pose: 'wave' },
    { say: 'Your tiles. Each has two ends, showing 0 to 6 spots. Bright tiles fit; grey ones do not.', target: '[data-tut="hand"]' },
    { say: 'The highest double sets first. You have the double six. Tap it.', target: '[data-tut="tile-6-6"]', waitFor: 'selected-6-6', hint: 'Tap the 6–6 tile' },
    { say: 'The glowing space shows where it goes. Tap it.', target: '[data-tut="board"]', waitFor: 'played', hint: 'Tap the glowing tile on the table' },
    { say: 'Your opponent now plays. A tile must touch a matching number at an open end.', target: '[data-tut="seats"]' },
    { say: 'Your turn. Tap the 6–4. It only fits against a 6.', target: '[data-tut="tile-4-6"]', waitFor: 'selected-4-6', hint: 'Tap the 6–4, once Mr Thorne has played' },
    { say: 'Now tap the glowing end. Tapping the tile again works too, when there is only one place.', target: '[data-tut="board"]', waitFor: 'played', hint: 'Tap the glowing space' },
    { say: 'Nothing fits? In the Block game you pass. In the Draw game you draw from the boneyard first.', target: '[data-tut="boneyard"]' },
    { say: 'If nobody can go, the hand is blocked. The fewest spots in hand wins it.' },
    { say: 'Play another bright tile. Any will do. Life is short.', target: '[data-tut="hand"]', waitFor: 'played', hint: 'Tap a bright tile, then a glowing end' },
    { say: 'Stuck? The lightbulb suggests a tile and says why. Try it. I live for this.', target: '[data-tut="hint"]', waitFor: 'hint', hint: 'Tap the lightbulb at the top' },
    { say: 'The hand winner scores the spots left in everyone else\'s hand. First to the target wins.', target: '[data-tut="pad"]' },
    { say: 'All Fives: score when the ends add up to 5, 10, 15 or 20. Choose a game here. Off you go.', target: '[data-tut="new"]', pose: 'bow' },
  ],
};
