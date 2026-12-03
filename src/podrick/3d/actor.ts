/**
 * The animation-state API for a 3D Podrick on the shared stage:
 *
 *   const tutor = await mountActor(canvas);
 *   tutor.play('point', { towardsX, towardsY });   // screen px of what he should point at
 *   tutor.play('bow'); tutor.play('wag'); tutor.play('nod'); tutor.play('think'); tutor.play('idle');
 *   tutor.setTalking(true);                           // beak-and-body bob while a bubble types
 *   tutor.dispose();
 *
 * Each call drives the pure state machine in gestures.ts. When the model has a skeletal clip for the gesture
 * (see the mapping in gestures.ts) the stage crossfades to it; the whole-body motion still runs but is toned down
 * to the turn towards the target, so clip and procedural motion never fight. Only loaded via dynamic import.
 */
import { getStage, stageNow, type Stage, type StageView } from './stage';
import {
  REST,
  aimFromOffset,
  easePose,
  initialGesture,
  playGesture,
  poseFor,
  talkLayer,
  tickGesture,
  withTalk,
  type Gesture,
  type GestureState,
  type Pose3,
} from './gestures';

export interface PlayOpts {
  /** screen coordinates (px) to turn and point towards */
  towardsX?: number;
  towardsY?: number;
}

export interface Actor {
  play(g: Gesture, opts?: PlayOpts): void;
  setTalking(on: boolean): void;
  /** extra yaw/pitch on top of the gesture (the home screen's drag); release() eases it back to nothing */
  nudge(yaw: number, pitch: number): void;
  release(): void;
  /** the current extra yaw/pitch, so a new drag can start from where the last left off */
  readonly nudged: { yaw: number; pitch: number };
  /** play one of the model's named clips once (see life.ts); false if it has no such clip */
  perform(clip: string): boolean;
  has(clip: string): boolean;
  dispose(): void;
}

function aimFor(canvas: HTMLCanvasElement, opts?: PlayOpts) {
  if (opts?.towardsX == null || opts.towardsY == null) return null;
  const r = canvas.getBoundingClientRect();
  return aimFromOffset(opts.towardsX - (r.left + r.width / 2), opts.towardsY - (r.top + r.height / 2));
}

export function actorOn(stage: Stage, canvas: HTMLCanvasElement, onLost?: () => void, zoom = 1): Actor {
  let now = 0;
  let clock = 0;
  let state: GestureState = initialGesture(0);
  let talking = 0; // 0..1, eased so the bob fades in and out
  let wantTalk = false;
  let pose: Pose3 = { ...REST };
  let dragYaw = 0;
  let dragPitch = 0;
  let held = false;
  let view: StageView | null = null;

  const clipMode = (g: Gesture) => !!view?.hasClip(g);
  view = stage.addView(
    canvas,
    {
      frame(dt) {
        now += dt;
        clock += dt;
        const before = state.current;
        state = tickGesture(state, now);
        if (state.current !== before) view?.playClip(state.current);
        talking += ((wantTalk ? 1 : 0) - talking) * (1 - Math.exp(-10 * dt));
        let target = poseFor(state, now, clock);
        if (clipMode(state.current)) target = { ...REST, yaw: state.current === 'point' ? target.yaw : 0 };
        if (!clipMode('talk')) target = withTalk(target, talkLayer(clock, talking));
        pose = dt ? easePose(pose, target, dt) : target;
        if (!held && dt) {
          const k = Math.exp(-3.2 * dt);
          dragYaw *= k;
          dragPitch *= k;
        }
        return { ...pose, yaw: pose.yaw + dragYaw, pitch: pose.pitch + dragPitch };
      },
      zoom,
    },
    onLost,
  );
  view.playClip('idle');

  return {
    play(g, opts) {
      if (!view) return;
      if (g === 'talk') {
        wantTalk = true;
        if (clipMode('talk')) view.playClip('talk');
      } else {
        const aim = g === 'point' ? aimFor(canvas, opts) : undefined;
        state = playGesture(state, g, now, aim);
        view.playClip(g);
      }
      view.wake();
    },
    setTalking(on) {
      if (wantTalk === on) return;
      wantTalk = on;
      if (clipMode('talk')) view?.playClip(on ? 'talk' : state.current);
      view?.wake();
    },
    nudge(yaw, pitch) {
      held = true;
      dragYaw = yaw;
      dragPitch = pitch;
      view?.wake();
    },
    release() {
      held = false;
      view?.wake();
    },
    perform(clip) {
      return !!view?.playNamed(clip);
    },
    has(clip) {
      return !!view?.hasNamed(clip);
    },
    get nudged() {
      return { yaw: dragYaw, pitch: dragPitch };
    },
    dispose() {
      view?.dispose();
      view = null;
    },
  };
}

/** Mount an actor on `canvas`, loading the stage if needed. Draws its first frame before resolving. */
export async function mountActor(canvas: HTMLCanvasElement, onLost?: () => void, zoom = 1): Promise<Actor> {
  const stage = stageNow() ?? (await getStage());
  return actorOn(stage, canvas, onLost, zoom);
}

export { stageNow };
