import { makeCard } from '@/cards/deck';
import type { Card, Rank, Suit } from '@/cards/types';

const parse = (s: string): Card[] =>
  s.split(' ').map((id) => {
    const suit = id.slice(-1) as Suit;
    const r = id.slice(0, -1);
    const rank = (r === 'A' ? 1 : r === 'J' ? 11 : r === 'Q' ? 12 : r === 'K' ? 13 : Number(r)) as Rank;
    return makeCard(rank, suit);
  });

/** The Major (east) deals and turns the Queen of Hearts. You hold both bowers: order it up and lead the right bower. */
export const TUTORIAL_DEAL = {
  dealer: 3,
  hands: [parse('JH JD AH KS 9C'), parse('9S 10S QC KC AD'), parse('AS QS 10H 9D 10D'), parse('JS JC KH QD KD')],
  upcard: parse('QH')[0],
  kitty: parse('9H 10C AC'),
};
