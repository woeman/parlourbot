/**
 * Trophy definitions: pure functions of a profile's stats, its result log, the family's head-to-head
 * records and tournament history. No storage here (see ./trophies.ts for the live watcher).
 */
import type { GameDef, RoomId } from './registry';
import type { ProfileData, LogEntry } from './profiles';
import type { H2HRecord } from './h2h';
import { dailyDates, dailyGames, personalDailyStreak } from './daily';
import { houseTier, tierFor } from './tiers';

export type TrophyGroup = 'firsts' | 'stamina' | 'streaks' | 'club' | 'puzzles' | 'daily' | 'rooms' | 'ranks' | 'house' | 'family';

export const TROPHY_GROUPS: { id: TrophyGroup; name: string }[] = [
  { id: 'firsts', name: 'First wins' },
  { id: 'stamina', name: 'Stamina' },
  { id: 'streaks', name: 'Streaks' },
  { id: 'club', name: 'Club opponents' },
  { id: 'puzzles', name: 'Puzzles' },
  { id: 'daily', name: 'Daily papers' },
  { id: 'rooms', name: 'Rooms' },
  { id: 'ranks', name: 'Rank and station' },
  { id: 'house', name: 'House habits' },
  { id: 'family', name: 'Family' },
];

export interface TrophyContext {
  profileId: string;
  data: ProfileData;
  games: GameDef[];
  /** the whole family's head-to-head records */
  h2h: H2HRecord[];
  /** other family profile ids */
  others: string[];
  /** finished tournaments this profile took part in / won */
  tournamentsPlayed: number;
  tournamentsWon: number;
  /** how many trophies are already unlocked (for collector trophies) */
  unlockedCount?: number;
}

export interface Trophy {
  id: string;
  group: TrophyGroup;
  title: string;
  line: string;
  /** what to do, shown while locked */
  how: string;
  /** game this trophy belongs to (shows its icon) */
  gameId?: string;
  check(c: TrophyContext): boolean;
  /** [have, need] for a progress bar while locked */
  progress?(c: TrophyContext): [number, number];
}

/** A glum line for the first win in each game. */
export const FIRST_WIN_LINES: Record<string, [string, string]> = {
  sudoku: ['Eighty-One Squares', 'Solved a Sudoku. Not one square said thank you.'],
  kakuro: ['Sums for Pleasure', 'Did arithmetic for fun. Concerning.'],
  inkwell: ['Ink-Stained', 'Found the word. It was not "joy".'],
  ribbons: ['All Tied Up', 'Tied every ribbon. If only life were so tidy.'],
  nonogram: ['Painted by Numbers', 'Revealed the picture. Hang it nowhere.'],
  minefield: ['Still in One Piece', 'Cleared a minefield. Low bar. Cleared.'],
  'killer-sudoku': ['Sudoku With Menace', 'Survived the cages. The cages took it badly.'],
  bridges: ['Bridge Builder', 'Built bridges. Still not speaking to Aunt Edna.'],
  slitherlink: ['Loop the Loop', 'Drew one loop. Round and round, like Tuesdays.'],
  codebreaker: ['Codebreaker', 'Cracked the code. The secret was disappointing.'],
  'tea-tiles': ['Cleared the Table', 'Cleared every tile. Nobody helped. Nobody ever does.'],
  marbles: ['Not Quite Lost', 'Set a best at Lost Marbles. The board filled anyway.'],
  klondike: ['Patience Rewarded', 'Won Solitaire. Told no one.'],
  spider: ['Web Untangled', 'Beat Spider. The spider is still in the bath.'],
  blackjack: ['The House Remembers', 'Beat the dealer. The house never forgets.'],
  holdem: ['Took the Pot', 'Won the table. Spent it on candles.'],
  'five-hundred': ['Made the Bid', 'Won at 500. Partner took the credit.'],
  hearts: ['Heartless', 'Won at Hearts. Yours remains broken.'],
  rummy: ['Went Out', 'Won at Rummy. Went out first. Alone, as ever.'],
  freecell: ['Briefly Free', 'Won FreeCell. Freedom is overrated.'],
  pyramid: ['Grave Robber', 'Dismantled a pyramid. The pharaohs sulk.'],
  cribbage: ['Pegged Out', 'Won at Cribbage. Fifteen two, and that is all.'],
  euchre: ['Bowers Bowed', 'Won at Euchre. Blamed partner anyway.'],
  chess: ['The King Had It Coming', 'Won at Chess. Checkmate, with mild regret.'],
  checkers: ['Crowned', 'Won at Checkers. A small, wooden coup.'],
  backgammon: ['Borne Off', 'Won at Backgammon. The dice still mock you.'],
  dominoes: ['Chapped Out', 'Won at Dominoes. The bones approve, faintly.'],
  'four-row': ['Four in a Row', 'Lined up four. The fifth was hope.'],
  'dice-cup': ['Cup Runneth Over', 'Won at Dice Cup. Filled every box but the void.'],
  reversi: ['Flipped', 'Won at Reversi. Flipped the board. Not literally.'],
  mancala: ['Reaped Stones', 'Won at Mancala. Sowed seeds, reaped pebbles.'],
  morris: ['Mill Owner', 'Won at Morris. Nine men, all miserable.'],
  broadsides: ['Admiral of the Puddle', 'Sank the fleet. The admiral wept.'],
  go: ['Territory Held', 'Won at Go. Still renting, though.'],
  crossings: ['Cross Words', 'Won at Crossings. Not a kind word among them.'],
};

const ROOM_TROPHIES: Record<RoomId, [string, string]> = {
  puzzle: ['Master of the Puzzle Box', 'Beat every puzzle. The box is empty. So is the afternoon.'],
  cards: ['Card Sharp', 'Won at every card game. The baize is suspicious.'],
  board: ['Club Champion', 'Won every board game. The members demand a recount.'],
  word: ['Wordsmith', 'Won every word game. Lexically unbearable.'],
};

const BOT_LINES = [
  'They were barely trying. Still counts.',
  'Respectable. They will want a rematch.',
  'They will tell everyone they let you win.',
  'The strongest at the table. Now sulking.',
];

// ---- helpers over a profile ----
const played = (d: ProfileData) => Object.values(d.games).reduce((n, s) => n + (s?.played ?? 0), 0);
const won = (d: ProfileData) => Object.values(d.games).reduce((n, s) => n + (s?.won ?? 0), 0);
const lost = (d: ProfileData) => Object.values(d.games).reduce((n, s) => n + (s?.lost ?? 0), 0);
const drawn = (d: ProfileData) => Object.values(d.games).reduce((n, s) => n + (s?.drawn ?? 0), 0);
const timeMs = (d: ProfileData) => Object.values(d.games).reduce((n, s) => n + (s?.totalTimeMs ?? 0), 0);
const bestStreak = (d: ProfileData) => Math.max(0, ...Object.values(d.games).map((s) => s?.bestStreak ?? 0));
const variety = (d: ProfileData) => Object.values(d.games).filter((s) => s?.played).length;
const winsIn = (d: ProfileData, g: string) => d.games[g]?.won ?? 0;
const log = (d: ProfileData): LogEntry[] => d.log ?? [];
const bestDailyStreak = (d: ProfileData) => Math.max(0, ...Object.values(d.daily ?? {}).map((x) => x?.bestStreak ?? 0));
const dailyTotal = (d: ProfileData) => Object.values(d.daily ?? {}).reduce((n, x) => n + Object.keys(x?.history ?? {}).length, 0);
const tutorials = (d: ProfileData) => Object.keys(d.flags ?? {}).filter((k) => k.startsWith('tut:') && d.flags[k]).length;

/** Longest run of consecutive losses (abandon counts) in the log. */
export function longestLosingRun(entries: LogEntry[]): number {
  let run = 0, best = 0;
  for (const e of entries) {
    if (e.o === 'loss' || e.o === 'abandon') best = Math.max(best, ++run);
    else if (e.o === 'win') run = 0;
  }
  return best;
}
/** Current run of losses at the end of the log. */
export function currentLosingRun(entries: LogEntry[]): number {
  let n = 0;
  for (let i = entries.length - 1; i >= 0; i--) {
    const o = entries[i].o;
    if (o === 'loss' || o === 'abandon') n++;
    else if (o === 'win') break;
  }
  return n;
}
function hadComeback(entries: LogEntry[]): boolean {
  let run = 0;
  for (const e of entries) {
    if (e.o === 'loss' || e.o === 'abandon') run++;
    else if (e.o === 'win') { if (run >= 3) return true; run = 0; }
  }
  return false;
}
/** Did a log entry beat this bot level? Games store the level in `difficulty` (often as a suffix) or the bot's rating. */
export function beatBot(entries: LogEntry[], gameId: string, botId: string, rating: number): boolean {
  return entries.some((e) => e.g === gameId && e.o === 'win' && (e.d === botId || e.d?.endsWith('-' + botId) || e.r === rating));
}
const hourOf = (t: number) => new Date(t).getHours();

function puzzleGames(games: GameDef[]) {
  return games.filter((g) => g.room === 'puzzle' && g.status === 'ready');
}
const isHardKey = (k?: string) => !!k && /hard|expert/.test(k);

/** Every trophy, given the games now in the registry. */
export function allTrophies(games: GameDef[]): Trophy[] {
  const ready = games.filter((g) => g.status === 'ready');
  const has = (id: string) => ready.some((g) => g.id === id);
  const T: Trophy[] = [];
  const add = (t: Trophy) => T.push(t);
  const count = (id: string, group: TrophyGroup, title: string, line: string, how: string, need: number, f: (c: TrophyContext) => number) =>
    add({ id, group, title, line, how, check: (c) => f(c) >= need, progress: (c) => [Math.min(need, f(c)), need] });

  // ---- firsts ----
  for (const g of ready) {
    const [title, line] = FIRST_WIN_LINES[g.id] ?? [`${g.name}: Won`, `Won at ${g.name}. Nobody threw a parade.`];
    add({ id: `first:${g.id}`, group: 'firsts', gameId: g.id, title, line, how: `Win a game of ${g.name}.`, check: (c) => winsIn(c.data, g.id) > 0 });
  }

  // ---- stamina ----
  count('played-1', 'stamina', 'First Sitting', 'Finished a game. The house noticed. Barely.', 'Finish any game.', 1, (c) => played(c.data));
  count('played-10', 'stamina', 'Regular', 'Ten games. The chair has your shape now.', 'Finish 10 games.', 10, (c) => played(c.data));
  count('played-50', 'stamina', 'Fixture', 'Fifty games. Furniture with opinions.', 'Finish 50 games.', 50, (c) => played(c.data));
  count('played-100', 'stamina', 'Part of the Wallpaper', 'A hundred games. Peeling, like the rest of us.', 'Finish 100 games.', 100, (c) => played(c.data));
  count('played-500', 'stamina', 'Resident Ghost', 'Five hundred games. Are you even alive?', 'Finish 500 games.', 500, (c) => played(c.data));
  count('wins-10', 'stamina', 'Tolerably Good', 'Ten wins. Do not let it go to your head.', 'Win 10 games.', 10, (c) => won(c.data));
  count('wins-50', 'stamina', 'Alarmingly Competent', 'Fifty wins. People are talking. Unkindly.', 'Win 50 games.', 50, (c) => won(c.data));
  count('wins-100', 'stamina', 'Centurion', 'A hundred wins. Rome fell anyway.', 'Win 100 games.', 100, (c) => won(c.data));
  count('losses-10', 'stamina', 'Character Building', 'Lost ten. Character built. Spirit pending.', 'Lose 10 games. It happens.', 10, (c) => lost(c.data));
  count('losses-50', 'stamina', 'Seasoned Sufferer', 'Fifty defeats. You are one of us now.', 'Lose 50 games.', 50, (c) => lost(c.data));
  count('draw-1', 'stamina', 'Honours Even', 'A draw. Nobody happy. Very British.', 'Draw a game.', 1, (c) => drawn(c.data));
  count('hours-1', 'stamina', 'An Hour Gone', 'An hour on the clock. You will not get it back.', 'Spend an hour in timed games.', 60, (c) => Math.floor(timeMs(c.data) / 60000));
  count('hours-10', 'stamina', 'Ten Hours Gone', 'Ten hours. The clocks have stopped judging. I have not.', 'Spend ten hours in timed games.', 600, (c) => Math.floor(timeMs(c.data) / 60000));
  count('variety-5', 'stamina', 'Dabbler', 'Five different games. Commitment issues.', 'Finish 5 different games.', 5, (c) => variety(c.data));
  count('variety-10', 'stamina', 'Polymath', 'Ten different games. Master of none.', 'Finish 10 different games.', 10, (c) => variety(c.data));
  count('variety-20', 'stamina', 'Renaissance Person', 'Twenty games. The Renaissance ended, mind.', 'Finish 20 different games.', 20, (c) => variety(c.data));

  // ---- streaks ----
  count('streak-3', 'streaks', 'Hat-Trick', 'Three wins running. Suspicious.', 'Win 3 in a row at one game.', 3, (c) => bestStreak(c.data));
  count('streak-5', 'streaks', 'On a Roll', 'Five in a row. Fate is sharpening something.', 'Win 5 in a row at one game.', 5, (c) => bestStreak(c.data));
  count('streak-10', 'streaks', 'Insufferable', 'Ten straight wins. Unbearable. Well done.', 'Win 10 in a row at one game.', 10, (c) => bestStreak(c.data));
  count('lose-run-5', 'streaks', 'Rock Bottom', 'Five losses running. Things can only improve. Allegedly.', 'Lose 5 in a row. Not recommended.', 5, (c) => longestLosingRun(log(c.data)));
  add({ id: 'comeback', group: 'streaks', title: 'The Comeback', line: 'Won after three defeats. Do not get used to it.', how: 'Win straight after losing three in a row.', check: (c) => hadComeback(log(c.data)) });

  // ---- club opponents ----
  const botGames = ready.filter((g) => g.bots?.length);
  add({ id: 'club-first', group: 'club', title: 'Clubbable', line: 'Beat a club member. They will write to the committee.', how: 'Beat any bot opponent.', check: (c) => log(c.data).some((e) => e.o === 'win' && e.r != null) || botGames.some((g) => g.bots!.some((b) => beatBot(log(c.data), g.id, b.id, b.rating))) });
  const bestRating = (c: TrophyContext) => Math.max(0, ...Object.values(c.data.ratings ?? {}).map((r) => (r.rd <= 110 ? r.rating : 0)));
  count('rating-1600', 'club', 'Respectable', 'A settled 1600 somewhere. Mother is almost proud.', 'Reach a settled rating of 1600 in any game.', 1600, bestRating);
  count('rating-1800', 'club', 'Formidable', 'A settled 1800. The club stopped inviting you.', 'Reach a settled rating of 1800 in any game.', 1800, bestRating);
  add({ id: 'giant-killer', group: 'club', title: 'Giant-Killer', line: 'Beat the strongest at a table. They claim a cold.', how: 'Beat the top bot level in any game.', check: (c) => botGames.some((g) => { const b = [...g.bots!].sort((x, y) => y.rating - x.rating)[0]; return beatBot(log(c.data), g.id, b.id, b.rating); }) });
  for (const g of botGames) {
    const bots = [...g.bots!].sort((a, b) => a.rating - b.rating);
    bots.forEach((b, i) => {
      const tier = bots.length === 1 ? 1 : Math.round((i * (BOT_LINES.length - 1)) / (bots.length - 1));
      add({ id: `bot:${g.id}:${b.id}`, group: 'club', gameId: g.id, title: `Beat ${b.name}`, line: BOT_LINES[tier], how: `Beat ${b.name} at ${g.name}.`, check: (c) => beatBot(log(c.data), g.id, b.id, b.rating) });
    });
  }

  // ---- puzzles ----
  const pz = puzzleGames(ready);
  const pzWins = (c: TrophyContext) => pz.reduce((n, g) => n + winsIn(c.data, g.id), 0);
  const bestTimes = (c: TrophyContext) => pz.flatMap((g) => Object.entries(c.data.games[g.id]?.bestTimes ?? {}).map(([k, v]) => ({ g: g.id, k, v })));
  count('puzzles-25', 'puzzles', 'Puzzle Box Regular', 'Twenty-five puzzles. The box sighs when you enter.', 'Solve 25 puzzles.', 25, pzWins);
  count('puzzles-100', 'puzzles', 'Foxed and Fixed', 'A hundred puzzles. Your eyes are now sepia.', 'Solve 100 puzzles.', 100, pzWins);
  add({ id: 'brisk', group: 'puzzles', title: 'Brisk', line: 'A puzzle in under a minute. Steady on.', how: 'Solve any puzzle in under a minute.', check: (c) => bestTimes(c).some((x) => x.g !== 'inkwell' && x.v < 60000) });
  add({ id: 'hard-fast', group: 'puzzles', title: 'Lightning in the Library', line: 'A hard puzzle in under ten minutes. Show-off.', how: 'Solve a Hard or Expert puzzle in under 10 minutes.', check: (c) => bestTimes(c).some((x) => isHardKey(x.k) && x.v < 600000) });
  add({ id: 'full-set', group: 'puzzles', title: 'Full Set', line: 'Every difficulty in one puzzle. Thorough to a fault.', how: 'Solve every difficulty level of one puzzle.', check: (c) => pz.some((g) => { const ids = (g.difficulties ?? []).map((d) => d.id).filter((id) => id !== 'custom' && !/practice|daily/.test(id)); const bt = c.data.games[g.id]?.bestTimes ?? {}; return ids.length > 1 && ids.every((id) => bt[id] != null); }) });
  if (has('sudoku')) add({ id: 'sudoku-expert', group: 'puzzles', gameId: 'sudoku', title: 'Swordfish Survivor', line: 'Solved an Expert Sudoku. Go outside. Briefly.', how: 'Solve an Expert Sudoku.', check: (c) => c.data.games.sudoku?.bestTimes?.expert != null });
  if (has('minefield')) {
    add({ id: 'mine-expert', group: 'puzzles', gameId: 'minefield', title: 'Bomb Disposal', line: 'Cleared an Expert field. Hands still shaking.', how: 'Clear an Expert minefield.', check: (c) => c.data.games.minefield?.bestTimes?.expert != null });
    add({ id: 'mine-30', group: 'puzzles', gameId: 'minefield', title: 'Reckless Stroll', line: 'A Beginner field in 30 seconds. Reckless. Effective.', how: 'Clear a Beginner minefield in under 30 seconds.', check: (c) => (c.data.games.minefield?.bestTimes?.beginner ?? Infinity) < 30000 });
  }
  if (has('inkwell')) add({ id: 'inkwell-2', group: 'puzzles', gameId: 'inkwell', title: 'Second Sight', line: 'The word in two guesses. Witchcraft, frankly.', how: 'Find an Inkwell word in two guesses or fewer.', check: (c) => { const k = c.data.games.inkwell?.counters ?? {}; return ['daily1', 'daily2', 'practice1', 'practice2'].some((x) => (k[x] ?? 0) > 0); } });

  // ---- daily ----
  const streakNow = (c: TrophyContext) => Math.max(bestDailyStreak(c.data), personalDailyStreak(c.data));
  count('daily-1', 'daily', 'Morning Paper', 'Did a daily puzzle. Tomorrow, another. Forever.', 'Finish a daily puzzle.', 1, (c) => dailyTotal(c.data));
  count('daily-25', 'daily', 'Subscriber', 'Twenty-five dailies. The paperboy knows your name.', 'Finish 25 daily puzzles.', 25, (c) => dailyTotal(c.data));
  count('daily-streak-3', 'daily', 'Habit Forming', 'Three days running. A habit. Possibly a problem.', 'Do a daily 3 days in a row.', 3, streakNow);
  count('daily-streak-7', 'daily', 'A Week of It', 'Seven days running. Even God took one off.', 'Do a daily 7 days in a row.', 7, streakNow);
  count('daily-streak-30', 'daily', 'Creature of Habit', 'Thirty days. The calendar fears you.', 'Do a daily 30 days in a row.', 30, streakNow);
  add({ id: 'daily-all', group: 'daily', title: 'The Full Papers', line: 'Every daily in one day. Was the weather that bad?', how: 'Finish every daily puzzle on the same day.', check: (c) => {
    const ids = dailyGames(ready).map((g) => g.id);
    if (ids.length < 2) return false;
    return [...dailyDates(c.data)].some((d) => ids.every((g) => c.data.daily?.[g]?.history?.[d]));
  } });

  // ---- rooms ----
  const rooms = [...new Set(ready.map((g) => g.room))];
  for (const r of rooms) {
    const inRoom = ready.filter((g) => g.room === r);
    if (inRoom.length < 2) continue;
    const [title, line] = ROOM_TROPHIES[r];
    add({ id: `room:${r}`, group: 'rooms', title, line, how: `Win every game in this room (${inRoom.length}).`, check: (c) => inRoom.every((g) => winsIn(c.data, g.id) > 0), progress: (c) => [inRoom.filter((g) => winsIn(c.data, g.id) > 0).length, inRoom.length] });
  }
  if (rooms.length > 1) add({ id: 'grand-tour', group: 'rooms', title: 'The Grand Tour', line: 'Played in every room. None of them improved.', how: 'Finish a game in every room.', check: (c) => rooms.every((r) => ready.some((g) => g.room === r && c.data.games[g.id]?.played)), progress: (c) => [rooms.filter((r) => ready.some((g) => g.room === r && c.data.games[g.id]?.played)).length, rooms.length] });

  // ---- ranks (see ./tiers.ts) ----
  const tiersOf = (c: TrophyContext) => ready.filter((g) => c.data.games[g.id]?.played).map((g) => ({ g, t: tierFor(g, g.id, c.data, c.data.tierPeak?.[g.id] ?? 0).tier }));
  const bestTier = (c: TrophyContext) => Math.max(0, ...tiersOf(c).map((x) => x.t));
  add({ id: 'tier-under-any', group: 'ranks', title: 'Promoted', line: 'Under-Butler somewhere. The spoons salute you.', how: 'Reach Under-Butler in any game.', check: (c) => bestTier(c) >= 2 });
  add({ id: 'tier-butler-any', group: 'ranks', title: 'In Service', line: 'A Butler at last. The bell rings for you now.', how: 'Reach Butler in any game.', check: (c) => bestTier(c) >= 3 });
  add({ id: 'tier-head-any', group: 'ranks', title: 'Head of Staff', line: 'Head Butler. The others whisper. Mostly complaints.', how: 'Reach Head Butler in any game.', check: (c) => bestTier(c) >= 4 });
  add({ id: 'tier-grand-any', group: 'ranks', title: 'The Grand Pigeon', line: 'Grand Pigeon of the House. The rain applauds, faintly.', how: 'Reach Grand Pigeon of the House in any game.', check: (c) => bestTier(c) >= 6 });
  if (rooms.length > 1) {
    const butlerRooms = (c: TrophyContext) => { const t = tiersOf(c); return rooms.filter((r) => t.some((x) => x.g.room === r && x.t >= 3)).length; };
    count('tier-butler-rooms', 'ranks', 'Butler in Every Room', 'Butler in every room. Nowhere left to hide.', 'Reach Butler in a game in every room.', rooms.length, butlerRooms);
  }
  add({ id: 'tier-house-butler', group: 'ranks', title: 'Pillar of the House', line: 'A house tier of Butler. Furniture, but senior.', how: 'Reach a house tier of Butler (Butler in three games).', check: (c) => houseTier(ready, c.data).tier >= 3 });

  // ---- house habits ----
  add({ id: 'night-owl', group: 'house', title: 'Night Owl', line: 'A game after midnight. Go to bed.', how: 'Finish a game between midnight and 4 am.', check: (c) => log(c.data).some((e) => hourOf(e.t) < 4) });
  add({ id: 'early-bird', group: 'house', title: 'Early Bird', line: 'A game before seven. Even the rain was asleep.', how: 'Finish a game between 5 and 7 am.', check: (c) => log(c.data).some((e) => { const h = hourOf(e.t); return h >= 5 && h < 7; }) });
  add({ id: 'sunday', group: 'house', title: 'Sunday Best', line: 'Played on a Sunday. Grandmother is appalled.', how: 'Finish a game on a Sunday.', check: (c) => log(c.data).some((e) => new Date(e.t).getDay() === 0) });
  add({ id: 'christmas', group: 'house', title: 'Avoiding the Relatives', line: 'A game on Christmas Day. Hiding? Wise.', how: 'Finish a game on 25 December.', check: (c) => log(c.data).some((e) => { const d = new Date(e.t); return d.getMonth() === 11 && d.getDate() === 25; }) });
  add({ id: 'marathon', group: 'house', title: 'Marathon Sitting', line: 'Ten games in one day. Have you eaten?', how: 'Finish 10 games in a single day.', check: (c) => { const m = new Map<string, number>(); for (const e of log(c.data)) { const k = new Date(e.t).toDateString(); m.set(k, (m.get(k) ?? 0) + 1); } return [...m.values()].some((n) => n >= 10); } });
  count('tutorials-3', 'house', 'Attentive', 'Sat through three lessons. Someone had to.', 'Finish or skip 3 tutorials.', 3, (c) => tutorials(c.data));
  count('tutorials-10', 'house', 'Star Pupil', 'Ten lessons. Teacher is exhausted.', 'Finish or skip 10 tutorials.', 10, (c) => tutorials(c.data));
  count('trophies-10', 'house', 'Collector', 'Ten trophies. Dust them yourself.', 'Unlock 10 trophies.', 10, (c) => c.unlockedCount ?? 0);
  count('trophies-30', 'house', 'Curator', 'Thirty trophies. The shelf is bowing.', 'Unlock 30 trophies.', 30, (c) => c.unlockedCount ?? 0);

  // ---- family ----
  const mine = (c: TrophyContext) => c.h2h.filter((r) => r.players.includes(c.profileId));
  const h2hWins = (c: TrophyContext) => mine(c).filter((r) => r.winner === c.profileId).length;
  count('h2h-1', 'family', 'Family Feud', 'Beat a relative. Dinner will be frosty.', 'Win a pass-and-play game against family.', 1, h2hWins);
  count('h2h-10', 'family', 'Head of the Household', 'Ten family wins. Tyranny, gently.', 'Win 10 games against family.', 10, h2hWins);
  count('h2h-played-25', 'family', 'Close-Knit', 'Twenty-five family games. Nobody has moved out. Yet.', 'Play 25 games against family.', 25, (c) => mine(c).length);
  add({ id: 'h2h-draw', group: 'family', title: 'Diplomatic Incident', line: 'Drew with family. An uneasy peace.', how: 'Draw a game against family.', check: (c) => mine(c).some((r) => r.winner === 'draw') });
  add({ id: 'h2h-everyone', group: 'family', title: 'Nobody Spared', line: 'Beaten every family member. Christmas is cancelled.', how: 'Beat every other family member at least once.', check: (c) => c.others.length > 0 && c.others.every((o) => mine(c).some((r) => r.players.includes(o) && r.winner === c.profileId)), progress: (c) => [c.others.filter((o) => mine(c).some((r) => r.players.includes(o) && r.winner === c.profileId)).length, Math.max(1, c.others.length)] });
  count('tourney-played', 'family', 'Entered the Lists', 'Played in a tournament. Participation noted. Coldly.', 'Take part in a tournament night.', 1, (c) => c.tournamentsPlayed);
  count('tourney-won', 'family', 'Champion of the Parlour', 'Won tournament night. The cup is papier-mache.', 'Win a tournament night.', 1, (c) => c.tournamentsWon);
  count('tourney-3', 'family', 'Dynasty', 'Three tournaments won. Abdicate, please.', 'Win 3 tournament nights.', 3, (c) => c.tournamentsWon);

  return T;
}

/** Ids of every trophy this context has earned. Collector trophies count the others first. */
export function earnedTrophies(trophies: Trophy[], c: TrophyContext): Set<string> {
  const out = new Set<string>();
  const meta = (t: Trophy) => t.id.startsWith('trophies-');
  for (const t of trophies) if (!meta(t) && safe(t, c)) out.add(t.id);
  const withCount = { ...c, unlockedCount: Math.max(c.unlockedCount ?? 0, out.size) };
  for (const t of trophies) if (meta(t) && safe(t, withCount)) out.add(t.id);
  return out;
}
function safe(t: Trophy, c: TrophyContext): boolean {
  try { return t.check(c); } catch { return false; }
}
