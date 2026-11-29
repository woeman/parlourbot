import type { Sq } from '../engine';
import type { DrillSpec } from './drills';
import type { HiddenQueenSpec } from './hiddenQueen';
import type { Theme } from './motifs';

/** one playable challenge level */
export type LevelSpec =
  /** force mate in n (any winning first move; replies are the most stubborn defence) */
  | { kind: 'mate'; fen: string; n: number; solutions: string[]; line: string[]; theme?: Theme }
  /** play the key move and its follow-up; `alts[i]` are also accepted for our i-th follow-up move */
  | { kind: 'tactic'; fen: string; line: string[]; alts: string[][]; theme: Theme; text: string }
  /** king and pawn v king: win (promote safely) or hold the draw, against perfect play */
  | { kind: 'kpk'; fen: string; goal: 'win' | 'draw'; note: string }
  | { kind: 'drill'; drill: DrillSpec }
  | { kind: 'hidden'; spec: HiddenQueenSpec }
  /** Pawn Wars against a bot: `depth` plies, `noise` centipawns */
  | { kind: 'pawnwar'; white: Sq[]; black: Sq[]; depth: number; noise: number; note: string; provenWin?: boolean };

export interface Level {
  /** stable id used for saved stars */
  id: string;
  spec: LevelSpec;
}

export interface ChallengeSet {
  id: string;
  name: string;
  /** one line under the name */
  blurb: string;
  /** what to do, said once when the set opens (plain instructions + a little gloom) */
  intro: string;
  /** piece for the card icon */
  icon: 'p' | 'n' | 'b' | 'r' | 'q' | 'k';
  group: 'mates' | 'tactics' | 'endings' | 'drills' | 'fun';
  /** level ids, available without building the levels */
  ids: string[];
  /** the levels (generated sets build them on first access) */
  levels: Level[];
}

/** saved Academy progress */
export interface AcademyProgress {
  v: 1;
  /** best stars per level id (1-3) */
  stars: Record<string, number>;
  /** finished lessons / course sections, by id */
  done: Record<string, boolean>;
  /** where the player was (tab, set or course id), for coming back */
  last?: { tab: 'challenges' | 'openings' | 'strategy'; open?: string };
}
