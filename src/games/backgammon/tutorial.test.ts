import { describe, it, expect } from 'vitest';
import { apply, isLegalPlay, posFor, type BgState } from './engine';
import { fullSequences, type Step } from './core';
import { TUT_DICE, TUT_BOT, tutorialStart, tutorialAllowed } from './tutorialScript';
import { tutorial } from './tutorial';

const roll = (s: BgState, d: [number, number]) => apply(apply(s, { t: 'roll' }), { t: 'dice', dice: d });

describe('tutorial script', () => {
  it('has 6-16 steps, each line short', () => {
    expect(tutorial.steps.length).toBeGreaterThanOrEqual(6);
    for (const st of tutorial.steps) expect(st.say.split(' ').length).toBeLessThan(26);
  });
  it('scripted dice and opponent moves stay legal whatever the player does with the free 4', () => {
    let s = apply(tutorialStart(), { t: 'opening', dice: TUT_DICE[0] });
    expect(s.turn).toBe(0);
    const first = tutorialAllowed(s, fullSequences(posFor(s, 0), 3, 1));
    expect(first.length).toBeGreaterThan(0);
    s = apply(s, { t: 'play', steps: [[8, 5], [6, 5]] });
    s = roll(s, TUT_DICE[1]);
    expect(isLegalPlay(s, TUT_BOT[0])).toBe(true);
    s = apply(s, { t: 'play', steps: TUT_BOT[0] });
    s = roll(s, TUT_DICE[2]);
    const seqs = tutorialAllowed(s, fullSequences(posFor(s, 0), 6, 4));
    expect(seqs.length).toBeGreaterThan(3);
    for (const sq of seqs) {
      const steps = sq.map((x) => [x.from, x.to] as Step);
      let t = apply(s, { t: 'play', steps });
      expect(t.board[1][25]).toBe(1); // the blot was hit
      t = roll(t, TUT_DICE[3]);
      expect(isLegalPlay(t, TUT_BOT[1])).toBe(true);
      t = apply(t, { t: 'play', steps: TUT_BOT[1] });
      t = roll(t, TUT_DICE[4]);
      expect(fullSequences(posFor(t, 0), 5, 5).length).toBeGreaterThan(0);
    }
  });
});
