import { useEffect, useLayoutEffect, useRef, useState } from 'preact/hooks';
import type { TutorialScript } from './types';
import { tutorialBus, TUTORIAL_HINT_EVENT } from './bus';
import { say, hush } from '@/podrick/speech';

/**
 * Walks through a tutorial script: Podrick speaks each step, optionally spotlighting an element.
 * Steps with `waitFor` advance only when the game emits that event (the player has to do it).
 */
export function TutorialRunner({ script, onDone }: { script: TutorialScript; onDone: (completed: boolean) => void }) {
  const [i, setI] = useState(0);
  const step = script.steps[i];
  const [rect, setRect] = useState<DOMRect | null>(null);
  /** a hint asked for during this step: shown in the step's own bubble, so the buttons stay */
  const [note, setNote] = useState<string | null>(null);
  useEffect(() => setNote(null), [i]);
  /** events the player triggered before the step that waits for them (so doing things early never strands the lesson) */
  const pending = useRef(new Set<string>());
  useEffect(() => tutorialBus.on((ev, data) => {
    if (ev === TUTORIAL_HINT_EVENT) setNote(String(data ?? ''));
    else pending.current.add(ev);
  }), []);

  const next = () => (i + 1 >= script.steps.length ? finish(true) : setI(i + 1));
  const finish = (completed: boolean) => {
    hush();
    onDone(completed);
  };

  useEffect(() => {
    if (!step) return;
    const footer = `Lesson ${i + 1} of ${script.steps.length}${step.waitFor && step.hint ? ' · ' + step.hint : ''}`;
    // dock at the top when the spotlit element sits in the lower half of the screen
    const el = step.target ? document.querySelector(step.target) : null;
    const r = el?.getBoundingClientRect();
    const dock = r && r.top + r.height / 2 > window.innerHeight * 0.5 ? 'top' : 'bottom';
    const actions = [
      { label: 'Skip lesson', onClick: () => finish(false) },
      ...(i > 0 ? [{ label: 'Back', onClick: () => { pending.current.clear(); setI(i - 1); } }] : []),
      ...(step.waitFor ? [] : [{ label: i + 1 >= script.steps.length ? 'Finish' : 'Next', primary: true, onClick: next }]),
    ];
    const text = note ? `${step.say}\n\nHint: ${note}` : step.say;
    say(text, note ? 'magnify' : step.pose ?? (i === 0 ? 'read' : step.target ? 'point' : 'teach'), { actions, footer, timeoutMs: 0, dismissible: false, dock, compact: true });
    if (!step.waitFor) return;
    if (pending.current.has(step.waitFor)) {
      pending.current.delete(step.waitFor);
      const t = setTimeout(next, 600);
      return () => clearTimeout(t);
    }
    return tutorialBus.on((ev) => {
      if (ev === step.waitFor) {
        pending.current.delete(ev);
        setTimeout(next, 350);
      }
    });
  }, [i, note]);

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
