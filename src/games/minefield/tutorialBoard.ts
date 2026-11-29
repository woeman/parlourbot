/**
 * The fixed lesson field (7 x 7, 5 mines). Cells are numbered row by row from the top left.
 *
 *   * . * . . . .      first tap: row 4, column 2 (cell 22)
 *   . . . . . . .      flag:      cell 24, which the 1 at cell 30 forces
 *   . . . . . . .      chord:     the 1 at cell 16 then opens 10 and 17
 *   . . . * . . .
 *   . . . . . * .
 *   . . . . . . *
 *   . . . . . . .
 */
export const TUTORIAL_BOARD = {
  w: 7,
  h: 7,
  mines: [0, 2, 24, 33, 41],
  first: 22,
  flag: 24,
  flagFrom: 30,
  chord: 16,
};
