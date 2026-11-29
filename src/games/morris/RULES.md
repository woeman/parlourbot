# Nine Men's Morris: rules as implemented

Checked against: Wikipedia, "Nine men's morris" (https://en.wikipedia.org/wiki/Nine_men%27s_morris), the
Yucata.de rules page (https://www.yucata.de/en/Rules/Morris) and the Chess Programming Wiki
(https://www.chessprogramming.org/Nine_Men%27s_Morris).

## Board and men
- 24 points on three concentric squares joined at their midpoints (32 lines). 16 possible mills: the 8 sides of
  the squares and the 8 half-lines across the middle.
- Each player has nine men. Light (seat 0) moves first.

## Phases
1. Placing: players alternately place one man from hand on any empty point until all eighteen are placed.
2. Moving: a turn moves one of your men along a line to an adjacent empty point. No jumping.
3. Flying: a player with exactly three men left (and none in hand) may move a man to any empty point. Wikipedia notes
   some sources treat flying as a variant, so New game has a switch for it (on by default).

## Mills
- Forming a mill (three of your men in a line), by placing or moving, lets you remove one opponent man at once.
  In the app the removal is part of the same move (one JSON move: from, to, remove).
- You may not remove a man that stands in a mill unless every one of the opponent's men is in a mill.
- One move that forms two mills at once still removes only one man (Yucata rule; Wikipedia gives no rule).
- Opening a mill and closing it again later forms a new mill each time.

## Winning and losing
- A player loses when reduced to two men (counting men still in hand during placing) or when they have no legal move
  on their turn.

## Draws (house rules, documented because the sources give none)
- Threefold repetition: once all men are placed, the same position with the same player to move occurring three
  times is a draw. A removal clears the repetition record (the position can never return).
- 50 moves without a mill: once all men are placed, 50 consecutive moves (both players counted) with no mill is a draw.
- With perfect play the game is a draw (Gasser, 1993).

## Bot notes
- Negamax alpha-beta with make/unmake on a typed array, iterative deepening, captures first, a short captures-only
  quiescence search at the horizon (so a mill about to close is never missed), in a Web Worker.
- Evaluation: men (board + hand) x120, closed mills, open twos (two men and an empty third in a mill line),
  mobility and blocked men once a side has finished placing (flying sides skip mobility). Wins are scored by distance.
- Levels: Young Tobias (1 ply, 50 % random, often blind to mills) ~600; Mrs Prickett (2 ply) ~1000; Sergeant Hobb
  (3 ply) ~1350; Canon Mortlake (deepens for 450 ms, at least 4 ply) ~1700; The Miller (1.1 s, at least 5 ply) ~2000. Ratings are rough estimates.
