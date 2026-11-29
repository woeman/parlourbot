# Dice Cup: rules as implemented

An original presentation of the classic five-dice category game. Rules checked against the
Wikipedia article on the commercial game (https://en.wikipedia.org/wiki/Yahtzee), including its
official forced-joker rules. All names here are our own.

## A turn
- Roll all five dice. You may roll again up to two more times (three rolls in all), holding any dice you
  like between rolls. Held dice stay put; the rest are rolled.
- After any roll you may stop and must fill exactly one empty box on your score card. If nothing fits,
  you must still choose a box and score 0 in it.
- 13 turns each; the game ends when every box is filled. Highest total wins.

## The boxes
| Box | Scores |
|---|---|
| Ones … Sixes | the total of the dice showing that number |
| Three of a Kind | at least three the same: total of all five dice |
| Four of a Kind | at least four the same: total of all five dice |
| Full House | three of one number and two of another: 25 |
| Small Straight | four in a row (1-2-3-4, 2-3-4-5 or 3-4-5-6): 30 |
| Large Straight | five in a row: 40 |
| Full Cup | all five the same: 50 |
| Chance | any dice: total of all five |

Five of a kind does **not** count as a Full House except as a joker (below).

## Bonuses
- **Upper bonus:** 35 points if Ones to Sixes total 63 or more (three of each number does it).
- **Extra Full Cups:** each further five of a kind earns 100 bonus points, but only if the Full Cup box
  already holds 50. (If you scored 0 there, there is no bonus, but the joker rule still applies.)

## The joker rule (forced joker, as in the official rules)
When you roll five of a kind and the Full Cup box is already filled (50 or 0):
1. If the matching upper box (e.g. Fours for five 4s) is empty, you must score it there.
2. Otherwise you must use any empty lower box. Full House, Small Straight and Large Straight then
   score their full 25 / 30 / 40; the "of a kind" boxes and Chance score the dice total.
3. If those are all full too, you must put 0 in an empty upper box.

## Modes and recording
- **Solo:** beat your best. Each finished game records its score (`bestScores.solo`); beating your
  previous best counts as a win.
- **Vs bots (1–3):** rated against the bot level's rating; your score is also recorded.
- **Family (2–6 players, pass and play):** each person has a column; the result is recorded for the
  active profile (seat 1).

## Bots
- **Cousin Mortimer (~850):** keeps the highest dice, scores the biggest number, often stops early.
  Averages about 170.
- **Mrs Pettigrew (~1200):** keeps the biggest group, chases straights and full houses, weighs each box
  against its typical value. Averages about 235.
- **The Undertaker (~1500):** exact expected-value search over the rest of the turn (all 462 holds and
  every reroll outcome), with a heuristic future value for each box (its typical worth under good play)
  and for the chance of the upper bonus. Averages about 250–270 in simulation. The hint uses the same
  engine and reports the expected points for the turn.
