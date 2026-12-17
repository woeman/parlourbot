import type { TutorialScript } from '@/tutorial/types';

export const tutorial: TutorialScript = {
  title: 'How to play Lost Marbles',
  steps: [
    { say: 'Nine by nine squares, and marbles. Line up five of one colour, across, down or diagonally, and they vanish.', pose: 'wave' },
    { say: 'Each marble has its own colour and its own little mark. For tired eyes. Mine, chiefly.', target: '[data-tut="board"]' },
    { say: 'Four Claret marbles in a row. Tap the lone Claret in the bottom corner to pick it up.', target: '[data-tut="cell-8-8"]', waitFor: 'pick-8-8', hint: 'Tap the corner marble' },
    { say: 'Now tap the square at the end of the row. It rolls there by itself.', target: '[data-tut="cell-4-4"]', waitFor: 'cleared', hint: 'Tap the glowing square' },
    { say: 'Five in a row: gone, and ten points. Longer lines score far more. Rarely seen. Like gratitude.', target: '[data-tut="score"]' },
    { say: 'These three arrive after every move that removes no line. They land wherever they please.', target: '[data-tut="next"]' },
    { say: 'Move any marble to any empty square. Watch the consequences.', target: '[data-tut="board"]', waitFor: 'spawned', hint: 'Tap a marble, then an empty square' },
    { say: 'Three more. That is the tragedy: every wasted move adds three. A removed line adds none.', target: '[data-tut="board"]', pose: 'think' },
    { say: 'Marbles roll across and down through empty squares only. No jumping. No diagonals. Boxed in means stuck.', target: '[data-tut="board"]' },
    { say: 'Stuck? The lightbulb picks a good move and explains it. Try it.', target: '[data-tut="hint"]', waitFor: 'hint', hint: 'Tap the lightbulb at the top' },
    { say: 'The game ends when the board fills. It always fills. Score what you can before it does.', pose: 'oops' },
    { say: 'Daily is one board for everyone. Gentle has six colours, Classic seven, Cruel eight. Good luck. You will need it.', target: '[data-tut="modes"]', pose: 'bow' },
  ],
};
