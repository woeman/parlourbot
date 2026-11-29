# Dominoes: rules as implemented

Double-six set (28 tiles, 168 pips). 2 to 4 players: you and bots, all at one chosen level.

Sources checked: pagat.com, "Block Game" (https://www.pagat.com/tile/wdom/block.html),
"Draw Game" (https://www.pagat.com/tile/wdom/draw.html) and "Muggins / All Fives"
(https://www.pagat.com/tile/wdom/muggins.html). Where pagat lists variants, the choice made is noted.

## Common to all three games

- **Deal.** Block and All Fives: 7 tiles each for 2 players, 5 each for 3 or 4 (pagat). Draw game:
  7 each for 2 or 3 players, 6 each for 4 (pagat). The rest are the boneyard (face down).
- **Who sets first.** First hand: the player holding the highest double must set (lead) it
  (one of pagat's listed variants; the usual family rule). If nobody holds a double, the heaviest tile
  sets. Later hands: Block and Draw, the lead passes to the left of the previous leader (pagat);
  All Fives, the winner of the previous hand leads (pagat), or the next player round after a tied
  blocked hand. Any tile may be led in later hands.
- **Play.** On your turn place one tile so that one of its halves matches an open end. Doubles are laid
  crosswise. A tile that fits must be played (you may not pass or draw when you can play).
- **End of a hand.** A hand ends when someone plays their last tile ("domino") or nobody can play
  (blocked: every player passes in turn with the board unchanged).
- **Hand scoring (Block, Draw).** The player who went out scores the pips left in all other hands.
  In a blocked game the player with the fewest pips wins the hand and scores the other players' pips
  **minus their own** (pagat). If two or more tie for fewest, nobody scores.
- **Game.** First to the target wins. Full length uses pagat's targets: 100 for two players, 61 for three
  or four (Block, Draw); All Fives 250 for two, 200 for three or four. "Short" games use 50 (Block, Draw)
  and 100 (All Fives). The target is checked when a hand ends. If two players tie for the top score at or
  above the target, another hand is played.

## The Block game
No drawing. The undealt tiles are out of play ("not used"). If you cannot play, you pass.

## The Draw game
If you cannot play you must draw from the boneyard, one tile at a time, until a tile fits. The last two
tiles in the boneyard are never drawn (pagat); with only two left, a player who cannot play passes.
Simplification: pagat also allows drawing when you could play; here you draw only when stuck.

## All Fives (Muggins)
- Draw from the boneyard until a tile fits; you may draw the boneyard empty (pagat), then pass.
- **Spinner.** The first double played is the spinner. (Pagat's Muggins page plays doubles without
  spinners; the spinner is the common American "All Fives" / "Fives" rule and was asked for.) Once both
  of its long sides have tiles, its two short sides open too, so there can be four open ends. If the first
  double is played on an end of the line, the layout is re-drawn around it.
- **Counting the ends.** After each play, add the open ends. A double at an end counts both halves. The
  spinner counts both halves until both of its long sides have been played on; after that it does not
  count, and its short sides count only once they have a tile. If the total is a multiple of 5 (5, 10, 15,
  20...) the player who just played scores it at once. Scoring is automatic (no "Muggins" calling).
- **End of the hand.** The player who goes out scores the other players' pips, rounded to the nearest
  5 (e.g. 7 -> 5, 8 -> 10). Blocked: fewest pips wins the others' pips minus their own, rounded to 5;
  a tie scores nothing.

## Bots
- **Beginners (~800):** play the first tile in hand that fits (occasionally miss a winning last tile).
- **Club regulars (~1150):** shed heavy tiles and doubles, keep a spread of numbers, take All Fives points.
- **The old guard (~1500):** count tiles played, remember which numbers each player has passed on,
  estimate the chance the next player is shut out, weigh the All Fives points it scores against what the
  next player is likely to score back, and dump pips. Simulations (300 games each, target 100 / 150):
  expert beats regular 71–83% and beginner 94–99% heads-up.

Bots receive only `viewFor(state, seat)`: other hands and the boneyard are redacted to hidden tiles.
Rated results are recorded against the bots' level rating (`rd: 60`).
