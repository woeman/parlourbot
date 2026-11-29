# Hearts — rules as implemented

Sources checked:
- John McLeod, *Hearts*, pagat.com: https://www.pagat.com/reverse/hearts.html
- *Hearts (card game)*, Wikipedia ("A penalty card may not be played to the first trick"; hearts led only once a heart has been played off-suit): https://en.wikipedia.org/wiki/Hearts_(card_game)

## Players and cards
Four players, each for themselves: you (south), Aunt Agatha (west), Mr Crowe (north), the Vicar (east). Standard 52-card pack, 13 each, aces high. Play goes clockwise (to your left).

## Passing
Before each hand every player passes three cards, face down: hand 1 to the left, hand 2 to the right, hand 3 across, hand 4 no pass; then the cycle repeats. Cards are chosen before the passed cards are seen. Cards you received are outlined in your hand until the first trick is done.

## Play
- The holder of the 2♣ leads it to the first trick.
- Follow suit if you can; otherwise play any card. The highest card of the suit led wins and the winner leads next.
- **First trick:** no points may be played to it — no hearts and no Queen of Spades — unless you have no clubs and nothing but hearts and the Queen. Wikipedia gives this as the rule ("A penalty card may not be played to the first trick"); pagat lists it as a common variant. Wikipedia suggests a misdeal when a player holds only penalty cards; we use the gentler common convention and simply allow them (it is very rare).
- **Breaking hearts:** you may not lead a heart until a heart has been played to an earlier trick (a heart thrown when void "breaks" hearts), unless you hold only hearts. The Queen of Spades does **not** break hearts (pagat's standard rule). Spades may be led at any time after the first trick.

## Scoring
- Each heart taken: 1 point. The Queen of Spades: 13 points. 26 in all per hand.
- **Shooting the moon:** take all 26 and everyone else gets 26 instead, you get 0. Pagat offers the shooter a choice of −26 to self or +26 to others; we always use **+26 to the others** (the standard option asked for here).
- The game ends at the end of the hand in which someone reaches **100 or more**. The lowest score wins. If the lowest score is tied, further hands are played until one player is alone in the lead (pagat).

## Bots
| Level | Rating | What it does |
|---|---|---|
| Beginners | ~900 | Pass three cards at random; about half their plays are random legal cards (so hearts get dumped anywhere). |
| Club players | ~1350 | Pass the Queen/King/Ace of spades when short of low spades, high hearts, and from short suits; duck under the winning card, dump the Queen on a high spade, shed high cards and hearts when void, lead low spades to flush the Queen, and try to stop an obvious moon. |
| Card sharks | ~1750 | Count cards (what has gone, who is void, where their own passed cards went) and at every play run a determinized Monte Carlo search: deal the unseen cards many ways that fit, play each candidate out with club-level play (including moon scoring), and choose the card with the best average result. |

Bots only ever see `viewFor(state, seat)`; it hides other hands, others' passes and the deal seed.
