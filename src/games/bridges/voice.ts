/** Podrick's lines for Bridges. */
export const WIN_LINES = [
  'Every island joined to every other. Nobody in this house speaks to anybody.',
  'Connected. The islanders may now visit each other. They won’t.',
  'All bridges built, none crossing. A civil engineer would weep. With envy, possibly.',
  'Done. The ferryman is out of work. Another tragedy.',
  'Complete. Not one island left alone. Unlike some pigeons.',
];
export const WIN_TITLES = ['Connected.', 'All joined up.', 'Quite finished.', 'Well, well.'];
export const HINT_ASIDES = [
  'Do not thank me. Nobody ever does.',
  'Bridges: the only thing in this house that holds up.',
  'Simple, once someone else has seen it. Like most of life.',
  'I would build it myself, but I have no thumbs.',
  'Onwards. Over the water, as it were.',
];
export const MISTAKE_ASIDE = 'It happens to the best of us. More often to the rest.';
export const CROSS_LINES = [
  'Bridges can’t cross. Take the other one down first.',
  'That would cross a bridge. Not even I am that reckless.',
  'Crossing bridges is forbidden. The rule is older than me. Just.',
];
export function pick<T>(xs: T[], n: number): T {
  return xs[Math.abs(n) % xs.length];
}
