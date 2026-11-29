import type { TutorialScript } from '@/tutorial/types';
import { TUTORIAL_BOARD as T } from './tutorialBoard';

export const tutorial: TutorialScript = {
  title: 'How to play Minefield',
  steps: [
    { say: 'Open every safe square without touching a mine. Lovely day for it.', pose: 'wave' },
    { say: 'Every field can be cleared by logic alone. No guessing. Unlike the weather.', target: '[data-tut="board"]' },
    { say: 'The first square is always safe. Tap the glowing one.', target: '[data-tut="first"]', waitFor: `open-${T.first}`, hint: 'Tap the glowing square' },
    { say: 'A number counts the mines touching it, diagonals too. Blanks touch none and open their neighbours. A rare kindness.', target: '[data-tut="board"]' },
    { say: 'This 1 touches only one covered square. So that square is the mine.', target: '[data-tut="flagfrom"]' },
    { say: 'Flag it: press and hold, or right-click. A flag means "here lies trouble". I have one on the boiler.', target: '[data-tut="flag"]', waitFor: `flag-${T.flag}`, hint: 'Long-press or right-click the square' },
    { say: 'This switch makes taps plant flags instead. Tap it again to dig.', target: '[data-tut="mode"]' },
    { say: 'This 1 has its mine flagged, so its other neighbours are safe. Tap the 1 to open them all. How modern.', target: '[data-tut="chord"]', waitFor: `chord-${T.chord}`, hint: 'Make sure you are digging, then tap the 1' },
    { say: 'Stuck? The lightbulb shows a square I am sure of, and why. Try it. I have nothing better to do.', target: '[data-tut="hint"]', waitFor: 'hint', hint: 'Tap the lightbulb at the top' },
    { say: 'Now clear the rest. Five mines in all; you have found one. Take your time. It is all we have.', target: '[data-tut="board"]', waitFor: 'won', hint: 'Use the lightbulb whenever you like' },
    { say: 'Mines left to flag, and your time. Big fields zoom with the slider or a pinch.', target: '[data-tut="status"]' },
    { say: 'Pick a field size up here, or make your own. Off you go. Mind where you tread.', target: '[data-tut="levels"]', pose: 'bow' },
  ],
};
