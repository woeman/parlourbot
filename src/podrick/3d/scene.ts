/**
 * The home-screen 3D Podrick. Only ever loaded through a dynamic import, after first paint.
 * He renders through the shared stage (stage.ts: one WebGL context, one model copy for every 3D Podrick), as an
 * actor (actor.ts). He breathes, greets you, and does a small flourish every few seconds (life.ts). A drag turns
 * him at most MAX_YAW either way and he eases back on release; a tap gets a random gesture.
 */
import { getStage } from './stage';
import { actorOn } from './actor';
import { clampYaw } from './decide';
import { DOZE_CLIP, DOZE_SECONDS, IDLE_FLOURISHES, ROOM_GESTURES, STARTLE_CLIP, TAP_GESTURES, available, flourishDelay, nextIdle, openingClip, pickFrom } from './life';
import { greetingContext, onPodrickCue } from './cues';

export interface Podrick3D {
  dispose(): void;
}

const TAP_MOVE = 6; // px
const TAP_MS = 300;

/**
 * Pose the shared model in `canvas` and wire up dragging. Resolves once the first frame is drawn, so the caller
 * can swap the 2D Podrick out without a blank moment. `model` seeds the stage when it is not loaded yet.
 */
export async function mountPodrick3D(canvas: HTMLCanvasElement, model?: ArrayBuffer, onTap?: () => void, onLost?: () => void): Promise<Podrick3D> {
  const stage = await getStage(model);
  const actor = actorOn(stage, canvas, onLost);
  const has = (n: string) => actor.has(n);
  const idleSet = available(IDLE_FLOURISHES, has);
  const tapSet = available(TAP_GESTURES, has);
  const roomSet = available(ROOM_GESTURES, has);
  let prev: string | null = null;
  let timer: ReturnType<typeof setTimeout> | undefined;
  let lastCue = 0;
  let lastTouch = performance.now();
  let dozedThisStretch = false;
  let dozingUntil = 0;
  const touched = () => { lastTouch = performance.now(); dozedThisStretch = false; };
  // a flourish now, then the next idle one in 6 to 12 seconds (each new gesture restarts the wait)
  const perform = (clip: string | null) => {
    clearTimeout(timer);
    if (clip && actor.perform(clip)) {
      prev = clip;
      if (clip === DOZE_CLIP) { dozedThisStretch = true; dozingUntil = performance.now() + DOZE_SECONDS * 1000; }
    }
    if (idleSet.length) timer = setTimeout(() => perform(nextIdle({ names: idleSet, prev, quietFor: (performance.now() - lastTouch) / 1000, dozedThisStretch, canDoze: has(DOZE_CLIP) }, Math.random)), flourishDelay(Math.random) * 1000);
  };
  const g = greetingContext();
  const opening = openingClip({ ...g, now: Date.now() }, Math.random);
  setTimeout(() => perform(has(opening) ? opening : null), 400);
  const offCue = onPodrickCue((c) => {
    const now = performance.now();
    touched();
    if (c === 'room' && roomSet.length && now - lastCue > 2500) {
      lastCue = now;
      perform(pickFrom(roomSet, prev, Math.random));
    }
  });

  let dragging = false;
  let pointerId: number | null = null;
  let lastX = 0, lastY = 0, downX = 0, downY = 0, downT = 0;
  let yaw = 0, pitch = 0;

  const onDown = (e: PointerEvent) => {
    if (pointerId !== null) return;
    pointerId = e.pointerId;
    touched();
    canvas.setPointerCapture?.(e.pointerId);
    dragging = true;
    ({ yaw, pitch } = actor.nudged);
    lastX = downX = e.clientX;
    lastY = downY = e.clientY;
    downT = performance.now();
  };
  const onMove = (e: PointerEvent) => {
    if (!dragging || e.pointerId !== pointerId) return;
    const k = 0.012; // radians per px
    yaw = clampYaw(yaw + (e.clientX - lastX) * k);
    pitch = Math.max(-0.35, Math.min(0.35, pitch + (e.clientY - lastY) * k * 0.5));
    lastX = e.clientX;
    lastY = e.clientY;
    actor.nudge(yaw, pitch);
  };
  const onUp = (e: PointerEvent) => {
    if (e.pointerId !== pointerId) return;
    pointerId = null;
    dragging = false;
    actor.release();
    const moved = Math.hypot(e.clientX - downX, e.clientY - downY);
    if (e.type === 'pointerup' && moved < TAP_MOVE && performance.now() - downT < TAP_MS) {
      const dozing = performance.now() < dozingUntil;
      touched();
      dozingUntil = 0;
      if (dozing && has(STARTLE_CLIP)) perform(STARTLE_CLIP);
      else if (tapSet.length) perform(pickFrom(tapSet, prev, Math.random));
      else actor.play('hop');
      onTap?.();
    }
  };
  canvas.addEventListener('pointerdown', onDown);
  canvas.addEventListener('pointermove', onMove);
  canvas.addEventListener('pointerup', onUp);
  canvas.addEventListener('pointercancel', onUp);

  let disposed = false;
  return {
    dispose() {
      if (disposed) return;
      disposed = true;
      clearTimeout(timer);
      offCue();
      canvas.removeEventListener('pointerdown', onDown);
      canvas.removeEventListener('pointermove', onMove);
      canvas.removeEventListener('pointerup', onUp);
      canvas.removeEventListener('pointercancel', onUp);
      actor.dispose(); // the stage itself goes a few seconds after its last view
    },
  };
}
