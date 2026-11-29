# FreeCell: rules as implemented

## Layout
- One 52-card deck, all face up, dealt across **8 columns** row by row (four columns of 7, four of 6).
- Four **free cells** (top left) each hold any one card. Four **foundations** (top right) are fixed by suit:
  spades, hearts, diamonds, clubs.

## Play
- **Columns:** build down in alternating colours (a red 7 on a black 8). Any card may go into an empty column.
- **Free cells:** any single card may be parked in an empty free cell, and played out again later.
- **Foundations:** build up by suit from Ace to King. Cards never come back off a foundation (as in Windows FreeCell).
- **Won** when all 52 cards are on the foundations.

## Moving several cards at once (supermoves)
Strictly only one card moves at a time; moving an ordered run is shorthand for moving it card by card through the
free cells and empty columns. So the longest run you may move in one go is

    (free cells + 1) x 2^(empty columns)

and when the destination is itself an empty column it can't be used as storage, so it is left out of the count.
Example: 2 free cells and 1 empty column allow 6 cards onto another card, but only 3 into the empty column.
The "Carry" pill shows the current limit; if a drag is refused for this reason Podrick says so.

## Automatic moves
After every move, cards that are **safe** go home on their own (they don't count as moves): Aces and 2s always;
otherwise a card goes when both foundations of the opposite colour already hold the rank below it, so no card
still in play could need to be put on it. When every column is one ordered run the rest is played out for you.

## Deal numbers
Deals are numbered 1 to 1,000,000 with the classic Microsoft FreeCell shuffle (Rosetta Code):
`seed = (seed * 214013 + 2531011) mod 2^31`, `random = seed >> 16`; the deck AC AD AH AS 2C ... KS; repeatedly take
`random mod (cards left)`, swap it with the last card, deal it, and fill the columns row by row. Tests check deals #1
and #617 card for card against the published layouts. The eight deals in the first million that cannot be won
(11982, 146692, 186216, 455889, 495505, 512118, 517776, 781948, per Solitaire Laboratory) are never dealt and
can't be chosen; the solver proves 11982, 146692 and 186216 impossible by exhausting them (in the tests).

## The solver (solver.ts)
Weighted best-first search over whole moves (single cards and supermoves), applying the same automatic moves as the
game, with a transposition table on a canonical position (cells and columns sorted). Three weightings are tried in turn
(capped at 30k / 60k / 120k positions). Every new deal is solved in a Web Worker before you see it, and the solution
replays through the real rules in the tests. In a 1,000-deal sample from the million it solved every deal, averaging
about 2,000 positions (tens of milliseconds); the slowest took about 5 s on a desktop (in the worker).
The **hint** is the next move of the solver's plan from your current position, with the reason in plain English;
if the position can no longer be won, Podrick says so and suggests undoing.

## Options and records
- **Deal no.** plays any deal by number; **Restart** returns to the start of the same deal; **Undo** is unlimited.
- Moves and time are shown; the best time is recorded under the difficulty key `standard`. Abandoning a deal
  part-way (New deal) records an abandoned game.

## Sources checked
- FreeCell rules and the Microsoft 32,000 (11982 the only unsolvable one): https://en.wikipedia.org/wiki/FreeCell
- Microsoft deal algorithm and the layouts of deals #1 and #617: https://rosettacode.org/wiki/Deal_cards_for_Freecell
- Impossible deals, 1 to 10 million, and the FAQ on solvability: https://solitairelaboratory.com/fcfaq.html
- Supermove capacity, including the empty-destination case:
  https://dev.to/skywalker_2de7de5f97df567/implementing-freecell-supermoves-capacity-rules-and-edge-cases-2012
