# Cribbage (two-handed, six-card) — rules as implemented

Sources checked:
- John McLeod, *Cribbage*, pagat.com (six-card two-player game, scoring, muggins, lurch/skunk variants): https://www.pagat.com/adders/crib6.html
- American Cribbage Congress, *Rules of Cribbage* (the standard tournament rules followed by pagat; skunk below 91, double skunk below 61): https://www.cribbage.org

## Deal and discard
- Two players, one 52-card pack. The first dealer is chosen at random from the game seed (equivalent to cutting for low card); the deal then alternates.
- Six cards each. Each player throws two face down to the **crib**, which belongs to the dealer. Each keeps four.

## The starter
- The non-dealer cuts the pack (tap it; the position is random) and the dealer turns the top card of the lower packet: the **starter**.
- If the starter is a Jack, the dealer pegs **2 for his heels** at once.

## The play (pegging)
- The non-dealer leads. Players alternate laying one card face up and announcing the running total. A, 2–10 count face value, J Q K count 10.
- The count may never pass 31. A player who cannot play says **go** (the app does this automatically) and the other keeps playing as long as they can.
- Points during the play, for the player who lays the card:
  - total of exactly **15**: 2; exactly **31**: 2
  - **pair** with the previous card: 2; three alike in a row (pair royal): 6; four alike: 12
  - **run** of three or more consecutive ranks among the most recent cards, in any order, with no card between them: 1 per card (ace low; runs and pairs never cross a reset)
  - **go** / **last card**: when neither can play, the last player to lay a card pegs 1 — unless they made 31, which already scored 2 (the two are alternatives, pagat).
- After 31 or a go the count restarts at nought; the opponent of the player who laid the last card leads. Play continues until all eight cards are down.

## The show
- In order: the **non-dealer's hand**, the **dealer's hand**, then the **crib** (dealer). The starter counts with each.
- Fifteens 2 each (every distinct combination), pairs 2 each (three alike 6, four alike 12), runs 1 per card for every distinct run (double runs etc.), **flush**: four hand cards of one suit 4, or 5 with the starter; the **crib** scores a flush only if all four crib cards and the starter match (5). Three hand cards plus the starter is no flush. **His nobs**: the Jack in hand of the starter's suit, 1.
- The highest hand is 29 (three fives and the Jack of the fourth suit, with that five turned up). 19, 25, 26 and 27 are impossible (verified exhaustively in `score.test.ts`, which also checks the published counts: 4 hands of 29, 76 of 28, 3,680 of 24 and 1,009,008 of 0 out of 12,994,800).

## Winning
- First to **121** wins at once, at any moment — during the play, the show, or from his heels. Arrival need not be exact.
- **Skunk**: the loser has under 91; **double skunk**: under 61 (ACC thresholds). Shown in the result and counted in the profile counters; no stakes are kept.

## Muggins (option)
- "Auto count" (default): the app counts every hand correctly for both players.
- "Muggins": you count your own hands with a stepper and claim a total. An overclaim is corrected to the true score; points you miss go to your opponent (the "cutthroat" muggins described by pagat, where the opponent simply pegs what was overlooked). Little Agnes (the beginner) sometimes overlooks a fifteen or his nobs, and then you peg them. Pegging during the play is always automatic.

## The board
- Three streets of forty holes, one lane per player, plus two start holes and the game hole. Each player has two pegs; every score moves the back peg ahead of the front one, so the gap always shows the last score. Skunk (S, after 90) and double-skunk (SS, after 60) lines are marked.
