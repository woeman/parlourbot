import type { TutorialScript } from '@/tutorial/types';

export const tutorial: TutorialScript = {
  title: 'How to play Tea Tiles',
  steps: [
    { say: 'Clear the table by taking away matching pairs of tiles. Every deal can be cleared. Unlike the attic.', pose: 'wave' },
    { say: 'You may only take a FREE tile: nothing on top of it, and its left or right side open.', target: '[data-tut="board"]' },
    { say: 'This one is stuck: a tile sits on it, and it has neighbours on both sides. Like me at Christmas.', target: '[data-tut="blocked"]' },
    { say: 'These two 3 of Teacups are on top, so they are free. Tap one, then the other.', target: '[data-tut="first"]', waitFor: 'matched-first', hint: 'Tap both teacup tiles on top' },
    { say: 'Flowers are special: any flower matches any flower. Seasons work the same. Match the two flowers at the ends.', target: '[data-tut="flower"]', waitFor: 'matched-flowers', hint: 'Tap the rose, then the lily' },
    { say: 'Stuck for a pair? The lightbulb makes a free pair glow, one that keeps the table winnable. Try it.', target: '[data-tut="hint"]', waitFor: 'hint', hint: 'Tap the lightbulb at the top' },
    { say: 'Undo takes back a move. Regret, made convenient.', target: '[data-tut="undo"]' },
    { say: 'If no free pairs are left, Shuffle swaps the faces around. It is always winnable afterwards. I make sure.', target: '[data-tut="shuffle"]' },
    { say: 'Now clear the rest. Middle tiles free up as their neighbours go.', target: '[data-tut="board"]', waitFor: 'won', hint: 'Use the lightbulb whenever you like' },
    { say: 'Pick a layout up here. Small ones suit phones; the Tortoise is the full 144. The clock keeps your best times.', target: '[data-tut="layouts"]', pose: 'bow' },
  ],
};
