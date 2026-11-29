# How a game plugs into Parlour Bot

Parlour Bot is a static, offline-first PWA: **Vite + Preact + TypeScript**, tests with **Vitest**.
No server, no network at runtime. Everything a game needs (word lists, puzzle data) ships in the bundle.

## Folder layout (one folder per game, nothing outside it)

```
src/games/<id>/
  def.ts          default-exports a GameDef (auto-registered by src/games/index.ts via import.meta.glob)
  index.ts        lazy entry: `export { default } from './Game'; export { tutorial } from './tutorial';`
  Game.tsx        the UI component: `export default function Game({ ctx }: { ctx: GameContext })`
  engine.ts       pure logic: no DOM, no Preact. Deterministic given a seed.
  engine.test.ts  Vitest tests (generator uniqueness, rules, edge cases)
  tutorial.ts     `export const tutorial: TutorialScript`
  style.css       game-specific CSS, imported from Game.tsx; prefix every class with the game id
  RULES.md        the rules as implemented, with the source(s) you checked them against
```

The ids are fixed (see `src/games/_planned.ts`): `sudoku, kakuro, inkwell, ribbons, nonogram, minefield,
klondike, spider, blackjack, holdem, five-hundred, hearts, rummy, chess, checkers, backgammon,
dominoes, four-row, dice-cup, crossings`. Keep the name from `_planned.ts` and reuse its icon
(`import { ICONS } from '../_icons'`).

`def.ts` example:

```ts
import type { GameDef } from '@/core/registry';
import { ICONS } from '../_icons';
const def: GameDef = {
  id: 'sudoku', room: 'puzzle', name: 'Sudoku', tagline: 'Nine boxes, nine digits, one answer',
  icon: ICONS.sudoku, status: 'ready',
  difficulties: [{ id: 'easy', label: 'Easy' }, { id: 'medium', label: 'Medium' }, { id: 'hard', label: 'Hard' }, { id: 'expert', label: 'Expert' }],
  load: () => import('./index'),
};
export default def;
```

## What the shell gives you: `GameContext` (src/core/context.ts)

- `ctx.say(text, pose?)`: Podrick speaks in a bubble at the bottom. Poses: idle, wave, point, think, cheer, oops, bow, sleep.
- `ctx.setHint(fn)`: the lightbulb button in the top bar calls `fn`. Return a sentence for Podrick to say
  (and highlight the relevant cell in your UI if you can), or `null` if you handled it yourself.
  Hints should *teach*: name the technique and explain why, in plain English.
- `ctx.setToolbar(node)`: controls shown under the header (difficulty picker, New game, Undo, Pencil toggle...).
  Use `Segmented` from `@/ui/Segmented` and `.btn` / `.btn--small` / `.btn--primary` classes.
- `ctx.record({ outcome, difficulty, timeMs, score, daily, opponent, counters })`: save the result to the
  active family profile. Returns a `ResultSummary` (new best time, streaks, rating change).
  Call exactly once per finished game. Puzzles: pass `timeMs` and `difficulty`. Daily puzzles: pass `daily: todayKey()`.
- `ctx.showResult({ title, body, summary, pose, actions })`: the shared win/lose dialog. Pass the summary from `record`.
- `ctx.save(state)` / `ctx.restore()`: persist the in-progress game (JSON) so it survives closing the app. `save(undefined)` clears it.
- `ctx.daily`: true when opened as today's daily puzzle (see *Daily puzzles* below).
- `ctx.recordHeadToHead({ players, winner })`: family pass-and-play results (see below).
- `ctx.inTutorial`: true while Podrick's interactive tutorial runs. In that mode, load a fixed small tutorial
  puzzle (hard-code it), skip timers/recording, and call `ctx.emit('<event>')` when the player does the thing
  a tutorial step is waiting for.
- Helpers: `@/core/rng` (seeded `mulberry32`, `dailySeed`, `todayKey`, `shuffle`), `@/ui/useTimer`, `@/ui/format` (`fmtTime`), `@/ui/Modal`.

## Tutorials (src/tutorial/types.ts)

```ts
export const tutorial: TutorialScript = {
  title: 'How to play Sudoku',
  steps: [
    { say: 'Welcome! Sudoku is a 9 by 9 grid split into nine boxes.', pose: 'wave' },
    { say: 'This is the grid.', target: '[data-tut="board"]' },
    { say: 'Tap this empty square.', target: '[data-tut="cell-4-4"]', waitFor: 'select-4-4', hint: 'Tap the glowing square' },
    { say: 'Now tap 7 on the number pad.', target: '[data-tut="pad"]', waitFor: 'placed-7' },
  ],
};
```
Steps without `waitFor` show a Next button; steps with `waitFor` wait until the game calls `ctx.emit(name)`.
Put `data-tut="..."` attributes on the elements you spotlight. Podrick's voice: a long-suffering British pigeon
butler in a gloomy Victorian house. As much dry satire, sarcasm and sharp British glumness as possible: deadpan,
weary, faintly appalled, darkly comic ("Ah. A new game. How thrilling. I shall try to contain myself.").
The gloom goes into the jokes, never into the instructions: every rule and every step must still be crystal clear,
in short sentences, for a child or a grandparent. Sarcasm is aimed at life, fate, the weather and the game itself,
never cruelly at the player. Vary the jokes; don't repeat one gag. SUCCINCT: one sharp line beats a paragraph. Most lines under ~20 words; the joke is a short aside after the clear instruction. Explain the rules,
then walk through the interface (every button), then let them make 2–4 real moves. 6–14 steps.

## Look and feel

- The room sets CSS variables (see `src/styles/base.css`): Puzzle Box is clean paper and ink
  (`--surface`, `--pen` fountain-pen blue for player entries, `--pencil` grey for notes, `--line`).
- Draw everything with SVG/CSS. No images, no emoji in the game UI.
- Must work at 360px wide (phone portrait) up to desktop. Touch targets at least 40px on phone.
  The board should fit the screen width on a phone without horizontal scrolling. Support mouse, touch and keyboard where natural.
- Quality bar: classic and impressive, in a satirical-sad gothic storybook style: muted sepia and iron-gall ink, crosshatching, melancholy Victorian gloom. Legibility always wins over gloom. Subtle animations, satisfying feedback, no clutter.
- Leave ~120px at the bottom free (the shell already pads) so Podrick's bubble doesn't hide controls.

## Rules for working in this repo

- Only create/edit files inside your own `src/games/<id>/` folders. If you need a change to a shared file
  (core, ui, styles, tutorial, app), don't make it: describe it in your final report.
- Don't run `vite build` (other agents share `dist/`). Do run:
  `npx vitest run src/games/<id>` and `npx tsc --noEmit 2>&1 | grep 'src/games/<id>'` (ignore other folders' errors).
- To look at your UI: `npx vite --port <your port> --strictPort &` then screenshot with Playwright
  (`require('playwright')` works; Chromium is pre-installed; don't install it). Create a profile first by setting
  localStorage `pb:profiles` = `[{"id":"t","name":"Tester","avatar":0,"colour":"#2b4c7e","createdAt":0}]` and
  `pb:activeProfile` = `"t"`, then open `http://localhost:<port>/#/play/<id>` (and `#/play/<id>/tutorial`).
  Check 390x844 and 1280x800. Look at your screenshots and fix what looks off. Kill your server when done.
- Don't commit; the coordinator commits.
- Generators must be fast on a mid-range phone: aim for < 1.5 s per puzzle at the hardest level. If generation
  is slow, run it in a Web Worker (`new Worker(new URL('./worker.ts', import.meta.url), { type: 'module' })`)
  and show a "Podrick is drawing up a fresh puzzle…" state.

## Card Table: the shared deck engine (src/cards/)

- `types.ts`: `Card {rank, suit, id}` (A=1, J=11, Q=12, K=13, Joker rank 0 suit 'X'), names and symbols.
- `deck.ts`: `makeDeck({decks, suits, ranks, jokers})`, `shuffled(deck, rng)`, `deal(deck, hands, count)`, `sortHand`.
- `PlayingCard.tsx`: `<PlayingCard card faceUp selected disabled highlight onClick data-tut=... />` and `<CardSlot label />`,
  drawn in SVG, sized by `--card-w` on a parent. `BotPicker.tsx`: opponent chooser (name, ~rating, blurb).
- Every card game uses these. Don't fork your own card drawing; ask the coordinator if the API needs something.
- Head-to-head and multiplayer games implement `MatchEngine` from `src/core/match.ts` (pure state + JSON moves,
  `viewFor(state, seat)` hides other hands) so online play can be added later via a relay. Bots live in `bot.ts`
  and only see `viewFor(state, theirSeat)` (no peeking at hidden cards).
- Bots: `def.bots` lists levels with approximate ratings (Glicko scale). The lowest level is genuinely beatable
  by a beginner (makes real mistakes); the top level plays strongly. Record rated results with
  `ctx.record({ outcome, opponent: { rating: bot.rating, rd: 60 }, counters })`.
- Animate dealing and card movement (CSS transforms, ~200–300ms), respect reduced motion (`prefersReducedMotion()` from `@/core/settings`),
  and use `playSound('flip' | 'place' | 'chime' | 'win' | 'oops')` from `@/ui/sound`.
- The felt room (`data-room="cards"`) is worn dark green baize under a single gaslight.

## Board Games Club (src/games/<id>/, room "board")

- Polished but dark, scuffed old walnut (`data-room="board"`). Boards and pieces drawn in SVG: turned-wood and ivory/ebony
  pieces, inlaid boards, brass details, muted colours, subtle shadows. Classic and impressive, never cartoonish.
- Two-player games implement `MatchEngine` (src/core/match.ts) with JSON moves so online play can be added later.
  Also offer local "pass and play" (two humans on one device) where natural.
- Bots in `bot.ts`, run heavy search in a Web Worker so the UI never freezes; levels in `def.bots` with approximate
  ratings; the lowest is genuinely beatable by a child. Record rated results with `ctx.record({ outcome, opponent: { rating, rd: 60 } })`.
- Use `playSound` from `@/ui/sound` and `prefersReducedMotion()` from `@/core/settings` for move animations.

## Daily puzzles: `ctx.daily` (src/core/daily.ts)

The home screen's **Today** panel lists every ready puzzle (and any game with `def.daily: true`) and opens
`#/play/<id>?daily=1`. In that mode `ctx.daily === true` (always false in tutorials).

- Generate from `dailyPuzzleSeed(ctx.game.id)` so the whole family gets the same puzzle today.
- Optional: `dailyDifficulty(ids)` picks a difficulty that rises through the week (Monday easiest, Sunday hardest).
  Pass your difficulty ids easiest first, without 'custom'.
- Record with `ctx.record({ ..., daily: todayKey(), dailyDetail })` (as Inkwell does). If you don't pass `daily`, the
  shell fills it in for you while `ctx.daily` is true (except for games that declare `def.daily`, which manage
  their own daily mode), so the Today panel still ticks it off. Keep a separate save slot for the daily, e.g.
  `ctx.save({ ...state, daily: todayKey() })`, and ignore a restored daily from another day.

## Pass and play between family members: `ctx.recordHeadToHead` and `PickPlayers`

```tsx
import { PickPlayers, defaultSeats, seatsRecordable } from '@/ui/PickPlayers';
const [seats, setSeats] = useState(() => defaultSeats(2));       // [activeProfileId, nextProfileId]
<PickPlayers seats={seats} onChange={setSeats} labels={['White', 'Black']} />  // in your pass-and-play setup
// when the game ends:
if (seatsRecordable(seats)) ctx.recordHeadToHead({ players: [seats[0], seats[1]], winner: winnerSeat == null ? 'draw' : seats[winnerSeat]! });
```

- `players` are two different profile ids; `winner` is one of them, or `'draw'` (null also means a draw).
- Stored family-wide (pb:h2h), shown on the Leaderboard's Head to head tab, feeds trophies and tournament nights.
- Call it once per finished game, in addition to `ctx.record` (which still records for the active profile).
- A seat may be `null` (a guest): then don't call it.

## Board styles (unlockable, src/core/wardrobe.ts)

The Wardrobe sets `data-board-style` on `<html>`; src/styles/extras.css maps it to these tokens (default walnut,
always defined). Board games can adopt them for squares, frames and pieces so players' unlocked styles apply:

| token | meaning |
|---|---|
| `--board-light` / `--board-dark` | the two square colours (or the board field and its markings) |
| `--board-frame` | the frame / border around the playing area |
| `--board-line` | inlay lines, grid lines and points |
| `--board-ink` | coordinates and labels drawn on the frame |
| `--piece-light` / `--piece-dark` | the two sides' pieces |
| `--piece-rim` | outline / rim of pieces |

e.g. `fill="var(--board-dark, #8a5a36)"`. Keep your own fallback so the board still looks right outside the shell.
Card backs need nothing from games: `PlayingCard` already reads `--card-back` / `--card-brass` / `--pc-gold`, and the
Wardrobe sets them via `data-card-back`. Don't hard-code back colours on `.pcard` or you'll override the player's choice.

## Trophies and results events

`onResult(fn)` in src/core/profiles.ts fires after every `recordResult`; `onHeadToHead(fn)` in src/core/h2h.ts after every
head-to-head. Trophies (src/core/achievements.ts) read stats, `ProfileData.log` (the last 1000 results, with difficulty and
opponent rating) and head-to-heads. To be credited with "Beat <bot>", record the bot level in `difficulty`
(either the bot id, or ending in `-<botId>`) or pass the bot's exact `opponent.rating`.
