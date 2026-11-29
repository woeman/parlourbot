# Killer Sudoku: rules as implemented

## The puzzle
- A 9 x 9 sudoku grid. Every row, column and 3 x 3 box must hold the digits 1 to 9 exactly once.
- The grid is also divided into **cages**, drawn as dotted outlines with a small total in the cage's top-left
  square. The digits in a cage must **add up to that total**, and **no digit may repeat within a cage**.
- Every square belongs to exactly one cage. Cages are connected groups of squares and may cross box borders.
- The classic form prints **no digits at all**. That is what Medium, Hard and Expert do.
- **Variant choice (Easy):** to give beginners a foothold, Easy may print a few digits (at most 8). The generator
  adds them only where the basic logic would otherwise stall, choosing the square with the fewest candidates.
- Every puzzle has **exactly one** solution.

Sources checked: Wikipedia, "Killer sudoku" (rules, cage notation, the "rule of 45" / innies and outies);
the rules page of the UK *Times* killer sudoku as summarised there (no repeats within a cage). Cage sums sit in
the top-left square of each cage and cage outlines are dotted and inset, as is the printed convention.

## Generator
1. A random complete sudoku grid (the Sudoku game's generator).
2. The grid is partitioned into connected cages with no repeated digit, cage sizes drawn from a profile per
   difficulty (Easy mostly 2-3 squares; Expert up to 7). Single squares are folded into a neighbouring cage.
3. The logical solver works as far as it can. If it stalls, a strong search (full propagation at every node) looks
   for two different answers; if it finds them, a cage containing a square where they differ is **split** in two.
   If the search finds only one answer (or the search is too big), a large unfinished cage is split instead.
   Logical deductions stay valid after a split, so solving resumes where it stopped.
4. Finishing by logic alone proves uniqueness (every deduction is sound). Tests re-check every generated puzzle
   with an independent brute-force solver (sudoku masks plus cage-combination masks) or with the propagating search.
5. The finished puzzle is graded from scratch and kept only if it needs exactly the target level.

## Difficulty (logic needed)
- Level 1: naked and hidden singles, last empty square of a row/column/box, last square of a cage,
  **cage combinations** (which sets of different digits can make the total, checked against candidates).
- Level 2: **the 45 rule** with one innie or one outie in a single row/column/box; cage pointing (a digit every
  combination needs, confined to one row/column/box); pointing pairs, box-line reduction, naked/hidden pairs.
- Level 3: the 45 rule over two or three adjacent rows/columns or two boxes, and with two or three left-over
  squares (a "virtual cage"); naked/hidden triples, X-Wing, XY-Wing.
- Easy = level 1 (with up to 8 printed digits), Medium = level 2, Hard = level 3,
  Expert = level 3 needed at least twice, with the largest cages. Puzzles needing more than level 3 are rejected,
  so a logical hint always exists.

## Interface
- Tap a square, then a digit (or type 1-9). Notes (N) for pencil marks. Writing a digit tidies pencil marks in its
  row, column, box and cage. Erase, Undo (U / Ctrl+Z), and Mistakes (red for digits that disagree with the answer;
  on by default at Easy).
- Selecting a square shades its cage and highlights the cage outline.
- **Combination helper:** lists every set of different digits that makes the selected cage's total in that many
  squares; sets that don't contain the digits already placed are struck through; shows what is still needed.
- **Hint:** wrong digits first; otherwise the simplest next deduction, named and explained in plain English
  (e.g. "The 45 rule. Row 3 adds up to 45. The cages wholly inside make 38, so the one square left over ... must be 7."),
  with the squares and cages highlighted. Eliminations from hints tidy matching pencil marks.
- The game in progress is saved and restored. A win records difficulty and time.
