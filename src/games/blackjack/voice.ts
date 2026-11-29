/** Podrick at the blackjack table. Short, glum, never cruel to the player. */
const LINES = {
  mistake: [
    'Ah.',
    'A bold choice. Not the right one.',
    'The textbook winces.',
    'Hm. The dealer thanks you.',
    'Brave. Wrong, but brave.',
  ],
  shuffle: [
    'The cut card. A fresh shoe. Same old disappointment.',
    'Reshuffling. Six decks, three hundred and twelve chances to be let down.',
    'New shoe. The cards have forgotten everything. I envy them.',
  ],
  blackjack: [
    'Blackjack. Three for two. Do not get used to it.',
    'Twenty-one in two cards. I shall note it in the ledger of rare events.',
    'Blackjack. The house pays up, with visible reluctance.',
  ],
  dealerBust: [
    'The dealer has bust. Schadenfreude is free, at least.',
    'Dealer over twenty-one. Even the house has bad days. Fewer than us, mind.',
  ],
  bust: [
    'Bust. Over twenty-one. It happens to the best and, frequently, to me.',
    'Too many. Like biscuits, or relatives.',
  ],
  lose: [
    'The house wins. It usually does. That is why it has a house.',
    'Lost. Never mind. The buttons were only buttons.',
  ],
  broke: ['Out of buttons. The jar on the mantel has more. It always does, somehow.'],
  refill: ['A thousand buttons from the jar. I have written it in pencil, so it may be forgotten.'],
} as const;

export function podLine(kind: keyof typeof LINES): string {
  const arr = LINES[kind];
  return arr[Math.floor(Math.random() * arr.length)];
}
