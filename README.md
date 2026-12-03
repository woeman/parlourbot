# Parlour Bot

*A family games room in a damp old house, hosted by Podrick the Pigeon.*

> Good evening. I am Podrick, butler to this house. There are four rooms, thirty-odd games, and no central heating.
> Every game comes with a lesson from me, whether you want one or not. I will try to keep it brief. I usually fail.

Parlour Bot is a free games room for the whole family, from children to grandparents. It runs in the browser on
phones, tablets and computers. It needs no account and no sign-in, and after the first visit it works offline.
Every score and rating stays on your own device.

**Play it:** https://&lt;user&gt;.github.io/&lt;repo&gt;/ *(the link goes here once GitHub Pages is switched on; see [docs/DEPLOY.md](docs/DEPLOY.md))*

## The rooms

| Room | Games |
|---|---|
| **The Puzzle Box** | Sudoku, Kakuro, Killer Sudoku, Nonograms, Bridges, Slitherlink, Inkwell (a daily five-letter word), Ribbons (join the colours), Minefield (no guessing needed), Codebreaker, Tea Tiles (tile-matching patience) |
| **The Card Table** | Solitaire, Spider, FreeCell, Pyramid, Blackjack, Texas Hold'em, 500, Hearts, Rummy and Gin Rummy, Cribbage, Euchre |
| **The Board Games Club** | Chess (with the Chess Academy), Checkers, Backgammon, Dominoes, Four in a Row, Dice Cup, Reversi, Mancala, Nine Men's Morris, Broadsides (hidden fleets), 9×9 Go |
| **The Word Room** | Crossings (a crossword tile game) |

- **Puzzles** are generated fresh at Easy, Medium, Hard and Expert, and each one has exactly one solution. The daily
  papers are the same for everyone in the house each day, so arguments are fair.
- **Opponents** are bots at several levels. The lowest level can be beaten by a child. The highest cannot be
  reasoned with. Many games also offer pass-and-play.
- **Every game** has a hands-on tutorial with Podrick, plus hints that explain why.
- **Around the house:** player profiles, Glicko-2 ratings, records, trophies, a family leaderboard, head-to-head
  scores, tournament nights, the Almanac (a short history of every game) and the Wardrobe of card backs and boards.

## Install it as an app

Open the link on your phone or tablet, then:

- **iPhone or iPad (Safari):** tap Share, then **Add to Home Screen**.
- **Android (Chrome):** tap the menu, then **Install app** or **Add to Home screen**.
- **Computer (Chrome or Edge):** click the install icon in the address bar.

It then opens full screen, like any other app.

## Offline

After the first visit, the whole house is stored on the device, dictionaries included. It works on a plane, in a
cellar, or during one of the boiler's episodes. When a new version is published it downloads quietly in the
background and is used the next time you open the app.

Your records live in the browser's storage on that device only. To move them to another device, use
**Settings → Back up to a file**, then **Restore from a file** on the new one.

## Run it yourself

You need [Node.js](https://nodejs.org/) 22 or later.

```sh
npm i            # install
npm run dev      # start a local server and print its address
npm test         # run the test suite (about a minute)
npm run typecheck
npm run build    # production build into dist/
npm run notices  # regenerate THIRD-PARTY-NOTICES.md
```

## How it is built

Vite, Preact and TypeScript, with Vitest for tests. It is a static site with no server: everything a game needs
ships in the bundle, and a service worker (Workbox via vite-plugin-pwa) caches it for offline play.

```
src/
  app/        the shell: home, rooms, game screen, settings, records, and extras (Almanac, trophies, changelog...)
  core/       profiles, storage, ratings (Glicko-2), match engine, registry, daily puzzles, trophies
  games/      one folder per game: def.ts, Game.tsx, engine.ts, tests, tutorial.ts, RULES.md
  cards/      the shared deck engine and card renderer
  podrick/    Podrick in 2D and 3D, his poses, moods and speech
  tutorial/   the tutorial runner
  ui/         shared components, sound, ambience, art loading, seasonal decorations
public/art/   commissioned artwork (optional; drawn placeholders fill any gaps)
public/audio/ the radio's music, one folder per station in radio/
docs/         contracts for game builders, and deployment notes
```

### Adding a game

Read [docs/GAME-CONTRACT.md](docs/GAME-CONTRACT.md) first. In short, each game is a folder in `src/games/<id>/`
with a `def.ts` that is registered automatically, a lazy-loaded `Game.tsx`, pure logic in `engine.ts` with tests,
a Podrick tutorial, and a `RULES.md` citing where the rules were checked. Puzzles must prove a single solution in
their tests. Two-player games use the shared match engine so bots see only what they are allowed to see.

House style: gloomy storybook, muted ink and sepia. Podrick is glum, sarcastic and brief. The rules themselves stay
plain enough for a seven-year-old and their grandmother. Use original names for anything trademarked.

### Changelog

[CHANGELOG.md](CHANGELOG.md) is shown inside the app on the **What's new** page. Add a one-line entry under
**Unreleased** for anything players will notice.

## Credits and licences

- **Code:** MIT licence, © 2026 Parlour Bot contributors. See [LICENSE](LICENSE).
- **Artwork and the 3D Podrick:** commissioned for Parlour Bot, all rights reserved, and **not** covered by the MIT
  licence. See [ART-LICENSE.md](ART-LICENSE.md). The 3D model was made with Meshy.
- **Music:** the radio stations' music was made with Suno for Parlour Bot. All rights reserved, and **not** covered
  by the MIT licence. See [public/audio/AUDIO-LICENSE.md](public/audio/AUDIO-LICENSE.md).
- **Fonts:** IM Fell English SC (Igino Marini), Libre Caslon Text (Pablo Impallari) and Cinzel Decorative (Natanael Gama), SIL Open Font License 1.1, via Fontsource.
- **Word lists:** ENABLE (public domain), SCOWL (© Kevin Atkinson, MIT-like licence) and LDNOOBW (CC BY 4.0). See
  [src/games/crossings/data/LICENSES.md](src/games/crossings/data/LICENSES.md).
- **Libraries:** Preact, three.js and Workbox (all MIT). See [THIRD-PARTY-NOTICES.md](THIRD-PARTY-NOTICES.md).
- **Ratings:** the Glicko-2 system by Mark Glickman.
- **Rules:** checked against pagat.com, the FIDE Laws of Chess, the national federations for draughts, backgammon
  and Go, Wikipedia and others. Each game's `RULES.md` lists its sources.

The in-app **Credits** page (Settings → Licences and credits) has the full list.

*Podrick wishes it known that he did most of the work. He did not.*
