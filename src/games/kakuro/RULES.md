# Kakuro: rules as implemented

## The puzzle
- A square grid of black and white squares. The top row and left column are always black.
- A **run** is a line of two or more white squares going across or down, bounded by black squares or the edge.
- A black square at the start of a run is a clue square, split by a diagonal. The number in its **top-right**
  half is the total of the run going **across** to its right. The number in its **bottom-left** half is the total
  of the run going **down** below it.
- Fill every white square with a digit **1 to 9** so that each run adds up to its clue, and **no digit is repeated
  within a run**. (A digit may repeat in the same row or column if it is in different runs.)
- Every white square belongs to exactly one across run and one down run, each 2–9 squares long.
- The pattern of black squares has 180-degree rotational symmetry and the white squares are all connected.
- Every puzzle has **exactly one** solution, checked by a solver that propagates run-combination sets (with an
  exact check of which digits can fit each square of a run) and branches until it finds a second solution.

## Interface
- Tap a white square, then a digit (or type 1–9). Notes, Erase, Undo, Mistakes and arrow keys work as in Sudoku.
  Writing a digit removes it from the pencil marks in the same two runs.
- The selected square's across and down runs are shaded and their clues turn gold.
- The **combination helper** lists every set of different digits that makes each selected run's total with its
  number of squares. Sets that cannot include the digits already written are struck through, and it shows what
  is left to make.
- With Mistakes off, a digit that breaks a run (a repeat, or a total that is already too big) is tinted.
- **Hint**: wrong digits first; otherwise Podrick finds the next square that can be worked out and explains it
  through its runs (for example "a 2-square run adding up to 3 must be 1 and 2").
- Completing a run correctly makes it ripple. Timer, save/restore and recording work as in Sudoku.

## Generation and difficulty
1. A symmetric black/white pattern is drawn and repaired until there are no 1-square runs or over-long runs.
2. Digits are filled in with no repeats in any run, nudged towards telling sums.
3. Hill-climbing changes or swaps digits until the clues pin down every square. Hard and Expert may stop with a
   few squares still open to simple propagation, as long as the puzzle stays unique.
4. The grader (single combinations, last square, no repeats, crossings, only-place, combinations that fit, exact
   fitting, then a one-step "what if") must solve it at the target level.

| Level | Grid (including clue row/column) | Longest run | Logic |
|---|---|---|---|
| Easy | 7 x 7 | 4 | combinations, crossings, only-place |
| Medium | 9 x 9 | 5 | + combinations that fit, sometimes exact fitting |
| Hard | 10 x 10 | 6 | exact fitting of runs needed |
| Expert | 11 x 11 | 7 | exact fitting, occasionally "what if" |

Expert stays at 11 x 11 so each square is still about 33 px on a 390 px phone, without pinch-zoom.

## Sources checked
- Wikipedia, "Kakuro": https://en.wikipedia.org/wiki/Kakuro (rules, clue layout, uniqueness convention).
- Grandmaster Puzzles, "Kakuro Rules and Info": https://www.gmpuzzles.com/blog/?p=6007 (rule wording, no repeats in a sum).
- S. Gupta, "How to solve Kakuro": https://theory.tifr.res.in/~sgupta/kakuro/algo.html (combination-based solving).
