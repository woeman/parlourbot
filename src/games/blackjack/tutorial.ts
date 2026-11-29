import type { TutorialScript } from '@/tutorial/types';

export const tutorial: TutorialScript = {
  title: 'How to play Blackjack',
  steps: [
    { say: 'Get closer to 21 than the dealer, without going over. Over 21 is a bust, and you lose. Like most of life.', pose: 'wave' },
    { say: 'Number cards count as their number. Kings, queens and jacks count 10. An ace counts 1 or 11, whichever helps.', target: '[data-tut="table"]' },
    { say: 'These are your buttons. Play money only. You cannot win the house. Nobody wants it; it leaks.', target: '[data-tut="bankroll"]' },
    { say: 'Tap the 25 chip to put a bet in the circle.', target: '[data-tut="chip-25"]', waitFor: 'chip25-1', hint: 'Tap the green 25 chip' },
    { say: 'Now tap Deal. You get two cards face up. The dealer gets one up, one down.', target: '[data-tut="deal"]', waitFor: 'deal-1', hint: 'Tap Deal' },
    { say: 'You have 11. The dealer shows a 6, a weak card: they often bust. Unlike my hopes, which never get the chance.', target: '[data-tut="table"]' },
    { say: 'Double means twice the bet and exactly one more card. Perfect with 11. Tap Double.', target: '[data-tut="act-double"]', waitFor: 'double-1', hint: 'Tap Double' },
    { say: 'The dealer must draw until they reach 17 or more. They went over: you win twice your bet.', target: '[data-tut="table"]' },
    { say: 'Tap Deal again. Your last bet stays in the circle.', target: '[data-tut="deal"]', waitFor: 'deal-2', hint: 'Tap Deal' },
    { say: 'A pair of eights: 16, the worst hand there is. Split them into two hands, each with its own bet. Tap Split.', target: '[data-tut="act-split"]', waitFor: 'split-1', hint: 'Tap Split' },
    { say: 'The first hand drew a ten: 18. Good enough. Tap Stand to keep it.', target: '[data-tut="act-stand"]', waitFor: 'stand-1', hint: 'Tap Stand' },
    { say: 'The second hand has 10. You cannot bust on 10, so take a card. Tap Hit.', target: '[data-tut="act-hit"]', waitFor: 'hit-1', hint: 'Tap Hit' },
    { say: '19. Stop there. Tap Stand. Greed is for people with spare buttons.', target: '[data-tut="act-stand"]', waitFor: 'stand-2', hint: 'Tap Stand' },
    { say: 'Learner: I suggest the textbook move before you act. Normal: I comment after mistakes. Silent: I sulk.', target: '[data-tut="coach"]' },
    { say: 'The lightbulb explains the best move at any time. Table rules lets you change the dealer and surrender rules.', target: '[data-tut="rules"]', pose: 'bow' },
  ],
};
