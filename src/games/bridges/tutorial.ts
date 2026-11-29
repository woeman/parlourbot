import type { TutorialScript } from '@/tutorial/types';
import { buildGraph, grade, type Island, type Puzzle } from './engine';

/** a fixed 5 x 5 lesson: a 4 in the corner, then some counting */
const ISLANDS: Island[] = [
  { r: 0, c: 0, n: 4 }, { r: 0, c: 4, n: 3 },
  { r: 2, c: 0, n: 3 }, { r: 2, c: 4, n: 3 },
  { r: 4, c: 4, n: 1 },
];
const solved = grade(buildGraph(5, 5, ISLANDS), 3);

export const TUTORIAL_PUZZLE: Puzzle = {
  seed: 0,
  difficulty: 'easy',
  w: 5,
  h: 5,
  islands: ISLANDS,
  solution: Array.from(solved.state.lo),
  level: 1,
};

export const tutorial: TutorialScript = {
  title: 'How to play Bridges',
  steps: [
    { say: 'Bridges. Islands, water, and the urge to connect. I have never felt it myself.', pose: 'wave' },
    { say: 'Each number says how many bridges touch that island. Bridges run straight, across or down.', target: '[data-tut="board"]' },
    { say: 'At most two bridges between a pair. Bridges never cross. And every island must join up into one network.', target: '[data-tut="board"]' },
    { say: 'This 4 in the corner can only reach two islands. So it needs two bridges each way.', target: '[data-tut="island-0-0"]' },
    { say: 'Tap the water between the 4 and the 3 on its right. Once for a bridge, again for two.', target: '[data-tut="gap-0-0-0-4"]', waitFor: 'bridge-0-0-0-4-2', hint: 'Tap the gap twice' },
    { say: 'Now drag from the 4 downward to the 3 below. Twice. Or tap the gap; I am not fussy.', target: '[data-tut="island-0-0"]', waitFor: 'bridge-0-0-2-0-2', hint: 'Two bridges down' },
    { say: 'The 4 turned dark: it is complete. A third tap would take the bridges away, should you regret them.', target: '[data-tut="island-0-0"]', pose: 'cheer' },
    { say: 'Undo takes back a move. Clear removes every bridge, for a fresh start and a fresh despair.', target: '[data-tut="undo"]' },
    { say: 'Groups colours the islands by which ones are joined. In the end there must be just one.', target: '[data-tut="groups"]' },
    { say: 'Stuck? The lightbulb explains the next step. Bridges first, sympathy never.', target: '[data-tut="hint"]' },
    { say: 'Now finish it. The 1 at the bottom has one neighbour and needs one bridge. Start there.', target: '[data-tut="board"]', waitFor: 'won', hint: 'Make every number right, all joined up' },
    { say: 'Connected. The bigger seas have dozens of islands, and the same rules. Courage.', pose: 'cheer' },
  ],
};
