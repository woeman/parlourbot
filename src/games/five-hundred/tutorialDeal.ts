import { makeCard } from '@/cards/deck';
import type { Card, Rank, Suit } from '@/cards/types';

const parse = (s: string): Card[] =>
  s.split(' ').map((id) => {
    if (id === 'JK') return makeCard(0, 'X');
    const suit = id.slice(-1) as Suit;
    const r = id.slice(0, -1);
    const rank = (r === 'A' ? 1 : r === 'J' ? 11 : r === 'Q' ? 12 : r === 'K' ? 13 : Number(r)) as Rank;
    return makeCard(rank, suit);
  });

/** The lesson's fixed deal: you hold the Joker and both red bowers; you bid first (west dealt). */
export const TUTORIAL_DEAL = {
  dealer: 3,
  hands: [
    parse('JK JH JD AH KH 9H AS AC 5D 6S'),
    parse('7C 10S AD 8S 6D 10H JS 10D 7D QC'),
    parse('9S 6C 9D 5H 5S 7H KS 9C JC QS'),
    parse('QH 8D KD 10C 4H 6H 7S KC 8C QD'),
  ],
  kitty: parse('8H 4D 5C'),
};
