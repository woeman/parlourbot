/// <reference lib="webworker" />
import { handle, type CrReq } from './brain';

self.onmessage = async (e: MessageEvent<{ id: number; req: CrReq }>) => {
  try {
    (self as unknown as Worker).postMessage({ id: e.data.id, out: await handle(e.data.req) });
  } catch (err) {
    (self as unknown as Worker).postMessage({ id: e.data.id, error: String((err as Error)?.message ?? err) });
  }
};
