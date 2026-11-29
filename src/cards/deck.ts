import { shuffle, type Rng } from '@/core/rng';
import { SUITS, type Card, type Rank, type Suit } from './types';

export function makeCard(rank: Rank, suit: Suit | 'X', copy = 0): Card {
  const base = rank === 0 ? 'JK' : `${rank === 1 ? 'A' : rank === 11 ? 'J' : rank === 12 ? 'Q' : rank === 13 ? 'K' : rank}${suit}`;
  return { rank, suit, id: copy ? `${base}#${copy + 1}` : base };
}

export interface DeckOptions {
  /** number of full decks (Spider uses 2) */
  decks?: number;
  /** restrict suits (Spider one- and two-suit modes) */
  suits?: Suit[];
  /** ranks to include; default 1..13 */
  ranks?: Rank[];
  jokers?: number;
}

/** A fresh, ordered deck. */
export function makeDeck(opts: DeckOptions = {}): Card[] {
  const { decks = 1, suits = SUITS, ranks = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13] as Rank[], jokers = 0 } = opts;
  const out: Card[] = [];
  const seen = new Map<string, number>();
  const push = (r: Rank, s: Suit | 'X') => {
    const key = `${r}${s}`;
    const n = seen.get(key) ?? 0;
    seen.set(key, n + 1);
    out.push(makeCard(r, s, n));
  };
  // When fewer suits than 4 are used with many decks (Spider), repeat suits to keep 52 * decks cards.
  const suitCycle = suits.length;
  const totalSuitSets = decks * 4;
  for (let k = 0; k < totalSuitSets; k++) {
    if (suitCycle === 4 && k >= decks * 4) break;
    const s = suits[k % suitCycle];
    if (suitCycle === 4 && k % 4 !== SUITS.indexOf(s)) continue;
    for (const r of ranks) push(r, s);
  }
  for (let j = 0; j < jokers; j++) push(0, 'X');
  return out;
}

export function shuffled(deck: Card[], rng: Rng): Card[] {
  return shuffle(deck, rng);
}

/** Deal `count` cards to each of `hands` players, one at a time round the table. Returns hands and the rest. */
export function deal(deck: Card[], hands: number, count: number): { hands: Card[][]; rest: Card[] } {
  const hs: Card[][] = Array.from({ length: hands }, () => []);
  let i = 0;
  for (let c = 0; c < count; c++) for (let h = 0; h < hands; h++) hs[h].push(deck[i++]);
  return { hands: hs, rest: deck.slice(i) };
}

/** Sort a hand for display: by suit (alternating colours), then rank. aceHigh puts aces after kings. */
export function sortHand(hand: Card[], opts: { aceHigh?: boolean; suitOrder?: (Suit | 'X')[] } = {}): Card[] {
  const order = opts.suitOrder ?? ['S', 'H', 'C', 'D', 'X'];
  const rv = (c: Card) => (c.rank === 0 ? 99 : opts.aceHigh && c.rank === 1 ? 14 : c.rank);
  return hand.slice().sort((a, b) => order.indexOf(a.suit) - order.indexOf(b.suit) || rv(a) - rv(b));
}
