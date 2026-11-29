import type { TutorialScript } from '@/tutorial/types';
import type { ShipPlace } from './engine';

/** Fixed lesson fleets. The enemy Cutter lies at E5-E6; B2 is open sea. */
export const TUT_ENEMY: ShipPlace[] = [
  { r: 8, c: 4, dir: 'h' },
  { r: 0, c: 6, dir: 'h' },
  { r: 2, c: 8, dir: 'v' },
  { r: 5, c: 2, dir: 'v' },
  { r: 4, c: 4, dir: 'h' },
];
/** Your fleet in the lesson, with the Cutter left in the dock for you to place. */
export const TUT_DRAFT: (ShipPlace | null)[] = [
  { r: 1, c: 1, dir: 'h' },
  { r: 4, c: 8, dir: 'v' },
  { r: 7, c: 2, dir: 'h' },
  { r: 6, c: 6, dir: 'v' },
  null,
];

export const tutorial: TutorialScript = {
  title: 'How to play Broadsides',
  steps: [
    { say: 'Broadsides: each side hides five ships on a 10 by 10 chart. Then you take turns firing. Sink theirs first.', pose: 'wave' },
    { say: 'Ships lie in straight lines, across or down, and never overlap. Four of yours are placed already.', target: '[data-tut="own"]' },
    { say: 'The Cutter is still in the dock. Tap it.', target: '[data-tut="tray-4"]', waitFor: 'bs-select', hint: 'Tap the Cutter in the list' },
    { say: 'Now tap an empty square on your chart to put it there. Dragging works too.', target: '[data-tut="own"]', waitFor: 'bs-placed', hint: 'Tap an empty square of sea' },
    { say: 'Rotate turns the chosen ship across or down. Try it. Tapping a placed ship twice does the same.', target: '[data-tut="rotate"]', waitFor: 'bs-rotate', hint: 'Tap Rotate' },
    { say: 'Auto-place scatters a whole fleet at random, for the impatient. Now tap Ready.', target: '[data-tut="ready"]', waitFor: 'bs-ready', hint: 'Tap Ready' },
    { say: 'Enemy waters. Their ships are hidden. Fire at the glowing square, B2.', target: '[data-tut="enemy-B2"]', waitFor: 'bs-miss', hint: 'Tap the glowing square' },
    { say: 'Rings on the water: a miss. Only fish. Now fire at E5.', target: '[data-tut="enemy-E5"]', waitFor: 'bs-hit', hint: 'Tap the glowing square' },
    { say: 'An ink splash: a hit! Ships are straight, so fire beside it until it sinks.', target: '[data-tut="enemy"]', waitFor: 'bs-sunk', hint: 'Try the squares left, right, above and below E5' },
    { say: 'Sunk! Their whole ship is drawn once it goes down. Lovely. In a ghastly way.', target: '[data-tut="enemy"]', pose: 'cheer' },
    { say: 'Your own fleet is here. Their shots land on it too. I would not look.', target: '[data-tut="ownchart"]' },
    { say: 'This ledger lists the enemy ships still afloat, so you know what is left to find.', target: '[data-tut="ledger"]' },
    { say: 'The lightbulb shades where ships most likely hide, and explains why. Use it freely.', target: '[data-tut="hint"]' },
    { say: 'New battle picks your opponent, or pass and play with a friend. Off you sail.', target: '[data-tut="newgame"]', pose: 'bow' },
  ],
};
