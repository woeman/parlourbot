/// <reference lib="webworker" />
import { handle, type ManReq } from './brain';

self.onmessage = (e: MessageEvent<{ id: number; req: ManReq }>) => {
  (self as unknown as Worker).postMessage({ id: e.data.id, out: handle(e.data.req) });
};
