/**
 * Where each optional art slot lives under public/art/, and which file stands in for which. Pure.
 * Paths are relative (the app is served with base './').
 */
import type { BotLevel, GameDef, RoomId } from '@/core/registry';
import type { Trophy, TrophyGroup } from '@/core/achievements';

export const vignettePath = (gameId: string) => `art/games/${gameId}.png`;
export const almanacPlatePath = (id: string) => `art/almanac/${id}.jpg`;

export type SceneId = 'splash' | 'loading' | 'offline' | 'empty-stats' | 'empty-trophies' | 'welcome' | 'win' | 'lose' | 'draw' | 'record' | 'today' | 'night';
export const scenePath = (id: SceneId) => `art/scenes/${id}.jpg`;

export type OrnamentId = 'divider' | 'corner' | 'frame-oval' | 'frame-rect' | 'frame-wide' | 'banner' | 'wax-seal';
export const ornamentPath = (id: OrnamentId) => `art/ornaments/${id}.png`;

export type AlmanacPlateId = 'cover' | 'ratings-elo' | 'ratings-glicko' | 'ratings-ladder' | 'ratings-bots' | 'house-history';

// ---------- household staff ----------
export type StaffId = 'pip' | 'thimble' | 'fennick' | 'mopsley';
export type StaffPose = 'idle' | 'greet' | 'win' | 'lose';
export interface StaffMember {
  id: StaffId;
  name: string;
  role: string;
  /** spoken when they greet you in their room */
  line: string;
  /** matches a bot's display name */
  match: RegExp;
}
export const STAFF: Record<StaffId, StaffMember> = {
  pip: { id: 'pip', name: 'Pip', role: 'Junior footman', line: 'The dictionary weighs more than me, sir. Pick a game. Please.', match: /\bPip\b/ },
  thimble: { id: 'thimble', name: 'Miss Thimble', role: 'Housekeeper', line: 'Every puzzle has one answer. Unlike the laundry. Pick one. Quietly.', match: /\bThimble\b/ },
  fennick: { id: 'fennick', name: 'Mr Fennick', role: 'Valet, cards a speciality', line: 'The cards are clean. The players rarely are. Take a seat.', match: /\bFennick\b/ },
  mopsley: { id: 'mopsley', name: 'Mr Mopsley', role: 'Under-butler', line: 'The boards are set. I may nod off. Wake me if you win.', match: /\bMopsley\b/ },
};
export const STAFF_IDS = Object.keys(STAFF) as StaffId[];

export const ROOM_HOST: Record<RoomId, StaffId> = { puzzle: 'thimble', cards: 'fennick', board: 'mopsley', word: 'pip' };

/** Files to try for a staff portrait: the pose, then their idle. */
export const staffChain = (id: StaffId, pose: StaffPose) =>
  [...new Set([`art/staff/${id}/${pose}.png`, `art/staff/${id}/idle.png`])];

/** The staff member a bot already is, by name (e.g. "Pip the Page-boy", "Miss Thimble"); ids alone are just levels. */
export function staffForBot(bot: Pick<BotLevel, 'name'> | undefined | null): StaffId | null {
  if (!bot) return null;
  return STAFF_IDS.find((s) => STAFF[s].match.test(bot.name)) ?? null;
}

/** Which bot a recorded result was against: the level is the difficulty (or ends in -<botId>), or the exact rating. */
export function botFromResult(def: Pick<GameDef, 'bots'> | undefined, r: { difficulty?: string; opponent?: { rating: number } } | null | undefined): BotLevel | null {
  if (!def?.bots?.length || !r) return null;
  const d = r.difficulty;
  return def.bots.find((b) => d != null && (d === b.id || d.endsWith('-' + b.id)))
    ?? (r.opponent ? def.bots.find((b) => b.rating === r.opponent!.rating) : undefined)
    ?? null;
}

// ---------- trophies ----------
/** Special trophy pictures, each overriding its group's picture for these trophy ids. */
export const TROPHY_SPECIALS: Record<string, string[]> = {
  comeback: ['comeback'],
  'lose-run-5': ['lose-run-5'],
  'streak-10': ['streak-10'],
  'tourney-won': ['tourney-won', 'tourney-3'],
  christmas: ['christmas'],
  'grand-tour': ['grand-tour'],
  'night-owl': ['night-owl'],
  'early-bird': ['early-bird'],
};
const specialOf = new Map(Object.entries(TROPHY_SPECIALS).flatMap(([file, ids]) => ids.map((id) => [id, file] as const)));
export const trophySpecial = (id: string) => specialOf.get(id) ?? null;
export const trophyFile = (id: string) => id.replace(/:/g, '-');
export const trophyGroupPath = (g: TrophyGroup) => `art/trophies/group-${g}.png`;

/** Files to try for a trophy: its own picture, its special, then its group. Then the drawn medal. */
export function trophyChain(t: Pick<Trophy, 'id' | 'group'>): string[] {
  const own = `art/trophies/${trophyFile(t.id)}.png`;
  const sp = trophySpecial(t.id);
  return [...new Set([own, ...(sp ? [`art/trophies/${sp}.png`] : []), trophyGroupPath(t.group)])];
}
