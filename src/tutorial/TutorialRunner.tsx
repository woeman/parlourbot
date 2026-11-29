import { useEffect, useLayoutEffect, useState } from 'preact/hooks';
import type { TutorialScript } from './types';
import { tutorialBus } from './bus';
import { say, hush } from '@/podrick/speech';

/**
 * Walks through a tutorial script: Podrick speaks each step, optionally spotlighting an element.
 * Steps with `waitFor` advance only when the game emits that event (the player has to do it).
 */
export function TutorialRunner({ script, onDone }: { script: TutorialScript; onDone: (completed: boolean) => void }) {
  const [i, setI] = useState(0);
  const step = script.steps[i];
  const [rect, setRect] = useState<DOMRect | null>(null);

  const next = () => (i + 1 >= script.steps.length ? finish(true) : setI(i + 1));
  const finish = (completed: boolean) => {
    hush();
    onDone(completed);
  };

  useEffect(() => {
    if (!step) return;
    const footer = `Lesson ${i + 1} of ${script.steps.length}${step.waitFor && step.hint ? ' · ' + step.hint : ''}`;
    const actions = [
      { label: 'Skip lesson', onClick: () => finish(false) },
      ...(i > 0 ? [{ label: 'Back', onClick: () => setI(i - 1) }] : []),
      ...(step.waitFor ? [] : [{ label: i + 1 >= script.steps.length ? 'Finish' : 'Next', primary: true, onClick: next }]),
    ];
    say(step.say, step.pose ?? (step.target ? 'point' : 'idle'), { actions, footer, timeoutMs: 0, dismissible: false });
    if (!step.waitFor) return;
    return tutorialBus.on((ev) => {
      if (ev === step.waitFor) setTimeout(next, 350);
    });
  }, [i]);

  useLayoutEffect(() => {
    if (!step?.target) {
      setRect(null);
      return;
    }
    const measure = () => {
      const el = document.querySelector(step.target!);
      if (el) {
        const r = el.getBoundingClientRect();
        setRect(r);
      } else setRect(null);
    };
    const el = document.querySelector(step.target);
    el?.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
    measure();
    const id = setInterval(measure, 300);
    window.addEventListener('resize', measure);
    window.addEventListener('scroll', measure, true);
    return () => {
      clearInterval(id);
      window.removeEventListener('resize', measure);
      window.removeEventListener('scroll', measure, true);
    };
  }, [i]);

  useEffect(() => () => hush(), []);

  if (!rect) return null;
  const pad = 6;
  return (
    <div
      class="tut-spot"
      style={{ left: `${rect.left - pad}px`, top: `${rect.top - pad}px`, width: `${rect.width + pad * 2}px`, height: `${rect.height + pad * 2}px` }}
    />
  );
}
