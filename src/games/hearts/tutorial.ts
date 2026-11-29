import type { TutorialScript } from '@/tutorial/types';

export const tutorial: TutorialScript = {
  title: 'How to play Hearts',
  steps: [
    { say: 'Hearts. Win no tricks with hearts or the Queen of Spades in them. Simple. Grim, but simple.', pose: 'wave' },
    { say: 'Each heart costs 1 point. The Queen of Spades costs 13. When someone reaches 100, the lowest score wins.', target: '[data-tut="table"]' },
    { say: 'Your cards. Most hands begin by passing three: left, right, across, then none. This hand has no pass.', target: '[data-tut="hand"]' },
    { say: 'The 2 of clubs always starts. You have it. Tap it, then tap again, or drag it up.', target: '[data-tut="card-2C"]', waitFor: 'played-2C', hint: 'Tap the 2 of clubs twice' },
    { say: 'Everyone must follow suit if they can. The highest card of the suit led takes the trick.', target: '[data-tut="centre"]' },
    { say: 'When it is your turn, play a bright card. Grey ones break the rules, and I would have to say something.', target: '[data-tut="hand"]', waitFor: 'played', hint: 'Wait for your turn, then tap a bright card twice' },
    { say: 'Up here: the trick count, and whether hearts are broken. The suit led shows in the middle.', target: '[data-tut="info"]' },
    { say: 'No card of the suit led? Throw anything. A heart thrown "breaks" hearts. Only then may hearts be led.' },
    { say: 'Stuck? The lightbulb suggests a card and says why. Try it. I live for this.', target: '[data-tut="hint"]', waitFor: 'hint', hint: 'Tap the lightbulb at the top' },
    { say: 'Play that card, or any bright card you prefer. On your turn, naturally.', target: '[data-tut="hand"]', waitFor: 'played', hint: 'Tap a bright card twice' },
    { say: '"Last trick" shows the trick just taken. "Score pad" keeps every hand. Paper never forgets.', target: '[data-tut="last"]' },
    { say: 'Take all 26 points and you "shoot the moon": everyone else gets 26 instead. Risky. Glorious. Rare.' },
    { say: 'Choose your opponents here, then deal for real. Mind the Queen. She bites.', target: '[data-tut="levels"]', pose: 'bow' },
  ],
};
