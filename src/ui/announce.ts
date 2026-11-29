import { speechStore } from '@/podrick/speech';

/**
 * Screen-reader announcements through two always-present, visually hidden live regions.
 * A live region only speaks reliably if it is already in the page before its text changes, so these are
 * created once and kept.
 *
 *   announce('You win. 3 moves to spare.');              // polite: waits for a pause
 *   announce('That square is taken.', 'assertive');      // interrupts
 *
 * Podrick's lines are bridged automatically: when his dock is not already on screen with its own live
 * region (the first line after a silence), the line is announced here instead, so it is never missed and
 * never read twice.
 */
type Politeness = 'polite' | 'assertive';
const regions: Partial<Record<Politeness, HTMLElement>> = {};

function region(kind: Politeness): HTMLElement | null {
  if (typeof document === 'undefined' || !document.body) return null;
  let el = regions[kind];
  if (!el || !el.isConnected) {
    el = document.createElement('div');
    el.className = 'sr-only';
    el.setAttribute('aria-live', kind);
    el.setAttribute('aria-atomic', 'true');
    if (kind === 'assertive') el.setAttribute('role', 'alert');
    else el.setAttribute('role', 'status');
    el.dataset.announcer = kind;
    document.body.appendChild(el);
    regions[kind] = el;
  }
  return el;
}

let clearTimer: ReturnType<typeof setTimeout> | undefined;
export function announce(text: string, politeness: Politeness = 'polite'): void {
  const el = region(politeness);
  if (!el || !text) return;
  // clear first so repeating the same sentence is still announced
  el.textContent = '';
  setTimeout(() => {
    el.textContent = text;
    clearTimeout(clearTimer);
    clearTimer = setTimeout(() => { el.textContent = ''; }, 8000);
  }, 60);
}

let started = false;
/** Bridge Podrick's speech to the announcer. Safe to call more than once. */
export function startAnnouncer(): void {
  if (started || typeof document === 'undefined') return;
  started = true;
  region('polite');
  region('assertive');
  let lastId = -1;
  speechStore.subscribe((s) => {
    if (!s || s.id === lastId) return;
    lastId = s.id;
    // The store updates before Preact re-renders, so this sees the page as it was: if the dock's own live
    // region is already mounted, it will read the new line itself.
    if (document.querySelector('.podrick-dock [aria-live]')) return;
    announce(s.text);
  });
}
