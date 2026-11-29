/**
 * Academy progress lives inside the chess save slot (ctx.save / ctx.restore, per family profile) under the
 * key `academy`, next to the in-progress game. `withAcademySlot` wraps the context for the Play screen so
 * its saves keep the Academy's data instead of overwriting it.
 */
import type { GameContext } from '@/core/context';
import type { AcademyProgress } from './types';

const EMPTY: AcademyProgress = { v: 1, stars: {}, done: {} };

type Slot = Record<string, unknown> & { academy?: AcademyProgress; mode?: 'play' | 'academy' };

export function readProgress(ctx: GameContext): AcademyProgress {
  const s = ctx.restore<Slot>();
  const a = s?.academy;
  return a && a.v === 1 ? { ...EMPTY, ...a, stars: { ...a.stars }, done: { ...a.done } } : { ...EMPTY, stars: {}, done: {} };
}

export function writeProgress(ctx: GameContext, p: AcademyProgress): void {
  const s = ctx.restore<Slot>() ?? {};
  ctx.save({ ...s, academy: p });
}

export function readMode(ctx: GameContext): 'play' | 'academy' {
  return ctx.restore<Slot>()?.mode === 'academy' ? 'academy' : 'play';
}
export function writeMode(ctx: GameContext, mode: 'play' | 'academy'): void {
  const s = ctx.restore<Slot>() ?? {};
  ctx.save({ ...s, mode });
}

/** a context for the Play screen whose save() keeps the Academy's part of the slot */
export function withAcademySlot(ctx: GameContext): GameContext {
  return {
    ...ctx,
    save: (state: unknown) => {
      const s = ctx.restore<Slot>();
      const keep: Slot = {};
      if (s?.academy) keep.academy = s.academy;
      if (s?.mode) keep.mode = s.mode;
      if (state === undefined) ctx.save(Object.keys(keep).length ? keep : undefined);
      else ctx.save({ ...(state as object), ...keep });
    },
  };
}

/** record a better star count; returns how many stars were gained (0 if not better) */
export function awardStars(p: AcademyProgress, id: string, stars: number): { next: AcademyProgress; gained: number } {
  const before = p.stars[id] ?? 0;
  if (stars <= before) return { next: p, gained: 0 };
  return { next: { ...p, stars: { ...p.stars, [id]: stars } }, gained: stars - before };
}

export function setStars(p: AcademyProgress, ids: string[]): { got: number; max: number; solved: number } {
  let got = 0, solved = 0;
  for (const id of ids) { const s = p.stars[id] ?? 0; got += s; if (s) solved++; }
  return { got, max: ids.length * 3, solved };
}
