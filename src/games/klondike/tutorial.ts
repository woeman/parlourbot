import type { TutorialScript } from '@/tutorial/types';

export const tutorial: TutorialScript = {
  title: 'How to play Solitaire',
  steps: [
    { say: 'Solitaire. Move all 52 cards onto the foundations. One player, no friends. Perfect.', pose: 'wave' },
    { say: 'These four spaces are the foundations. Each takes one suit, from Ace up to King.', target: '[data-tut="foundations"]' },
    { say: 'These seven piles are the tableau. Build down, red on black: a red 7 on a black 8.', target: '[data-tut="tableau"]' },
    { say: 'Tap the Ace of hearts. Tapped cards fly to the best place on their own. Lucky them.', target: '[data-tut="card-AH"]', waitFor: 'found-AH', hint: 'Tap the glowing Ace' },
    { say: 'Now drag the black 7 of spades onto the red 8 of diamonds. A tap works too.', target: '[data-tut="card-7S"]', waitFor: 'move-7S', hint: 'Drag or tap the 7 of spades' },
    { say: 'A hidden card turned over. The 2 of hearts. Tap it to put it on the Ace.', target: '[data-tut="card-2H"]', waitFor: 'found-2H', hint: 'Tap the 2 of hearts' },
    { say: 'This is the stock. Tap it to turn over a card. When it runs out, tap again to go round.', target: '[data-tut="stock"]', waitFor: 'draw', hint: 'Tap the face-down pile' },
    { say: 'The King of clubs. Only Kings may fill an empty pile. Drag or tap it into the gap.', target: '[data-tut="card-KC"]', waitFor: 'king-empty', hint: 'Tap or drag the King' },
    { say: 'Stuck? Tap the lightbulb. I will find a useful move and say why. Try it.', target: '[data-tut="hint"]', waitFor: 'hint', hint: 'Tap the lightbulb at the top' },
    { say: 'Undo takes back a move. As often as you like. If only life had one.', target: '[data-tut="undo"]' },
    { say: 'Score, moves and time. A card to a foundation scores 10; turning a hidden card, 5.', target: '[data-tut="status"]' },
    { say: 'When every card is face up, I put them away for you. A rare moment of usefulness.', pose: 'bow' },
    { say: 'Pick Draw 1 or Draw 3, and Winnable deals if you would rather not lose to fate. Off you go.', target: '[data-tut="options"]', pose: 'bow' },
  ],
};
