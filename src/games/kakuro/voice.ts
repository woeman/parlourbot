/** Podrick's lines for Kakuro: weary, deadpan, never unkind to the player. */
export const WIN_LINES = [
  'Every sum adds up. If only the household accounts did.',
  'Every run totals its clue. The gas bill never does.',
  'Arithmetic triumphs, briefly, over the general drift of things.',
  'All correct. I checked twice. I distrust good news.',
  'Somewhere, a mathematician sheds a single dignified tear.',
];
export const WIN_TITLES = ['Every sum adds up.', 'Solved.', 'Balanced, at last.', 'Accounts settled.'];
export const HINT_ASIDES = [
  'Sums, unlike people, never lie.',
  'One square fewer between you and the void.',
  'Do carry on. I shall hold the tray, as ever.',
  'Arithmetic: dependable, if not exactly cheerful.',
  'You would have seen it eventually. Probably.',
  'I find adding things up soothing. Little else is.',
];
export const MISTAKE_ASIDE = 'Numbers are cruel, but at least consistent.';

export function pick<T>(xs: T[], n: number): T {
  return xs[Math.abs(n) % xs.length];
}
