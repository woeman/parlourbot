import { chooseMove, suggest, type ManLevel, type ManHint } from './bot';
import type { ManState } from './engine';
import { mulberry32 } from '@/core/rng';

export type ManReq = { kind: 'move'; state: ManState; level: ManLevel; seed: number } | { kind: 'hint'; state: ManState };
export type ManRes = { pit?: number; hint?: ManHint };

export function handle(r: ManReq): ManRes {
  return r.kind === 'move' ? { pit: chooseMove(r.state, r.level, mulberry32(r.seed)) } : { hint: suggest(r.state) };
}
