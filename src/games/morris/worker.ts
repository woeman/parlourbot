/// <reference lib="webworker" />
import { handle, type MorReq } from './brain';

self.onmessage = (e: MessageEvent<{ id: number; req: MorReq }>) => {
  (self as unknown as Worker).postMessage({ id: e.data.id, out: handle(e.data.req) });
};
