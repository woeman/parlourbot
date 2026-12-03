# The Attendance Register

Opt-in, per profile. Code: `src/core/register.ts` (pure rules + Podrick's lines), `src/core/registerWatch.ts`
(marks attendance on every result), UI in `src/app/extras/RegisterPanel.tsx` (home panel, vow dialog,
result-dialog note, level-up toast). Data lives in `ProfileData.register`, so it travels with backups.

- **Vows:** every day; once a week; or N days a week (2 to 6). Weeks run Monday to Sunday.
- **A visit** is a day the profile finishes any game (win, loss, draw or resignation).
- **Points per kept period:** daily 15; weekly 25; N a week 15 × N. Extra visits earn nothing.
- **Streak bonus** (streak length in weeks; a daily streak of 14 days is 2 weeks): 2 weeks ×1.5 (Dogged),
  4 weeks ×2 (Relentless), 8 weeks ×3 (Incurable).
- **Doctor's notes:** start with one; one more at each new level; hold up to 1 + floor(level / 3).
  A missed period spends one automatically and the streak survives (but does not grow). With none, the streak resets.
- **Grace:** the first period of a vow cannot be missed.
- **Changing or renouncing a vow** banks points, notes and best streak; the streak restarts. Levels never drop.
- **Levels** (points): Passing Stranger 0, Occasional Caller 50, Familiar Face 150, Regular 350, Fixture 700,
  Part of the Furniture 1200, Damp Patch 2000, Lodger Nobody Invited 3200, Resident Haunting 5000, Bound to the House 8000.
- **Podrick's scorn** (`scorn(level)`): 0 at levels I–II, 1 at III–IV, 2 at V–VII, 3 at VIII–X. It picks his
  home greeting ("Oh. You again", "You never left, did you"), his vow lines and the result-dialog note.

This is separate from the per-game ranking tiers (`docs/TIERS.md`): tiers measure skill in a game; the
Register measures how stubbornly you turn up.
