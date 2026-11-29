/// <reference lib="webworker" />
import { dealGame, type PState } from './engine';
import { solve } from './solver';

export type PyRequest = { id: number; type: 'find'; seed: number } | { id: number; type: 'solve'; state: PState };

/** 'find': step seeds forward from `seed` until one is proven clearable. 'solve': plan from a position. */
self.onmessage = (e: MessageEvent<PyRequest>) => {
  const q = e.data;
  const post = (m: unknown) => (self as unknown as Worker).postMessage(m);
  if (q.type === 'find') {
    let seed = q.seed >>> 0;
    for (let k = 0; k < 60; k++, seed = (seed + 1) >>> 0) {
      const r = solve(dealGame(seed), { maxNodes: 60_000 });
      if (r.status === 'solved') { post({ id: q.id, seed, status: r.status, moves: r.moves }); return; }
    }
    post({ id: q.id, seed, status: 'gaveup', moves: [] });
    return;
  }
  const r = solve(q.state, { maxNodes: 150_000 });
  post({ id: q.id, status: r.status, moves: r.moves });
};
