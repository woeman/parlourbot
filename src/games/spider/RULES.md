# Spider: rules as implemented

## Layout
- Two decks (104 cards). **1 suit:** eight sets of spades. **2 suits:** spades and hearts. **4 suits:** two full decks.
- 54 cards are dealt round ten piles: the first four piles get 6 cards and the other six get 5. Only the top card is face up.
- The remaining 50 cards are the **stock**: five deals of ten.

## Play
- Build down by rank on any pile, in any suit (a 9 on any 10).
- Only a run of **one suit** in descending order may be moved as a unit. A mixed-suit run must be taken apart.
- Any card or valid run may go into an empty pile.
- When a face-down card is uncovered, it turns face up.
- **Dealing:** tap the stock to put one card face up on every pile. You may deal only when **no pile is empty**.
- A full **King-to-Ace run of one suit** is removed to the foundation at once, whether it was finished by a move or by a deal.
- **Won** when all eight runs are complete. There are no redeals.

## Scoring (Microsoft Spider Solitaire)
- Start at 500.
- Each move costs 1 point; a deal from the stock counts as a move.
- Each undo costs 1 more point. The undone move's point is not refunded.
- Each completed suit earns 100.
- So a won game scores 500 + 800 - (moves + undos).

## Difficulty and records
Wins are recorded with time and score under difficulty `one`, `two` or `four` (suits). Starting a new deal mid-game
records an abandoned game. The deal is seeded; "Same deal again" replays it.

## Controls
Tap a card to move it, with everything on it, to the best pile: a same-suit card first, then any card one higher,
then an empty pile. You can also drag with mouse or touch. Tapping a card inside a mixed run shakes it: it can't move.
D deals; U or Ctrl+Z undoes. The lightbulb prefers completing a suit, building same-suit runs and uncovering cards.
While the stock lasts, it prefers dealing to aimless shuffles. It never suggests returning to a position you have already seen.

## Sources checked
- Spider (solitaire), rules and initial deal (6/5 piles, dealing only when no pile is empty, in-suit runs): https://en.wikipedia.org/wiki/Spider_(solitaire)
- Microsoft Spider Solitaire scoring (500 start, -1 per move, -1 per undo, +100 per completed suit), difficulty by suits: https://en.wikipedia.org/wiki/Microsoft_Spider_Solitaire
- GNOME Aisleriot Spider rules (same deal and move rules; it gives the six-card piles to piles 1, 4, 7 and 10 and scores differently): https://help.gnome.org/users/aisleriot/stable/Spider.html.en
