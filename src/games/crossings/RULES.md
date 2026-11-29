# Crossings: rules as implemented

Crossings is the classic crossword tile game for 2 to 4 players: you against 1 to 3 of the household
staff (bots), or pass and play on one device.

## Equipment
- A 15 x 15 board with the standard premium squares: 8 triple word (3W), 17 double word (2W, including the
  centre star), 12 triple letter (3L) and 24 double letter (2L).
- 100 tiles in the standard English distribution, with standard values:

| Letter | Value | Tiles | | Letter | Value | Tiles |
|---|---|---|---|---|---|---|
| A | 1 | 9 | | N | 1 | 6 |
| B | 3 | 2 | | O | 1 | 8 |
| C | 3 | 2 | | P | 3 | 2 |
| D | 2 | 4 | | Q | 10 | 1 |
| E | 1 | 12 | | R | 1 | 6 |
| F | 4 | 2 | | S | 1 | 4 |
| G | 2 | 3 | | T | 1 | 6 |
| H | 4 | 2 | | U | 1 | 4 |
| I | 1 | 9 | | V | 4 | 2 |
| J | 8 | 1 | | W | 4 | 2 |
| K | 5 | 1 | | X | 8 | 1 |
| L | 1 | 4 | | Y | 4 | 2 |
| M | 3 | 2 | | Z | 10 | 1 |
| Blank | 0 | 2 | | | | |

## Play
- Each player keeps 7 tiles on a rack, drawn at random from the bag, and refills after each play.
- On your turn you do one of three things:
  1. **Play** 1 to 7 tiles in a single row or column. Together with tiles already on the board they must
     make one unbroken line, and every line of two or more touching tiles they create must be a word.
     The first play covers the centre star and uses at least two tiles; later plays must touch the tiles
     already on the board.
  2. **Exchange** any number of tiles for new ones from the bag. Only allowed while 7 or more tiles remain
     in the bag. Scores nothing.
  3. **Pass**. Scores nothing.
- **Blanks** stand for any letter you choose when you play them, and keep that letter for the rest of the
  game. They score 0.

## Scoring
- Each word scores the sum of its letter values. A 2L or 3L square doubles or triples the letter placed on it;
  a 2W or 3W square doubles or triples the whole word. Premiums count only on the turn a tile is first placed
  on them (later words through that square score it at face value). Two word premiums in one word multiply
  (2W + 2W = 4 times).
- Every word formed in a play scores, including cross words.
- Using all 7 tiles in one play earns a **50-point bonus**.

## Word checking (our choice)
Words are checked automatically against the dictionary (ENABLE, see `data/LICENSES.md`). A play with a word
not in the dictionary is simply refused before it is made, and you try again: there are no challenges, no
lost turns and no penalties. **Check word** looks up any word without playing it.

## End of the game
- The game ends when the bag is empty and one player has used all their tiles ("going out"), or after
  **six consecutive scoreless turns** (passes, exchanges or plays scoring 0, by any players).
- Then each player's score is reduced by the total value of the tiles left on their rack. A player who went
  out adds the total of everyone else's remaining tiles to their own score.
- Highest score wins. Equal top scores share first place (a draw).

## Variant choices
- Six scoreless turns end the game automatically (the tournament rule), rather than "when no more plays are possible".
- Going out uses the club rule (add the sum of the other racks), not the tournament doubling.
- No challenges, as above. The rack and bag are hidden: bots only see their own rack and the number of tiles in the bag.

## Opponents
Bots run in a Web Worker on an Appel-Jacobson move generator (anchors and cross-checks over a DAWG).
Weaker staff know only commoner words (SCOWL tiers), keep words short, aim for the middle of their move
list and often miss 7-tile plays; the top level knows the whole dictionary and weighs score against the
tiles it keeps (rack leave), exchanging a hopeless rack. Ratings are rough guides.

| Bot | ~Rating | Vocabulary | Play |
|---|---|---|---|
| Dora the Scullery Maid | 700 | commonest words, 5 letters max | mid-list, never all seven |
| Mr Lugg the Coachman | 1000 | common words, 6 letters max | upper-middle, rarely sees all seven |
| Mrs Grimshaw the Cook | 1300 | wide everyday vocabulary | near the top |
| Miss Fennimore the Governess | 1600 | most words | best score plus leave |
| Mrs Dankworth the Housekeeper | 1900 | the full dictionary | best score plus leave, exchanges |

Hints use the top engine and explain their reasons; they are off in rated games (tick **Practice** when
starting a game against the staff to allow them; practice games are not rated).

## Sources checked
- Wikipedia's article on the game: board layout counts (8 TWS, 17 DWS, 12 TLS, 24 DLS), the 50-point bonus for all
  seven tiles, exchanges only with 7 or more tiles in the bag, the end of game by playing out or six
  consecutive scoreless turns, and the end-of-game rack adjustments. https://en.wikipedia.org/wiki/Scrabble
- Wikipedia's article on its letter distributions: the English distribution and values (100 tiles, 187 points).
  https://en.wikipedia.org/wiki/Scrabble_letter_distributions
- Hasbro's published rules leaflet (premium squares count only once, blanks, exchanges, challenges, end of game):
  https://www.hasbro.com/common/documents/dad2884b1c4311ddbd0b0800200c9a66/1A93F5AE19B9F369102938CC2275C388.pdf
  and the classic rules text reproduced at https://users.cs.northwestern.edu/~robby/uc-courses/22001-2008-winter/scrabble.html
  (first word on the centre star with two or more letters, end-of-game adjustments).
- A. W. Appel and G. J. Jacobson, Communications of the ACM 31(5), 1988, pp. 572-578, for the move generator.

## Credits
Dictionary: ENABLE (public domain). Commonness tiers: SCOWL, copyright Kevin Atkinson (MIT-like licence).
Bot word filter: LDNOOBW (CC BY 4.0). Full notices in `data/LICENSES.md`.
