# Backgammon: rules as implemented

Sources checked: US Backgammon Federation rules (usbgf.org, "Rules of Backgammon"), bkgm.com
"Rules of Backgammon" (Tom Keith), and Wikipedia "Backgammon" (rules, doubling cube, Crawford, Jacoby).

## Setup and movement
- Each side has 15 checkers: 2 on its 24 point, 5 on 13, 3 on 8, 5 on 6 (each player numbers points from their own home board: 1 is deepest).
- **Opening roll:** each player rolls one die. Ties are rerolled. The higher die moves first, playing *both* opening dice as its first roll.
- Each die is a separate move. A checker may land on any point not held by two or more opposing checkers.
- **Doubles** are played four times.
- **Must use both dice** if any legal sequence allows it. If only one die can be used, the **larger** must be played when either could be. If neither, the turn is lost.
  (Implemented by generating every sequence, keeping only those using the maximum number of dice, then applying the larger-die rule. See `core.ts: genPlays`.)
- **Hitting:** landing on a single opposing checker (a blot) sends it to the bar.
- **Bar:** a player with checkers on the bar must enter them all (into the opponent's home board, point 25 − die) before moving anything else.
- **Bearing off:** only once all 15 checkers are in the home board. A die removes a checker from the matching point; a higher die may bear off from the highest occupied point if no checker sits on a higher point; otherwise a legal move inside the board must be made.

## Scoring
- Single game: 1 × cube. **Gammon** (loser has borne off none): 2 × cube. **Backgammon** (loser has borne off none and still has a checker on the bar or in the winner's home board): 3 × cube.
- **Resigning** concedes the game as it stands (gammon or backgammon if the resigner would currently lose one).

## Doubling cube
- Starts in the middle at 1 (shown as 64). Before rolling, a player who owns the cube (or anyone while it is centred) may double.
- The opponent **takes** (cube doubles, ownership passes to them; only they may redouble) or **drops** (concedes the current cube value).
- **Jacoby rule** (optional, money/single games only, on by default): gammons and backgammons count as single games unless the cube has been turned.
- No beavers, no automatic doubles.

## Matches (to 3, 5 or 7)
- Games are played until a player reaches the match length; points past the target do not matter.
- **Crawford rule:** the first time a player reaches one point short of the match ("1-away"), the next game is the Crawford game: no doubling. Doubling resumes afterwards ("post-Crawford").
- Doubling when the doubler already wins the match with the current cube value is disallowed as pointless (e.g. the leader at 1-away post-Crawford).

## Online seam
- Dice are not part of a player's move: when dice are needed the engine waits (`toMove = -1`, phase `opening` / `chance`) and the host applies `{t:'opening'|'dice', dice}` from `chanceMove()`. A future relay generates rolls server-side.

## Error rate (Records page)
- After each of your checker plays against a bot, all legal plays are ranked by the neural net at 0-ply and the best five (plus yours) re-scored at 1-ply (21 replies each). Loss = best equity − your play's equity, in cubeless points per unit cube (money), or normalised match-winning chances in a match (MWC scaled so a single game at the current cube is ±1).
- Cube actions (double, take, drop, and "no double" when doubling was right or within 0.05) are scored with a Janowski cubeful model (cube efficiency 0.68 money, 0.6 match) over 1-ply pre-roll probabilities.
- `movesChecked` counts scored decisions; `errors` counts losses > **0.04**; `blunders` > **0.10**; `equityLost` is the sum in millipoints. Error rate = errors / movesChecked.
