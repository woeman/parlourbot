# Chess Academy: sources, verification and house rules

## How every position is verified (see `*.test.ts` in this folder)

| Content | How it is proven |
|---|---|
| Mate in 1 / 2 / 3, back-rank mates | `bot.solveMate(fen, n, { exact: true })`: brute force over every defence, no evaluation. The stored list of winning first moves must equal the solver's list exactly; the stored line must replay to checkmate. In play, any winning first move is accepted (and any later move that still forces mate in the moves left, checked with `mate.ts`); the defender always plays the reply that delays mate longest. |
| Forks, pins, skewers, discovered attacks | Generated offline from random but realistic positions. Kept only if: the motif classifier (`motifs.ts`) recognises the theme in the key move; a full-width search scores the key move at least +1.5 pawns and at least 1.5 pawns better than any other move (depth 4 and 6 when generated, depth 5 in the tests); the stored line (key move, the engine's best reply, our best follow-up) banks at least two pawns of material. |
| King and pawn endings, the square of the pawn | Exact: `kpk.ts` builds a complete king-and-pawn-versus-king table by retrograde analysis (the same approach as the well-known KPK bitbases). Tests check it against textbook positions (opposition, king on the sixth, rook pawn with the king in the corner, the square rule, stalemate with the king in front) and check that each level is won/drawn as claimed and that some first moves fail. The opponent plays from the same table, so it defends (or attacks) perfectly. |
| Piece drills (knight's errand, rook/bishop rounds, queen and king tours, pawn sweep) | Exact breadth-first search over (square, targets left) proves the par (fewest moves); the tests replay the optimal path through the same move rules as the UI. |
| Find the hidden queen | The tests enumerate every empty square and confirm exactly one fits all clues. |
| Pawn Wars | An exact game-tree solver (`pawnSolve`, pawn games always end) proves the small levels are wins for White, who moves first. The full eight-a-side war is not claimed either way. |
| Opening lines | Every move list is replayed through the engine (`Chess.fromMoves`). Traps are checked to end in mate or in an engine-confirmed material win; main lines are checked to be roughly level. |
| Strategy quizzes | Move answers must be within 0.6 pawns of the engine's best at depth 6; tap answers are recomputed from the definition (isolated / passed pawn, outpost, bad bishop). |

## Opening theory checked against

- Italian Game and Giuoco Piano (Giuoco Pianissimo with 4.c3 Nf6 5.d3): https://en.wikipedia.org/wiki/Italian_Game , https://en.wikipedia.org/wiki/Giuoco_Piano
- Blackburne Shilling Gambit (1.e4 e5 2.Nf3 Nc6 3.Bc4 Nd4 4.Nxe5? Qg5 5.Nxf7? Qxg2 6.Rf1 Qxe4+ 7.Be2 Nf3#): https://en.wikipedia.org/wiki/Blackburne_Shilling_Gambit
- Légal Trap: https://en.wikipedia.org/wiki/L%C3%A9gal_Trap
- Ruy Lopez, Closed (5.O-O Be7 6.Re1 b5 7.Bb3 d6 8.c3 O-O 9.h3): https://en.wikipedia.org/wiki/Ruy_Lopez
- Noah's Ark Trap (Steiner v Capablanca, Budapest 1929, 8.Qxd4? c5 ... 11...c4): https://en.wikipedia.org/wiki/Ruy_Lopez,_Noah%27s_Ark_Trap
- Ruy Lopez, Exchange Variation (5.Nxe5? Qd4 regains the pawn): https://en.wikipedia.org/wiki/Ruy_Lopez,_Exchange_Variation
- Queen's Gambit Declined, Orthodox Defence: https://en.wikipedia.org/wiki/Queen%27s_Gambit_Declined
- Elephant Trap (5.cxd5 exd5 6.Nxd5? Nxd5 7.Bxd8 Bb4+ 8.Qd2 Bxd2+ 9.Kxd2 Kxd8): https://en.wikipedia.org/wiki/Queen%27s_Gambit_Declined,_Elephant_Trap
- Queen's Gambit Accepted (3.e3 b5? 4.a4 c6 5.axb5 cxb5 6.Qf3): https://en.wikipedia.org/wiki/Queen%27s_Gambit_Accepted
- Sicilian Defence, Najdorf Variation (6.Be2 e5 7.Nb3 Be7 8.O-O O-O): https://en.wikipedia.org/wiki/Sicilian_Defence,_Najdorf_Variation
- Siberian Trap in the Smith-Morra Gambit (... 9.h3?? Nd4! 10.Nxd4 Qh2#): https://en.wikipedia.org/wiki/Siberian_Trap
- French Defence, Advance Variation (3.e5 c5 4.c3 Nc6 5.Nf3 Qb6 6.Be2 cxd4 7.cxd4 Nh6): https://en.wikipedia.org/wiki/French_Defence
- Caro-Kann Defence, Classical Variation (to 10.Qxd3 e6) and the 5.Qe2 Ngf6?? 6.Nd6# trap: https://en.wikipedia.org/wiki/Caro%E2%80%93Kann_Defence
- London System (setup d4, Bf4, e3, c3, Nbd2, Bd3; the Jobava-style Nc3 version): https://en.wikipedia.org/wiki/London_System
- Opening names follow the Lichess opening explorer naming (e.g. "Italian Game: Giuoco Pianissimo", "Sicilian Defense: Najdorf Variation, Opocensky Variation" for 6.Be2): https://lichess.org/opening

## Endgame and strategy background

- Opposition and the square of the pawn: https://en.wikipedia.org/wiki/Opposition_(chess) , https://en.wikipedia.org/wiki/King_and_pawn_versus_king_endgame
- KPK bitbases and retrograde analysis: https://www.chessprogramming.org/KPK , https://www.chessprogramming.org/Retrograde_Analysis
- Tactics definitions (fork, pin, skewer, discovered attack, back-rank mate): https://en.wikipedia.org/wiki/Fork_(chess) , https://en.wikipedia.org/wiki/Pin_(chess) , https://en.wikipedia.org/wiki/Skewer_(chess) , https://en.wikipedia.org/wiki/Discovered_attack , https://en.wikipedia.org/wiki/Back-rank_checkmate
- Pawn structure, outposts, open files, bishop pair: https://en.wikipedia.org/wiki/Pawn_structure , https://en.wikipedia.org/wiki/Outpost_(chess) , https://en.wikipedia.org/wiki/Open_file , https://en.wikipedia.org/wiki/Bishop_pair
- Knight's tour and piece-mobility drills are standard teaching exercises; the drills here are original.

## House rules (variants, not FIDE chess)

- **Pawn Wars** (sometimes called the pawn game): only pawns, no kings, normal pawn moves including the double step and en passant. You win by promoting first, capturing every enemy pawn, or when your opponent has no legal move on their turn (our rule; some versions call that a draw). White always moves first.
- **Piece drills** use no kings: black pieces never move; you may not land on a square a black piece attacks (in the sweep, a black piece no longer guards anything once captured).
- **Find the hidden queen**: an original deduction puzzle; clues are squares the queen does or does not attack, with White pieces blocking her lines.
