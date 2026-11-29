import type { TutorialScript } from '@/tutorial/types';

// Tutorial puzzle (see TUTORIAL_PUZZLE in engine.ts), colours in order:
// 0 red (top row, then down column 4), 1 blue (right edge), 2 amber, 3 green, 4 pink (left edge).
export const tutorial: TutorialScript = {
  title: 'How to play Ribbons',
  steps: [
    { say: 'Each colour has two dots. Join each pair with a ribbon. Reunions. How exhausting.', pose: 'wave' },
    { say: 'Ribbons may not cross or branch. Every square must be covered. No square left out. I sympathise.', target: '[data-tut="board"]' },
    { say: 'Each pair has its own little mark inside, for when the colours fade. Everything fades.', target: '[data-tut="dot-1"]' },
    { say: 'Drag from the top blue dot straight down to its partner.', target: '[data-tut="board"]', waitFor: 'connected-1', hint: 'Blue dot to blue dot' },
    { say: 'Touching. Now join the rose pair on the left edge.', target: '[data-tut="board"]', waitFor: 'connected-4', hint: 'The rose dots with a cross' },
    { say: 'Now red: along the top row, then down beside blue.', target: '[data-tut="board"]', waitFor: 'connected-0', hint: 'Top-left red dot: along, then down' },
    { say: 'Ribbons joined, squares filled, moves spent. Spend them freely. Nothing lasts.', target: '[data-tut="stats"]' },
    { say: 'Undo takes back a move. Reset clears the board. Drawing across a ribbon cuts it; Undo mends it. Unlike life.', target: '[data-tut="controls"]' },
    { say: 'Join amber and green to fill every square.', target: '[data-tut="board"]', waitFor: 'solved', hint: 'Amber to amber, green to green' },
    { say: 'Stuck? The lightbulb lays one correct ribbon and says why. I live to serve. Apparently.', target: '[data-tut="hint"]', pose: 'bow' },
  ],
};
