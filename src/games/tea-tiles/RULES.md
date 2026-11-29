# Tea Tiles: rules as implemented

Tea Tiles is a tile-matching patience in the tradition of the solitaire game played with a set of 144 tiles
(first popularised on computers as "Mahjong solitaire"; the trademarked names are not used in the app).
Everything about the tiles is original: suits of **Teacups**, **Keys** and **Quills** numbered 1 to 9 with pips,
four **weathervanes** (N, E, S, W) in place of winds, three honours (**Candle**, **Crow**, **Moon**) in place of dragons,
four flowers (Rose, Lily, Thistle, Poppy) and four seasons (Spring, Summer, Autumn, Winter).

## The set (144 tiles)
- 3 suits × 9 ranks × 4 copies = 108
- 4 weathervanes × 4 copies = 16
- 3 honours × 4 copies = 12
- 4 flowers + 4 seasons, one of each = 8

## Play
- Tiles are stacked in a layout. A tile is **free** when no tile lies on top of it (even partly) **and** it has no
  neighbour touching its left side **or** no neighbour touching its right side.
- Tap two free tiles that **match** to remove them. Identical faces match; additionally **any flower matches any
  flower** and **any season matches any season**.
- The game is won when the table is clear. If no free pair remains, the player may **Shuffle** (or Undo).

Sources checked: Wikipedia, "Mahjong solitaire" (https://en.wikipedia.org/wiki/Mahjong_solitaire): free-tile rule
(not covered, and can slide left or right), flowers/seasons group matching, the 144-tile "turtle" layout with layers of
87, 36, 16, 4 and 1 tiles; and the classic layout as shipped in the GNOME and KDE implementations (gnome-mahjongg,
KMahjongg default "turtle"). Our Tortoise layout reproduces that 87/36/16/4/1 arrangement (tested).

## Layouts (variant choices)
| Layout   | Tiles | Width (tiles) | Notes |
|----------|-------|---------------|-------|
| Pyramid  | 56    | 6             | phone-friendly |
| Bridge   | 64    | 8             | phone-friendly |
| Spire    | 72    | 6             | phone-friendly, tall |
| Tea Tray | 88    | 8             | phone-friendly |
| Tortoise | 144   | 15            | the classic; zoom slider on phones |

Smaller layouts use a random selection of whole matching pairs from the full set (so a face may appear 0, 2 or 4 times).

## Every deal is solvable
Deals are built **backwards**: starting from an empty table, pairs of positions are placed so that at the moment of
placing, both tiles would be free (supported from below, nothing on top, one side open). Two guards stop dead ends:
a row may only grow from one seed, and no placement may leave a group of unplaced side-by-side tiles without a row end
(the last of them would be trapped). A small randomised depth-first search with a work budget backs up the greedy
choice. Faces are then dealt pair-by-pair along that order, so removing the pairs in reverse order clears the table.
Tests replay that order for 40 deals per layout and also run an independent solver (depth-first search with dead-state
memo, the "all tiles of a group are free" safe move and randomised restarts) on fresh deals.

**Shuffle** re-deals only the faces still on the table, with the same backwards construction on the remaining positions,
so the table is always winnable afterwards. Shuffles are counted.

## Hints
The hint shows a free pair that keeps the table winnable: it follows the known solution while that is still valid,
otherwise asks the solver (bounded). If the solver proves the table can no longer be cleared, Podrick says so and
suggests Undo or Shuffle.

## Recorded
On a cleared table: win, layout as difficulty, time (best time per layout), counters `shuffles`, `hints`, `undos`, `cleanWins`.
