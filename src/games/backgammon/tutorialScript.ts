/** Fixed dice, scripted opponent moves and move restrictions for Podrick's tutorial. */
import type { DieStep, Step } from './core';
import { newMatch, type BgState } from './engine';

/** dice in order: opening (you 3, them 1), them 6-2, you 6-4, them 3-1, you 5-5, them 4-2 */
export const TUT_DICE: [number, number][] = [[3, 1], [6, 2], [6, 4], [3, 1], [5, 5], [4, 2]];
/** the opponent's first two plays (their own numbering): leaves a blot, then enters from the bar */
export const TUT_BOT: Step[][] = [[[24, 18], [13, 11]], [[25, 22], [6, 5]]];

export function tutorialStart(): BgState {
  return newMatch({ matchLength: 0, jacoby: true, cube: true });
}

/** restrict the human's first two plays to the lesson's moves */
export function tutorialAllowed(s: BgState, seqs: DieStep[][]): DieStep[][] {
  const played = s.log.filter((l) => l.kind === 'play' && l.seat === 0).length;
  if (played === 0) return seqs.filter((q) => q[0]?.from === 8 && q[0].to === 5 && q[1]?.from === 6 && q[1].to === 5);
  // (5/1 would hit a second blot and spoil the scripted reply, so it is left out)
  if (played === 1) return seqs.filter((q) => q[0]?.from === 13 && q[0].to === 7 && q[1]?.to !== 1);
  return seqs;
}
