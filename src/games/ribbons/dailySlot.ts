import type { GameContext } from '@/core/context';
import { todayKey } from '@/core/rng';
import { fmtTime } from '@/ui/format';

/**
 * Today's daily puzzle keeps its own save slot beside the everyday game, inside the game's one save:
 *   plain value                        -> an everyday save (older saves look like this)
 *   { __slots: 1, normal?, daily? }    -> both, daily = { date, state }
 * withDailySlot(ctx) returns a ctx whose save/restore only see the slot that matches ctx.daily,
 * so a restored everyday game never stands in for the daily (and a daily from another day is ignored).
 */
interface Slots { __slots: 1; normal?: unknown; daily?: { date: string; state: unknown } }
const isSlots = (x: unknown): x is Slots => !!x && typeof x === 'object' && (x as Slots).__slots === 1;

export function withDailySlot(ctx: GameContext): GameContext {
  const raw = () => ctx.restore<unknown>();
  const normalOf = (b: unknown) => (isSlots(b) ? b.normal : b);
  const dailyOf = (b: unknown) => (isSlots(b) && b.daily?.date === todayKey() ? b.daily : undefined);
  const write = (normal: unknown, daily: Slots['daily']) => {
    if (daily === undefined) ctx.save(normal);
    else ctx.save({ __slots: 1, normal, daily } satisfies Slots);
  };
  return {
    ...ctx,
    restore: <T,>() => (ctx.daily ? dailyOf(raw())?.state : normalOf(raw())) as T | undefined,
    save: (state: unknown) => {
      const b = raw();
      if (ctx.daily) write(normalOf(b), state === undefined ? undefined : { date: todayKey(), state });
      else write(state, dailyOf(b));
    },
  };
}

/** This profile's finished result for today's daily, if any. */
export function todaysDaily(ctx: GameContext) {
  return ctx.daily ? ctx.getDaily().history[todayKey()] : undefined;
}

/** One line for the "already done today" dialog. */
export function dailyDoneBody(entry: { timeMs?: number; outcome?: string }): string {
  const t = entry.timeMs ? fmtTime(entry.timeMs) : '';
  return entry.outcome === 'win' || entry.outcome == null
    ? `You finished today’s paper${t ? ` in ${t}` : ''}. Tomorrow brings another. It always does.`
    : `Today’s attempt ended badly${t ? ` after ${t}` : ''}. One go a day. Tomorrow brings another, mercifully.`;
}
