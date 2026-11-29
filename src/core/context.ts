import type { PodrickPose } from '@/podrick/Podrick';
import type { ResultInput, ResultSummary, GameStats, DailyRecord } from './profiles';
import type { GameDef } from './registry';
import type { HeadToHeadInput } from './h2h';

/**
 * What the shell hands to each game's UI component.
 */
export interface GameContext {
  game: GameDef;
  /**
   * Podrick speaks in the bubble at the bottom of the screen.
   * When the player has chosen "Quiet Podrick" in Settings, chatter is skipped unless `important: true`.
   * (Hint text returned from setHint is always shown.)
   */
  say(text: string, pose?: PodrickPose, opts?: { timeoutMs?: number; important?: boolean }): void;
  /** Record a finished game against the active profile. Shows nothing; the game shows its own result dialog via showResult. */
  record(result: ResultInput): ResultSummary;
  /** Shell-styled result dialog. */
  showResult(opts: {
    title: string;
    body?: string;
    summary?: ResultSummary;
    pose?: PodrickPose;
    actions?: { label: string; primary?: boolean; onClick: () => void }[];
    /** optional: how it went for the player. Defaults to the outcome of the last ctx.record call. */
    outcome?: 'win' | 'loss' | 'draw';
    /** optional: the bot level id that was played. Defaults to the bot named by the last ctx.record call. */
    bot?: string;
  }): void;
  /** Register what the hint button does. Return text for Podrick to say, or null if the game handled it. */
  setHint(fn: (() => string | null) | null): void;
  /** Tell a running tutorial that something happened (e.g. 'placed', 'won'). */
  emit(event: string, data?: unknown): void;
  /** true while the interactive tutorial is running */
  inTutorial: boolean;
  /**
   * true when the player opened today's daily puzzle (#/play/<id>?daily=1, e.g. from the Today panel).
   * Generate from `dailyPuzzleSeed(ctx.game.id)` (@/core/daily) and record with `daily: todayKey()`.
   * If you forget `daily`, the shell fills it in while ctx.daily is true. Always false in tutorials.
   */
  daily: boolean;
  /**
   * Pass-and-play between two family members: record who beat whom (family-wide, not per profile).
   * Use `PickPlayers` from @/ui/PickPlayers to choose the two profiles. Ignored in tutorials.
   * Call once per finished game, as well as (not instead of) ctx.record.
   */
  recordHeadToHead(r: HeadToHeadInput): void;
  /** Save/restore an in-progress game for the active profile. */
  save(state: unknown | undefined): void;
  restore<T>(): T | undefined;
  /** Put controls into the shell's toolbar (new game, difficulty, undo...). */
  setToolbar(node: preact.ComponentChildren): void;
  /** Read-only copy of the active profile's stats for this game (same as getStats(gameId) from @/core/profiles). */
  getStats(): GameStats;
  /** Read-only copy of the active profile's daily record for this game (same as getDaily(gameId)). */
  getDaily(): DailyRecord;
}
