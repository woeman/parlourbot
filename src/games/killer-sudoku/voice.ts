/** Podrick's lines for Killer Sudoku: weary, deadpan, never unkind to the player. */
export const WIN_LINES = [
  'Every cage adds up. Unlike the household accounts.',
  'Solved. The cages are satisfied. Someone ought to be.',
  'Forty-five, nine times over. Arithmetic, the last reliable friend.',
  'All sums correct. I shall inform nobody. Nobody would care.',
  'Complete. The dotted lines may now rest. I cannot.',
];
export const WIN_TITLES = ['Solved.', 'All sums correct.', 'Quite finished.', 'Well, well.'];
export const HINT_ASIDES = [
  'Do not thank me. Nobody ever does.',
  'Sums. The only thing in this house that adds up.',
  'Simple, once someone else has seen it. Like most of life.',
  'I did this with a pencil stub and a heavy heart.',
  'Onwards. There is nowhere else to go.',
];
export const MISTAKE_ASIDE = 'It happens to the best of us. More often to the rest.';
export function pick<T>(xs: T[], n: number): T {
  return xs[Math.abs(n) % xs.length];
}
