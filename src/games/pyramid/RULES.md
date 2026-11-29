# Pyramid: rules as implemented

## Layout
- One 52-card deck. 28 cards make a **pyramid** of 7 rows (1 card at the top, 7 at the bottom), all face up,
  each card overlapped by the two below it.
- The other 24 cards are the face-down **stock**.

## Play
- Cards count at face value; Ace = 1, Jack = 11, Queen = 12, King = 13. Suits don't matter.
- Remove any **two available cards that total 13** (A+Q, 2+J, 3+10, 4+9, 5+8, 6+7). A **King** is removed alone.
- A pyramid card is **available** only when both cards covering it have gone.
- Tap the stock to turn its top card face up onto the **draw** spot; the card already there moves onto the **waste**.
  The draw card and the top card of the waste are both available, so they can pair with each other or with the pyramid.
- **Redeals:** when the stock is empty, tap it to turn the waste back over. **Three passes in all (two redeals)**.
  The cards come round in the same order each time.
- **Won** when the pyramid is cleared. Lost when no pair, King, turn or redeal is left.

## Variant choices
Rules differ widely between books. We follow the common modern computer version (as in PySol's Pyramid and the
usual "draw card plus waste" layout): two redeals, draw card and waste top both playable, and the game won when the
pyramid itself is cleared (what Wikipedia calls the relaxed goal; the strict goal also needs the whole stock used,
and wins only about 1 time in 50). A card may not pair with a card that covers it.

## Scoring (our own; there is no single standard)
| Action | Points |
|---|---|
| Pyramid card removed | 5 |
| Stock or waste card removed | 2 |
| Clearing the pyramid | 100 |
| Each redeal left unused at the win | 50 |
Best scores are kept separately for Solvable and Random deals. Undo is unlimited and restores the score.

## Solvable deals
With **Solvable** on, each deal is proven clearable by `solver.ts` before you see it: a depth-first search over the
compact state (which pyramid and stock cards are gone, the stock position, the pass), with a visited set, Kings taken
at once (always safe), and a dead-end test (a pyramid card with no partner of the right rank left that could ever meet
it, i.e. outside the cards above and below it). It runs in a Web Worker, stepping deal numbers forward until a deal
solves within 60,000 positions. In a 500-deal sample at least 67% were clearable under these rules; most deals the solver
gives up on turn out to be impossible when searched to the end. Solutions are replayed through the real rules in the
tests. The **hint** is the next move of that plan from your position (or a sensible move when the plan runs out),
and says why: "six plus seven makes 13".

## Sources checked
- Pyramid rules, Kings alone, draw and waste, redeal variants, relaxed vs strict goal: https://en.wikipedia.org/wiki/Pyramid_(solitaire)
- PySol Pyramid (one deck, two redeals, pairs to 13, Kings alone): https://pysolfc.sourceforge.io/doc/rules/pyramid.html
