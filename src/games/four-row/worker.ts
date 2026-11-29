/// <reference lib="webworker" />
import { chooseMove, suggest, type FourLevel } from './bot';
import type { FourState } from './engine';
import { mulberry32 } from '@/core/rng';

export type FourWorkerBody = { kind: 'move'; state: FourState; level: FourLevel; seed: number } | { kind: 'hint'; state: FourState };
export type FourWorkerReq = FourWorkerBody & { id: number };

self.onmessage = (e: MessageEvent<FourWorkerReq>) => {
  const r = e.data;
  const out = r.kind === 'move' ? { id: r.id, col: chooseMove(r.state, r.level, mulberry32(r.seed)) } : { id: r.id, hint: suggest(r.state) };
  (self as unknown as Worker).postMessage(out);
};
