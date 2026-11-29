import type { TutorialScript } from '@/tutorial/types';

// Tutorial picture: a 5x5 heart (see TUTORIAL_PICTURE in engine.ts).
//  . # . # .   1 1
//  # # # # #   5
//  # # # # #   5
//  . # # # .   3
//  . . # . .   1
export const tutorial: TutorialScript = {
  title: 'How to play Nonograms',
  steps: [
    { say: 'A picture hides in this grid. The numbers are our only clues. More than life gives us.', pose: 'wave' },
    { say: 'Row numbers are blocks of filled squares, in order. "1 1" means one, a gap, then one more.', target: '[data-tut="rowclues"]' },
    { say: 'Column numbers work the same way, read top to bottom.', target: '[data-tut="colclues"]' },
    { say: 'Row 2 says 5, and the row is 5 wide. Drag along row 2 to fill it all.', target: '[data-tut="board"]', waitFor: 'row-done-1', hint: 'Drag across the second row' },
    { say: 'Its clue fades when done. Row 3 also says 5. Fill it.', target: '[data-tut="board"]', waitFor: 'row-done-2', hint: 'Drag across the third row' },
    { say: 'Choose Mark X. It crosses out squares you know are empty.', target: '[data-tut="tools"]', waitFor: 'mode-cross', hint: 'Tap Mark X' },
    { say: 'Column 1 says 2, and has both already. Cross out its top square. Empty, like my social calendar.', target: '[data-tut="board"]', waitFor: 'crossed', hint: 'Tap the top-left square' },
    { say: 'Crosses are only notes for you. Now choose Fill again.', target: '[data-tut="tools"]', waitFor: 'mode-fill', hint: 'Tap Fill' },
    { say: 'Finish the picture. Rows 1, 4 and 5 say 1 1, 3 and 1. Columns show where.', target: '[data-tut="board"]', waitFor: 'solved', hint: 'Fill the rest of the picture' },
    { say: 'Undo takes back a move. Check shows mistakes in red. The last button clears all. A fresh start. If only.', target: '[data-tut="controls"]' },
    { say: 'Stuck? The lightbulb finds the next sure square and explains. No guessing, ever. A rare comfort.', target: '[data-tut="hint"]', pose: 'bow' },
  ],
};
