import { registerGame, type GameDef, type RoomId } from '@/core/registry';
import { PLANNED } from './_planned';

/**
 * Rooms that are finished and tested. Games in other rooms show as "coming soon" in production builds
 * (they stay playable in `npm run dev`) so a half-built room never ships.
 */
export const RELEASED_ROOMS: RoomId[] = ['puzzle', 'cards', 'board', 'word'];
/** Games added after their room was released; they ship only once listed here. */
const LATE_GAMES = ['killer-sudoku', 'bridges', 'slitherlink', 'codebreaker', 'tea-tiles', 'marbles', 'freecell', 'pyramid', 'cribbage', 'euchre', 'reversi', 'mancala', 'morris', 'broadsides', 'go', 'cribbage', 'euchre'];
export const RELEASED_LATE_GAMES: string[] = ['killer-sudoku','bridges','slitherlink','reversi','mancala','morris','codebreaker', 'tea-tiles', 'marbles', 'freecell', 'pyramid', 'broadsides', 'go', 'cribbage', 'euchre'];

// Placeholders first (keeps room order), then each game's own def.ts replaces its placeholder.
PLANNED.forEach(registerGame);
const defs = import.meta.glob('./*/def.ts', { eager: true }) as Record<string, { default: GameDef }>;
Object.values(defs).forEach((m) => {
  const d = m.default;
  if (import.meta.env.PROD && (!RELEASED_ROOMS.includes(d.room) || (LATE_GAMES.includes(d.id) && !RELEASED_LATE_GAMES.includes(d.id)))) {
    const placeholder = PLANNED.find((p) => p.id === d.id);
    registerGame({ ...d, status: 'coming', load: undefined, tagline: placeholder?.tagline ?? d.tagline });
  } else registerGame(d);
});
