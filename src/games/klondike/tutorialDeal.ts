/**
 * The fixed tutorial deal (draw one). A shuffled deck with a few cards placed by hand:
 *   pile 1: Ace of hearts alone (tap it home)
 *   pile 4: Eight of diamonds on top; pile 6: Seven of spades on top, hiding the Two of hearts
 *   stock top: King of clubs (goes into the space the ace leaves)
 * Verified winnable by the solver in engine.test.ts.
 */
import { makeDeck, shuffled } from '@/cards/deck';
import { mulberry32 } from '@/core/rng';
import type { Card } from '@/cards/types';

export const TUTORIAL_SEED = 5;
const PLACE: [number, string][] = [[0, 'AH'], [18, '8D'], [25, '7S'], [23, '2H'], [28, 'KC']];

export function buildTutorialDeck(seed = TUTORIAL_SEED): Card[] {
  const d = shuffled(makeDeck(), mulberry32(seed));
  for (const [pos, id] of PLACE) {
    const j = d.findIndex((c) => c.id === id);
    [d[pos], d[j]] = [d[j], d[pos]];
  }
  return d;
}
export const TUTORIAL_DECK = buildTutorialDeck();
