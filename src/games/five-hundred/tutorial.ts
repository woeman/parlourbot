import type { TutorialScript } from '@/tutorial/types';

export const tutorial: TutorialScript = {
  title: 'How to play 500',
  steps: [
    { say: '500. You and your partner, opposite, against the two at the sides. First side to 500 wins. Or survives.', pose: 'wave' },
    { say: 'A 43-card pack: 4s up in red suits, 5s up in black, and one Joker. Ten cards each; three to the kitty.', target: '[data-tut="table"]' },
    { say: 'Trumps beat other suits. The top trumps: the Joker, then the Jack of trumps, then the other Jack of that colour.', target: '[data-tut="hand"]' },
    { say: 'First, the auction. Bid how many tricks your side will take, 6 to 10, and which suit is trumps.', target: '[data-tut="bidpanel"]' },
    { say: 'Your hearts are splendid. Bid 7 hearts: tap 7 in the hearts column. Optimism. How novel.', target: '[data-tut="bid-7H"]', waitFor: 'bid', hint: 'Tap the 7♥ button' },
    { say: 'You won the auction. The kitty joined your hand, dashed. Pick 3 cards to throw away, then tap Discard.', target: '[data-tut="hand"]', waitFor: 'discarded', hint: 'Tap three cards, then Discard' },
    { say: 'You lead first. Lead the Joker: the highest trump of all. Tap it twice, or drag it up.', target: '[data-tut="card-JK"]', waitFor: 'played', hint: 'Tap the Joker twice' },
    { say: 'Everyone must follow the suit led if they can. The left bower counts as a trump, not as its own suit.', target: '[data-tut="centre"]' },
    { say: 'Up here: the contract, trumps, and tricks won by each side. Keep an eye on it. I do. Constantly.', target: '[data-tut="info"]' },
    { say: 'Stuck? The lightbulb suggests a card, or a bid, and says why. Try it.', target: '[data-tut="hint"]', waitFor: 'hint', hint: 'Tap the lightbulb at the top' },
    { say: 'Play a card when it is your turn. Bright ones are allowed; grey ones are not.', target: '[data-tut="hand"]', waitFor: 'played', hint: 'Tap a bright card twice' },
    { say: 'Make your bid and score its value: 7 hearts is 200. Fail, and lose it. The other side gets 10 a trick.', target: '[data-tut="pad"]' },
    { say: 'Misère: bid to win no tricks at all, alone. Open misère: the same, cards face up. Big points. Bigger risk.' },
    { say: 'Choose how good the table is up here. Then deal. Partners forgive. Eventually.', target: '[data-tut="levels"]', pose: 'bow' },
  ],
};
