import type { TutorialScript } from '@/tutorial/types';

export const tutorial: TutorialScript = {
  title: 'How to play Euchre',
  steps: [
    { say: 'Euchre. You and Uncle Silas, opposite, against the two at the sides. First side to 10 points wins.', pose: 'wave' },
    { say: 'Only 24 cards: nines up to aces. Five each. One card is turned up on the rest. Here it is.', target: '[data-tut="upcard"]' },
    { say: 'Trumps beat every other suit. Top trump is the Jack of trumps, the right bower. Next, the other Jack of that colour: the left bower.', target: '[data-tut="hand"]' },
    { say: 'You may "order up" the turned suit as trumps, or pass. You hold both red jacks. Order it up.', target: '[data-tut="order"]', waitFor: 'called', hint: 'Tap Order it up' },
    { say: 'The dealer takes the turned card and throws one away. Your side must now win 3 of the 5 tricks.', target: '[data-tut="info"]' },
    { say: 'You lead. Lead the Jack of hearts, the right bower. Nothing beats it. Tap it twice, or drag it up.', target: '[data-tut="card-JH"]', waitFor: 'played', hint: 'Tap the Jack of hearts twice' },
    { say: 'Follow suit if you can. The left bower counts as a heart now, not a diamond. Confusing. Intentionally.', target: '[data-tut="centre"]' },
    { say: 'Stuck? The lightbulb suggests a card, or a call, and says why. Try it.', target: '[data-tut="hint"]', waitFor: 'hint', hint: 'Tap the lightbulb at the top' },
    { say: 'Play a card on your turn. Bright cards are allowed; grey ones are not.', target: '[data-tut="hand"]', waitFor: 'played', hint: 'Tap a bright card twice' },
    { say: 'If everyone passes, a second round: name any other suit, or pass. All pass again, and the cards are thrown in.' },
    { say: 'Win 3 or 4 tricks: 1 point. All 5, a march: 2. Fail, and you are euchred: 2 points to them.', target: '[data-tut="score"]' },
    { say: 'Very strong? Tick "Go alone": your partner sits out, and a march alone scores 4. Glory, or solitude.' },
    { say: 'Choose your table here, and whether the dealer is "stuck" naming trumps. Then deal. Partners forgive. Eventually.', target: '[data-tut="levels"]', pose: 'bow' },
  ],
};
