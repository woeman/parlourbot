import { makeCard } from '@/cards/deck';
import { makeDeck } from '@/cards/deck';
import type { Card, Rank, Suit } from '@/cards/types';

/** "7H" / "10S" / "AS" / "KD" -> Card (ids match makeDeck). */
export function cd(s: string): Card {
  const suit = s[s.length - 1] as Suit;
  const r = s.slice(0, -1);
  const rank = (r === 'A' ? 1 : r === 'J' ? 11 : r === 'Q' ? 12 : r === 'K' ? 13 : parseInt(r, 10)) as Rank;
  return makeCard(rank, suit);
}
export const cds = (s: string) => s.trim().split(/\s+/).map(cd);

/**
 * Build a full stacked deck for init(): hands are dealt one card at a time starting left of the dealer,
 * then the upcard, then the stock (first listed = top). Unlisted cards follow in a fixed order.
 */
export function stackDeck(hands: string[], upcard: string, stockTop: string[] = []): Card[] {
  const hs = hands.map(cds);
  const n = hs.length;
  const size = hs[0].length;
  const dealt: Card[] = [];
  for (let k = 0; k < size; k++) for (let h = 0; h < n; h++) dealt.push(hs[h][k]);
  const up = cd(upcard);
  const stk = stockTop.map(cd);
  const used = new Set([...dealt, up, ...stk].map((c) => c.id));
  if (used.size !== dealt.length + 1 + stk.length) throw new Error('duplicate card in stacked deck');
  const rest = makeDeck().filter((c) => !used.has(c.id));
  return [...dealt, up, ...stk, ...rest];
}
