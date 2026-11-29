/** Podrick's Academy remarks. Short, glum, varied; the chess content lives elsewhere. */
const pools = {
  welcome: [
    'The Academy. Lessons, puzzles and drills. Education: the long road to mild disappointment.',
    'Welcome to the Academy. The fees are nothing. The suffering is extra.',
    'Back to school. The chalk is damp, as tradition demands.',
  ],
  solved: [
    'Solved. I would applaud, but my wings are full of dust.',
    'Correct. Mark the date; such days are rare.',
    'Well done. The board is impressed. I am merely surprised.',
    'Solved. Somewhere, a pawn weeps.',
    'Splendid. Do try not to let it go to your head.',
    'Right first time. Most unsettling.',
  ],
  solvedSlow: [
    'Solved, eventually. Like most things in this house.',
    'Got there. The scenic route, but there.',
    'Done. Not elegantly, but done. Very British.',
  ],
  wrong: [
    'Not that one. The position disagrees.',
    'No. Have another look. Glumly, if you must.',
    'Not quite. Even the best of us blunder. I blunder daily.',
    'That does not work. Try again; the board is patient.',
  ],
  setDone: [
    'Every level done. You may now feel briefly superior.',
    'Set complete. I have dusted off a small sense of pride for you.',
  ],
  lesson: [
    'Lesson complete. Knowledge: the only thing the damp cannot ruin.',
    'Finished. You know more than you did. That is the trouble with learning.',
  ],
};
export type Pool = keyof typeof pools;
const last: Partial<Record<Pool, number>> = {};
export function line(p: Pool): string {
  const xs = pools[p];
  let i = Math.floor(Math.random() * xs.length);
  if (xs.length > 1 && i === last[p]) i = (i + 1) % xs.length;
  last[p] = i;
  return xs[i];
}
