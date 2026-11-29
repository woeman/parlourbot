/// <reference lib="webworker" />
import { chooseMove, acceptsDraw, suggest, type CkLevel, type CkHint } from './bot';
import type { CkState } from './engine';
import { mulberry32 } from '@/core/rng';

export type CkWorkerBody =
  | { kind: 'move'; state: CkState; level: CkLevel; seed: number }
  | { kind: 'hint'; state: CkState }
  | { kind: 'draw'; state: CkState; botSeat: 0 | 1; level: CkLevel };
export type CkWorkerReq = CkWorkerBody & { id: number };
export interface CkWorkerRes { id: number; path?: number[]; hint?: CkHint; accept?: boolean }

export function handle(r: CkWorkerBody): Omit<CkWorkerRes, 'id'> {
  if (r.kind === 'move') return { path: chooseMove(r.state, r.level, mulberry32(r.seed)).path };
  if (r.kind === 'hint') return { hint: suggest(r.state) };
  return { accept: acceptsDraw(r.state, r.botSeat, r.level) };
}

self.onmessage = (e: MessageEvent<CkWorkerReq>) => {
  (self as unknown as Worker).postMessage({ id: e.data.id, ...handle(e.data) });
};
