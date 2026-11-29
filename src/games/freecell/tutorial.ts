import type { TutorialScript } from '@/tutorial/types';

export const tutorial: TutorialScript = {
  title: 'How to play FreeCell',
  steps: [
    { say: 'FreeCell. Every card is face up, so any failure is entirely your own. Refreshing.', pose: 'wave' },
    { say: 'Goal: build each suit on these foundations, Ace up to King. Some are started already.', target: '[data-tut="foundations"]' },
    { say: 'In the columns, build down in alternating colours: a red 7 on a black 8.', target: '[data-tut="columns"]' },
    { say: 'These four free cells hold one card each. Somewhere to put things. Unlike my attic.', target: '[data-tut="cells"]' },
    { say: 'Tap the 9 of clubs. It has nowhere better, so it goes to a free cell.', target: '[data-tut="card-9C"]', waitFor: 'cell-9C', hint: 'Tap the glowing 9 of clubs' },
    { say: 'The 3 of hearts went home by itself. I move safe cards for you. You are welcome.', pose: 'bow' },
    { say: 'Now drag the red 7 of hearts onto the black 8 of spades. A tap works too.', target: '[data-tut="card-7H"]', waitFor: 'move-7H', hint: 'Drag or tap the 7 of hearts' },
    { say: 'Tap the 8 of diamonds. The 7 below it comes too, onto the 9 of spades.', target: '[data-tut="card-8D"]', waitFor: 'run-8D', hint: 'Tap the 8 of diamonds' },
    { say: 'Carry shows how many cards move at once: free cells plus one, doubled per empty column.', target: '[data-tut="capacity"]' },
    { say: 'Stuck? The lightbulb asks my solver for the next move, and why. Try it.', target: '[data-tut="hint"]', waitFor: 'hint', hint: 'Tap the lightbulb at the top' },
    { say: 'Undo takes back a move. Restart goes back to the start. Regret, made convenient.', target: '[data-tut="undo"]' },
    { say: 'Deal no. picks any deal from 1 to a million. I check every deal can be won first.', target: '[data-tut="choose"]', pose: 'bow' },
    { say: 'That is all of it. Patience, cells, and a pigeon who has seen worse. Off you go.', pose: 'bow' },
  ],
};
