# Texas Hold'em: rules as implemented

No-limit Texas Hold'em, you against 1 to 5 bots. Play money only.

## Modes
- **Sit and go (tournament):** everyone starts with 1,500 chips. Blinds start at 10/20 and rise one level every 10 hands
  (10/20, 15/30, 20/40, 30/60, 40/80, 50/100, 75/150, 100/200 ...). Busted players are out. Last player with chips wins.
  Rated: `ctx.record` with `opponent.rating` = the average rating of the bots at the table, outcome `win` only for first place,
  `score` = number of players you outlasted. Leaving a tournament part-way counts as a loss (`abandon`).
- **Cash game:** blinds 5/10, 1,000 chips. Bots buy back in automatically when they bust; you choose to "Buy back in".
  Counters are recorded per session (when you cash out, leave the screen, or every 25 hands).

## Dealing and blinds
- A dealer **button** moves one live seat clockwise each hand. The next two live seats post the **small blind** and
  **big blind**. **Heads-up** (two players left), the button posts the small blind, acts **first before the flop** and
  **last after it** (TDA Rule 36-C).
- A player who cannot cover a blind posts all they have and is all in; the others must still match the full big blind.
- Cards are dealt one at a time starting left of the button. One card is burned before the flop, turn and river.
- Before the flop, the first player left of the big blind acts first; the big blind has the option to raise when everyone limps.
  After the flop, the first player still in left of the button acts first.

## Betting
- Fold, check (when nothing is owed), call, bet, raise, or all in. Bets and raises are stated as "raise to" totals.
- **Minimum bet** is the big blind. **Minimum raise**: at least the size of the largest previous full bet or raise in the
  same betting round (TDA 45-A). An all-in for less is always allowed.
- **Short all-ins**: an all-in raise smaller than a full raise does **not** reopen the betting to players who already acted;
  they may only call or fold. Several short all-ins that together make a full raise do reopen it (TDA 49-A).
  Implemented by remembering the bet level each player last acted at: a player may re-raise if they have not acted, or if
  the bet has since gone up by at least the current full-raise size.
- Raising is not offered when every other player is all in.

## Pots and showdown
- **Side pots** are built from each player's total contribution. Folded chips stay in the pot, but folded players
  can't win. A pot that only one player can win, made only of that player's own unmatched chips, is an **uncalled bet**
  and is returned (TDA 16-B).
- If everyone still in is all in, all hands are turned face up and the board is run out.
- **Showdown order:** the last aggressor on the final betting round shows first; with no bet on the river, the first
  player left of the button shows first (TDA 18-A). Simplification: all remaining hands are shown (no mucking), which is
  kinder to learners.
- Best five cards from the seven (two hole + five board). Hand ranking: straight flush, four of a kind, full house, flush,
  straight, three of a kind, two pair, one pair, high card. A-2-3-4-5 (the wheel) is the lowest straight.
- **Split pots:** equal hands share the pot. **Odd chips** go one at a time to the winners in order starting from the
  first seat left of the button (Robert's Rules of Poker, TDA Rule 21 "smallest denomination").
- Tournament: players who bust in the same hand are placed by the stack they started the hand with.

## Simplifications
- "Moving button": after a bust the button simply moves to the next live seat (no dead-button rule), so occasionally a
  player may post the big blind twice in a row when the table shrinks.
- No antes, no straddles, no time bank. No mucking at showdown.

## Bots (bot.ts), with approximate ratings
Bots only ever receive `viewFor(state, seat)`: their own hole cards, the board, public bets, public stats.
- **Mrs Pemberton (~900)**: loose-passive calling station. Calls nearly everything, rarely raises, never bluffs.
- **Mr Wimble (~1150)**: tight-passive rock. Plays few hands, bets only strong ones, folds to pressure.
- **Dr Ashgrove (~1450)**: tight-aggressive. Position-aware opening ranges, Monte Carlo equity against ranges estimated
  from the betting, pot odds, continuation bets.
- **The Countess (~1750)**: Ashgrove's engine plus position-aware sizing, semi-bluffs with draws, bigger value bets
  against calling stations, and opponent modelling from public stats (VPIP, PFR, fold-to-raise) used to defend and to
  re-raise light against players who fold too much.

Measured heads-up (duplicate seats, 2,000 hands per seed, in `engine.test.ts`): each level beats the one below; see the report.

## Evaluator (eval.ts)
Bit-mask evaluator over 13-bit rank masks with lookup tables for straights and top-five ranks. Returns one integer per hand;
larger is better, equal means an exact tie. Tested on all 2,598,960 five-card hands (exact textbook category counts),
20,000 random seven-card hands against a brute-force best-of-21 reference, and the known seven-card category frequencies.

## Sources checked
- Poker TDA Rules (2019/2022), rules 16-B, 18-A, 21, 36-C, 45-A, 49-A: https://www.pokertda.com/view-poker-tda-rules/
- Robert's Rules of Poker (pagat.com): https://www.pagat.com/docs/RobsPkrRules11.pdf (button, blinds, odd chip, showdown).
- Five-card hand frequencies (Wikipedia, "Poker probability"): 40 / 624 / 3,744 / 5,108 / 10,200 / 54,912 / 123,552 /
  1,098,240 / 1,302,540.
- Chen formula for preflop strength (Bill Chen, as summarised widely) for the bots' preflop ranking.
