import type { TutorialScript } from '@/tutorial/types';

export const tutorial: TutorialScript = {
  title: 'How to play Crossings',
  steps: [
    { say: 'Crossings: make words on the board, crossword style, and score the most. Words. My favourite thing, after silence.', pose: 'wave' },
    { say: 'Coloured squares multiply. 2L and 3L double or triple a letter; 2W and 3W the whole word. Only when first covered.', target: '[data-tut="board"]' },
    { say: 'These are your seven tiles. The small number is each letter\'s value. Mr Lugg has already played RAIN.', target: '[data-tut="rack"]' },
    { say: 'Tap your S to pick it up.', target: '[data-tut="rack-S"]', waitFor: 'pick-S', hint: 'Tap the S tile' },
    { say: 'Now tap the square just after RAIN. You can also drag tiles there.', target: '[data-tut="cell-I8"]', waitFor: 'drop-I8', hint: 'Tap the square right of the N' },
    { say: 'The preview shows every word you make and its score. RAINS, five points. Tap Play.', target: '[data-tut="play"]', waitFor: 'played', hint: 'Tap Play' },
    { say: 'Mr Lugg replies, with resentment. Then spell SOAK downwards from your S: O, A and K in the squares under it.', target: '[data-tut="board"]', waitFor: 'soak-ready', hint: 'O under the S, then A, then K' },
    { say: 'Words must join the tiles already down and read across or down. Tap Play.', target: '[data-tut="play"]', waitFor: 'played', hint: 'Tap Play' },
    { say: 'The blank tile can be any letter you choose. It scores nothing. Rather like me.', target: '[data-tut="rack"]' },
    { say: 'Shuffle mixes your tiles. Recall brings back tiles you have not played. Exchange swaps tiles with the bag; Pass skips a turn. Both score nothing.', target: '[data-tut="actions"]' },
    { say: 'Use all seven tiles in one go for 50 extra. When the bag is empty and someone goes out, the game ends.', target: '[data-tut="bag"]' },
    { say: 'Check word looks anything up in the dictionary. No arguments, no challenges: the dictionary decides.', target: '[data-tut="check"]' },
    { say: 'The lightbulb suggests your best play and says why. Tap it. Hints are off in rated games.', target: '[data-tut="hint"]', waitFor: 'hint', hint: 'Tap the lightbulb at the top' },
    { say: 'New game picks an opponent from Dora the Scullery Maid upwards, or pass and play. Off you go.', target: '[data-tut="newgame"]', pose: 'bow' },
  ],
};
