import type { ComponentChildren } from 'preact';
import { useEffect, useRef } from 'preact/hooks';

const FOCUSABLE = 'a[href], button:not([disabled]), input:not([disabled]):not([type="hidden"]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"]), summary';

/** open modals, innermost last: only the top one answers Escape and Tab */
const stack: symbol[] = [];

function focusables(root: HTMLElement): HTMLElement[] {
  return Array.from(root.querySelectorAll<HTMLElement>(FOCUSABLE)).filter((el) => !el.hidden && el.getClientRects().length > 0);
}

/**
 * A centred dialog. Keyboard: focus moves inside when it opens, Tab and Shift+Tab stay inside, Escape
 * closes it (when `onClose` is given), and focus returns to whatever opened it.
 */
export function Modal({ children, onClose, label }: { children: ComponentChildren; onClose?: () => void; label?: string }) {
  const box = useRef<HTMLDivElement>(null);
  const close = useRef(onClose);
  close.current = onClose;

  useEffect(() => {
    const me = Symbol('modal');
    stack.push(me);
    const opener = document.activeElement as HTMLElement | null;
    const el = box.current;
    // focus the first control that isn't a close button, else the dialog itself, so its name is read out
    if (el && !el.contains(document.activeElement)) {
      const first = focusables(el).find((x) => !x.matches('[aria-label="Close"], .modal__close'));
      (first ?? el).focus({ preventScroll: true });
    }
    const onKey = (e: KeyboardEvent) => {
      if (stack[stack.length - 1] !== me || !box.current) return;
      if (e.key === 'Escape') {
        if (close.current) {
          e.preventDefault();
          e.stopPropagation();
          close.current();
        }
        return;
      }
      if (e.key !== 'Tab') return;
      const items = focusables(box.current);
      if (!items.length) { e.preventDefault(); box.current.focus(); return; }
      const a = items[0]!;
      const z = items[items.length - 1]!;
      const cur = document.activeElement;
      if (e.shiftKey && (cur === a || cur === box.current || !box.current.contains(cur))) { e.preventDefault(); z.focus(); }
      else if (!e.shiftKey && (cur === z || !box.current.contains(cur))) { e.preventDefault(); a.focus(); }
    };
    window.addEventListener('keydown', onKey, true);
    return () => {
      window.removeEventListener('keydown', onKey, true);
      const i = stack.indexOf(me);
      if (i >= 0) stack.splice(i, 1);
      if (opener && opener.isConnected && typeof opener.focus === 'function') opener.focus({ preventScroll: true });
    };
  }, []);

  return (
    <div class="modal-backdrop" onClick={(e) => e.target === e.currentTarget && onClose?.()}>
      <div class="modal" role="dialog" aria-modal="true" aria-label={label} tabIndex={-1} ref={box}>
        {children}
      </div>
    </div>
  );
}
