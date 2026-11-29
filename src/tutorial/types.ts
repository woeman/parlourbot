import type { PodrickPose } from '@/podrick/Podrick';
import type { StepGesture } from '@/podrick/3d/gestures';

export interface TutorialStep {
  /** What Podrick says. Keep it short; plain English for all ages. */
  say: string;
  pose?: PodrickPose;
  /** CSS selector to spotlight, usually '[data-tut="name"]'. */
  target?: string;
  /** If set, the step waits until the game calls ctx.emit(waitFor). The player must do it. */
  waitFor?: string;
  /** Optional hint shown under the bubble while waiting. */
  hint?: string;
  /**
   * What the 3D Podrick does on this step. Optional: by default he points when there is a target, bows on the
   * first and last steps, and otherwise follows the pose (see stepGesture in src/podrick/3d/gestures.ts).
   */
  gesture?: StepGesture;
  /**
   * Events that count as a wrong move on this step (Podrick wags a finger). Optional: an event of the same kind as
   * `waitFor` (same name before the first '-') that is not the one asked for already counts.
   */
  wrong?: string[];
  /** App tours only: the route to show for this step (as passed to go(), e.g. '' for home, 'settings'). */
  route?: string;
}

export interface TutorialScript {
  title: string;
  /** an app tour rather than a game lesson (changes the bubble's labels only) */
  tour?: boolean;
  steps: TutorialStep[];
}
