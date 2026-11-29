import type { TutorialScript } from '@/tutorial/types';

export const tutorial: TutorialScript = {
  title: 'How to play Dice Cup',
  steps: [
    { say: 'Dice Cup. Five dice, thirteen turns, thirteen boxes. Fill every box. Then it ends, like most things.', pose: 'wave' },
    { say: 'The score card. Each box takes one score, once. The highest total wins.', target: '[data-tut="sheet"]' },
    { say: 'Tap the cup to roll all five dice.', target: '[data-tut="cup"]', waitFor: 'rolled-1', hint: 'Tap the leather cup' },
    { say: 'You get up to three rolls a turn. Tap the three 5s to hold them. Held dice stay put.', target: '[data-tut="dice"]', waitFor: 'held-fives', hint: 'Tap each die showing 5' },
    { say: 'Now roll again. Only the loose dice get thrown. The held ones look smug.', target: '[data-tut="roll"]', waitFor: 'rolled-2', hint: 'Tap "Roll again"' },
    { say: 'Four 5s. The grey pencil numbers show what each box would score. Tap Fives, then tap it again.', target: '[data-tut="box-fives"]', waitFor: 'scored', hint: 'Tap the 20 next to Fives, twice' },
    { say: 'Score 63 or more in the top six boxes for a 35 bonus. About three of each number does it.', target: '[data-tut="bonus"]' },
    { say: 'Below: kinds, a Full House, straights, and Full Cup: five the same, 50. Each later one adds 100.', target: '[data-tut="sheet"]' },
    { say: 'Your second turn. Roll the dice.', target: '[data-tut="cup"]', waitFor: 'rolled-1', hint: 'Tap the cup' },
    { say: 'Five in a row: a Large Straight, worth 40. Beginner\'s luck. Tap Large Straight twice.', target: '[data-tut="box-large"]', waitFor: 'scored', hint: 'Tap the 40 next to Large Straight, twice' },
    { say: 'No box fits? You must still fill one, with a 0. Choose the cheapest loss. Very British.' },
    { say: 'Stuck? The lightbulb says what to keep and where to score, with the average points. Try it.', target: '[data-tut="hint"]', waitFor: 'hint', hint: 'Tap the lightbulb at the top' },
    { say: 'New game: play alone for a best score, against bots, or pass the cup round the family.', target: '[data-tut="new"]', pose: 'bow' },
  ],
};
