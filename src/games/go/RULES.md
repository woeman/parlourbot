# Go, as played in Parlour Bot

## Sources checked
- British Go Association, "The Rules of Go" (concise rules): https://www.britgo.org/rules/
- American Go Association, Concise Rules of Go (area counting, pass and resumption): https://www.usgo.org/aga-concise-rules-go
- Wikipedia, "Rules of Go" (area vs territory scoring, ko, superko, suicide, komi): https://en.wikipedia.org/wiki/Rules_of_Go
- Sensei's Library, "Positional superko" and "Chinese counting": https://senseis.xmp.net/?PositionalSuperko
- Tromp-Taylor rules (the minimal logical rule set our scoring follows once dead stones are removed): https://tromp.github.io/go.html

## The rules as implemented
- Boards: 9 x 9 (default) or 13 x 13. Black plays first; players alternate placing one stone on an empty intersection, or pass.
- **Liberties and capture.** A stone or a solidly connected group's liberties are the empty points orthogonally next to it.
  When a move leaves enemy groups with no liberties, they are removed (captured). Captures are resolved before checking the mover's own group.
- **Suicide is illegal.** A move that would leave the mover's own group with no liberties, without capturing, is refused.
- **Ko: positional superko.** A move may not recreate any earlier whole-board position (stones only, regardless of who is to move).
  This includes the basic ko (an immediate retake) and longer cycles. Chosen over situational superko because it is the
  simpler rule to explain ("the board may never repeat") and is the AGA/Chinese-style default. The message distinguishes a plain ko
  ("you may not retake at once") from a longer repetition ("superko").
- **End of play.** Two passes in a row stop play. Players then mark dead stones.
- **Dead stones.** On entering the scoring phase, Podrick auto-estimates dead stones with a few hundred random playouts from the final
  position (a group is marked dead when, on average, the opponent ends up owning its points). Either player may tap any stone to toggle its whole group.
  Both must accept. Against a bot, the bot accepts if the marking is no worse for it than its own estimate, otherwise it asks to **resume play**;
  after resumption the player who did not pass last moves first and the marks are cleared (disputes are settled on the board, as in the AGA rules).
  In pass-and-play, "Both agree: accept" records the agreement of both players.
- **Scoring: Chinese area scoring.** Each player scores their stones on the board plus empty points surrounded only by their stones
  (dead stones are removed first and count as the surrounder's area). Empty regions touching both colours (dame, seki) score for nobody.
- **Komi 7** to White for moving second. Because komi is a whole number, an exactly equal score is possible: a draw (jigo), recorded as a draw.
  (Chinese rules use 7.5 to avoid draws; the brief asked for 7.)
- **Resignation** ends the game at once.
- Prisoners (captured stones) are shown for interest; under area scoring they do not add to the score.

## The opponents (Monte Carlo tree search)
All levels run the same search in a Web Worker (`worker.ts`): UCT with RAVE (all-moves-as-first statistics), small priors at expansion
(captures and saving stones in atari are favoured, big self-ataris and first-line moves early are discouraged), and **light playouts**:
random legal moves that never fill their own eyes, with simple tactical patterns near the last move (capture a group in atari,
escape from atari) and avoidance of large self-ataris. Positional superko is enforced at the root. Levels differ by playouts and deliberate mistakes:

| Level | Playouts / move | Deliberate mistakes | Rough strength (9x9) | App rating |
|---|---|---|---|---|
| Pip the Novice | 40 | 35% random sensible move; samples among top moves | ~30 kyu | 450 |
| Miss Plover | 300 | 10%; samples among top moves | ~25 kyu | 725 |
| The Curate | 2,500 | none | ~18 kyu | 1100 |
| Old Sexton Moss | 12,000 (6 s cap) | none; resigns hopeless games | ~14 kyu | 1330 |

**Being honest about strength.** These kyu figures are estimates, not measurements against people. What we did measure (self-play, 9x9, alternating colours):
Pip beats a uniformly random player 4/4; Miss Plover beats Pip 6/6 (and 4/4 in the test suite); The Curate beats Miss Plover 6/6;
Old Sexton Moss beats The Curate 4/6. On 13x13 the Curate beat Miss Plover 4/4, but all levels are noticeably weaker there
because the same playouts are spread over a board twice the size. For calibration we leaned on published history: plain UCT/RAVE programs with light
playouts and ~10k playouts were mid-to-low double-digit kyu on 9x9 in 2006-2008, far below modern programs. Pip makes beginner mistakes on purpose
(abandons stones, ignores ataris) and a child who has done the tutorial can beat it.

**Kyu to app rating.** The app's ratings are Glicko-style numbers shared across games (new players start at 1500 with a wide uncertainty).
We map Go ranks with `rating = 2100 - 55 x kyu`, anchoring 1 dan near 2100 (the EGF's own rating for 1 dan) and a raw beginner (~30 kyu) near 450,
alongside the chess room's beginner bot (~400). It is a convenience for the app's leaderboards, not an official conversion.

Speed: about 6,000 playouts per second on 9x9 on a desktop browser core; phones are roughly 2-4x slower, which is why the top level has a time cap.

## Hints
The lightbulb runs 3,000 playouts (2.5 s cap) and suggests the best move, naming the tactic when there is one (capture, atari, saving a group in atari)
and otherwise reporting the honest Monte Carlo figure ("in N random games from there you win about P%").
