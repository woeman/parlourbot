import type { TutorialScript } from '@/tutorial/types';

export const tutorial: TutorialScript = {
  title: 'How to play Pyramid',
  steps: [
    { say: 'Pyramid. Take it apart in pairs that add up to 13. The pharaohs would be appalled.', pose: 'wave' },
    { say: 'Numbers count as themselves. Ace is 1, Jack 11, Queen 12. A King is 13 alone.', pose: 'idle' },
    { say: 'Only uncovered cards play: no card may sit on them. This bottom row is free.', target: '[data-tut="bottom"]' },
    { say: 'Tap the King of diamonds. Kings leave on their own. No partner required. Enviable.', target: '[data-tut="card-KD"]', waitFor: 'king', hint: 'Tap the King' },
    { say: 'Now tap the 8 of hearts, then the 5 of spades. Eight and five make 13.', target: '[data-tut="bottom"]', waitFor: 'pair', hint: 'Tap the 8, then the 5' },
    { say: 'Tap the stock to turn over a card. Pigeons call this "rummaging".', target: '[data-tut="stock"]', waitFor: 'draw', hint: 'Tap the face-down pile' },
    { say: 'The 4 of hearts. Pair it with the 9 of clubs: tap one, then the other.', target: '[data-tut="card-4H"]', waitFor: 'pair-talon', hint: 'Tap the 4, then the 9 of clubs' },
    { say: 'Unpaired stock cards go to the waste. The draw card and the top waste card both play.', target: '[data-tut="waste"]' },
    { say: 'You get three passes through the stock. Then that is that. Much like holidays.', target: '[data-tut="passes"]' },
    { say: 'Stuck? The lightbulb finds a good move, and says why. Try it.', target: '[data-tut="hint"]', waitFor: 'hint', hint: 'Tap the lightbulb at the top' },
    { say: 'Undo takes back a move, as often as you like. A luxury the pharaohs lacked.', target: '[data-tut="undo"]' },
    { say: 'Clear the whole pyramid to win. Solvable deals are ones I have proven can be done.', target: '[data-tut="options"]', pose: 'bow' },
  ],
};
