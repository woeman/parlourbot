# Codebreaker: rules as implemented

A code-breaking deduction game for one player against a hidden code (the pencil-and-paper ancestor is
"Bulls and Cows"; the peg-board form dates from 1970). The trademarked commercial name is deliberately not used anywhere.

## Play
- A secret code of coloured pegs is chosen at random.
- The player guesses a full row of pegs and presses **Check**.
- Each guess is scored with key pegs:
  - **black** (exact): a peg of the right colour in the right slot;
  - **white** (misplaced): a peg of a colour that is in the code, but in a different slot.
  - Key pegs never say *which* guess peg they refer to; they are shown black first, then white.
- The code is cracked when a guess scores all black. If the rows run out, the code is revealed.

## Scoring with repeated colours (the standard rule)
`exact` = number of slots where guess and code agree.
`misplaced` = (sum over every colour of min(times in guess, times in code)) − `exact`.

So a colour is credited at most as many times as it occurs in the code; extra copies in the guess score nothing.
Examples (tested in `engine.test.ts`): code 1234, guess 1111 → 1 black 0 white; code 1122, guess 1111 → 2 black;
code 1222, guess 2111 → 0 black 2 white.

Sources checked:
- D. E. Knuth, *Journal of Recreational Mathematics* 9(1), 1976, pp. 1–6 (the scoring formula above, the 1296-code
  space for 4 pegs/6 colours, the "1122" opening and that answer "one black" leaves 256 codes, which our test confirms).
- Wikipedia, "Bulls and Cows" (https://en.wikipedia.org/wiki/Bulls_and_Cows) and the Wikipedia article on the 1970
  peg-board version (gameplay and scoring sections), which states the same rule for duplicates.

## Levels (variant choices)
| Level   | Pegs | Colours | Repeats | Tries |
|---------|------|---------|---------|-------|
| Easy    | 4    | 6       | no      | 10    |
| Classic | 4    | 6       | yes     | 10    |
| Hard    | 5    | 8       | yes     | 12    |

Hard follows the common 5-peg/8-colour "super" variant, which traditionally has 12 rows.
Blanks are not used as a colour.

**Daily**: one Classic code per calendar day, the same for everyone (`dailySeed('codebreaker', date)`); one attempt per day,
recorded with the shared daily streak. **Practice**: unlimited random codes at any level.

## Podrick's hint
The hint always proposes a guess **consistent with every clue so far** (one of the codes that could still be the answer),
writes it into the current row (the player still presses Check) and explains the deduction: how many codes still fit,
slots fixed in every remaining code, colours ruled out entirely.
- Easy: any consistent code (cheap).
- Classic and Hard: Knuth-style minimax restricted to consistent codes: the guess whose worst-case answer leaves the fewest
  codes. On Hard the table is sampled to stay under ~1.2 M comparisons, so it runs well under a second on a phone.
- Openings before any clue: 1122 (Classic, after Knuth), 11223 (Hard), 1234 (Easy).
Following hints every time solves Classic codes in under 5 guesses on average (tested over 150 secrets, worst ≤ 7).

## Accessibility
Eight muted colours (Claret, Moss, Ink, Ochre, Violet, Bone, Soot, Rust), each with a distinct shape mark
(circle, triangle, square, diamond, star, cross, crescent, double bar). Keyboard: 1–8 place colours, ←/→ choose a slot,
Backspace removes, Enter checks.

## Recorded
Per finished game: outcome, difficulty (`daily`/`easy`/`classic`/`hard`), time, counters `guesses`, `hints`,
`solvedInN`. Fewest guesses per mode are kept in the save. Daily results also go to the daily record (streak).
