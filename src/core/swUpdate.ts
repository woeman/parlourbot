// Fresh paint without a hard refresh. The service worker (vite-plugin-pwa, autoUpdate) installs a new
// version in the background and takes over at once, but the open page keeps the old files until it is
// reloaded. So: look for an update at start-up and whenever the app comes back to the front, and if a
// new version takes over in the first few seconds after opening (before anyone is mid-game), reload once.
const RELOAD_WINDOW_MS = 8000;

export function startSwUpdates(win: Window = window): void {
  const sw = win.navigator?.serviceWorker;
  if (!sw) return;
  const openedAt = Date.now();
  const hadController = !!sw.controller; // first ever visit: nothing old to replace
  let reloaded = false;
  sw.addEventListener('controllerchange', () => {
    if (!hadController || reloaded || Date.now() - openedAt > RELOAD_WINDOW_MS) return;
    reloaded = true;
    win.location.reload();
  });
  const check = () => sw.getRegistration().then((r) => r?.update()).catch(() => {});
  win.addEventListener('load', check);
  win.document.addEventListener('visibilitychange', () => {
    if (win.document.visibilityState === 'visible') check();
  });
}
