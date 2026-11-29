import { describe, expect, it } from 'vitest';
import type { GameContext } from '@/core/context';
import { readProgress, writeProgress, withAcademySlot, awardStars, setStars, readMode, writeMode } from './progress';
import { drillStars } from './drills';
import { hiddenStars } from './hiddenQueen';

function fakeCtx(): GameContext {
  let slot: unknown;
  return { save: (s: unknown) => { slot = s === undefined ? undefined : JSON.parse(JSON.stringify(s)); }, restore: () => slot } as unknown as GameContext;
}

describe('academy progress', () => {
  it('lives beside the play save without either clobbering the other', () => {
    const ctx = fakeCtx();
    let p = readProgress(ctx);
    p = awardStars(p, 'm1-1', 2).next;
    writeProgress(ctx, p);
    writeMode(ctx, 'academy');
    const play = withAcademySlot(ctx);
    play.save({ v: 1, setup: { mode: 'bot' } });
    expect(readProgress(ctx).stars['m1-1']).toBe(2);
    expect(readMode(ctx)).toBe('academy');
    expect((ctx.restore() as { setup: unknown }).setup).toEqual({ mode: 'bot' });
    play.save(undefined);
    expect(readProgress(ctx).stars['m1-1']).toBe(2);
    writeProgress(ctx, awardStars(readProgress(ctx), 'm1-2', 3).next);
    expect((ctx.restore() as { academy: { stars: Record<string, number> } }).academy.stars).toEqual({ 'm1-1': 2, 'm1-2': 3 });
  });
  it('only keeps better star counts', () => {
    const p = awardStars(readProgress(fakeCtx()), 'x', 3).next;
    expect(awardStars(p, 'x', 1).gained).toBe(0);
    expect(setStars(p, ['x', 'y'])).toEqual({ got: 3, max: 6, solved: 1 });
  });
  it('star rules', () => {
    expect(drillStars(5, 5, false)).toBe(3);
    expect(drillStars(5, 6, false)).toBe(2);
    expect(drillStars(5, 9, false)).toBe(1);
    expect(drillStars(5, 5, true)).toBe(2);
    expect(hiddenStars(0, false)).toBe(3);
    expect(hiddenStars(1, false)).toBe(2);
    expect(hiddenStars(4, false)).toBe(1);
  });
});
