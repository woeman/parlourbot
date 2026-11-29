import { chooseMove, suggest, type RevLevel, type RevHint } from './bot';
import type { RevState } from './engine';
import { mulberry32 } from '@/core/rng';

export type RevReq = { kind: 'move'; state: RevState; level: RevLevel; seed: number } | { kind: 'hint'; state: RevState };
export type RevRes = { sq?: number; hint?: RevHint };

export function handle(r: RevReq): RevRes {
  return r.kind === 'move' ? { sq: chooseMove(r.state, r.level, mulberry32(r.seed)) } : { hint: suggest(r.state) };
}
