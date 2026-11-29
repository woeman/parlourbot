# Bridges (Hashiwokakero): rules as implemented

## The puzzle
- Islands (circles with a number from 1 to 8) sit on a rectangular grid.
- Connect the islands with bridges so that:
  - bridges run in straight lines, horizontally or vertically, between two islands;
  - **at most two bridges** join any pair of islands;
  - bridges **may not cross** each other or pass over an island;
  - each island has **exactly as many bridges as its number**;
  - all islands are **connected** into a single group.
- Every puzzle has exactly one solution.

Sources checked: Wikipedia, "Hashiwokakero" (rules as published by Nikoli; "Bridges" / "Chopsticks" are other
names). The original Nikoli name is not used; "Bridges" is the common English name.

## Generator
- Grows a connected network: starting from one island, repeatedly picks an island and a direction and places a
  new island 2 to 4-7 squares away (never next to another island, never on a bridge), joined by 1 or 2 bridges.
  A few extra bridges are then added between islands that already see each other (loops, bigger numbers).
- The numbers are the bridge counts. The puzzle is kept only if the **logical solver finishes it**, which proves
  the answer is unique (every deduction is sound). Tests re-check every generated puzzle with an independent
  brute-force solver (bounds propagation, crossings, cut-off groups, connectivity at the leaves).
- Sizes: Easy 7 x 7, Medium 9 x 9, Hard 12 x 12, Expert 15 x 15.

## Difficulty (logic needed)
- Level 1, counting: an island that can take exactly its number needs every possible bridge ("a 4 in a corner
  needs two bridges each way"); an island that can leave out only k bridges needs at least 2-k each way; a
  finished island takes no more; a small neighbour can't take a double; a built bridge blocks crossing ones.
- Level 2, connectivity: no join that would seal a group off from the rest ("two 1s can't be joined", "two 2s
  can't be double-bridged"); a group with only one way out must use it.
- Level 3, trial: suppose a bridge is (or is not) built, follow levels 1-2, find a contradiction.
- Easy = level 1; Medium and Hard = level 2 needed (Hard is bigger); Expert = level 3 needed.

## Interface
- Tap the water between two islands to cycle 0, 1, 2 bridges. Or drag from an island toward a neighbour.
  Or tap one island and then another. A bridge that would cross another is refused (with a shake).
- Islands turn dark when complete and red when over. **Groups** colours islands by connected group and says how
  many groups there are. Undo (U / Ctrl+Z), Clear.
- **Hint:** wrong bridges first; then the next deduction with its reason, highlighting the islands and bridges.
  "No bridge here" facts from hints are remembered so the next hint moves on.
- Saved and restored; a win records difficulty and time.
