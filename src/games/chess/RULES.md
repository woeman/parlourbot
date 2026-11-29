# Chess: the rules as implemented

Source checked: **FIDE Laws of Chess** (Handbook E.01, version in force from 1 January 2023),
https://handbook.fide.com/chapter/E012023 . Notation follows FIDE Appendix C (algebraic notation)
and the PGN standard (Steven J. Edwards, "Portable Game Notation Specification and Implementation Guide", 1994).
Move generation was checked against the published perft counts at https://www.chessprogramming.org/Perft_Results .

## The board and the pieces (FIDE Articles 2 and 3)

- 8x8 board, a light square in each player's right-hand corner (h1 is light). White moves first.
- **King**: one square in any direction. May never move into check.
- **Queen**: any distance along a rank, file or diagonal.
- **Rook**: any distance along a rank or file.
- **Bishop**: any distance along a diagonal.
- **Knight**: an L shape (two squares one way, one square at right angles); it jumps over pieces.
- **Pawn**: one square straight forward to an empty square, or two from its starting rank if both squares are empty.
  It captures one square diagonally forward.
- No piece may move through another (except the knight), and nobody may capture their own piece.

## Special moves

- **Castling (3.8.2)**: the king moves two squares toward a rook, and that rook jumps to the square the king crossed.
  Allowed only if neither the king nor that rook has moved, the squares between them are empty, and the king is not
  in check, does not cross an attacked square and does not land in check. (The rook may pass an attacked square: in
  queen-side castling b1/b8 may be attacked.)
- **En passant (3.7.4.1)**: a pawn that has just moved two squares may be captured by an enemy pawn standing beside it,
  as if it had moved one square. Only on the very next move.
- **Promotion (3.7.5)**: a pawn reaching the last rank becomes a queen, rook, bishop or knight of the same colour, the
  player's choice (the board shows a picker; drag/tap promotes after choosing).

## Check, checkmate and the end of the game

- A king attacked by an enemy piece is **in check**; the player must get out of check (move the king, block, or capture).
  A move that leaves one's own king in check is illegal and is never offered.
- **Checkmate (5.1.1)**: in check with no legal move. The game is won.
- **Resignation (5.1.2)**: the player who resigns loses.
- **Stalemate (5.2.1)**: not in check but no legal move. The game is drawn.
- **Dead position (5.2.2)**: drawn automatically when neither side can ever checkmate. We detect the standard cases:
  king v king; king and one minor piece v king; and positions where the only other pieces are bishops all on squares of
  one colour. (Other rare dead positions, such as locked pawn chains, are not detected.)
- **Draw by agreement (9.1)**: offer a draw. Club members accept only when they judge themselves clearly worse
  (engine score about one and a half pawns down) or, after 40 moves each, when the position is dead level.
  In pass-and-play the other player accepts or declines.
- **Threefold repetition (9.2)**: drawn when the same position (same player to move, same pieces on the same squares,
  same castling and en-passant possibilities) occurs for the third time. *Simplification*: FIDE requires a claim; we
  apply it automatically, as most apps do. An en-passant square only counts when an en-passant capture is actually legal.
- **Fifty-move rule (9.3)**: drawn when fifty moves by each side pass with no pawn move and no capture. *Simplification*:
  applied automatically (FIDE: on claim; automatic at 75 moves). Checkmate on the last of those moves still wins.
- **Time (6.9)**: with a clock, a player whose flag falls loses, unless the opponent cannot possibly checkmate
  (only a bare king, or a king with a single bishop or knight), in which case it is a draw.

## Clocks

None, **10 minutes** each (no increment), **5 + 3** (five minutes each plus three seconds added after each move, a
"Fischer increment", FIDE 6.3 / Guidelines III), and the blitz controls **3 + 2** and **1 + 0** ("bullet"). The clock
starts after White's first move. A player's clock turns red and pulses below a tenth of the starting time (at least
10 and at most 30 seconds: 10 s at 1 + 0, 18 s at 3 + 2, 30 s otherwise), and Podrick warns once. With a clock the club
members spend at most a fortieth of their remaining time per move.

## Rated games, takebacks and hints

Games against a club member are rated by default (Glicko-2, same as the rest of the house). A rated game allows no
takebacks and no hints. Leaving a rated game for a new one counts as resigning it. Untick **Rated** for a friendly game
with takebacks and hints. Pass-and-play games are never rated or recorded.

## Notation

Moves are shown in Standard Algebraic Notation (SAN): `Nf3`, `exd5`, `O-O`, `e8=Q+`, `Qxf7#`. Ambiguous moves add the
file, the rank, or both (`Rad1`, `R1a3`, `Qh4e1`). "Copy game" produces PGN with the Seven Tag Roster (and `SetUp`/`FEN`
for games from a set-up position). The engine also reads and writes FEN and UCI (`e2e4`, `e7e8q`).

## How strong are the club members?

The ratings shown are **estimates**, not measured against people. They were set like this:

1. **Anchor.** Pip, who plays random legal moves (with a slight taste for captures and a 50% chance of spotting a mate in one),
   is placed at about **400**, roughly where a true beginner sits on popular chess sites.
2. **Ladder.** Each level then played the level below it in bot-vs-bot matches (alternating colours, two random opening
   moves for variety, fixed node budgets so results do not depend on the device; games over 300 plies adjudicated drawn).
   Scores were converted to rating gaps with the Elo formula, gap = -400 x log10(1/score - 1).
3. **Human scale.** Engine-v-engine gaps are known to exaggerate human differences (weak engines lose to stronger engines
   far more reliably than weak humans lose to stronger humans), so the displayed ladder is compressed to steps of about
   300 points, and the top level is capped at "2000" even though its gap from Lady Grimsby measured larger.

Measured results (node-limited, November 2026 build; `calibrate.test.ts` reproduces them):

| Match (stronger first) | Games | Score | Implied Elo gap |
| --- | --- | --- | --- |
| Cousin Maud v Pip | 30 | 29.5 (98%) | about +700 (near 100%: a lower bound) |
| The Curate v Cousin Maud | 30 | 27 (90%) | about +380 |
| Colonel Hartley v The Curate | 30 | 29 (97%) | about +590 |
| Lady Grimsby v Colonel Hartley | 12 | 12 (100%) | at least +545 (a lower bound) |
| Dr Mortlake v Lady Grimsby | 12 | 10 (83%) | about +280 |

Chained from Pip = 400, these raw engine gaps would put the top level near 2900, which is not believable for a
JavaScript engine with a simple evaluation against people. We therefore show a compressed ladder (about 0.6 of the
raw gaps, rounded to the familiar 400 / 800 / 1100 / 1400 / 1700 / 2000 steps). The ordering is solid; the absolute
numbers are a guess, and real players will find some levels easier or harder than their number suggests.

Treat the numbers as a friendly guide: Pip is for absolute beginners and children; the Curate and the Colonel are
typical club-night opponents; Dr Mortlake is strong.

| Level | Shown | How it plays |
| --- | --- | --- |
| Pip the Bootboy | ~400 | random legal moves, slight preference for captures, sees mate in one half the time |
| Cousin Maud | ~800 | 1-ply search + captures, large evaluation noise, 25% random moves |
| The Curate | ~1100 | 2-ply search, moderate noise, 10% random moves, small opening book |
| Colonel Hartley | ~1400 | 3-ply search, light noise, 4% random moves |
| Lady Grimsby | ~1700 | 4-ply search, slight noise, 1% random moves |
| Dr Mortlake | ~2000 | full iterative deepening (about 7-9 plies in 2 seconds), no noise |

The engine: alpha-beta (principal-variation search) with iterative deepening, quiescence search on captures and
promotions, transposition table (Zobrist hashing), null-move pruning, late-move reductions, check extension, MVV-LVA,
killer and history move ordering, and a tapered piece-square-table evaluation (after Tomasz Michniewski's
"Simplified Evaluation Function") with pawn structure, passed pawns, rook files, bishop pair, and an endgame mop-up term
so it can finish off a bare king. It runs in a Web Worker with a time limit so the board never freezes.

## Variants and other modes

Chosen under **Variant** in the new-game dialog. Apart from the changes listed, every variant uses the ordinary rules
above (check, stalemate, the fifty-move rule and threefold repetition, applied automatically). The rule set travels in
the FEN as an extra field after the move counters (for example `... w KQkq - 0 1 atomic`), so saved games, the board,
hints and the bot always agree; "Copy game" writes a PGN `[Variant "..."]` tag as Lichess does.

Sources: the Lichess variant pages (https://lichess.org/variant, with /chess960, /kingOfTheHill, /threeCheck,
/atomic, /horde), FIDE Laws of Chess Guidelines III and Appendix (Chess960 castling), the chessprogramming wiki
(https://www.chessprogramming.org/Chess960 and /Chess960_Perft_Results), and shakmaty, the Lichess move generator,
for the exact variant rules and its perft suites (https://docs.rs/crate/shakmaty/latest/source/tests/). Odds games:
Wikipedia, "Handicap (chess)".

### Chess960 (Fischer Random)

- White's back-row pieces are shuffled into one of 960 orders; Black mirrors them. The bishops stand on opposite
  colours and the king between the two rooks. Positions are numbered 0-959 in the standard (Scharnagl) scheme; number
  518 is the ordinary start. A new game picks one at random.
- **Castling** (FIDE Chess960 rules): the king and that rook end exactly where they would in ordinary castling (king
  on g1 and rook on f1 for king-side "O-O", king on c1 and rook on d1 for queen-side "O-O-O"; the same on rank 8).
  Neither may have moved; every square between the king and its destination and between the rook and its
  destination must be empty (apart from those two pieces); the king may not be in check, pass through an attacked
  square, or land in check. Sometimes only the rook moves.
- **On the board:** to castle, move the king onto its own rook (as on Lichess). Moving the king to its castling square
  (for example e1g1) is accepted too when it is not an ordinary king move.
- **Notation:** castling rights are written in Shredder-FEN (`HAha`: the files of the castling rooks); X-FEN
  `KQkq` (the outermost rook) is read too. UCI castling moves are king-takes-rook (`e1h1`), SAN stays `O-O`.
- Verified with 22 positions from the chessprogramming wiki's Chess960 perft table (depth 3, and depth 4 for five of
  them), plus the ordinary start to depth 4 (197,281). Position 2 is misprinted there (a 7-square rank) and is left out.

### King of the Hill

- Ordinary chess, plus: a player whose king reaches one of the four centre squares d4, e4, d5 or e5 wins at once.
  The king may not move there into check. Checkmate also wins. There are no insufficient-material draws (a bare
  king can still climb the hill). The four squares are tinted on the board.

### Three-Check

- Ordinary chess, plus: the first player to give check three times wins (a checkmate also wins). Each player's strip
  shows three dots for the checks given. The FEN records checks given as `+W+B`; the Lichess "checks remaining"
  field `3+3` is read too. Drawn for lack of material only when both sides have a bare king.

### Atomic (Lichess / FICS rules)

- A capture causes an **explosion** on the capture square: the capturing piece, the captured piece, and every piece
  except pawns on the eight surrounding squares are removed. En passant explodes on the square the capturing pawn
  lands on. Promotion captures explode too.
- **Win** by blowing up the enemy king (directly or in an explosion), or by checkmate. Blowing up the enemy king wins
  even if your own king is in check at the time. A move that would blow up your own king is illegal.
- **Kings cannot capture.** Kings may stand on touching squares; while they touch, neither is in check (capturing one
  would blow up the other).
- Castling as usual, judged by these check rules (a square next to the enemy king counts as safe).
- Draw for lack of material when the only pieces left besides kings are at most one bishop or knight (as Lichess).
- Verified with shakmaty's atomic perft suite: the start (depth 4: 197,326), two middlegames and three Chess960-style
  castling positions with touching kings (depth 3-4).

### Horde (Lichess setup)

- White has 36 pawns and no king (`rnbqkbnr/pppppppp/8/1PP2PP1/PPPPPPPP/PPPPPPPP/PPPPPPPP/PPPPPPPP w kq - 0 1`); Black
  has the usual army.
- White's pawns on the first rank may move one or two squares. A two-square move from the first rank cannot be
  captured en passant (as on Lichess); ordinary two-square moves from the second rank can.
- **White wins** by checkmating Black. **Black wins** by capturing every white piece (promoted pieces included).
  A side with no legal move (not in check) is stalemated: a draw. No insufficient-material draws.
- Verified with shakmaty's horde perft suite (start, an open flank, an en-passant position; depth 4).

### Odds games against the club

Ordinary chess, unrated, where one side starts a piece short (the classic odds of the 18th and 19th centuries):
**pawn and move** (the f7 pawn; the side giving the odds plays Black, so the other side also moves first),
**knight** (the queen's knight, b1 or b8), **rook** (the queen's rook, a1 or a8, so that side cannot castle long) or
**queen**. Choose who gives the odds: the club member or you. Except in pawn and move, colours are chosen as usual.

### Podrick's Problem (the daily puzzle)

One checkmate problem a day, the same for every player (seeded by the shared daily seed for "chess"), on the Today
panel and as the last card in the new-game dialog. Mate in 1 on Monday and Tuesday, mate in 2 from Wednesday to
Saturday, mate in 3 on Sunday (the house weekly rhythm). Positions come from the Academy's mate pools, each proven an
exact mate in N, with every winning first move accepted, by the engine's exhaustive mate solver; the day also picks a
symmetry (colours swapped, files mirrored, both, or neither), so 48 positions give 192 problems. problem.test.ts re-proves
twelve weeks of problems after the symmetry is applied. The defence plays the most stubborn reply. Stars as in the
Academy: three for a clean solve, fewer after slips or hints. Showing the answer counts as a miss for the day.

### How variant games are recorded

- Classic games are recorded exactly as before: `difficulty` is the bot id (`colonel`), and rated games carry the
  bot's rating, so the chess rating and the "Beat <bot>" trophies work as they always have.
- Every other mode is **unrated** and recorded as `<mode>:<bot>` (for example `atomic:colonel`,
  `odds-knight-taken:lady` when the club member gave you a knight, `odds-queen-given:pip` when you gave the queen),
  with no opponent rating. The trophies match a bot only by its exact id, a `-<bot>` suffix, or its rating, so variant
  wins never count as "Beat the Colonel", and they never move the chess rating. Counters `<mode>Games` and
  `<mode>Wins` keep per-mode totals. Games and wins still count in the chess totals (played, won, streak).
- Podrick's Problem records once a day with `daily` set (difficulty `problem`, detail "2/3" stars or "X").
- Pass-and-play games are not recorded, as before.

### How the club plays the variants

The same engine and levels play every mode. The search knows each variant's ways to win (a position where the
opponent has just reached the hill, given a third check, blown up the king or wiped out the horde is scored as a
loss), and quiescence search also looks for a quiet winning move (a king step onto the hill, a third check). Small
evaluation terms: King of the Hill, how close each king is to the centre; Three-Check, checks already given; Atomic,
pieces beside your own king are fuses (worse when attacked), touching kings are safe; Horde, the horde's advance and a
pawn storm near the black king (and no doubled-pawn penalties for the horde). No opening book in the variants.

Bot-v-bot results (node-limited, alternating colours, 2 random opening plies, start positions varied; 300-ply cap):

| Variant | Maud v Pip | Curate v Maud | Colonel v Curate | Lady v Colonel |
| --- | --- | --- | --- | --- |
| Chess960 | 10/10 | 8/10 | 10/10 | 5.5/6 |
| King of the Hill | 9/10 | 10/10 | 7/10 | 5/6 |
| Three-Check | 10/10 | 10/10 | 9/10 | 4/6 |
| Atomic | 10/10 | 9/10 | 8/10 | 4/6 |
| Horde | 8.5/10 | 9/10 | 10/10 | 5/6 |

Every level beats the one below in every variant. The ratings shown are the ordinary chess ones; variant games are
unrated. `variants.bot.test.ts` checks that every level plays legal moves in random positions of every variant, finds
the one-move variant wins, and that the Colonel beats Cousin Maud in each (6/6 in each variant).
