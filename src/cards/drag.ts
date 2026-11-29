/**
 * Drag-and-drop for cards (mouse, pen and touch via Pointer Events). Pairs with useFlip from ./motion.
 *
 *   const flip = useFlip(boardRef);
 *   const drag = useCardDrag(boardRef, flip, {
 *     pick: (cardEl) => ({ ids: ['7S', '6H'], data: { from } }) | null,   // which cards lift with this one
 *     drop: (ids, data, topCardRect) => boolean,                          // true if your state moved them
 *   });
 *   <div ref={boardRef} onPointerDown={drag.onPointerDown}> ...cards with data-flip-id... </div>
 *   // in a card's onClick: if (drag.justDragged()) return;   (a drag also ends in a click)
 *
 * While dragging, lifted cards get data-dragging and class pcard--lifted and follow the pointer with a
 * transform. On release, positions are captured for FLIP so cards glide from where they were dropped:
 * into their new place, or back home when drop() returns false.
 */
import { useRef, useState } from 'preact/hooks';
import type { RefObject } from 'preact';
import type { FlipHandle } from './motion';

export interface DragSpec<T> {
  pick(cardEl: HTMLElement, e: PointerEvent): { ids: string[]; data: T } | null;
  drop(ids: string[], data: T, topRect: DOMRect): boolean;
  /** pixels before a press becomes a drag (default 6) */
  threshold?: number;
  onStart?(ids: string[], data: T): void;
}

export function useCardDrag<T>(boardRef: RefObject<HTMLElement | null>, flip: FlipHandle, spec: DragSpec<T>) {
  const [, force] = useState(0);
  const specRef = useRef(spec);
  specRef.current = spec;
  const dragged = useRef(0);

  const onPointerDown = (e: PointerEvent) => {
    if (e.button !== 0 && e.pointerType === 'mouse') return;
    const board = boardRef.current;
    const cardEl = (e.target as HTMLElement).closest('[data-flip-id]') as HTMLElement | null;
    if (!board || !cardEl || !board.contains(cardEl)) return;
    const picked = specRef.current.pick(cardEl, e);
    if (!picked) return;
    const { ids, data } = picked;
    const x0 = e.clientX, y0 = e.clientY;
    const thr = specRef.current.threshold ?? 6;
    let els: HTMLElement[] | null = null;
    const id = e.pointerId;

    const start = () => {
      const map = new Map<string, HTMLElement>();
      board.querySelectorAll<HTMLElement>('[data-flip-id]').forEach((el) => map.set(el.getAttribute('data-flip-id')!, el));
      els = ids.map((i) => map.get(i)).filter(Boolean) as HTMLElement[];
      els.forEach((el, k) => {
        el.getAnimations?.().forEach((a) => a.cancel());
        el.setAttribute('data-dragging', '');
        el.classList.add('pcard--lifted');
        el.dataset.z = el.style.zIndex;
        el.style.zIndex = String(1000 + k);
      });
      specRef.current.onStart?.(ids, data);
    };
    const move = (ev: PointerEvent) => {
      if (ev.pointerId !== id) return;
      const dx = ev.clientX - x0, dy = ev.clientY - y0;
      if (!els) {
        if (Math.hypot(dx, dy) < thr) return;
        start();
      }
      ev.preventDefault();
      for (const el of els!) el.style.transform = `translate(${dx}px, ${dy}px)`;
    };
    const end = (ev: PointerEvent) => {
      if (ev.pointerId !== id) return;
      window.removeEventListener('pointermove', move);
      window.removeEventListener('pointerup', end);
      window.removeEventListener('pointercancel', end);
      if (!els) return;
      dragged.current = performance.now();
      const topRect = els[0].getBoundingClientRect();
      flip.capture();
      for (const el of els) {
        const e2 = el;
        e2.style.transition = 'none'; // no CSS transition fighting the FLIP glide
        requestAnimationFrame(() => requestAnimationFrame(() => { e2.style.transition = ''; }));
        el.style.transform = '';
        el.style.zIndex = el.dataset.z ?? '';
        el.removeAttribute('data-dragging');
        el.classList.remove('pcard--lifted');
      }
      const ok = ev.type !== 'pointercancel' && specRef.current.drop(ids, data, topRect);
      if (!ok) force((n) => n + 1); // re-render so FLIP sends them home
    };
    window.addEventListener('pointermove', move, { passive: false });
    window.addEventListener('pointerup', end);
    window.addEventListener('pointercancel', end);
  };

  return {
    onPointerDown,
    /** true just after a drag ended (use it to ignore the click that follows) */
    justDragged: () => performance.now() - dragged.current < 350,
  };
}
