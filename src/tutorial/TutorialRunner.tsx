import { useEffect, useLayoutEffect, useRef, useState } from 'preact/hooks';
import type { TutorialScript } from './types';
import { tutorialBus, TUTORIAL_HINT_EVENT, TUTORIAL_WRONG_EVENT } from './bus';
import { say, hush, speechStore } from '@/podrick/speech';
import { cueTutor } from '@/podrick/tutorCue';
import { isWrongEvent, stepGesture } from '@/podrick/3d/gestures';
import { go } from '@/app/router';

/** how long to wait for a step's target to appear (after a route change, or a game still laying out) */
const TARGET_WAIT_MS = 1500;

const routeHash = (route: string) => '#/' + route.replace(/^[#/]+/, '');
const onRoute = (route: string) => (location.hash || '#/') === routeHash(route) || (!route && (location.hash === '' || location.hash === '#'));

/**
 * Walks through a tutorial script: Podrick speaks each step, optionally spotlighting an element, and the 3D tutor
 * (when he is up) points at it, bows at the start and end, nods when a step is done and wags at a wrong move.
 * Steps with `waitFor` advance only when the game emits that event (the player has to do it).
 * Steps with `route` (app tours) navigate there first.
 */
export function TutorialRunner({ script, onDone }: { script: TutorialScript; onDone: (completed: boolean) => void }) {
  const [i, setI] = useState(0);
  const step = script.steps[i];
  const total = script.steps.length;
  const [rect, setRect] = useState<DOMRect | null>(null);
  /** the step whose target is ready to spotlight (after any route change) */
  const [shownStep, setShownStep] = useState(-1);
  /** a hint asked for during this step: shown in the step's own bubble, so the buttons stay */
  const [note, setNote] = useState<string | null>(null);
  useEffect(() => setNote(null), [i]);
  /** events the player triggered before the step that waits for them (so doing things early never strands the lesson) */
  const pending = useRef(new Set<string>());
  const iRef = useRef(i);
  iRef.current = i;
  useEffect(() => tutorialBus.on((ev, data) => {
    if (ev === TUTORIAL_HINT_EVENT) return setNote(String(data ?? ''));
    if (ev === TUTORIAL_WRONG_EVENT) {
      cueTutor('wag');
      if (typeof data === 'string' && data) setNote(data);
      return;
    }
    const cur = script.steps[iRef.current];
    const later = script.steps.slice(iRef.current + 1).map((s) => s.waitFor).filter((w): w is string => !!w);
    if (cur && isWrongEvent(ev, cur, later)) cueTutor('wag');
    pending.current.add(ev);
  }), []);

  const next = () => (iRef.current + 1 >= total ? finish(true) : setI(iRef.current + 1));
  const finishing = useRef(false);
  /** bumped to say the current step again if something else cleared the bubble */
  const [again, setAgain] = useState(0);
  const finish = (completed: boolean) => {
    finishing.current = true;
    hush({ force: true });
    onDone(completed);
  };
  const advance = () => {
    cueTutor('nod');
    next();
  };

  // go to the step's room first, then wait for its target to exist
  useEffect(() => {
    if (!step) return;
    setShownStep(-1);
    const moving = step.route != null && !onRoute(step.route);
    if (moving) go(step.route!);
    if (!step.target && !moving) { setShownStep(i); return; }
    const started = Date.now();
    let t: ReturnType<typeof setTimeout>;
    const poll = () => {
      const arrived = step.route == null || onRoute(step.route);
      if ((arrived && (!step.target || document.querySelector(step.target))) || Date.now() - started > TARGET_WAIT_MS) setShownStep(i);
      else t = setTimeout(poll, 80);
    };
    // a route change renders (and the old screen unmounts) a moment later; let it settle before speaking
    t = setTimeout(poll, moving ? 120 : 0);
    return () => clearTimeout(t);
  }, [i]);

  const ready = shownStep === i;

  useEffect(() => {
    if (!step || !ready) return;
    const footer = `${script.tour ? 'Tour' : 'Lesson'} ${i + 1} of ${total}${step.waitFor && step.hint ? ' · ' + step.hint : ''}`;
    // dock at the top when the spotlit element sits in the lower half of the screen
    const el = step.target ? document.querySelector(step.target) : null;
    const r = el?.getBoundingClientRect();
    const dock = r && r.top + r.height / 2 > window.innerHeight * 0.5 ? 'top' : 'bottom';
    const last = i + 1 >= total;
    const actions = [
      { label: script.tour ? 'End tour' : 'Skip lesson', onClick: () => finish(false) },
      ...(i > 0 ? [{ label: 'Back', onClick: () => { pending.current.clear(); setI(i - 1); } }] : []),
      ...(step.waitFor ? [] : [{ label: last ? 'Finish' : 'Next', primary: true, onClick: last ? () => finish(true) : advance }]),
    ];
    const text = note ? `${step.say}\n\nHint: ${note}` : step.say;
    const gesture = note ? 'think' : stepGesture(step, i, total);
    say(text, note ? 'magnify' : step.pose ?? (i === 0 ? 'read' : step.target ? 'point' : 'teach'), {
      actions, footer, timeoutMs: 0, dismissible: false, dock, compact: true, sticky: true, gesture, aimAt: step.target,
    });
    // if a screen being left (or anything else) clears the lesson bubble, put it straight back
    let resay: ReturnType<typeof setTimeout> | undefined;
    const offSpeech = speechStore.subscribe((v) => {
      if (!v && !finishing.current) resay = setTimeout(() => !finishing.current && !speechStore.get() && setAgain((n) => n + 1), 30);
    });
    const cleanup = (more?: () => void) => () => { offSpeech(); clearTimeout(resay); more?.(); };
    if (!step.waitFor) return cleanup();
    if (pending.current.has(step.waitFor)) {
      pending.current.delete(step.waitFor);
      const t = setTimeout(advance, 600);
      return cleanup(() => clearTimeout(t));
    }
    let t: ReturnType<typeof setTimeout> | undefined;
    const off = tutorialBus.on((ev) => {
      if (ev === step.waitFor) {
        pending.current.delete(ev);
        cueTutor('nod');
        t = setTimeout(next, 450);
      }
    });
    return cleanup(() => { off(); clearTimeout(t); });
  }, [i, note, ready, again]);

  useLayoutEffect(() => {
    if (!step?.target || !ready) {
      setRect(null);
      return;
    }
    const measure = () => {
      const el = document.querySelector(step.target!);
      setRect(el ? el.getBoundingClientRect() : null);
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
  }, [i, ready]);

  useEffect(() => () => { finishing.current = true; hush({ force: true }); }, []);

  if (!rect) return null;
  const pad = 6;
  return (
    <div
      class="tut-spot"
      style={{ left: `${rect.left - pad}px`, top: `${rect.top - pad}px`, width: `${rect.width + pad * 2}px`, height: `${rect.height + pad * 2}px` }}
    />
  );
}
