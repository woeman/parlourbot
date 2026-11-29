# Rummy and Gin Rummy, as implemented

Sources checked:
- pagat.com, "Rummy" (Basic / Straight Rummy): https://www.pagat.com/rummy/rummy.html
- pagat.com, "Gin Rummy": https://www.pagat.com/rummy/ginrummy.html
- The 25/25/25 Gin bonuses are the usual American (Hoyle / Bicycle) count. pagat gives 20/10/20, which is offered as an option.

Card values in both games: K, Q and J are 10, Ace is 1, and every other card is worth its number.

## Rummy (2 to 4 players: you and 1 to 3 bots)

**Deal.** 10 cards each for 2 players, 7 each for 3 or 4 (pagat). The next card is turned up to start the
discard pile and the rest is the face-down stock. The player left of the dealer starts, and the deal passes left after each hand.

**Turn.**
1. Draw the top card of the stock or the top card of the discard pile. Drawing is compulsory.
2. Optionally meld and lay off:
   - A **set** is 3 or 4 cards of one rank. A **run** is 3 or more consecutive cards of one suit.
   - **Aces** are low by default (A-2-3 is a run, Q-K-A is not; pagat standard). With the *Aces high or low* option, Q-K-A is
     also allowed, but a run never goes round the corner (K-A-2 is never a run). An Ace counts 1 point in either case
     (pagat's house rule values a high Ace at 15; we keep 1, as the brief asked).
   - **Lay off**: add cards to any meld on the table, yours or anyone's: a fourth card to a set, or extend either end of a run.
     Melds already on the table are never rearranged.
   - *Choice:* any number of melds and layoffs in a turn. pagat's standard game allows only one meld per turn,
     but most family and Bicycle-style rules allow several, and that is simpler for children.
3. Discard one card face up to end the turn. **You may not discard the card you just took from the discard pile**
   (pagat). You may discard it on a later turn. A stock card may be thrown straight back.
   - Because of that rule, a meld or layoff that would leave you holding *only* the card you just took is refused
     (you could never discard it). This follows from pagat's rule; the game explains it if you try.

**Going out.** The hand ends as soon as someone has no cards: by melding or laying off the last card
(no discard needed, pagat standard) or by discarding the last card.

**Scoring** (chosen in New game):
- *Penalty* (default, pagat's penalty variant): each other player scores the value of the cards left in their hand,
  including cards that would have made melds. When anyone reaches 100, the lowest total wins.
- *Winner takes* (pagat's standard): the player who went out scores the total of everyone else's cards; first to 100 wins.
- *Length*: to 100 (default), or a fixed 5 or 3 hands (pagat: "a fixed number of deals... or a target score").
  With a fixed number of hands the best total after the last hand wins. Ties share the win (recorded as a draw).
- *Rummy bonus* (option, off by default; pagat house rule): going out in one turn having melded or laid off nothing
  earlier in the hand doubles that hand's points.

**Empty stock.** pagat: if the stock is empty and the player does not want the discard, the discard pile is turned
over without shuffling to become the new stock. We do exactly that, once per hand. If the stock runs out a second
time the hand is abandoned with no score (pagat notes that some limit is needed to stop endless games).
A void hand still counts towards a fixed number of hands.

## Gin Rummy (2 players)

**Deal.** 10 cards each, the 21st card face up as the upcard, the rest is the stock.

**First turn** (pagat): the non-dealer may take the upcard or pass; if they pass, the dealer may take it or pass;
if both pass, the non-dealer must draw from the stock. Whoever took a card then discards.

**Turn.** Draw from the stock or the discard pile, then discard. The card just taken from the discard pile may not
be thrown back on the same turn. Aces are always low in Gin (A-2-3 yes, Q-K-A no).

**Knocking.** After drawing, you may knock if your unmatched cards (deadwood) total **10 or less** after your discard.
You choose the discard and press Knock. Both hands are then shown, arranged automatically into the melds that leave
the least deadwood (the exact meld finder). Knocking with no deadwood is **gin**. Big gin (melding all 11) is not used, as on pagat.

**Laying off.** If the knocker did not go gin, the other player lays off deadwood on the knocker's melds. The app does
this automatically and optimally: it tries every layoff (including chains such as 5 then 4 onto 6-7-8) together with
the defender's own melds and keeps whatever leaves the lowest deadwood. No layoffs after gin. The knocker never lays off.
(When the knocker has several equally good arrangements, the first found is used; we do not pick the one that blocks layoffs.)

**Scoring.**
- Knocker has less deadwood: scores the difference.
- **Undercut**: the defender's deadwood is equal or lower: the defender scores the difference plus the undercut bonus.
- **Gin**: the gin bonus plus the defender's whole deadwood. Gin cannot be undercut.
- Bonuses: *25 / 25* (gin 25, undercut 25, box 25; default, Hoyle/Bicycle) or *20 / 10* (gin 20, undercut 10, box 20; pagat).
- **Game** ends when someone reaches 100 (or 50 for a quick game). With *Game & box bonus* on (default), the winner
  adds a 100 game bonus (200 if the loser scored nothing: a shutout, pagat's figure) and each player adds the box
  bonus for every hand they won. The player who reached the target wins.
- **Stock down to two cards**: when the player who drew the third-last stock card discards without knocking, the hand is
  void and the same dealer deals again (pagat). Otherwise the winner of a hand deals the next (pagat).

## Online play

`engine.ts` is a pure `MatchEngine`: JSON state and moves, `viewFor(state, seat)` replaces other hands and the stock with
face-down placeholders. Between hands `toMove` is -1 and the only legal move is `{ t: 'next' }` (the host deals).
