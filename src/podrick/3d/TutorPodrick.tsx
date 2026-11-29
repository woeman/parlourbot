import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'preact/hooks';
import type { ComponentChildren } from 'preact';
import { useStore } from '@/core/store';
import { settingsStore, prefersReducedMotion } from '@/core/settings';
import { detectCaps, why2D } from './decide';
import { onTutorCue } from '../tutorCue';
import type { Gesture } from './gestures';
import type { Actor } from './actor';
import './podrick3d.css';

type ActorMod = typeof import('./actor');
let mod: ActorMod | null = null;
let modP: Promise<ActorMod> | null = null;
/** once 3D has failed on this page, later bubbles go straight to 2D instead of trying again */
let brokenUntilReload = false;
/** the tutor is framed a little tighter than the home Podrick: he is small, and has a lot to point at */
const TUTOR_ZOOM = 1.1;
const loadMod = () => (modP ??= import('./actor').then((m) => (mod = m)));

function centreOf(selector: string | null | undefined): { towardsX: number; towardsY: number } | undefined {
  if (!selector) return undefined;
  const el = document.querySelector(selector);
  if (!el) return undefined;
  const r = el.getBoundingClientRect();
  if (!r.width && !r.height) return undefined;
  return { towardsX: r.left + r.width / 2, towardsY: r.top + r.height / 2 };
}

/**
 * The 3D Podrick as tutor in the speech bubble. Shows `children` (the 2D Podrick) until the shared stage has drawn
 * him, and for good whenever 3D is not allowed (setting, no WebGL, reduced motion, low memory, save-data) or fails.
 * He holds `gesture` (pointing at `aimAt` when it is 'point'), bobs while `talking`, and plays one-shot cues.
 */
export function TutorPodrick({ children, gesture, aimAt, talking, width, height, label = 'Podrick the pigeon' }: {
  children: ComponentChildren;
  gesture: Gesture;
  /** CSS selector of what he points at */
  aimAt?: string | null;
  talking: boolean;
  /** px; leave out to size it from CSS */
  width?: number;
  height?: number;
  label?: string;
}) {
  const s = useStore(settingsStore);
  const reason = useMemo(() => why2D(detectCaps(prefersReducedMotion()), s), [s.podrick3d, s.reducedMotion]);
  const off = !!reason || brokenUntilReload;
  const canvas = useRef<HTMLCanvasElement>(null);
  const actor = useRef<Actor | null>(null);
  const [ready, setReady] = useState(false);
  const want = useRef({ gesture, aimAt, talking });
  want.current = { gesture, aimAt, talking };

  const apply = (a: Actor) => {
    const w = want.current;
    a.play(w.gesture, w.gesture === 'point' ? centreOf(w.aimAt) : undefined);
    a.setTalking(w.talking);
  };

  // mount: synchronously when the stage is already up (no 2D flash between bubbles), otherwise after loading
  useLayoutEffect(() => {
    if (off) return;
    let dead = false;
    const lost = () => {
      brokenUntilReload = true;
      actor.current = null;
      if (!dead) setReady(false);
    };
    const attach = (m: ActorMod) => {
      if (dead || !canvas.current) return null;
      const st = m.stageNow();
      return st ? Promise.resolve(m.actorOn(st, canvas.current, lost, TUTOR_ZOOM)) : m.mountActor(canvas.current, lost, TUTOR_ZOOM);
    };
    const done = (a: Actor | null) => {
      if (!a) return;
      if (dead) return a.dispose();
      actor.current = a;
      apply(a);
      setReady(true);
    };
    const fail = (e: unknown) => {
      console.warn('3D tutor unavailable; staying 2D.', e);
      brokenUntilReload = true;
      if (!dead) setReady(false);
    };
    if (mod && mod.stageNow() && canvas.current) {
      try {
        done(mod.actorOn(mod.stageNow()!, canvas.current, lost, TUTOR_ZOOM));
      } catch (e) {
        fail(e);
      }
    } else loadMod().then(attach).then(done, fail);
    return () => {
      dead = true;
      actor.current?.dispose();
      actor.current = null;
    };
  }, [off]);

  // follow gesture changes, and re-aim while the bubble settles and the page shifts
  useEffect(() => {
    const a = actor.current;
    if (!a) return;
    apply(a);
    if (gesture !== 'point' || !aimAt) return;
    const id = setInterval(() => actor.current?.play('point', centreOf(want.current.aimAt)), 700);
    return () => clearInterval(id);
  }, [gesture, aimAt, ready]);

  useEffect(() => {
    actor.current?.setTalking(talking);
  }, [talking, ready]);

  useEffect(() => onTutorCue((g) => {
    const a = actor.current;
    if (!a) return;
    a.play(g); // a one-shot; the held gesture (pointing, say) resumes by itself afterwards
  }), []);

  if (off) return <>{children}</>;
  return (
    <span class={`podrick3d-tutor${ready ? ' is-3d' : ''}`} style={width && height ? { width: `${width}px`, height: `${height}px` } : undefined} data-podrick3d={ready ? 'ready' : 'loading'}>
      {!ready && children}
      <canvas ref={canvas} class="podrick3d podrick3d--tutor" role="img" aria-label={label} aria-hidden={ready ? undefined : true} />
    </span>
  );
}
