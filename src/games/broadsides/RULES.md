# Broadsides, as played in Parlour Bot

Broadsides is the classic pencil-and-paper naval guessing game (played in Britain since before the First World War, and later sold as
a commercial board game). We use an original name.

## Sources checked
- Wikipedia's article on the paper-and-pencil naval guessing game (history, the 10 x 10 grid, the 5-4-3-3-2 fleet, the "salvo" variant)
- The rules sheet of the commercial Milton Bradley / Hasbro edition (10 x 10 grid A-J by 1-10, fleet of five, alternate single shots, "hit", "miss", "you sank my ...")
- Nick Berry, DataGenetics blog, December 2011, an analysis of search strategies for this game: https://www.datagenetics.com/blog/december32011/ (hunt/target, parity, probability density)

## The rules as implemented
- Each player has a 10 x 10 chart, rows A-J and columns 1-10, and a fleet of five ships:
  Ship of the Line (5), Frigate (4), Corvette (3), Sloop (3), Cutter (2).
- Ships lie in straight lines, across or down, entirely on the chart, and never overlap.
- **No touching (optional, off by default).** When on, ships may not touch each other at all, not even diagonally at a corner.
  Off matches the commercial rules, where ships may sit side by side. (Many paper-and-pencil traditions use "no touching"; hence the option.)
- Players take turns firing one shot at a square of the enemy chart. The defender announces miss, hit, or sunk (when every square of a ship is hit), and which ship sank.
- **Fire again on a hit (optional, off by default).** When on, a hit earns another shot straight away.
- The first to sink the whole enemy fleet wins. There are no draws.
- At the end both fleets are revealed.

## Hidden information
`viewFor(state, seat)` hides the other seat's ships until they are sunk (a sunk ship's position is public, as it is announced).
Bots choose moves from that view only; a test checks that the choice does not depend on where unsunk ships really are.

## Pass and play
Two people share one device. Between every turn (and between the two placements) a full-screen "Hand the device to Player N" card hides
both charts until the next player taps to continue. After a shot, the shooter sees the result for a moment before the card appears.
The result is recorded from Player 1's point of view (the active profile), with no rating.

## The opponents
| Level | Method | Average shots to sink a random fleet (simulated) | App rating |
|---|---|---|---|
| Midshipman Tibbs | Random shots; follows up a hit only a quarter of the time | ~74 | 800 |
| Captain Grue | Hunt and target: checkerboard parity hunting, then extends along hits | ~50 (45 with no touching) | 1150 |
| Admiral Fenwick-Dour | Probability density: counts every placement of each surviving ship consistent with misses, hits and sunk ships; placements through unsunk hits weigh much more; uses the no-touching rule when on | ~43 (38 with no touching) | 1450 |

A child playing sensibly needs roughly 60-70 shots, so the Midshipman is genuinely beatable; pure random fire averages about 96.
The game is luck-heavy, so ratings move slowly and the gaps are modest.

## Hints
The lightbulb runs the expert's probability count from your own view, glows the best square, shades the chart by likelihood,
and explains: "hunting" (how many placements pass through that square) or "targeting" (an unsunk hit: the rest of the ship lies beside it).
