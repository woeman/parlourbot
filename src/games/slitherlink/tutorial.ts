import type { TutorialScript } from '@/tutorial/types';
import { geo, outline, type Puzzle } from './engine';

/** the lesson loop: the outline of these cells (1 = inside) */
const INSIDE = [
  1, 0, 1, 0,
  1, 1, 1, 0,
  0, 0, 1, 1,
  0, 1, 1, 1,
];
const G = geo(4, 4);
const SOLUTION = outline(G, INSIDE);
const ALL = G.cellEdges.map((es) => es.filter((x) => SOLUTION[x] === 1).length);
/** a few numbers left blank so it isn't all arithmetic */
const BLANK = [5, 9, 14];

export const TUTORIAL_PUZZLE: Puzzle = {
  seed: 0,
  difficulty: 'easy',
  w: 4,
  h: 4,
  clues: ALL.map((k, i) => (BLANK.includes(i) ? -1 : k)),
  solution: SOLUTION,
  level: 2,
};

export const tutorial: TutorialScript = {
  title: 'How to play Slitherlink',
  steps: [
    { say: 'Slitherlink. Draw one loop along the dotted lines. It must close, like most doors in this house.', pose: 'wave' },
    { say: 'Each number says how many of its four sides the loop uses. Blank squares can have any number.', target: '[data-tut="board"]' },
    { say: 'One loop only: no branches, no crossings, no loose ends.', target: '[data-tut="board"]' },
    { say: 'The 3 in the top corner: a line can’t turn back at a corner dot, so both corner edges are drawn. Tap its top edge.', target: '[data-tut="edge-h-0-0"]', waitFor: 'edge-h-0-0-line', hint: 'Tap the glowing edge' },
    { say: 'Now its left edge. Lines look better in pairs. Most things do.', target: '[data-tut="edge-v-0-0"]', waitFor: 'edge-v-0-0-line', hint: 'Tap the glowing edge' },
    { say: 'Tap an edge again for a cross: a note that the loop does not go there. Cross the 3’s bottom edge: tap it twice.', target: '[data-tut="edge-h-1-0"]', waitFor: 'edge-h-1-0-x', hint: 'Tap the edge twice' },
    { say: 'Long-press, or right-click, also makes a cross. A third tap clears it. Dragging draws several lines at once.', target: '[data-tut="board"]' },
    { say: 'Numbers fade once they have the right count. Small victories. Treasure them.', target: '[data-tut="board"]' },
    { say: 'Undo takes back a move. Clear wipes the lot.', target: '[data-tut="undo"]' },
    { say: 'Stuck? The lightbulb names the pattern and shows where to look.', target: '[data-tut="hint"]' },
    { say: 'Now finish the loop. Every number right, one closed line.', target: '[data-tut="board"]', waitFor: 'won', hint: 'Close the loop' },
    { say: 'Closed. Bigger grids are just the same, with more despair per square.', pose: 'cheer' },
  ],
};
