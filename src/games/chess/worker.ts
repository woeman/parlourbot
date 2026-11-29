/// <reference lib="webworker" />
import { chooseMove, analyse, acceptsDraw } from './bot';
import type { BotRequest } from './botClient';
import { mulberry32 } from '@/core/rng';

self.onmessage = (e: MessageEvent<BotRequest & { id: number }>) => {
  const r = e.data;
  try {
    let result: unknown;
    if (r.kind === 'move') result = chooseMove(r.game, r.level, mulberry32(r.seed), { timeMs: r.timeMs });
    else if (r.kind === 'analyse') result = analyse(r.game, { timeMs: r.timeMs });
    else result = acceptsDraw(r.game, r.botColor);
    (self as unknown as Worker).postMessage({ id: r.id, result });
  } catch (err) {
    (self as unknown as Worker).postMessage({ id: r.id, error: String(err) });
  }
};
