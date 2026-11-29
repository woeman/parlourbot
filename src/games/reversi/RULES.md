# Reversi: rules as implemented

Checked against: Wikipedia, "Reversi" (https://en.wikipedia.org/wiki/Reversi), which describes the modern
standard game and its tournament rules. The trademarked commercial name for this game is deliberately not used
anywhere in the app.

## Board and start
- 8 x 8 board. Columns a to h left to right, rows 1 to 8 top to bottom (the usual notation).
- Standard start: light discs on d4 and e5, dark discs on e4 and d5 (the diagonal start).
- Dark moves first. In the app, seat 0 is dark.

## Moves
- A move places one disc of your colour on an empty square so that at least one straight line
  (horizontal, vertical or diagonal) of opponent discs is bracketed between the new disc and another of your discs.
- Every bracketed line in every direction is flipped. Discs are flipped only by the move just made, not by chains.
- A move that flips nothing is illegal.

## Passing and the end
- If you have no legal move you must pass; the opponent moves again. Passing is not allowed when a move exists.
  The engine records the pass automatically (shown to the player) so the side to move always has a legal move.
- The game ends when neither player can move (normally because the board is full).
- Most discs wins; equal counts is a draw. The result dialog shows the disc counts.

## Bot notes
- Search: negamax alpha-beta on a mailbox board with make/unmake and iterative deepening, in a Web Worker.
- Evaluation: classic square weights (corner +120, X-square -40), with X/C penalties cancelled once the corner
  is taken; mobility; frontier discs; edge discs anchored to owned corners; corners; disc count late.
- Endgame: exact solver of the final disc difference (empty squares go to the winner, as in tournament scoring),
  with fastest-first ordering and quadrant parity. Measured in Node: 12 empties about 30 ms, 14 about 100 ms,
  16 about 350 ms (max 660 ms).
- Levels: Pip (greedy, most flips now, 40 % random) ~600; Miss Thimble (2 ply, noisy) ~1000; Mr Crowe (4 ply,
  exact at 8 empties) ~1350; The Vicar (iterative deepening 450 ms, exact at 12) ~1700; Widow Ashgrove
  (1.1 s, exact at 16) ~2050. Ratings are rough estimates on the app's Glicko scale, not federation ratings.
