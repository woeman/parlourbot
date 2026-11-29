/// <reference lib="webworker" />
import { findWinnableSeed } from './solver';

self.onmessage = (e: MessageEvent<{ seed: number }>) => {
  const r = findWinnableSeed(e.data.seed, { maxNodes: 30000, maxTries: 60 });
  (self as unknown as Worker).postMessage(r);
};
