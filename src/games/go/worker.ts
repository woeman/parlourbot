/// <reference lib="webworker" />
import { mulberry32 } from '@/core/rng';
import { analyse, chooseMove, type GoLevel } from './bot';
import type { GoState } from './engine';

export type GoWorkerJob =
  | { kind: 'move'; state: GoState; seat: number; level: GoLevel; seed: number }
  | { kind: 'hint'; state: GoState; playouts: number; seed: number };
export type GoWorkerReq = GoWorkerJob & { id: number };

self.onmessage = (e: MessageEvent<GoWorkerReq>) => {
  const r = e.data;
  const rng = mulberry32(r.seed);
  const out = r.kind === 'move'
    ? { id: r.id, move: chooseMove(r.state, r.seat, r.level, rng) }
    : { id: r.id, analysis: analyse(r.state, r.playouts, rng, 2500) };
  (self as unknown as Worker).postMessage(out);
};
