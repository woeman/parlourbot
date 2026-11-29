import { useEffect, useRef, useState } from 'preact/hooks';
import type { RefObject } from 'preact';
import { PlayingCard } from '@/cards/PlayingCard';
import { useCardDrag } from '@/cards/drag';
import type { FlipHandle } from '@/cards/motion';
import type { Card } from '@/cards/types';

/**
 * Your hand, fanned at the bottom. Tap to select, tap again (or drag it up) to play.
 * `rootRef` + `flip` come from the game so a played card glides from the hand into the trick.
 */
export function Hand({ cards, selected, legal, dim, hints, received, onTap, onDragPlay, canDrag, still, rootRef, flip }: {
  cards: Card[]; selected: string[]; legal: Set<string> | null; dim: boolean; hints: string[]; received: Set<string>;
  onTap: (id: string) => void; onDragPlay: (id: string) => boolean; canDrag: (id: string) => boolean; still: boolean;
  rootRef: RefObject<HTMLElement | null>; flip: FlipHandle;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const [w, setW] = useState(360);
  const startTop = useRef(0);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const ro = new ResizeObserver(() => { flip.skipNext(); setW(el.clientWidth); });
    ro.observe(el);
    setW(el.clientWidth);
    return () => ro.disconnect();
  }, []);
  const drag = useCardDrag(rootRef, flip, {
    pick: (el) => {
      const id = el.getAttribute('data-flip-id');
      if (!id || !ref.current?.contains(el) || !canDrag(id)) return null;
      startTop.current = el.getBoundingClientRect().top;
      return { ids: [id], data: null };
    },
    drop: (ids, _d, rect) => rect.top < startTop.current - 50 && onDragPlay(ids[0]),
    threshold: 8,
  });
  const n = Math.max(1, cards.length);
  const cw = Math.round(w >= 760 ? 92 : Math.max(52, Math.min(78, w / 5.6)));
  const step = n > 1 ? Math.min(cw * 0.66, (w - cw - 8) / (n - 1)) : 0;
  const total = cw + step * (n - 1);
  const left0 = (w - total) / 2;
  const mid = (n - 1) / 2;
  return (
    <div
      class="hearts-hand"
      ref={ref}
      data-tut="hand"
      onPointerDown={drag.onPointerDown}
      style={{ height: `${Math.round(cw * 1.4 + 30)}px`, '--card-w': `${cw}px` } as Record<string, string>}
    >
      {cards.map((c, i) => {
        const isSel = selected.includes(c.id);
        const ok = legal ? legal.has(c.id) : true;
        const rot = still ? 0 : (i - mid) * (16 / n);
        const y = still ? 0 : Math.abs(i - mid) ** 2 * (72 / (n * n));
        return (
          <div
            key={c.id}
            class={`hearts-hc ${still ? '' : 'is-dealt'}`}
            style={{
              left: `${Math.round(left0 + i * step)}px`,
              transform: `translateY(${Math.round(y + (isSel ? -20 : 0))}px) rotate(${rot.toFixed(2)}deg)`,
              zIndex: String(i),
              animationDelay: `${i * 30}ms`,
            }}
          >
            <PlayingCard
              card={c}
              index={cw < 70 ? 'large' : 'classic'}
              disabled={dim && !ok}
              highlight={hints.includes(c.id) || isSel}
              class={received.has(c.id) ? 'hearts-received' : ''}
              data-tut={`card-${c.id}`}
              onClick={() => {
                if (drag.justDragged()) return;
                onTap(c.id);
              }}
            />
          </div>
        );
      })}
    </div>
  );
}
