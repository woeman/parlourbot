# Lost Marbles: rules as implemented

Our version of Color Lines (Gamos, 1992). Original name used because the original title belongs to someone else.

- Board: 9 x 9 squares. The game starts with 5 marbles of random colours (never already in a line).
- A turn: pick up any marble and move it to any empty square it can reach by a path of empty squares,
  moving across and down only (no diagonal steps, no jumping).
- A line of 5 or more marbles of one colour, across, down or on either diagonal, through the moved marble
  is removed and scores. After a removal, no new marbles arrive: the player moves again.
- Otherwise 3 new marbles arrive on random empty squares. Their colours are shown in advance ("Next").
  If the arrivals complete a line, it is removed and scores too.
- The game ends when the board is full. It cannot be won: the aim is the highest score.

## Scoring (ours; the original's exact table varies by version)

Marbles removed at once (a cross counts every marble once): 5 → 10, 6 → 14, 7 → 22, 8 → 34, 9 → 50,
i.e. `2n + 2(n-5)²`.

## Levels

| Level | Colours | New per turn |
|---|---|---|
| Gentle | 6 | 3 |
| Classic (original) | 7 | 3 |
| Cruel | 8 | 3 |

Daily: one Classic board per day for the whole family (same opening and the same sequence of colours).
Result: a daily always counts as played; otherwise a game counts as a win when it sets a new personal best.

## Sources

- Wikipedia, "Color Lines": 9x9 field, 5 starting balls, 3 new balls of 7 colours, preview, lines of 5+ in four directions, ends when full.
- KDE Kolor Lines handbook: no new balls after a removal; score depends on how many balls are removed.
