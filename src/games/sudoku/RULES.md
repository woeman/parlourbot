# Sudoku: rules as implemented

## The puzzle
- A 9 x 9 grid, divided into nine 3 x 3 boxes by thicker lines.
- Some squares start filled in (the *givens*, in black ink). They cannot be changed.
- Fill every empty square with a digit 1 to 9 so that **every row, every column and every 3 x 3 box contains
  each digit exactly once**.
- Every puzzle has **exactly one** solution. The generator checks this with a bitmask backtracking solver that
  stops as soon as it finds a second solution.
- The puzzle is solved when every square matches that solution.

## Interface
- Tap a square, then a digit on the pad (or type 1–9). Player digits are written in pen blue.
- **Notes** (or the N key) switches the pad to pencil marks: small grey candidates. Writing a digit in ink removes
  that digit from the pencil marks in the same row, column and box.
- **Erase** (Backspace / Delete) clears a square's digit, or its pencil marks if it has no digit.
- **Undo** (U or Ctrl+Z) takes back the last move.
- **Mistakes** shows digits that disagree with the solution in red. It starts on for Easy and off for the others.
- The selected square's row, column and box are shaded, and so is every square with the same digit.
- Arrow keys move the selection on a keyboard.
- **Hint** (the lightbulb): if any digit is wrong, Podrick points it out first. Otherwise he gives the simplest next
  logical step from the grader, names the technique, explains it and highlights the squares. When a hint
  removes candidates, matching pencil marks are tidied away.
- A timer runs while you play; a game in progress is saved and restored. A win is recorded with its difficulty
  and time.

## Difficulty (graded by a human-style logical solver)
The grader applies the simplest technique that makes progress, repeatedly. A puzzle's level is the hardest
technique it *needs*. Generated puzzles are graded at exactly the level asked for, and every puzzle can be
finished by the grader, so a hint is always available.

| Level | Techniques that may be needed | Clues |
|---|---|---|
| Easy | last square in a unit, hidden single, naked single | 36–42 |
| Medium | + pointing pair/triple, box-line reduction, naked pair, hidden pair | 30–35 |
| Hard | + naked/hidden triple, X-Wing, XY-Wing, naked/hidden quad | 26–31 |
| Expert | + Swordfish, XYZ-Wing, simple colouring, XY-Chain, Jellyfish | 22–28 |

Givens are placed with 180-degree rotational symmetry, as in most published puzzles. Puzzles are generated
from a seed, so the same seed and difficulty always give the same puzzle.

## Sources checked
- Wikipedia, "Sudoku": https://en.wikipedia.org/wiki/Sudoku (the one rule; uniqueness convention; symmetry).
- KrazyDad, "An Index of Sudoku Strategies": https://krazydad.com/sudokustrategy (technique names and order).
- Angus Johnson, Sudoku hints: https://angusj.com/sudoku/hints.php (singles, locked candidates, subsets, fish, wings).
- Dalhousie Sudoku Helper strategies: https://www.mscs.dal.ca/~jpg/sudoku/strategies.html (colouring, chains).
