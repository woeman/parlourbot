import { makeCard, makeDeck } from '@/cards/deck';
import type { Card, Rank, Suit } from '@/cards/types';

const parse = (s: string): Card[] =>
  s.split(' ').map((id) => {
    const suit = id.slice(-1) as Suit;
    const r = id.slice(0, -1);
    const rank = (r === 'A' ? 1 : r === 'J' ? 11 : r === 'Q' ? 12 : r === 'K' ? 13 : Number(r)) as Rank;
    return makeCard(rank, suit);
  });

/** The cut the tutorial makes: the 5 of spades, to give the lesson a handsome hand to count. */
export const TUTORIAL_CUT = 20;

const hands = [parse('5H 5D 10S JH 2C 9S'), parse('7C 8D 3S KD 4C QC')];
const used = new Set(hands.flat().map((c) => c.id).concat('5S'));
const rest = makeDeck().filter((c) => !used.has(c.id));
// a gentle shuffle that never changes: every 7th card round the deck
const order: Card[] = [];
for (let k = 0; k < 7; k++) for (let i = k; i < rest.length; i += 7) order.push(rest[i]);
order.splice(TUTORIAL_CUT, 0, parse('5S')[0]);

/** You are the non-dealer (Mr Crowe deals), so you throw to his crib, cut, and lead. */
export const TUTORIAL_DEAL = { dealer: 1, hands, pack: order };
