/** Podrick at the poker table. One short glum line at a time. */
const LINES = {
  win: [
    'A pot. Yours. Try to look as if you expected it.',
    'Well played. The chips have found a new home. Lucky chips.',
    'You won. I shall alert no one. They would only be jealous.',
  ],
  lose: [
    'A painful one. Poker is like weather: it happens to you.',
    'Lost. The cards have no memory. I, regrettably, do.',
    'That stung. Chips come and go. Mostly go.',
  ],
  rebuy: ['Another thousand chips. Play money, thankfully. Real money would be far sadder.'],
  tourneyWin: ['Every last chip is yours. A rare triumph. I shall dust a shelf for it.'],
  tourneyLose: ['Out. Someone always is. Next time, perhaps, it will be them. Shuffle up and try again.'],
} as const;

export function line(kind: keyof typeof LINES): string {
  const a = LINES[kind];
  return a[Math.floor(Math.random() * a.length)];
}
