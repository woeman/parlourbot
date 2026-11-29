import { describe, expect, it } from 'vitest';
import { Chess } from './engine';
import { TUTORIAL_STAGES, tutorial } from './tutorial';

describe('tutorial', () => {
  it('stages line up with the waitFor steps and each has an allowed legal move', () => {
    const waits = tutorial.steps.filter((s) => s.waitFor).map((s) => s.waitFor);
    expect(TUTORIAL_STAGES.map((s) => s.event)).toEqual(waits);
    for (const st of TUTORIAL_STAGES) {
      const ok = new Chess(st.fen).moves().filter(st.allow);
      expect(ok.length, st.event).toBeGreaterThan(0);
    }
    expect(tutorial.steps.length).toBeLessThanOrEqual(14);
  });
});
