# Ribbons: rules as implemented

Ribbons is Parlour Bot's own take on the classic path-joining puzzle known as **Numberlink**
(published by Nikoli; popular in many app versions). We use coloured dots with shape marks
instead of numbers.

## Rules

1. The board is a square grid. Some squares hold coloured dots, exactly two of each colour.
2. Join each pair of same-coloured dots with a **ribbon**: a path through orthogonally adjacent
   squares (up, down, left, right; never diagonally).
3. Ribbons may **not cross** and may **not branch**. Each square holds at most one ribbon.
4. A dot is always the end of its ribbon, never the middle.
5. The puzzle is solved when **every pair is joined and every square is covered**.

## Guarantees in this implementation

- **Exactly one solution.** Every puzzle (generated, and the fixed tutorial puzzle) is checked by an
  exhaustive search that counts solutions to two, under rules 1–5. Puzzles with zero, two or more
  solutions, or where the search exceeded its node budget, are thrown away. The solver is tested
  against a no-pruning brute-force counter on hundreds of boards.
- **No U-turns or self-hugs in the intended solution.** Wikipedia notes that some versions forbid
  U-turns because such a path could be shortened. Our generator goes further: no ribbon in the
  stored solution ever touches itself (so there is no 2x2 block of one colour). The uniqueness
  check still counts *all* solutions, including ones with U-turns, so the player never needs to
  know about this convention.
- At most one ribbon of length 2 per puzzle. Sizes: Easy 5x5, Medium 7x7, Hard 9x9, Expert 11x11.

## Interface

- Drag from a dot, or from the loose end or middle of a ribbon you have drawn. Dragging back along
  a ribbon shortens it. Pressing a dot starts that colour afresh.
- Dragging across another ribbon **cuts** it; if you back off during the same drag, it is restored.
- A ribbon cannot pass through another colour's dot, and stops when it reaches its partner.
- Keyboard: arrow keys move a cursor; Enter or Space picks up and puts down; Ctrl/Cmd+Z undoes.
- Hint (lightbulb): lays one correct ribbon from the stored solution (preferring ones along walls
  and corners) and explains the deduction (corner, wall-hugging, straight line or "take the long
  way round").

## Sources checked

- Wikipedia, "Numberlink": https://en.wikipedia.org/wiki/Numberlink (rules: pairs joined by single
  paths, no branching or crossing, numbers at path ends; well-designed puzzles fill every cell and
  have a unique solution; some versions forbid U-turns).
- Numberlink problem description, ASP Competition 2011:
  https://www.mat.unical.it/aspcomp2011/FinalProblemDescriptions/Numberlink

"Flow Free" is a trademark of Big Duck Games and is not used here.
