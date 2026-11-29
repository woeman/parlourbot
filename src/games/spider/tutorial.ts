import type { TutorialScript } from '@/tutorial/types';

export const tutorial: TutorialScript = {
  title: 'How to play Spider',
  steps: [
    { say: 'Spider. Two decks, ten piles, eight suits to clear. Like a spider, it takes its time.', pose: 'wave' },
    { say: 'Build each pile downwards: a 9 on a 10, an 8 on a 9. Any suit will do for that.', target: '[data-tut="tableau"]' },
    { say: 'Tap the 9 on the first pile. It hops onto the 10. Or drag it, if you prefer effort.', target: '[data-tut="card-0-9"]', waitFor: 'move-9', hint: 'Tap or drag the glowing 9' },
    { say: 'A hidden card turned over: an 8. Put it on the 9 as well.', target: '[data-tut="card-0-8"]', waitFor: 'move-8', hint: 'Tap the 8' },
    { say: 'Cards of one suit, in order, move together. Tap the 10 to carry 10, 9, 8 onto the Jack.', target: '[data-tut="card-1-10"]', waitFor: 'move-10', hint: 'Tap the 10 on the second pile' },
    { say: 'Any card, or run, may go into an empty pile. Empty piles are precious. Unlike me.', target: '[data-tut="tableau"]' },
    { say: 'Stuck? The stock deals one new card onto every pile. Tap it now.', target: '[data-tut="stock"]', waitFor: 'deal', hint: 'Tap the face-down stack at the top right' },
    { say: 'You may only deal when no pile is empty. Five deals in all. Spend them wisely.', target: '[data-tut="stock"]' },
    { say: 'Build King down to Ace in one suit and the whole run goes home, here. Do that eight times.', target: '[data-tut="foundation"]' },
    { say: 'The lightbulb finds a useful move and says why. Try it. I live to serve. Allegedly.', target: '[data-tut="hint"]', waitFor: 'hint', hint: 'Tap the lightbulb at the top' },
    { say: 'Undo takes back a move. It costs a point, as regret always does.', target: '[data-tut="undo"]' },
    { say: 'You start on 500. Each move costs 1; each finished suit earns 100.', target: '[data-tut="status"]' },
    { say: 'Choose 1, 2 or 4 suits. Start with one. Spiders, like regrets, multiply.', target: '[data-tut="options"]', pose: 'bow' },
  ],
};
