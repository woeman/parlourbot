/// <reference lib="webworker" />
import { dealGame, type FState } from './engine';
import { solveRobust } from './solver';

export type FcRequest = { id: number; type: 'verify'; deal: number } | { id: number; type: 'solve'; state: FState };

self.onmessage = (e: MessageEvent<FcRequest>) => {
  const q = e.data;
  const r = solveRobust(q.type === 'verify' ? dealGame(q.deal) : q.state);
  (self as unknown as Worker).postMessage({ id: q.id, status: r.status, moves: r.moves, nodes: r.nodes });
};
