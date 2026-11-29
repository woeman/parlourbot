# Solitaire (Klondike): rules as implemented

## Layout
- One 52-card deck. Seven tableau piles get 1 to 7 cards, dealt row by row; the top card of each pile is face up.
- The other 24 cards form the **stock**. Four empty **foundations** sit at the top right.

## Play
- **Tableau:** build down in alternating colours (a red 7 on a black 8). Any face-up run moves as a unit.
  When a face-down card is uncovered, it turns face up.
- **Empty pile:** only a King, or a run headed by a King, may go there.
- **Foundations:** each one is built up in a single suit from Ace to King. Any Ace may start any empty foundation.
  The top card of a foundation may be moved back onto the tableau.
- **Stock:** tap it to turn 1 card (Draw one) or 3 cards (Draw three) onto the waste. Only the top waste card plays.
  When the stock is empty, tap it to turn the waste back over in the same order.
- **Redeals:** unlimited in both modes. (Microsoft Solitaire's standard mode also allows unlimited passes and
  charges points for them instead; GNOME Aisleriot's Klondike limits passes in some variants. We follow Microsoft.)
- **Won** when all 52 cards are on the foundations. Once every tableau card is face up, the game finishes itself.

## Scoring (Microsoft "Standard" scoring)
| Action | Points |
|---|---|
| Card to a foundation (from waste or tableau) | +10 |
| Waste card to tableau | +5 |
| Turning over a tableau card | +5 |
| Foundation card back to tableau | -15 |
| Recycling the waste, Draw one | -100 each time |
| Recycling the waste, Draw three | -20 each time from the 3rd recycle (after three passes) |
| Time (timed game) | -2 per 10 seconds, applied at the end |
| Time bonus on a win | 700,000 / seconds, only if the game took more than 30 seconds |

The score never goes below 0. The score shown during play excludes the time terms; the final score adds both.
Undo is unlimited and restores the score with the position. Vegas scoring is not offered.

## Options
- **Draw one / Draw three:** recorded as the difficulty (`draw1`, `draw3`) for best times and scores.
- **Winnable deals (Draw one only):** the deal is checked with a solver (`solver.ts`) before you see it. With draw-one
  and unlimited passes, every stock card can be reached, so the solver treats the stock as a set. That is exact for draw one.
  Depth-first search with forced safe foundation moves, pruning and a transposition table, capped at 30,000 positions per deal.
  Deals that hit the cap are skipped. Seeds step forward until a deal solves, and the deal number shown (#seed) always
  reproduces the same deal ("Same deal again"). It runs in a Web Worker.
- **Random:** any shuffle. Roughly 80% of draw-one deals can be won; many fewer in draw three.

## Controls
Tap a card to send it to its best place: foundation first, then a matching tableau pile, then an empty pile for a King.
Because the foundation comes first, a quick double tap sends a card home. Drag works with mouse or touch.
Keyboard: Tab to a card and Enter; D draws; U or Ctrl+Z undoes. The lightbulb hint prefers uncovering hidden cards,
then foundation moves, then waste plays, then drawing.

## Sources checked
- Klondike rules and Windows standard scoring table: https://cards.fandom.com/wiki/Klondike
- Microsoft Solitaire help, "Keeping score" (recycle penalties -100 / -20, Vegas): https://documentation.help/Solitaire/sol28bz.htm
- GNOME Aisleriot Klondike rules (kings to spaces, foundations, redeal variants): https://help.gnome.org/users/aisleriot/stable/Klondike.html.en
- Microsoft Solitaire overview (draw one / three, standard and Vegas): https://en.wikipedia.org/wiki/Microsoft_Solitaire
