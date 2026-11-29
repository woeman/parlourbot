# Ranking tiers

Every game gives each profile one of seven ranks below stairs. Code: `src/core/tiers.ts` (pure, tested in
`tiers.test.ts`), the live watcher `src/core/tierWatch.ts`, badges `src/ui/TierBadge.tsx`.

| # | Tier | Promotion note | Badge (drawn) | Art slot |
|---|---|---|---|---|
| 0 | Scullery Hand | Welcome below stairs. Mind the potatoes. | dented tin roundel, wooden spoon | `public/art/ranks/tier-1.png` |
| 1 | Footman | Congratulations. You may now carry things. | brass livery button, one chevron | `public/art/ranks/tier-2.png` |
| 2 | Under-Butler | Above the spoons. Beneath everyone else. | brass shield, two chevrons | `public/art/ranks/tier-3.png` |
| 3 | Butler | You may now sigh professionally. | ink-blue enamel shield, one key | `public/art/ranks/tier-4.png` |
| 4 | Head Butler | The silver fears you. Nobody else does. | claret enamel shield, crossed keys | `public/art/ranks/tier-5.png` |
| 5 | Majordomo | All the keys. None of the doors lead out. | brass rosette, green enamel, crown | `public/art/ranks/tier-6.png` |
| 6 | Grand Pigeon of the House | The summit. The view is mostly rain. | claret wax seal, crowned pigeon, ribbons | `public/art/ranks/tier-7.png` |

Art files are optional (square PNG, transparent background, read at 18 to 56 px). Until a file exists the
drawn SVG badge shows; the art probe (`src/ui/art/probe.ts`) swaps it in when it arrives.

## Rated games (bots, Glicko-2)

A game is rated for a profile when its def has `bots`, or the profile has a rating in it (e.g. Hold'em
sit-and-go). The tier is the highest row whose rating, games and RD are all met. Not yet played: Scullery Hand.

| Tier | Rating | Rated games | RD at most |
|---|---|---|---|
| Scullery Hand | under 800 | 0 | – |
| Footman | 800 | 1 | – |
| Under-Butler | 1050 | 3 | – |
| Butler | 1300 | 5 | 150 |
| Head Butler | 1550 | 10 | 110 (settled) |
| Majordomo | 1800 | 20 | 90 |
| Grand Pigeon | 2000 | 30 | 80 |

The games gate stops the starting rating of 1500 from making anyone a Head Butler on day one.

## Unrated games (puzzles, patience, cash tables): service points

| Source | Points |
|---|---|
| Each win | 10 × difficulty weight |
| Each daily puzzle won | +15 |
| Best daily streak | +10 per day (counts up to 30 days) |
| Best winning streak | +5 per win (counts up to 20) |
| Each difficulty cleared (best time or score set) | 25 × its weight |

Difficulty weight runs from 1 (easiest) to 4 (hardest) along `def.difficulties` (ignoring `custom`); any key
with "hard" or "expert" weighs at least 3; a single-level game weighs 2; Inkwell's daily 2, practice 1; unknown keys
1. Wins are counted by difficulty from the result log (last 1000 results); wins older than the log count at weight 1.

| Tier | Service points | Also needs |
|---|---|---|
| Scullery Hand | 0 | – |
| Footman | 10 | – (one win) |
| Under-Butler | 100 | – |
| Butler | 300 | – |
| Head Butler | 700 | – |
| Majordomo | 1500 | a win at a level weighing 3+ (multi-level games) |
| Grand Pigeon | 3000 | a win at the hardest level, and a 10-win streak or a 14-day daily streak |

Rough effort for Sudoku: Butler is about 10 Medium wins; Head Butler about 30; Majordomo about 60 plus one Hard;
Grand Pigeon is roughly 60 Expert wins with a ten-in-a-row run.

## House tier

From the spread of a profile's game tiers (games played at least once): the highest tier *t* with at least
*N* games at tier *t* or above.

| House tier | Games at that tier or above |
|---|---|
| Footman | 1 |
| Under-Butler | 2 |
| Butler | 3 |
| Head Butler | 4 |
| Majordomo | 5 |
| Grand Pigeon | 6 |

## Promotion and demotion

- `ProfileData.tierPeak` stores the best tier reached per game (and `_house`). After every result the watcher
  compares tiers with the peaks. Rising past a peak queues a promotion toast (in the trophy toast stack) and the result
  dialog shows the note and the progress bar towards the next tier. The first check of a profile back-fills silently.
- Demotion is gentle and silent. Points never fall, so puzzle ranks never drop. A rated rank is kept until the
  rating is more than 75 points below that rank's threshold, then it drops without comment. Peaks never fall,
  so climbing back is not announced again.

## Rank trophies (group "Rank and station")

Promoted (Under-Butler in any game), In Service (Butler in any), Head of Staff (Head Butler in any), The Grand Pigeon
(Grand Pigeon in any), Butler in Every Room, Pillar of the House (house tier Butler).
