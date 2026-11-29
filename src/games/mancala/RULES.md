# Mancala (Kalah): rules as implemented

Checked against: Wikipedia, "Kalah" (https://en.wikipedia.org/wiki/Kalah), which gives the standard rules,
the common variations and the solved results.

## Board
- Two rows of six houses and a store (kalah) at each end. Each player owns the six houses nearest them and the
  store to their right.
- Each house starts with 4 seeds by default. New game offers 3, 4, 5 or 6 (Kalah(6,3) to Kalah(6,6)).
- The player who sows first is seat 0 ("you" by default, or "South" in pass and play).

## A turn
- Pick up every seed in one of your non-empty houses and sow them one by one, counter-clockwise, into the
  following houses and your own store. Your opponent's store is skipped.
- Extra turn: if the last seed lands in your store, you move again (no limit on chains).
- Capture: if the last seed lands in an empty house on your side and the house directly opposite holds seeds,
  that last seed and all the opposite seeds go to your store. If the opposite house is empty, nothing is captured
  (standard rule).
- House rule offered in New game ("empty capture", listed on Wikipedia as a variation): the last seed is captured
  into your store even when the opposite house is empty.

## End of the game
- The game ends as soon as either player has no seeds left in their six houses (checked after every sowing).
- Each player then moves the seeds left in their own houses into their own store ("the other player moves all
  remaining seeds to their store").
- More seeds in store wins; equal stores is a draw.

## Notes
- Kalah(6,4) to (6,6) are solved first-player wins under perfect play (4 seeds: by 8). The top bot plays near-perfectly
  but does not use the solution tables.

## Bot notes
- Negamax alpha-beta, iterative deepening, in a Web Worker. Extra turns keep the same side to move without using
  depth, so chains of free turns are searched fully. Move ordering: extra turns, then captures, then houses near
  the store. Evaluation: store difference plus a quarter point per seed on your side. A line that empties a side is
  scored exactly (with the end sweep) and preferred over any heuristic score.
- Levels: Little Wren (1 ply, 45 % random) ~600; Aunt Hester (2 ply, noisy) ~1000; Mr Sallow (5 ply) ~1350;
  The Bursar (up to 9 ply, 400 ms) ~1700; The Seed Merchant (deepens for 1 s, usually to the end of the game in the
  later middlegame) ~2050. Ratings are rough estimates on the app's Glicko scale.
