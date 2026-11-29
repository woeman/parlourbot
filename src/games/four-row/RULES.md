# Four in a Row, as implemented

The classic vertical four-in-a-row game (described generically on Wikipedia under "Connect-four type games"
and in John Tromp's and Pascal Pons' published solver work).

- Board: 7 columns x 6 rows, standing upright. Two players: Claret (first) and Ochre (second).
- Players take turns dropping one disc into a column that is not full; it falls to the lowest empty hole.
- The first player to make **four in a row** of their colour horizontally, vertically or diagonally wins.
  Longer lines also win (all cells of the line are highlighted).
- If all 42 holes fill with no four, the game is a draw.
- Solved result: with perfect play the first player wins, and only by opening in the centre column.
  Our solver confirms the centre opening: after 1. centre, the second player is lost (weak solve,
  about 1.8 billion positions, ~15 minutes in Node; run `FOUR_ROW_FULL=1 npx vitest run src/games/four-row`).
- Resigning loses (and leaving a rated game early counts as a loss). Undo exists only in unrated games and pass-and-play.

Colour-blind support: ochre discs carry an engraved quatrefoil; claret discs are plain with a ring.
