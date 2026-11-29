/// <reference lib="webworker" />
import { mulberry32 } from '@/core/rng';
import { botMove, analyseHumanPlay, analyseHumanCube, type LevelId } from './bot';
import type { BgState, Seat } from './engine';
import type { Step } from './core';
import { playNotation } from './core';

export type WorkerReq =
  | { id: number; kind: 'bot'; state: BgState; level: LevelId; seed: number }
  | { id: number; kind: 'play'; state: BgState; steps: Step[] }
  | { id: number; kind: 'cube'; state: BgState; seat: Seat; action: 'double' | 'no double' | 'take' | 'drop' };

self.onmessage = (e: MessageEvent<WorkerReq>) => {
  const r = e.data;
  const post = (data: unknown) => (self as unknown as Worker).postMessage({ id: r.id, data });
  try {
    if (r.kind === 'bot') post(botMove(r.state, r.level, mulberry32(r.seed)));
    else if (r.kind === 'play') {
      const a = analyseHumanPlay(r.state, r.steps, 1);
      const before = { me: r.state.board[r.state.turn], opp: r.state.board[1 - r.state.turn] };
      post({ loss: a.loss, bestSteps: a.best.steps, best: playNotation(a.best.steps, before), played: playNotation(r.steps, before) });
    } else if (r.kind === 'cube') post(analyseHumanCube(r.state, r.seat, r.action));
  } catch (err) {
    (self as unknown as Worker).postMessage({ id: r.id, error: String(err) });
  }
};
