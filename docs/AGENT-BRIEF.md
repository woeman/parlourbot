# Brief for every Parlour Bot game builder

- Project: /home/claude/parlourbot, a family games PWA (offline, phone + desktop). Vite + Preact 11 + TypeScript, Vitest.
- Read docs/GAME-CONTRACT.md fully first (incl. the room sections), then src/core/context.ts, src/core/registry.ts,
  src/core/match.ts, src/core/profiles.ts, src/tutorial/types.ts, src/styles/base.css, src/app/GameScreen.tsx,
  and one finished game in your room for conventions (puzzle: src/games/minefield/, cards: src/games/hearts/ and src/cards/,
  board: src/games/rummy/ for a bot game structure).
- Your game ids already have placeholders in src/games/_planned.ts. Create src/games/<id>/def.ts with status 'ready',
  the same name, and your own icon (inline SVG string, viewBox 0 0 64 64, muted ink colours).
- Preact 11 does NOT add "px" to numeric inline styles: always use strings like '40px'.
- Tone: gloomy, satirical-sad gothic storybook (muted sepia and ink, crosshatching). Podrick, a long-suffering pigeon
  butler: maximum sharp sarcastic British glumness, but SUCCINCT (one line, usually under 20 words). Rules and
  instructions stay crystal clear for kids and grandparents.
- Original names for anything trademarked. Verify rules against reliable sources (pagat.com, Wikipedia, official
  federations) and write RULES.md with citations and any variant choices.
- Puzzles: generated, difficulty levels, GUARANTEED SINGLE SOLUTION (prove with a solver in tests), generation under
  ~1.5 s on a phone (Web Worker if needed). Two-player/multiplayer: MatchEngine with JSON moves, viewFor hides hidden
  info, bots only see their view, levels in def.bots with approximate ratings, lowest beatable by a child, bot search in a
  Web Worker if heavy, pass-and-play where natural.
- Every game: Podrick tutorial with fixed positions and real moves (waitFor), hints that explain, save/restore,
  ctx.record once per finished game, solid Vitest tests, screenshots at 390x844 and 1280x800 that you inspect and fix
  (no horizontal scroll on phones).
- Only create/edit files inside your own src/games/<id>/ folders. Don't run `vite build`, don't commit, don't touch
  shared files (describe needed shared changes in your report). Use your assigned dev-server port with --strictPort;
  kill it when done. Keep scratch files in your own subfolder of the scratchpad.
- Final report: what you built, rule choices, test counts, bot/generator results, rough edges.
