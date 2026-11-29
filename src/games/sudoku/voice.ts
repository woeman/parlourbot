/** Podrick's lines for Sudoku: weary, deadpan, never unkind to the player. */
export const WIN_LINES = [
  'Congratulations. The grid is complete, which is more than can be said for most things.',
  'Every row in order. The house, sadly, is not.',
  'Solved. I shall sigh slightly less today.',
  'Eighty-one squares, all correct. It is still raining.',
  'A small perfect order in a large disappointing world.',
];
export const WIN_TITLES = ['Solved.', 'Complete.', 'Quite finished.', 'Well, well.'];

/** Dry asides tacked on to some hints. The technique explanation always comes first. */
export const HINT_ASIDES = [
  'Do not thank me. Nobody ever does.',
  'There. A little light in the gloom.',
  'Simple, once someone else has seen it. Like most of life.',
  'I would offer tea. The kettle has given up.',
  'Onwards. There is nowhere else to go.',
  'Logic: the only thing in this house that still works.',
];
export const MISTAKE_ASIDE = 'It happens to the best of us. More often to the rest.';

export function pick<T>(xs: T[], n: number): T {
  return xs[Math.abs(n) % xs.length];
}
