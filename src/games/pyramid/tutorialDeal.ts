import { makeDeck, shuffled } from '@/cards/deck';
import { mulberry32 } from '@/core/rng';
import type { Card } from '@/cards/types';

/**
 * Lesson deal. Bottom row (left to right): 9C KD 8H 5S 3D 6C 2S.
 *  1. The King of diamonds goes alone.  2. 8H + 5S = 13.  3. Turn the stock: the 4 of hearts pairs with the 9 of clubs.
 */
const BOTTOM = ['9C', 'KD', '8H', '5S', '3D', '6C', '2S'];
const FIRST_TALON = ['4H'];

export function tutorialDeck(): Card[] {
  const fixed = new Set([...BOTTOM, ...FIRST_TALON]);
  const byId = new Map(makeDeck().map((c) => [c.id, c]));
  const rest = shuffled(makeDeck().filter((c) => !fixed.has(c.id)), mulberry32(1913));
  const top = rest.slice(0, 21);
  const talonRest = rest.slice(21);
  return [...top, ...BOTTOM.map((id) => byId.get(id)!), ...FIRST_TALON.map((id) => byId.get(id)!), ...talonRest];
}
