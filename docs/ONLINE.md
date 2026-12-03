# Online leaderboards

Players on different devices can join a private **group** and compare records: a board for each game and
the **House Cup**, a combined tally. Everything else in the app stays offline and on the device.

## How it works

- The backend is a free [Supabase](https://supabase.com) project. The app calls five Postgres functions
  (`pb_create_group`, `pb_group_info`, `pb_push`, `pb_board`, `pb_leave`) through Supabase's REST endpoint
  with plain `fetch` (`src/core/online/api.ts`). There is no SDK.
- The tables are locked: row level security is on with no policies, and the public key has no table grants.
  Only the functions can read or write, and they enforce the rules.
- A **group** is identified by a 6-character code (no 0/O/1/I). Anyone with the code can read its board.
  Groups hold at most 60 players.
- A **player** on a board is a random UUID made on the device, plus a random secret stored only on that
  device (the server keeps its SHA-256). Only that device can update or delete its line.
- **What is uploaded** (`src/core/online/snapshot.ts`): the player's name, colour and avatar, and for each
  played game: played/won/lost/drawn, best run, tier, rating or service points, best times and best scores.
  Overall: house tier, wins, games played, trophies, daily run and Attendance Register level. Saved games,
  history and settings never leave the device.
- **When**: a few seconds after each finished game, on launch, when the connection comes back, and when
  the Online tab is opened. Offline uploads simply wait.
- **The House Cup**: in each game that at least two members have played, members are ranked by rating (rated
  games) or service points (the rest). Places score 10, 7, 5, 4, 3, 2, then 1; ties share the better place.

## Setting it up (once)

1. Create a Supabase project.
2. In its SQL Editor, paste all of `supabase/setup.sql` and press Run. It is safe to run again.
3. Put the project URL and the anon / publishable key in `src/core/online/config.ts`, or build with
   `VITE_PB_ONLINE_URL` and `VITE_PB_ONLINE_KEY`. Both are public by design. Never put the service_role or
   secret key in the app.

Without a URL and key the Online tab says it is not connected, and nothing is sent anywhere.

## Testing

`src/core/online/snapshot.test.ts` covers the snapshot and the cup. The SQL was tested against a local
Postgres 16 with `anon` and `authenticated` roles emulating Supabase, including wrong secrets, direct table
access (refused) and leaving.
