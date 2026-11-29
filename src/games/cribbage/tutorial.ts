import type { TutorialScript } from '@/tutorial/types';

export const tutorial: TutorialScript = {
  title: 'How to play Cribbage',
  steps: [
    { say: 'Cribbage. Two players, one board, first to 121 points. A pub game. The pub is closed, naturally.', pose: 'wave' },
    { say: 'Each point moves a peg one hole along the board. Your pegs are ivory. The back peg always jumps ahead.', target: '[data-tut="board"]' },
    { say: 'Six cards each. Both throw two face down into the crib: a bonus hand for the dealer. The Curate deals.', target: '[data-tut="hand"]' },
    { say: 'Keep cards that add to 15, pairs and runs. Throw the 2 and the 9: tap both, then "Throw to crib".', target: '[data-tut="hand"]', waitFor: 'discarded', hint: 'Tap the 2 and the 9, then Throw to crib' },
    { say: 'Now cut the pack. The card turned up is the starter. It belongs to every hand. Tap the pack.', target: '[data-tut="pack"]', waitFor: 'cut', hint: 'Tap the pack on the left' },
    { say: 'The play. Take turns laying a card and adding up the count. Make 15 for 2 points, or exactly 31 for 2.', target: '[data-tut="pile"]' },
    { say: 'Pairs score 2, three alike 6. Three cards in sequence score 3. You lead: tap a card twice, or drag it up.', target: '[data-tut="hand"]', waitFor: 'played', hint: 'Tap any card twice' },
    { say: 'The count may never pass 31. If you cannot play, you say "go". I say it for you. The other plays on.' },
    { say: 'Whoever plays the last card under 31 pegs 1. Then the count starts again. Like a sentence. Mine.', target: '[data-tut="pile"]' },
    { say: 'Unsure? The lightbulb suggests a card and explains why. Try it.', target: '[data-tut="hint"]', waitFor: 'hint', hint: 'Tap the lightbulb at the top' },
    { say: 'Play on, on your turn, until both hands are empty.', target: '[data-tut="hand"]', waitFor: 'played', hint: 'Tap a bright card twice' },
    { say: 'Then the show. Each hand counts with the starter: fifteens, pairs, runs, a flush, and a Jack of the starter suit for 1, "his nobs".' },
    { say: 'You count first, as you did not deal. Then the dealer counts his hand, then his crib. Lucky him.', target: '[data-tut="table"]' },
    { say: 'Choose your opponent here. "Muggins" means you count your own hands: miss points and they are taken. Play well.', target: '[data-tut="levels"]', pose: 'bow' },
  ],
};
