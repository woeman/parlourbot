import { useEffect, useRef, useState } from 'preact/hooks';
import { useStore } from '@/core/store';
import { prefersReducedMotion } from '@/core/settings';
import { speechStore, hush, dockUses3D } from './speech';
import { Podrick } from './Podrick';
import { TutorPodrick } from './3d/TutorPodrick';
import { gestureForPose } from './3d/gestures';
import { charsAt, revealDuration } from './typewriter';
import { IconClose } from '@/ui/icons';

/** Type `text` out; tap to show it all. Instant with reduced motion. Returns [shown, typing, skip]. */
function useTypewriter(text: string, key: number): [string, boolean, () => void] {
  const instant = prefersReducedMotion();
  const [n, setN] = useState(instant ? text.length : 0);
  const start = useRef(0);
  useEffect(() => {
    if (instant) { setN(text.length); return; }
    setN(0);
    start.current = performance.now();
    let raf = 0;
    const tick = () => {
      const c = charsAt(text, performance.now() - start.current);
      setN(c);
      if (c < text.length) raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    // a backstop for background tabs, where animation frames stop
    const backstop = setTimeout(() => setN(text.length), revealDuration(text) + 400);
    return () => { cancelAnimationFrame(raf); clearTimeout(backstop); };
  }, [key, text]);
  return [text.slice(0, n), n < text.length, () => setN(text.length)];
}

export function PodrickDock() {
  const s = useStore(speechStore);
  const [shown, typing, skip] = useTypewriter(s?.text ?? '', s?.id ?? 0);
  if (!s) return null;
  const gesture = s.gesture ?? gestureForPose(s.pose);
  // the 3D tutor only during lessons and the tour; ordinary speech keeps the 2D pose art. The Podrick stays
  // mounted from bubble to bubble (a lesson is one continuous performance); the bubble is keyed so each line pops in afresh
  return (
    <div class={`podrick-dock ${s.dock === 'top' ? 'podrick-dock--top' : ''} ${s.compact ? 'podrick-dock--compact' : ''}`}>
      {/* screen readers get the whole line at once; the typed copy below is for eyes only */}
      <div class="sr-only" aria-live="polite">{s.text}</div>
      <div class="podrick-dock__inner">
        {dockUses3D(s) ? (
          <TutorPodrick gesture={gesture} aimAt={s.aimAt} talking={typing}>
            <Podrick pose={s.pose} size={84} />
          </TutorPodrick>
        ) : (
          <Podrick pose={s.pose} size={84} />
        )}
        <div class="bubble bubble--fresh" key={s.id}>
          {s.dismissible && (
            <button class="iconbtn bubble__close" aria-label="Close" onClick={() => hush({ force: true })}><IconClose /></button>
          )}
          <div
            class={`bubble__text${typing ? ' is-typing' : ''}`}
            style={{ paddingRight: s.dismissible ? '24px' : '0' }}
            aria-hidden="true"
            onClick={typing ? skip : undefined}
          >
            {shown}
            {/* the rest is laid out invisibly so the bubble does not grow line by line */}
            {typing && <span class="bubble__unsaid">{s.text.slice(shown.length)}</span>}
          </div>
          {s.footer && <div class="tut-progress">{s.footer}</div>}
          {s.actions && (
            <div class="bubble__actions">
              {s.actions.map((a) => (
                <button class={`btn btn--small ${a.primary ? 'btn--primary' : ''}`} onClick={a.onClick}>{a.label}</button>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
