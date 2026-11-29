/**
 * Main-thread client for the backgammon worker (bot moves and move analysis).
 * Falls back to running on the main thread if Workers are unavailable.
 */
import type { WorkerReq } from './worker';
import type { BgMove } from './engine';
import type { CubeReview } from './bot';
import type { Step } from './core';

export interface PlayVerdict {
  loss: number;
  best: string;
  bestSteps: Step[];
  played: string;
}

type Pending = { resolve: (v: unknown) => void; reject: (e: unknown) => void };
let worker: Worker | null = null;
let failed = false;
let seq = 0;
const pending = new Map<number, Pending>();

function getWorker(): Worker | null {
  if (failed) return null;
  if (worker) return worker;
  try {
    worker = new Worker(new URL('./worker.ts', import.meta.url), { type: 'module' });
    worker.onmessage = (e: MessageEvent<{ id: number; data?: unknown; error?: string }>) => {
      const p = pending.get(e.data.id);
      if (!p) return;
      pending.delete(e.data.id);
      if (e.data.error) p.reject(new Error(e.data.error));
      else p.resolve(e.data.data);
    };
    worker.onerror = () => { failed = true; for (const p of pending.values()) p.reject(new Error('worker failed')); pending.clear(); worker = null; };
  } catch {
    failed = true;
    return null;
  }
  return worker;
}

type Req = WorkerReq extends infer R ? (R extends { id: number } ? Omit<R, 'id'> : never) : never;

async function local(req: Req): Promise<unknown> {
  const bot = await import('./bot');
  const { mulberry32 } = await import('@/core/rng');
  const { playNotation } = await import('./core');
  if (req.kind === 'bot') return bot.botMove(req.state, req.level, mulberry32(req.seed));
  if (req.kind === 'play') {
    const a = bot.analyseHumanPlay(req.state, req.steps, 1);
    const before = { me: req.state.board[req.state.turn], opp: req.state.board[1 - req.state.turn] };
    return { loss: a.loss, bestSteps: a.best.steps, best: playNotation(a.best.steps, before), played: playNotation(req.steps, before) };
  }
  return bot.analyseHumanCube(req.state, req.seat, req.action);
}

function call<T>(req: Req): Promise<T> {
  const w = getWorker();
  if (!w) return local(req) as Promise<T>;
  const id = ++seq;
  return new Promise<T>((resolve, reject) => {
    pending.set(id, { resolve: resolve as (v: unknown) => void, reject });
    w.postMessage({ ...req, id });
  }).catch(() => local(req) as Promise<T>);
}

export const brain = {
  bot: (r: Extract<Req, { kind: 'bot' }>) => call<BgMove>(r),
  play: (r: Extract<Req, { kind: 'play' }>) => call<PlayVerdict>(r),
  cube: (r: Extract<Req, { kind: 'cube' }>) => call<CubeReview>(r),
};
