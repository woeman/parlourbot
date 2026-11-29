# Nonograms: rules as implemented

Also known as Hanjie, Griddlers, Paint by Numbers, Picross (a Nintendo trademark) and many other names.

## Rules

1. The grid hides a picture. Each square is either filled or empty.
2. Every row and every column has a clue: a list of numbers. Each number is the length of a run of
   consecutive filled squares in that line, **in order** (left to right for rows, top to bottom for
   columns).
3. Runs are separated by **at least one** empty square. A clue of 0 means the line is empty.
4. The puzzle is solved when the filled squares match the picture. Crosses (X marks) are only notes
   for the player; they are never required.

## Guarantees in this implementation

- **One solution, no guessing.** Every puzzle is solved by a pure *line solver*: each row or column is
  solved on its own by working out every placement of its runs consistent with the squares already
  known (a dynamic-programming version of the overlap, edge and space rules), and rows and columns are
  repeated until nothing changes. A puzzle is accepted only if this fully solves it. That proves the
  solution is unique and that it can be reached one line at a time, without trial and error.
- The picture library (40 original pictures at 5x5, 10x10 and 15x15, plus the tutorial heart) is
  checked by the test suite, as are random puzzles across many seeds. The line solver is tested
  against brute force on thousands of random lines.
- Random puzzles (and all Expert 20x20 puzzles): random noise at about 50–62% density, smoothed twice
  by a cellular automaton (majority of the 3x3 neighbourhood), retried until line-solvable.

## Interface

- Tap a square to fill it; tap again to clear it. Choose "Mark X" to cross squares out instead
  (right-click also crosses with a mouse). Drag to fill or cross a straight line of squares; a drag
  only changes squares that looked like the first one, so it never paints over the other mark.
- Clue numbers fade when that block is complete, and a whole clue is struck through when the line
  matches. The row and column under the pointer are highlighted.
- "Check" shows squares that do not match the picture, in red. Undo, and Clear the board.
- Large boards on a phone: "Zoom" enlarges the board; the clues stay pinned while you scroll, and
  the "Move" tool lets a finger pan instead of fill.
- Keyboard: arrows move, Space/Enter fills, X crosses, Ctrl/Cmd+Z undoes.
- Hint: first points out a mistake if there is one; otherwise finds a line where line solving gives
  new squares, highlights them, and explains the reason (overlap, edge forcing, completed line,
  longest block, or "every arrangement agrees").

## Sources checked

- Wikipedia, "Nonogram": https://en.wikipedia.org/wiki/Nonogram (rules, alternate names, and the
  solving techniques: simple boxes/overlap, simple spaces, forcing, glue, mercury, joining and
  splitting).
- Nonograms Katana wiki, "Tips for solving": https://nonograms-katana.fandom.com/wiki/Tips_for_solving
  (overlap and completing lines with crosses).
