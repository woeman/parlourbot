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
  { id: 'puzzle', name: 'The Puzzle Box', tagline: 'Paper, ink and a quiet mind', podrickLine: 'Sharpen your pencil, if you please. Every puzzle here has exactly one answer.' },
  { id: 'cards', name: 'The Card Table', tagline: 'Green baize and a fresh deck', podrickLine: 'Do take a seat at the felt. I have shuffled the deck most thoroughly.' },
  { id: 'board', name: 'The Board Games Club', tagline: 'Polished wood and worthy rivals', podrickLine: 'The club members are eager for a game. Some are kinder than others.' },
  { id: 'word', name: 'The Word Room', tagline: 'Tiles, triple words and a good dictionary', podrickLine: 'Mind the triple word squares. They are terribly tempting.' },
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
