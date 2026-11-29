/** Shared deck engine for the Card Table. Cards are plain JSON so states can be saved and relayed. */
export type Suit = 'S' | 'H' | 'D' | 'C';
/** 1 = Ace, 11 = Jack, 12 = Queen, 13 = King. Jokers use rank 0 and suit 'X'. */
export type Rank = 0 | 1 | 2 | 3 | 4 | 5 | 6 | 7 | 8 | 9 | 10 | 11 | 12 | 13;

export interface Card {
  rank: Rank;
  suit: Suit | 'X';
  /** unique within a game, e.g. "QH", "QH#2" in multi-deck games, "JK" for joker */
  id: string;
}

export const SUITS: Suit[] = ['S', 'H', 'D', 'C'];
export const SUIT_NAMES: Record<Suit, string> = { S: 'Spades', H: 'Hearts', D: 'Diamonds', C: 'Clubs' };
export const SUIT_SYMBOL: Record<Suit, string> = { S: '♠', H: '♥', D: '♦', C: '♣' };
export const RANK_LABEL: Record<number, string> = { 0: 'Joker', 1: 'A', 11: 'J', 12: 'Q', 13: 'K' };
export const RANK_NAMES: Record<number, string> = {
  0: 'Joker', 1: 'Ace', 2: 'Two', 3: 'Three', 4: 'Four', 5: 'Five', 6: 'Six', 7: 'Seven', 8: 'Eight', 9: 'Nine', 10: 'Ten', 11: 'Jack', 12: 'Queen', 13: 'King',
};

export const isRed = (c: Card) => c.suit === 'H' || c.suit === 'D';
export const rankLabel = (r: number) => RANK_LABEL[r] ?? String(r);
export const cardName = (c: Card) => (c.rank === 0 ? 'the Joker' : `the ${RANK_NAMES[c.rank]} of ${SUIT_NAMES[c.suit as Suit]}`);
export const shortName = (c: Card) => (c.rank === 0 ? 'Joker' : `${rankLabel(c.rank)}${SUIT_SYMBOL[c.suit as Suit]}`);
