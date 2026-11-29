# 500 (Australian four-handed) — rules as implemented

Sources checked:
- John McLeod, *Five Hundred*, pagat.com, Australian four-player section: https://pagat.com/euchre/500.html
- *500 (card game)*, Wikipedia (Avondale schedule, misère placement, slam rule): https://en.wikipedia.org/wiki/500_(card_game)

## Players and cards
- Four players in two partnerships, partners opposite. You (south) partner Cousin Edmund (north) against Mrs Thistle (west) and the Major (east). Deal, bidding and play go clockwise.
- 43 cards: A K Q J 10 9 8 7 6 5 4 in hearts and diamonds, A K Q J 10 9 8 7 6 5 in spades and clubs, and one Joker.
- Ten cards each and three face down to the kitty. (Pagat's 3-1-4-1-3-1 packet deal is not simulated; the deck is shuffled and split, which is equivalent.)
- The deal passes to the left each hand. The first bid is made by the player left of the dealer.

## Ranking
- With a trump suit: Joker, right bower (Jack of trumps), left bower (the other Jack of the same colour), then A K Q 10 9 … of trumps. The left bower and the Joker *belong to the trump suit* for following suit; the suit the left bower came from has no Jack.
- Other suits rank A K Q J 10 … down.
- No trumps: suits rank normally, jacks are ordinary, and the Joker follows the special rules below.

## Bidding (Avondale schedule)
| Tricks | ♠ | ♣ | ♦ | ♥ | NT |
|---|---|---|---|---|---|
| 6 | 40 | 60 | 80 | 100 | 120 |
| 7 | 140 | 160 | 180 | 200 | 220 |
| 8 | 240 | 260 | 280 | 300 | 320 |
| 9 | 340 | 360 | 380 | 400 | 420 |
| 10 | 440 | 460 | 480 | 500 | 520 |

- Each bid must beat the previous one in the order above (suits rank ♠ < ♣ < ♦ < ♥ < NT within a level).
- **Misère** (250): lose every trick, playing alone. It ranks above every seven and below every eight, and may only be bid once someone has bid seven (never as an opening bid, never directly over a six) — pagat.
- **Open misère** (500): the same, but the contractor's hand is laid face up after the first trick. It ranks between 10♦ and 10♥ and may be bid at any time, even as the opening bid — pagat.
- Passing is final for that hand. Bidding ends when three players have passed after a bid; the last bid is the contract.
- If all four pass, the hand is thrown in and the next dealer deals (pagat). (Some tables play the hand out for 10 a trick; we do not.)
- Blind misère and other variants are not offered.

## Kitty and the Joker
- The contractor picks up the kitty unseen by others and discards any three cards face down (they may include kitty cards).
- In a no-trump or misère contract, a contractor who holds the Joker may **nominate** its suit before the first lead; it is then the highest card of that suit.
- An un-nominated Joker belongs to no suit and wins any trick it is played to. It may be played to a trick someone else led only when void in the suit led. In **misère** it *must* be played then; in no trumps you are not obliged to (pagat).
- Leading an un-nominated Joker: name a suit that has **not yet been led** in this hand; the others must follow it. Once all four suits have been led, the Joker can only be led to the last trick (pagat). The suit named is shown on the card in the trick.

## Play
- The contractor leads to the first trick. Follow suit if you can (by effective suit, so bowers and the Joker are trumps); otherwise play anything. Highest trump wins, else the highest card of the suit led. The winner leads next.
- Misère: the contractor's partner sits out with cards face down. Variant choice: the hand stops as soon as the contractor takes a trick, because the result can no longer change.

## Scoring
- Contract made: the contracting side scores the bid's value. Extra tricks score nothing, except a **slam** (all ten tricks) on a bid worth less than 250 scores 250 instead (pagat; Wikipedia's Avondale note). Bids of 8♣ or more get no slam bonus.
- Contract failed: the contracting side loses the bid's value.
- The opponents of a suit or no-trump contract score 10 for every trick they take, made or not.
- Misère / open misère: +250 / +500 for losing every trick, the same amount off if a trick is taken. The opponents score nothing.

## Winning
- A side wins when it reaches **500 or more by making a contract** (Australian rule, pagat and Wikipedia). Points taken as defenders never win the game by themselves; play continues.
- A side on **−500 or worse loses** ("out the back door").
- If both sides pass 500 in one hand, the contracting side's result decides (it is the only side that can win on that hand).

## Bots
| Level | Rating | What it does |
|---|---|---|
| Hopefuls (novice) | ~900 | Over-bids by one or two tricks, discards blindly, trumps partner's winners with its biggest trump, sometimes plays at random. |
| Club regulars | ~1300 | Hand evaluation (trump length, bowers, Joker, side aces and kings, voids), won't climb over partner without reason, sensible kitty; second hand low, third hand high, don't trump partner, cash aces. |
| Old hands (expert) | ~1500 | Club play plus card counting (which trumps and top cards are gone, who has shown out), draws trumps only while the enemy may hold some, reads partner's high discards as a signal to lead that suit. |
| The Masters | ~1700 | Expert bidding; in play, determinized Monte Carlo: it deals the unseen cards many ways consistent with voids, the auction (bidders likely hold their suit's top cards) and the kitty, plays each candidate out with expert play and picks the best average score. |

Bots only ever see `viewFor(state, seat)`; the view hides other hands, the kitty, the contractor's discards and the deal seed.
