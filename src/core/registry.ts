import type { ComponentType } from 'preact';
import type { TutorialScript } from '@/tutorial/types';
import type { GameContext } from './context';

export type RoomId = 'puzzle' | 'cards' | 'board' | 'word';

export interface Difficulty {
  id: string;
  label: string;
  /** short line Podrick says about it */
  blurb?: string;
}

export interface BotLevel {
  id: string;
  name: string; // e.g. "Pip the Novice"
  /** approximate rating on the Glicko scale; shown for chess */
  rating: number;
  blurb: string;
}

export interface GameModule {
  default: ComponentType<{ ctx: GameContext }>;
  tutorial: TutorialScript;
}

export interface GameDef {
  id: string;
  room: RoomId;
  name: string;
  /** one line for the room menu */
  tagline: string;
  /** small SVG icon markup (viewBox 0 0 64 64) */
  icon: string;
  status: 'ready' | 'coming';
  difficulties?: Difficulty[];
  bots?: BotLevel[];
  /** two-player game designed so online play can be added later */
  twoPlayer?: boolean;
  daily?: boolean;
  load?: () => Promise<GameModule>;
}

export interface RoomDef {
  id: RoomId;
  name: string;
  tagline: string;
  podrickLine: string;
}

export const ROOMS: RoomDef[] = [
  { id: 'puzzle', name: 'The Puzzle Box', tagline: 'Foxed paper and a long silence', podrickLine: 'The Puzzle Box contains only puzzles. I checked. Each has one answer, unlike life. Tap one.' },
  { id: 'cards', name: 'The Card Table', tagline: 'Worn baize under a single gas lamp', podrickLine: 'The baize has seen better decades. So have I. Tap a game to deal.' },
  { id: 'board', name: 'The Board Games Club', tagline: 'Scuffed walnut and patient rivals', podrickLine: 'The club members have awaited an opponent since 1911. Some are kind. Tap a game to sit.' },
  { id: 'word', name: 'The Word Room', tagline: 'Cracked leather, heavy dictionary', podrickLine: 'Mind the triple word squares. They look generous. Most things do. Tap a game.' },
];

const games: GameDef[] = [];
export function registerGame(def: GameDef) {
  const i = games.findIndex((g) => g.id === def.id);
  if (i >= 0) games[i] = def;
  else games.push(def);
}
export function allGames(): GameDef[] {
  return games;
}
export function gamesInRoom(room: RoomId): GameDef[] {
  return games.filter((g) => g.room === room);
}
export function getGame(id: string): GameDef | undefined {
  return games.find((g) => g.id === id);
}
