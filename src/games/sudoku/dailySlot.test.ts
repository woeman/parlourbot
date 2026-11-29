import { describe, expect, it } from 'vitest';
import type { GameContext } from '@/core/context';
import { todayKey } from '@/core/rng';
import { withDailySlot } from './dailySlot';

function fakeCtx(daily: boolean, store: { v: unknown }): GameContext {
  return { daily, save: (s: unknown) => { store.v = s; }, restore: () => store.v } as unknown as GameContext;
}

describe('daily save slot', () => {
  it('keeps the everyday save and the daily save apart', () => {
    const store = { v: undefined as unknown };
    const everyday = withDailySlot(fakeCtx(false, store));
    const daily = withDailySlot(fakeCtx(true, store));
    everyday.save({ v: 1, n: 'normal' });
    expect(daily.restore()).toBeUndefined(); // an everyday game never stands in for the daily
    daily.save({ v: 1, n: 'daily' });
    expect(everyday.restore()).toEqual({ v: 1, n: 'normal' });
    expect(daily.restore()).toEqual({ v: 1, n: 'daily' });
    everyday.save({ v: 1, n: 'normal 2' });
    expect(daily.restore()).toEqual({ v: 1, n: 'daily' });
    daily.save(undefined);
    expect(store.v).toEqual({ v: 1, n: 'normal 2' }); // back to a plain everyday save
  });
  it('ignores a daily save from another day, and reads old plain saves', () => {
    const store = { v: { __slots: 1, normal: { v: 1 }, daily: { date: '2001-01-01', state: { v: 1, old: true } } } as unknown };
    expect(withDailySlot(fakeCtx(true, store)).restore()).toBeUndefined();
    expect(withDailySlot(fakeCtx(false, store)).restore()).toEqual({ v: 1 });
    store.v = { v: 1, plain: true };
    expect(withDailySlot(fakeCtx(false, store)).restore()).toEqual({ v: 1, plain: true });
    withDailySlot(fakeCtx(true, store)).save({ d: 1 });
    expect(store.v).toEqual({ __slots: 1, normal: { v: 1, plain: true }, daily: { date: todayKey(), state: { d: 1 } } });
  });
});
