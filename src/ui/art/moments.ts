/** Which pose and which scene suit a moment in the shell. Pure. */
import type { GameDef } from '@/core/registry';
import type { Outcome, ResultSummary } from '@/core/profiles';
import type { PodrickPose } from '@/podrick/poses';
import type { SceneId } from './paths';

/** Podrick's pose for a game's own screens (the lesson offer, the loading table). */
export function gamePose(def: Pick<GameDef, 'id' | 'room'>): PodrickPose {
  if (def.id === 'chess' || def.id.startsWith('chess-')) return 'chess';
  if (def.id === 'dice-cup' || def.id === 'backgammon') return 'dice';
  if (def.room === 'cards') return 'deal';
  if (def.room === 'puzzle') return 'pencil';
  if (def.room === 'word') return 'read';
  return 'idle';
}

export const isStreakMilestone = (n: number | undefined) => !!n && n >= 3 && (n === 3 || n % 5 === 0);

/**
 * The result dialog's pose: the game's choice, unless it left the generic one, in which case the outcome decides
 * (applause for a win, a party for a streak milestone, a sigh for a loss, tears for a losing run).
 */
export function resultPose(o: { requested?: PodrickPose; outcome?: Outcome; summary?: ResultSummary; losingRun?: number }): PodrickPose {
  const { requested, outcome, summary, losingRun = 0 } = o;
  if (outcome === 'win' && (!requested || requested === 'cheer')) {
    if (isStreakMilestone(summary?.streak) || isStreakMilestone(summary?.dailyStreak)) return 'party';
    return 'clap';
  }
  if (outcome === 'loss' && (!requested || requested === 'oops' || requested === 'idle')) return losingRun >= 3 ? 'weep' : 'sigh';
  return requested ?? 'cheer';
}

export function resultScene(outcome: Outcome | undefined, summary?: ResultSummary): SceneId | null {
  if (summary?.newBestTime || summary?.newBestScore) return 'record';
  if (outcome === 'win') return 'win';
  if (outcome === 'loss') return 'lose';
  if (outcome === 'draw') return 'draw';
  return null;
}

/** Late at night the home hero shows the house from outside. */
export const isNight = (hour: number) => hour >= 22 || hour < 5;
