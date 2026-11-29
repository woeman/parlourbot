# Inkwell: rules as implemented

Inkwell is an original daily five-letter word game in the style of the well-known daily word
game published by The New York Times. We do not use that game's name, art or word lists.

## Play
- A hidden five-letter English word; you have **six guesses**.
- Every guess must be a valid five-letter word (ENABLE list, see `data/LICENSES.md`).
  Non-words shake the row and are not counted.
- After each guess every tile is marked:
  - **green** (filled-square corner mark): right letter, right square;
  - **gold** (ring corner mark): the letter is in the word but in a different square;
  - **grey**: the letter is not in the word (or not in it any more times, see below).
- The on-screen keyboard shows each letter's best known status (green > gold > grey).
- You win by guessing the word; after six misses the word is shown.

## Repeated letters (two-pass rule)
1. First mark every letter in the correct square green; each uses up that copy of the letter in the answer.
2. Then, left to right, mark a remaining guess letter gold only while the answer still has an unused
   copy of it; otherwise grey.

So a letter is coloured at most as many times as it occurs in the answer, and greens take priority over
golds. Examples (G green, Y gold, . grey) checked in `engine.test.ts`:
SPEED/ABIDE `..Y.Y`, SPEED/STEAL `G.G..`, SPEED/CREPE `.YGY.`, EERIE/THEME `Y...G`, LOLLY/PILLS `..GG.`.

## Strict mode
Like the original's "hard mode": any revealed hint must be used in later guesses. Every green letter must
stay in its square and every gold letter must appear (as many times as it has been revealed).
It can be switched only before the first guess. Results copied in strict mode carry a `*`.

## Daily and Practice
- **Daily**: the same word for everyone on a local calendar date, chosen offline from the shuffled answer
  list (`dailyAnswer`): a fixed master shuffle, then a per-cycle shuffle seeded with
  `dailySeed('inkwell', 'cycle-N')`; day *d* of a cycle takes slot *d*, so no word repeats for about
  5.5 years. One attempt per profile per day; the finished board is restored if you come back.
  Results are recorded with `daily: todayKey()` so daily streaks work. Puzzle No. 1 = 1 January 2026.
- **Practice**: unlimited random answers.

## Hints (counted in the `hints` counter)
Alternating per row: (1) reveal one fact: where a gold letter belongs, or that an untried letter is in the word;
(2) suggest a word that fits everything known, chosen to minimise the expected number of words left.
Before the first guess Podrick suggests a sensible opener.

## Stats
Counters per profile: `daily1`..`daily6`, `dailyX`, `practice1`..`practice6`, `practiceX` (guess
distribution), `hints`, `strictGames`. Score = 7 − guesses on a win.

## Sources checked
- Wikipedia, "Wordle", Gameplay section (https://en.wikipedia.org/wiki/Wordle), checked 2026-11-29:
  green = correct spot, yellow = in word wrong spot, grey = not in word; duplicate guess letters are
  coloured only if the answer has that letter multiple times, extra occurrences grey; hard mode requires
  using revealed green or yellow letters in subsequent guesses.
- The New York Times "How To Play" panel in the game itself (same rules).
