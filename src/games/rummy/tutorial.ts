import type { TutorialScript } from '@/tutorial/types';
import { stackDeck } from './stack';

/**
 * Fixed tutorial deal (2 players, Rummy, you play first). Your hand: 5♥ 6♥ 9♠ 9♦ 9♣ K♣ 2♦ J♠ 4♣ A♠.
 * The upcard 7♥ completes your hearts run.
 */
export const TUTORIAL_DECK = stackDeck(
  ['5H 6H 9S 9D 9C KC 2D JS 4C AS', '2S 3S 4S 8D 8C QH QD 3C 5C 10D'],
  '7H',
  ['KD', '6C', 'AD', '3H', '10S', '8H', 'JD', '4H'],
);

export const tutorial: TutorialScript = {
  title: 'How to play Rummy',
  steps: [
    { say: 'Rummy. Make sets and runs, and be first to empty your hand. Simple. Like most tragedies.', pose: 'wave' },
    { say: 'A set is 3 or 4 cards of one rank, like three nines. A run is 3 or more in a row, one suit, like 5 6 7 of hearts.', target: '[data-tut="hand"]' },
    { say: 'Your opponent sits here. His cards stay face down. His opinions do not.', target: '[data-tut="opponents"]' },
    { say: 'Each turn: draw one card, meld if you can, then discard one. This line always says what is next.', target: '[data-tut="prompt"]' },
    { say: 'Draw first. The 7 of hearts on the discard pile fits your 5 and 6 of hearts. Tap the pile.', target: '[data-tut="discard"]', waitFor: 'draw-discard', hint: 'Tap the face-up 7 of hearts' },
    { say: 'Now tap your 5, 6 and 7 of hearts so they lift, then tap Meld.', target: '[data-tut="hand"]', waitFor: 'meld', hint: 'Select the three hearts, then tap Meld' },
    { say: 'The three nines are a set. Select them and Meld again. Tidiness at last.', target: '[data-tut="hand"]', waitFor: 'meld', hint: 'Select the 9 of spades, diamonds and clubs, then Meld' },
    { say: 'Melds live on the table. Anyone may later lay off a card on them: a 4 or 8 of hearts on your run, say.', target: '[data-tut="table"]' },
    { say: 'End your turn with a discard. The King of Clubs is lonely and worth 10. Tap it, then Discard.', target: '[data-tut="hand"]', waitFor: 'discard', hint: 'Select the King of Clubs, then tap Discard' },
    { say: 'This counts your unmatched cards. Aces 1, faces 10, others their number. Low is good. Like expectations.', target: '[data-tut="deadwood"]' },
    { say: 'Group melds sorts your hand into sets and runs. You can also drag cards to rearrange them.', target: '[data-tut="sort"]', waitFor: 'sort', hint: 'Tap Group melds' },
    { say: 'Stuck? The lightbulb suggests a move and says why. Try it whenever you like.', target: '[data-tut="hint"]' },
    { say: 'Empty your hand to win the hand. Everyone else scores their leftover cards. Once someone reaches 100, lowest total wins.', pose: 'think' },
    { say: 'New game offers Gin Rummy, more players and house rules. Off you go. The cards are, as ever, indifferent.', target: '[data-tut="newgame"]', pose: 'bow' },
  ],
};
