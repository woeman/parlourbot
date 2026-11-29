# Euchre (North American, four-handed) — rules as implemented

Sources checked:
- John McLeod, *Euchre*, pagat.com (North American section; stick the dealer; lone hands): https://www.pagat.com/euchre/euchre.html
- *Euchre*, Wikipedia (North American scoring table, eldest leads): https://en.wikipedia.org/wiki/Euchre

## Players and cards
- Four players in two partnerships, partners opposite: you (south) and Uncle Silas (north) against Widow Blight (west) and Dr Grimsby (east). Deal, bidding and play go clockwise (to the left).
- 24 cards: 9 10 J Q K A in each suit. Five cards each (the 3-2 packet deal is not simulated; the shuffled deck is split, which is equivalent). The next card is turned face up; the other three stay face down (the kitty). The deal passes left each hand.

## Ranking
- Trumps: **right bower** (Jack of trumps), **left bower** (the other Jack of the same colour), then A K Q 10 9. The left bower belongs to the trump suit for every purpose, including following suit.
- Other suits: A K Q J 10 9 (the suit that lost its Jack to trumps runs A K Q 10 9).

## Making trumps
- **First round**, starting left of the dealer: each player may **order up** the turned card's suit as trumps or pass. The dealer may **pick it up** or pass. When trumps are made this way the dealer adds the turned card to their hand and discards one face down.
- Partners of the dealer may order up and still play with a partner (the American rule; pagat notes Canadian/Australian groups force a lone hand here — not used).
- **Second round** if all four passed: the turned card is turned down and each player in turn may **name** any other suit, or pass.
- If all pass again the hand is **thrown in**, nobody scores, and the deal passes on (standard). Option **"Stick dealer"** (pagat's "stick the dealer", Wikipedia's "screw the dealer"): the dealer may not pass in the second round and must name a suit.
- **Going alone**: the player who makes trumps may declare alone (tick "Go alone" before calling). Their partner lays down their cards and sits out. If the dealer is the one sitting out, the turned card is not taken up. Only the maker may go alone (defending alone is a regional variant, not used).

## Play
- The player left of the dealer leads (eldest), skipping the sitting-out partner of a lone player. Players must follow the suit led (by effective suit: the left bower is a trump) if they can; otherwise they may play anything. Highest trump wins, otherwise the highest card of the suit led. The winner leads the next trick. Revokes are impossible: illegal cards cannot be played.

## Scoring (North American)
| Result | Points |
|---|---|
| Makers take 3 or 4 tricks | 1 |
| Makers take all 5 (a march) | 2 |
| Lone hand takes 3 or 4 | 1 |
| Lone hand takes all 5 | 4 |
| Makers take fewer than 3 (euchred) | 2 to the defenders |
- First partnership to **10** wins (pagat; Wikipedia notes 5, 7 or 11 in some places).

## Bots
- Novice: orders up on a count of trumps; trumps its own partner and plays a random card now and then.
- Club: estimates its tricks from bowers, ace, length, side aces and voids, allowing for whether the turned card goes to its own side or the enemy; leads trumps back for a partner who made, second hand low, third hand high, never trumps a partner's sure winner.
- Expert: club bidding, plus card counting in play (which trumps and top cards are gone, who has shown out).
- Master: determinized Monte Carlo for both making trumps (each call is played out over 40 sampled deals, including the dealer's pick-up and discard) and card play (60 sampled deals consistent with known voids and the picked-up card, each choice played out with expert play).
