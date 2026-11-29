import type { TutorialScript } from '@/tutorial/types';

export const tutorial: TutorialScript = {
  title: 'How to play Mancala',
  steps: [
    { say: 'Mancala. Seeds, holes and a long afternoon. The oldest game in the house, and it shows.', pose: 'wave' },
    { say: 'These six houses nearest you are yours. The six opposite belong to your opponent.', target: '[data-tut="near-houses"]' },
    { say: 'This big pit is your store. Seeds in it are safe and score one point each.', target: '[data-tut="store-near"]' },
    { say: 'To sow, tap one of your houses. Its seeds go one by one into the next pits, round the board, and into your store.', target: '[data-tut="board"]' },
    { say: 'Tap house 3, the third from your left. Its 4 seeds land exactly in your store.', target: '[data-tut="pit-2"]', waitFor: 'sowed-2', hint: 'Tap the third house in your row' },
    { say: 'Last seed in your store means you go again. Now tap house 6, beside your store.', target: '[data-tut="pit-5"]', waitFor: 'sowed-5', hint: 'Tap the house next to your store' },
    { say: 'You skip your opponent\'s store when sowing, and they skip yours. Small mercies.', target: '[data-tut="store-far"]' },
    { say: 'Capture: if your last seed lands in an empty house of yours, you take it and every seed in the house opposite.', target: '[data-tut="far-houses"]', pose: 'think' },
    { say: 'When one side has no seeds left, the game ends. The other player stores what remains on their side. Most in store wins.', target: '[data-tut="plates"]' },
    { say: 'The lightbulb suggests a house and explains why. Tap it.', target: '[data-tut="hint"]', waitFor: 'hint', hint: 'Tap the lightbulb at the top' },
    { say: 'Undo takes your last turn back. New game sets the opponent and the seeds per house: 3 to 6.', target: '[data-tut="newgame"]' },
    { say: 'That is all. Sow wisely. Or at all. Both are rarer than you would think.', pose: 'bow' },
  ],
};
