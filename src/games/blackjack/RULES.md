# Blackjack: rules as implemented

Play money only ("buttons"). One player against the dealer (the house seat).

## The table
- **Shoe:** six 52-card decks (312 cards), shuffled together. A cut card sits about 75% of the way in
  (60-85%, with a little random wobble). When the cut card has come out, the shoe is reshuffled **before the next round**,
  never in the middle of one.
- **Bets:** 5 to 500 per round, built from 5 / 25 / 100 / 500 chips. If you run out, Podrick's jar lends you 1,000 more.
- **Card values:** 2-10 count their number, J/Q/K count 10, an ace counts 11 unless that would bust the hand, then 1.
  A hand with an ace counted as 11 is "soft".

## A round
1. You bet, then the dealer deals you a card, the dealer a face-up card, you a second card, and the dealer a face-down "hole" card.
2. **Insurance:** if the dealer shows an ace, you may insure for half your bet. It pays 2 to 1 if the dealer has blackjack.
   (Taking insurance with a blackjack of your own is the same as "even money".)
3. **Peek:** if the dealer shows an ace or a ten-value card, the dealer checks the hole card. A dealer blackjack ends the round
   at once: you lose your bet (insurance pays), unless you also have blackjack, which pushes.
4. **Blackjack** (an ace and a ten-value card as your first two cards) pays **3 to 2**, unless the dealer also has one.
5. **Your choices**, hand by hand:
   - **Hit:** take a card. Over 21 is a bust and loses at once. Reaching 21 stops the hand automatically.
   - **Stand:** keep what you have.
   - **Double:** on **any first two cards**, double the bet and take exactly one more card. Allowed after splitting (DAS).
   - **Split:** two cards of the same value (for example 8-8, or K-Q) become two hands, each with the original bet.
     Up to **three splits (four hands)**. **Split aces get exactly one card each** and may not be split again or doubled;
     an ace and a ten after splitting counts as 21, not blackjack, and pays 1 to 1.
   - **Surrender (late, optional):** on your first two cards only, after the dealer has checked for blackjack,
     give up half your bet and keep the other half. Not allowed after splitting. Can be switched off in Table rules.
6. **Dealer:** turns the hole card and draws until reaching 17 or more. By default the dealer **stands on soft 17 (S17)**;
   the Table rules option switches to **hits soft 17 (H17)**. If every one of your hands has bust or surrendered,
   the dealer does not draw.
7. **Settling:** a hand closer to 21 than the dealer's wins 1 to 1; equal totals push (bet returned); a dealer bust pays
   every hand still standing.

## Coaching and records
- **Learner:** Podrick shows the basic-strategy move before you act (and glows the button).
  **Normal:** Podrick speaks up after a move that differs from basic strategy. **Silent:** no comments.
  The lightbulb always explains the move.
- Each round is recorded with counters `handsPlayed` (split hands count separately), `handsWon`, `handsPushed`,
  `chipsWon` (net, can be negative) and `strategyMistakes` (moves that differ from the chart, plus taking insurance).

## Basic strategy (src/games/blackjack/strategy.ts)
The table is the standard 4-8 deck chart for: dealer stands on soft 17, double on any two cards, double after split,
late surrender, dealer peeks. With H17 the published changes apply: double 11 vs A; surrender 15 vs A, 17 vs A and 8-8 vs A;
double soft 18 vs 2 and soft 19 vs 6. When the chart's first choice isn't allowed (for example double on three cards)
it falls back as the chart says (Dh -> hit, Ds -> stand, Rh -> hit, Rs -> stand, Rp -> split). When no more splits are
allowed, a pair is played by its total. Never take insurance.

## Engine
`engine.ts` is a pure state machine: `apply(state, action) -> state` with JSON actions
(`deal{bet}`, `insurance{take}`, `hit`, `stand`, `double`, `split`, `surrender`). The shuffle seed lives in the state,
so the same state and action always give the same result. `viewFor()` hides the hole card and the shoe order
for when the house is hosted remotely.

## Sources checked
- Wizard of Odds, "Blackjack Basic Strategy Chart (4-8 decks)": https://wizardofodds.com/games/blackjack/strategy/4-decks/
  (S17 rules in text form and the H17 changes footnote; checked cell by cell in `engine.test.ts`).
- Casino.org basic strategy article (cross-check of the surrender, pair and soft rows; its chart is the H17 variant):
  https://www.casino.org/blog/blackjack-strategy
- Wikipedia, "Blackjack" (shoe, cut card, insurance 2:1, peek, late surrender, split-aces conventions):
  https://en.wikipedia.org/wiki/Blackjack

## Simplifications
- One player seat (the engine is written for one seat plus the house; more seats would be a small change).
- No re-splitting of aces, no "five-card Charlie", no side bets.
