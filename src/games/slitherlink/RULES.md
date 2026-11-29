# Slitherlink: rules as implemented

## The puzzle
- A rectangular lattice of dots. Some squares hold a number 0-3.
- Draw lines between neighbouring dots to make **a single closed loop**, with **no branches and no crossings**
  (every dot has 0 or 2 lines).
- Each number says **how many of its four sides** the loop uses. Blank squares can have any number.
- Every puzzle has exactly one solution.

Sources checked: Wikipedia, "Slitherlink" (rules as published by Nikoli; solving techniques such as 0s, corner 3s,
adjacent and diagonal 3s, and the "loop can't close early" rule).

## Generator
- Grows a random blob of squares (connected, no holes, no pinch points where two squares touch only at a corner),
  so its outline is one simple loop. Every square gets its count, then numbers are removed in random order while
  the logical solver can still finish the puzzle. Finishing by sound deductions alone proves uniqueness; tests
  re-check every generated puzzle with an independent brute-force loop counter.
- Easy keeps at least half the numbers, Medium about 40%, Hard and Expert down to about 30%.
- Sizes: Easy 5 x 5, Medium 7 x 7, Hard 8 x 8, Expert 10 x 10 (fits a phone).

## Difficulty (deduction depth)
- Level 1: counting at a number (a 0, a satisfied number, a number that needs every edge left, "3 next to 0")
  and at a dot (no dead ends, no branches, the line must go on).
- Level 2: "loop can't close early", and the corner rule: checking every way the four corner dots of one number
  can be legal (corner 1, corner 3, a line running into a 3, a 1 in a blocked corner, ...).
- Level 3: two neighbouring numbers together (orthogonal or diagonal), e.g. two 3s side by side.
- Level 4: "try it and see": assume an edge, follow levels 1-2, find a contradiction.
- Easy and Medium = solvable with levels 1-2; Hard needs level 3; Expert needs level 4.

## Interface
- Tap an edge: line, then cross (no line), then clear. Drag to draw several lines (a drag that starts on a line
  rubs out). Long-press or right-click puts a cross.
- Satisfied numbers fade (a 0 fades once all four edges are crossed); numbers with too many lines turn red;
  a dot with a branch turns red. Undo (U / Ctrl+Z), Clear.
- **Hint:** wrong marks first; then the next deduction with its pattern name, shown as ghost lines and crosses on
  the board with the numbers involved highlighted.
- Saved and restored; a win records difficulty and time.
