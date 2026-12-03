import { describe, it, expect, vi } from 'vitest';
import { startSwUpdates } from './swUpdate';

function fakeWindow(controller: boolean) {
  const sw = new EventTarget() as EventTarget & { controller: unknown; getRegistration: () => Promise<{ update: () => void }> };
  sw.controller = controller ? {} : null;
  const update = vi.fn();
  sw.getRegistration = () => Promise.resolve({ update });
  const doc = Object.assign(new EventTarget(), { visibilityState: 'visible' });
  const win = Object.assign(new EventTarget(), { navigator: { serviceWorker: sw }, document: doc, location: { reload: vi.fn() } });
  return { win: win as unknown as Window, sw, reload: win.location.reload, update };
}

describe('service worker updates', () => {
  it('reloads once when a new version takes over just after opening', () => {
    const f = fakeWindow(true);
    startSwUpdates(f.win);
    f.sw.dispatchEvent(new Event('controllerchange'));
    f.sw.dispatchEvent(new Event('controllerchange'));
    expect(f.reload).toHaveBeenCalledTimes(1);
  });
  it('does not reload on a first visit', () => {
    const f = fakeWindow(false);
    startSwUpdates(f.win);
    f.sw.dispatchEvent(new Event('controllerchange'));
    expect(f.reload).not.toHaveBeenCalled();
  });
  it('does not reload once someone has been playing a while', () => {
    vi.useFakeTimers();
    const f = fakeWindow(true);
    startSwUpdates(f.win);
    vi.advanceTimersByTime(60_000);
    f.sw.dispatchEvent(new Event('controllerchange'));
    expect(f.reload).not.toHaveBeenCalled();
    vi.useRealTimers();
  });
  it('checks for an update when the app comes back to the front', async () => {
    const f = fakeWindow(true);
    startSwUpdates(f.win);
    f.win.document.dispatchEvent(new Event('visibilitychange'));
    await Promise.resolve(); await Promise.resolve();
    expect(f.update).toHaveBeenCalled();
  });
});
