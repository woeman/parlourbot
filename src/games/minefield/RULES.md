# Minefield: rules as implemented

An original game in the classic mine-clearing style.

Sources checked (2026-11-29): Wikipedia, "Minesweeper (video game)",
https://en.wikipedia.org/wiki/Minesweeper_(video_game): numbers count mines vertically, horizontally and
diagonally adjacent; a 0 opens its neighbours; flags by right-click; mine count = mines − flags; chording
opens neighbours when the flag count matches the number; Beginner usually 9×9 (or 8×8) with 10, Intermediate
16×16 with 40, Expert 30×16 with 99; custom sizes; some versions guarantee the first click (and its
neighbours) safe. The no-guess generator idea follows Simon Tatham's "Mines" (Portable Puzzle Collection),
from memory of its documentation rather than a fresh check.

## Play
- Open (dig) a covered square. A number shows how many mines touch it, diagonals included. A blank (0)
  opens all its neighbours automatically (cascade).
- Flag a square you are sure hides a mine: long-press (touch), right-click (mouse), F key, or switch the
  Dig/Flag toggle so taps plant flags.
- **Chord**: tap (or middle-click, or long-press) an opened number whose flags already equal its number:
  all its other covered neighbours open. A wrong flag there can set off a mine, as in the classic game.
- Mine counter = mines − flags. The timer starts on the first tap.
- Win: every safe square opened (remaining mines are flagged for you). Lose: open a mine.
- Keyboard: arrows move, Enter/Space dig (or chord), F flag.

## Levels
Beginner 9×9 / 10, Intermediate ("Medium") 16×16 / 40, Expert 30×16 / 99 (shown 16×30 on a portrait
phone), Custom 5–30 × 5–30 with up to 22% mines.

## No-guess guarantee
The mines are placed after the first tap. The first tap and its eight neighbours are always clear, so the
first tap opens an area. The board is accepted only if the solver in `engine.ts` clears every safe square
from that start using logic alone:
1. single-number rules (a satisfied number's other neighbours are safe; a number needing all its covered
   neighbours makes them all mines);
2. pair / subset reasoning between two overlapping numbers (bounds on mines in the shared squares);
3. exhaustive enumeration of each frontier region combined with the global mine count (also covers "all
   remaining squares are mines/safe").
Each rule only claims what holds in every consistent layout (checked by brute force in the tests), so a
player never has to guess. If a random layout gets stuck, a mine on the stuck frontier is moved elsewhere
and the board is re-checked (local repair), restarting from a fresh layout every 60 tries.
Expert takes a few milliseconds (worst seen ~25 ms), so no Web Worker is needed.

## Hints
The lightbulb runs the same solver on what you can see (opened squares only) and highlights the first
square you have not yet dealt with: a safe square or a certain mine, naming the reasoning (single number,
overlapping numbers, counting mines, or trying every arrangement). A mistaken flag is pointed out first.

## Records
`ctx.record({ outcome, difficulty: level id, timeMs, counters: { hints, cleanWins } })`; best time per difficulty.
In-progress games are saved and restored.
