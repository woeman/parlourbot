import { makeCard } from '@/cards/deck';
import type { Card, Rank, Suit } from '@/cards/types';

const parse = (s: string): Card[] =>
  s.split(' ').map((id) => {
    const suit = id.slice(-1) as Suit;
    const r = id.slice(0, -1);
    const rank = (r === 'A' ? 1 : r === 'J' ? 11 : r === 'Q' ? 12 : r === 'K' ? 13 : Number(r)) as Rank;
    return makeCard(rank, suit);
  });

/** A fixed no-pass deal for the lesson. You hold the 2 of clubs; Aunt Agatha wins the first trick and leads a spade. */
export const TUTORIAL_HANDS: Card[][] = [
  parse('2C 6C 3D 7D KD AD 4S 8S JS 2H 5H 9H QH'),
  parse('3C KC AC 2D 5D 9D 2S 6S 10S 3H 7H JH KH'),
  parse('4C 7C 9C JC 4D 8D QD 3S 5S 9S QS 4H 10H'),
  parse('5C 8C 10C QC 6D 10D JD 7S KS AS 6H 8H AH'),
];
