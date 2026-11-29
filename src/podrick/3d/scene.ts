/**
 * The home-screen 3D Podrick. Only ever loaded through a dynamic import, after first paint.
 * He renders through the shared stage (stage.ts: one WebGL context, one model copy for every 3D Podrick), as an
 * actor (actor.ts) idling with a gentle sway. A drag turns him at most MAX_YAW either way and he eases back on
 * release; a tap makes him hop.
 */
import { getStage } from './stage';
import { actorOn } from './actor';
import { clampYaw } from './decide';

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

  let dragging = false;
  let pointerId: number | null = null;
  let lastX = 0, lastY = 0, downX = 0, downY = 0, downT = 0;
  let yaw = 0, pitch = 0;

  const onDown = (e: PointerEvent) => {
    if (pointerId !== null) return;
    pointerId = e.pointerId;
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
      actor.play('hop');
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
      canvas.removeEventListener('pointerdown', onDown);
      canvas.removeEventListener('pointermove', onMove);
      canvas.removeEventListener('pointerup', onUp);
      canvas.removeEventListener('pointercancel', onUp);
      actor.dispose(); // the stage itself goes a few seconds after its last view
    },
  };
}
