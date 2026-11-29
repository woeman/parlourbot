# Parlour Bot: read me first

*29 November 2026. Podrick has tidied up, under protest.*

**Play it:** https://claude.ai/artifact/K7iTXxuknmiTuhhGqXyyUc (private until you share it from the page's Share menu)
**Files:** `parlourbot-app.zip` (the built app; host the folder anywhere static) and `parlourbot-source.zip` (the code), both in the project's `parlourbot/` folder.

To install it on a phone, open the link, then use Add to Home Screen. After the first visit it works offline, dictionary included.

---

## What works

All four rooms are open: 34 games, each with an interactive Podrick tutorial and hints. Every game with opponents has bots at several levels, and the lowest level is easy enough to beat.

| Room | Host | Games |
|---|---|---|
| Puzzle Box | Miss Thimble | Sudoku, Kakuro, Inkwell (the daily word), Ribbons (flow), Nonograms, Minefield, Killer Sudoku, Bridges, Slitherlink, Codebreaker, Tea Tiles (tile-matching solitaire) |
| Card Table | Mr Fennick | Solitaire, Spider, FreeCell, Pyramid, Blackjack, Texas Hold'em, 500, Hearts, Rummy, Cribbage, Euchre |
| Board Games Club | Mr Mopsley | Chess (with the Academy), Checkers, Backgammon, Dominoes, Four in a Row, Dice Cup, Reversi, Mancala, Nine Men's Morris, Broadsides (hidden fleet), 9×9 Go |
| Word Room | Pip | Crossings (crossword tile game, ENABLE dictionary) |

- **Puzzles:** generated fresh each time, and every one is proven to have exactly one solution, at Easy, Medium, Hard and Expert. There's a daily paper that is the same for everyone each day.
- **Chess Academy:** 17 challenge sets with 186 positions and 1 to 3 stars each. They cover mate in 1, 2 and 3, forks, pins, skewers, discovered attacks, back-rank mates, king-and-pawn endings, piece drills, find the hidden queen, and Pawn Wars. There are seven opening courses (Italian, Ruy Lopez, Queen's Gambit, Sicilian, French, Caro-Kann, London), each with ideas, traps and a practice drill, plus eight strategy lessons. The engine checks every position in the tests.
- **Ratings:** Glicko-2 against bots of known strength, and chess bots are labelled 400 to 2000. Backgammon tracks your error rate, blunder rate and equity lost per decision. Poker tracks win rate and chips per 100 hands. Puzzles track best times, streaks and personal bests. The Ratings page explains Elo and Glicko.
- **Family:** profiles, records, a family table, head-to-head for pass-and-play games, 164 trophies, tournament nights, a leaderboard, the Almanac (a history of every game), the Wardrobe (board and card styles), ambient sound, and Podrick's moods by hour and weather.
- **Tests:** 1,214 automated tests pass. The rules were checked against published sources, and each game's RULES.md lists them.

## What's rough

- **Bot ratings are estimates.** They come from bots playing each other, not from people. The top Backgammon and Cribbage levels are only slightly stronger than the level below. Crossings levels are very far apart.
- **Expert puzzles** (Killer Sudoku, Slitherlink) can take 2 to 4 seconds to generate the first time on a slow phone. After that they're ready in advance.
- **Phones:** in a few games Podrick's speech bubble covers buttons until you close it. Some new-game dialogs are tall and need scrolling. Crossings uses tap-to-zoom rather than pinch. Tile dragging hasn't been tested on a real phone.
- **Crossings** uses ENABLE, which lacks a few newer words such as QI and ZA.
- **Ambient sound** hasn't been listened to by a human.
- **Pass and play** records head-to-head results but not ratings. Chess and Backgammon pass-and-play games aren't recorded at all.
- **Art:** anything not supplied yet uses a drawn placeholder. See below.

## Decisions I made

- **Original names:** Inkwell, Ribbons, Minefield, Four in a Row, Dice Cup, Tea Tiles, Broadsides and Crossings. No trademarked names appear in the app.
- **Style:** gloomy satirical-Victorian, as you asked. All copy is short and sarcastic, and the rules stay plain.
- **Hosts:** Podrick is the house host and tutor. The four household staff each host a room and turn up as the bots that share their names.
- **Crossings checking:** words are checked automatically, so a bad word is simply refused. There are no challenges.
- **House rules:** draw rules in Nine Men's Morris (the sources give none) and "no legal move loses" in Pawn Wars. Both are labelled in RULES.md.
- **Academy scoring:** each finished Academy set counts as one chess win. Counting every puzzle would hand out trophies too easily.
- **Online play:** not built. Every two-player game keeps its state as plain data with JSON moves, and Backgammon keeps its dice separate from moves, so a relay server can be added later.

## Questions for you

1. Should I share the link with the family, or would you rather host the app zip yourself (for example on GitHub Pages)? If you connect a GitHub repo I'll push the code there.
2. Are the bot strengths right for the children? The bottom levels are easy, but I can make them easier still.
3. Crossings: keep ENABLE, or add the newer two-letter words? A suitably licensed list that has them is harder to find.
4. Is there anything you want out, renamed, or toned down? I can make Podrick less rude, though he would resent it.

## Art still to make

Prompts are in `chatgpt-art-prompts.md` (part 1) and `chatgpt-art-prompts-2.md` (part 2) in the project folder. Part 2 has an up-to-date checklist of what's done. Already in the app are your three Podrick images, the condescending pose, all four household staff (16 poses), and the crooked mansion (used for the splash screen, the late-night home picture and the Almanac cover).

Still to make, in order of how much they'll show:

1. Podrick's wave, think, oops, bow and sleep (part 1, prompts 3, 5, 7, 8 and 9)
2. The home games room and the four room backgrounds (part 1, prompts 10 to 14)
3. Game vignettes (part 2, batch C)
4. More Podrick poses (part 2, batch B)
5. Trophies, Almanac plates, scenes, and frames (part 2, batches D to G)

Drop finished images in the project thread, or save them into `parlourbot/art/` at the paths given. Every slot already has a drawn placeholder, so nothing breaks while you wait.
