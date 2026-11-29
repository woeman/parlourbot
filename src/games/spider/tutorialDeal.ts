/**
 * Fixed one-suit tutorial deal. Top cards are placed by hand so each lesson move has exactly one target:
 *   pile 1: 9 (hiding an 8), pile 2: 10, pile 3: Jack; no other pile shows an 8, 9, 10 or Jack.
 * Lesson: 9 onto 10, 8 onto 9, then the run 10-9-8 onto the Jack, then deal a row.
 */
import { shuffled } from '@/cards/deck';
import { mulberry32 } from '@/core/rng';
import type { Card } from '@/cards/types';
import { deckFor } from './engine';

// deal position k lands on pile k % 10; positions 40..53 are the top two rows
const PLACE: [number, number][] = [[50, 9], [40, 8], [51, 10], [52, 11], [53, 3], [44, 5], [45, 2], [46, 7], [47, 4], [48, 6], [49, 12]];

export function buildTutorialDeck(seed = 11): Card[] {
  const d = shuffled(deckFor(1), mulberry32(seed));
  const fixed = new Set<number>();
  for (const [pos, rank] of PLACE) {
    const j = d.findIndex((c, i) => c.rank === rank && !fixed.has(i) && i !== pos);
    if (d[pos].rank !== rank) [d[pos], d[j]] = [d[j], d[pos]];
    fixed.add(pos);
  }
  return d;
}
export const TUTORIAL_DECK = buildTutorialDeck();
