/** Podrick's lines for Slitherlink. */
export const WIN_LINES = [
  'One loop, closed. Like my social circle.',
  'Round and round and back to the start. A familiar journey.',
  'Every number satisfied. A first, in this house.',
  'The loop is complete. It goes nowhere, beautifully.',
  'Solved. The line has come home. Few do.',
];
export const WIN_TITLES = ['Closed.', 'One loop.', 'Quite finished.', 'Well, well.'];
export const HINT_ASIDES = [
  'Do not thank me. Nobody ever does.',
  'Simple, once someone else has seen it. Like most of life.',
  'Going in circles is my speciality.',
  'Onwards. Round, rather.',
  'The line knows where it is going. Lucky line.',
];
export const MISTAKE_ASIDE = 'It happens to the best of us. More often to the rest.';
export function pick<T>(xs: T[], n: number): T {
  return xs[Math.abs(n) % xs.length];
}
