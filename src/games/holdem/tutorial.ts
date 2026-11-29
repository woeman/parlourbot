import type { TutorialScript } from '@/tutorial/types';

export const tutorial: TutorialScript = {
  title: "How to play Texas Hold'em",
  steps: [
    { say: 'Make the best five-card hand from your two cards and five shared ones. Or make everyone else give up.', pose: 'wave' },
    { say: 'These two cards are yours alone. Nobody else can see them. Guard them like the good silver.', target: '[data-tut="hole"]' },
    { say: 'Mrs Pemberton. She calls everything. A lovely woman. A terrible poker player.', target: '[data-tut="opponent"]' },
    { say: 'The D is the dealer button. The two players after it put in blinds: forced bets, to get things going.', target: '[data-tut="table"]' },
    { say: 'You have a pair of eights. To stay in, match the big blind. Tap Call.', target: '[data-tut="call"]', waitFor: 'call-1', hint: 'Tap Call' },
    { say: 'Three shared cards: the flop. With your eights you have three eights. Splendid, and suspiciously so.', target: '[data-tut="board"]' },
    { say: 'Bet to build the pot. Tap ½ pot to size it, then tap Bet.', target: '[data-tut="actions"]', waitFor: 'bet-1', hint: 'Tap ½ pot, then the Bet button' },
    { say: 'She called. Of course. One more shared card: the turn. Tap Check to bet nothing and carry on.', target: '[data-tut="check"]', waitFor: 'check-1', hint: 'Tap Check' },
    { say: 'The last card is the river. Bet once more: tap Pot, then Bet.', target: '[data-tut="actions"]', waitFor: 'bet-2', hint: 'Tap Pot, then Bet' },
    { say: 'Showdown: the best hand takes the pot. Fold, by the way, means giving up the hand. Wise, sometimes.', target: '[data-tut="table"]' },
    { say: 'The hand helper names what you hold, in words. Switch it off when you feel brave.', target: '[data-tut="helper"]' },
    { say: 'History shows the last few hands: who did what, and who was bluffing. Usually her nephew.', target: '[data-tut="history-btn"]' },
    { say: 'The lightbulb tells you your chances and the pot odds in plain English. Use it freely. I insist.', target: '[data-tut="hint"]', pose: 'bow' },
  ],
};
