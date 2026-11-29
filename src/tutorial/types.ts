import type { PodrickPose } from '@/podrick/Podrick';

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
}

export interface TutorialScript {
  title: string;
  steps: TutorialStep[];
}
