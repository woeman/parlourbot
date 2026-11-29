/// <reference lib="webworker" />
import { handle, type RevReq } from './brain';

self.onmessage = (e: MessageEvent<{ id: number; req: RevReq }>) => {
  (self as unknown as Worker).postMessage({ id: e.data.id, out: handle(e.data.req) });
};
