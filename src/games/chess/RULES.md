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

None, **10 minutes** each (no increment), or **5 + 3**: five minutes each plus three seconds added after each move
(a "Fischer increment", FIDE 6.3 / Guidelines III). The clock starts after White's first move.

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
