import { makeCard } from '@/cards/deck';
import type { Card, Rank, Suit } from '@/cards/types';
import { FOUND_SUITS, type FState } from './engine';

const parse = (s: string): Card => {
  const suit = s.slice(-1) as Suit;
  const r = s.slice(0, -1);
  const rank = r === 'A' ? 1 : r === 'J' ? 11 : r === 'Q' ? 12 : r === 'K' ? 13 : Number(r);
  return makeCard(rank as Rank, suit);
};

/**
 * A hand-built lesson position (10 cards already home). Column tops first, the exposed card last.
 *  1. 9C to a free cell uncovers 3H, which goes home by itself.
 *  2. 7H onto 8S uncovers 3D; 3D and then 4D go home by themselves.
 *  3. The run 8D-7C moves onto 9S in one go.
 */
const COLS = [
  'KH QC JD 10S 3H 9C',
  'KS QH 4C 5D 6S 8S',
  'KD QS 6C 3D 7H',
  'QD JC 4S 10H 9S',
  'JH 10C 9H 8D 7C',
  'KC 4H 7D JS 5S',
  '10D 5H 8C 6D 4D',
  '9D 7S 6H 8H 5C',
];
const HOME: Record<Suit, number> = { S: 3, H: 2, D: 2, C: 3 };

export function tutorialState(): FState {
  return {
    deal: 0,
    cells: [null, null, null, null],
    found: FOUND_SUITS.map((s) => Array.from({ length: HOME[s] }, (_, i) => makeCard((i + 1) as Rank, s))),
    cols: COLS.map((c) => c.split(' ').map(parse)),
    moves: 0,
  };
}
