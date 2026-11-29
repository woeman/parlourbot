import { chooseMove, suggest, type MorLevel, type MorHint } from './bot';
import type { MorMove, MorState } from './engine';
import { mulberry32 } from '@/core/rng';

export type MorReq = { kind: 'move'; state: MorState; level: MorLevel; seed: number } | { kind: 'hint'; state: MorState };
export type MorRes = { move?: MorMove; hint?: MorHint };

export function handle(r: MorReq): MorRes {
  return r.kind === 'move' ? { move: chooseMove(r.state, r.level, mulberry32(r.seed)) } : { hint: suggest(r.state) };
}
