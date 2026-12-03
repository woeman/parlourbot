/**
 * Podrick's gestures, as pure maths: no three.js, no DOM. The tutor (and the home Podrick) ask for a gesture by
 * name; this module says how the whole body moves for it, frame by frame, and which skeletal clip stands for it
 * once a rigged model arrives.
 *
 * The model (podrick-animated.glb) is rigged with hand-made clips; see life.ts for the home screen's flourishes.
 * Gestures without a clip are procedural whole-body motion (turns, leans, bobs, hops and squash). For a GLB with clips, `resolveClips()` maps the clip names onto the same
 * states and the stage crossfades between them with an AnimationMixer; anything the GLB lacks keeps its procedural
 * motion. Callers never need to know which they got.
 *
 * Clip mapping (first name found wins; matching ignores case, spaces/underscores/dashes and Mixamo-style
 * "Armature|" prefixes, so "Armature|Formal_Bow" and "formal bow" both bind to bow):
 *
 *   state  | clip names tried                                       | loop
 *   -------|--------------------------------------------------------|------
 *   idle   | Idle_Breathe, Idle, Breathing_Idle, Idle_02, Standing_Idle | yes
 *   talk   | Talk_with_Hands_Open, Talking, Talk                    | yes
 *   point  | Pointing, Point_Forward, Pointing_Gesture, Point       | once, holds last frame
 *   bow    | Formal_Bow, Bow, Bowing                                | once
 *   wag    | Finger_Wag_No, Wag_Finger, Head_Shake, Shaking_Head_No, No | once
 *   nod    | Head_Nod_Yes, Nod, Yes, Acknowledging                  | once
 *   think  | Thinking, Think, Pondering                             | yes
 *   hop    | Jump, Hop, Happy_Hop, Cheer                            | once
 *
 * Even with clips, the whole-body turn towards a pointed-at element stays procedural (the clip points forward;
 * the body turns), and so does the drag-to-turn on the home screen.
 */

export type Gesture = 'idle' | 'talk' | 'point' | 'bow' | 'wag' | 'nod' | 'think' | 'hop';
/** gestures a tutorial step may ask for explicitly */
export type StepGesture = 'point' | 'bow' | 'wag' | 'nod' | 'think';

export const GESTURES: Gesture[] = ['idle', 'talk', 'point', 'bow', 'wag', 'nod', 'think', 'hop'];

/** One-shot gestures play once then settle back into the held state; the rest are held until replaced. */
export const ONE_SHOT: Record<Gesture, number> = { idle: 0, talk: 0, point: 0, think: 0, bow: 1.5, wag: 1.0, nod: 0.75, hop: 0.45 };
export const isOneShot = (g: Gesture) => ONE_SHOT[g] > 0;

/** whole-body transform for one frame; radians and model units; sx/sy are scale (1 = rest) */
export interface Pose3 {
  yaw: number;
  pitch: number;
  roll: number;
  lift: number;
  sx: number;
  sy: number;
}
export const REST: Pose3 = { yaw: 0, pitch: 0, roll: 0, lift: 0, sx: 1, sy: 1 };

/** Where to look, as a unit-ish direction in screen terms: x right, y down (from Podrick's centre). */
export interface Aim {
  x: number;
  y: number;
}

export const MAX_TURN = (35 * Math.PI) / 180;
const clamp = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, v));
/** 0..1 smooth ease */
const smooth = (t: number) => {
  const x = clamp(t, 0, 1);
  return x * x * (3 - 2 * x);
};
/** rises over `a` seconds, holds, falls over the last `b` seconds of `len` */
const envelope = (t: number, len: number, a: number, b: number) => (t <= 0 || t >= len ? 0 : Math.min(smooth(t / a), smooth((len - t) / b)));

/**
 * Turn an on-screen offset (target centre minus Podrick's centre, in px) into an aim: yaw towards it, a gentle
 * pitch up or down, clamped so he never turns his back on the room.
 */
export function aimFromOffset(dx: number, dy: number): Aim {
  const d = Math.hypot(dx, dy);
  if (d < 1) return { x: 0, y: 0 };
  // a near target still deserves a decent turn; a far one does not need a full twist
  const reach = Math.min(1, d / 160);
  return { x: (dx / d) * reach, y: (dy / d) * reach };
}

/** the held body angle for an aim */
export function aimYaw(aim: Aim | null | undefined): number {
  return aim ? clamp(aim.x, -1, 1) * MAX_TURN : 0;
}

/** idle sway: a slow look left and right with a breath */
export function idlePose(t: number): Pose3 {
  const breath = Math.sin(t * 1.6) * 0.008;
  return { yaw: 0.12 * Math.sin(t * 0.55) + 0.03 * Math.sin(t * 1.3), pitch: 0, roll: 0.015 * Math.sin(t * 0.8), lift: 0, sx: 1 - breath * 0.5, sy: 1 + breath };
}

/**
 * The body for gesture `g`, `t` seconds after it started. `clock` is the free-running time for idle-ish motion.
 * Pure and frame-rate independent; the stage eases between successive results so switches never snap.
 */
export function gesturePose(g: Gesture, t: number, clock: number, aim?: Aim | null): Pose3 {
  const idle = idlePose(clock);
  switch (g) {
    case 'idle':
    case 'talk':
      return idle;
    case 'point': {
      const k = smooth(t / 0.35);
      const yaw = aimYaw(aim) * k;
      const side = aim ? clamp(aim.x, -1, 1) : 0;
      const up = aim ? clamp(-aim.y, -1, 1) : 0;
      // lean into it and tip the beak towards the target; a tiny beckoning dip every couple of seconds
      const beckon = Math.max(0, Math.sin(clock * 2.6)) ** 8 * 0.05;
      return { yaw: yaw + 0.02 * Math.sin(clock * 0.9), pitch: (0.06 - up * 0.1) * k + beckon, roll: -side * 0.09 * k, lift: 0, sx: 1, sy: 1 };
    }
    case 'bow': {
      const len = ONE_SHOT.bow;
      const e = envelope(t, len, 0.45, 0.55);
      return { yaw: idle.yaw * (1 - e), pitch: 0.55 * e, roll: 0, lift: -0.03 * e, sx: 1 + 0.03 * e, sy: 1 - 0.05 * e };
    }
    case 'wag': {
      const len = ONE_SHOT.wag;
      const e = envelope(t, len, 0.12, 0.25);
      const w = Math.sin(t * Math.PI * 2 * 3.2);
      return { yaw: 0.22 * w * e, pitch: 0.05 * e, roll: 0.08 * w * e, lift: 0, sx: 1, sy: 1 };
    }
    case 'nod': {
      const len = ONE_SHOT.nod;
      const e = envelope(t, len, 0.08, 0.15);
      const dip = Math.abs(Math.sin((t / len) * Math.PI * 2));
      return { yaw: idle.yaw * (1 - e), pitch: 0.22 * dip * e, roll: 0, lift: 0, sx: 1, sy: 1 - 0.02 * dip * e };
    }
    case 'think': {
      const k = smooth(t / 0.5);
      return { yaw: -0.22 * k + 0.03 * Math.sin(clock * 0.7), pitch: -0.08 * k, roll: 0.12 * k + 0.02 * Math.sin(clock * 1.1), lift: 0, sx: 1, sy: 1 };
    }
    case 'hop': {
      const len = ONE_SHOT.hop;
      if (t <= 0 || t >= len) return idle;
      const p = t / len;
      const lift = Math.sin(Math.PI * p) * 0.12;
      // squash on take-off and landing, stretch at the top
      const squash = p < 0.15 ? 1 - Math.sin((p / 0.15) * Math.PI) * 0.08 : p > 0.85 ? 1 - Math.sin(((p - 0.85) / 0.15) * Math.PI) * 0.08 : 1 + Math.sin(Math.PI * p) * 0.04;
      return { yaw: idle.yaw, pitch: 0, roll: Math.sin(Math.PI * p) * 0.1, lift, sx: 2 - squash, sy: squash };
    }
  }
}

/** The talking bob layered on whatever he is doing while a bubble types: a quick, small beak-led bob. */
export function talkLayer(clock: number, amount: number): Pick<Pose3, 'pitch' | 'lift' | 'sy'> {
  if (amount <= 0) return { pitch: 0, lift: 0, sy: 1 };
  const syll = Math.abs(Math.sin(clock * 11)) * (0.6 + 0.4 * Math.sin(clock * 3.7));
  return { pitch: 0.045 * syll * amount, lift: 0.008 * syll * amount, sy: 1 + 0.012 * syll * amount };
}

/** combine a base pose with the talk layer */
export function withTalk(p: Pose3, talk: ReturnType<typeof talkLayer>): Pose3 {
  return { ...p, pitch: p.pitch + talk.pitch, lift: p.lift + talk.lift, sy: p.sy * talk.sy };
}

/** frame-rate independent ease of every channel from `cur` towards `target` */
export function easePose(cur: Pose3, target: Pose3, dt: number, rate = 9): Pose3 {
  const k = 1 - Math.exp(-rate * dt);
  const mix = (a: number, b: number) => a + (b - a) * k;
  return { yaw: mix(cur.yaw, target.yaw), pitch: mix(cur.pitch, target.pitch), roll: mix(cur.roll, target.roll), lift: mix(cur.lift, target.lift), sx: mix(cur.sx, target.sx), sy: mix(cur.sy, target.sy) };
}

/**
 * Gesture state machine. `play()` a gesture; one-shots run their length then fall back to the held gesture
 * (point or think stay held, so a bow mid-pointing returns to pointing). Pure: the caller supplies time.
 */
export interface GestureState {
  /** the gesture being shown now */
  current: Gesture;
  /** when it started (seconds, on the caller's clock) */
  since: number;
  /** what to return to after a one-shot */
  held: Gesture;
  heldSince: number;
  aim: Aim | null;
}
export const initialGesture = (now = 0): GestureState => ({ current: 'idle', since: now, held: 'idle', heldSince: now, aim: null });

export function playGesture(s: GestureState, g: Gesture, now: number, aim?: Aim | null): GestureState {
  if (g === 'talk') g = 'idle'; // talking is a layer, not a state
  const nextAim = aim !== undefined ? aim : s.aim;
  if (isOneShot(g)) return { ...s, current: g, since: now, aim: nextAim };
  // re-asking for the gesture already held (e.g. a new aim) keeps its clock so it does not restart its ease
  const same = s.held === g;
  const heldSince = same ? s.heldSince : now;
  const heldAim = g === 'point' ? nextAim : null;
  // a held gesture asked for during a one-shot waits for the one-shot to finish
  if (isOneShot(s.current) && now - s.since < ONE_SHOT[s.current]) return { ...s, held: g, heldSince, aim: heldAim };
  return { current: g, since: same && s.current === g ? s.since : now, held: g, heldSince, aim: heldAim };
}

/** advance: finish a one-shot when its time is up */
export function tickGesture(s: GestureState, now: number): GestureState {
  if (isOneShot(s.current) && now - s.since >= ONE_SHOT[s.current]) return { ...s, current: s.held, since: s.heldSince };
  return s;
}

/** the pose for the state right now */
export function poseFor(s: GestureState, now: number, clock: number): Pose3 {
  return gesturePose(s.current, now - s.since, clock, s.aim);
}

/* ---------------- tutorial steps ---------------- */

/** the 2D pose a speech bubble asks for, read as a gesture (for speech that names no gesture) */
export function gestureForPose(pose: string | undefined): Gesture {
  switch (pose) {
    case 'bow':
    case 'wave':
      return 'bow';
    case 'point':
    case 'teach':
    case 'deal':
    case 'dice':
      return 'point';
    case 'think':
    case 'magnify':
    case 'read':
    case 'peek':
    case 'chess':
    case 'pencil':
      return 'think';
    case 'cheer':
    case 'clap':
    case 'party':
    case 'trophy':
      return 'hop';
    case 'condescending':
      return 'nod';
    case 'oops':
      return 'wag';
    default:
      return 'idle';
  }
}

/**
 * The gesture for step `i` of `total`: the step's own `gesture` if it names one; point when it spotlights
 * something; bow on the first and last steps; otherwise whatever its pose suggests.
 */
export function stepGesture(step: { gesture?: StepGesture; target?: string; pose?: string }, i: number, total: number): Gesture {
  if (step.gesture) return step.gesture;
  if (step.target) return 'point';
  if (i === 0 || i === total - 1) return 'bow';
  const g = gestureForPose(step.pose);
  return g === 'bow' ? 'idle' : g;
}

/**
 * Was this tutorial event a wrong move for the step? True when the step names it in `wrong`, or when it is the
 * same kind of event the step waits for (the same name before the first '-', e.g. 'select-2-3' when the step
 * wants 'select-4-4') but not the one asked for, and no later step waits for it either.
 */
export function isWrongEvent(ev: string, step: { waitFor?: string; wrong?: string[] }, laterWaits: string[] = []): boolean {
  if (step.wrong?.includes(ev)) return true;
  const want = step.waitFor;
  if (!want || ev === want || ev.startsWith('__') || laterWaits.includes(ev)) return false;
  const kind = (s: string) => s.split('-')[0];
  return want.includes('-') && ev.includes('-') && kind(ev) === kind(want);
}

/* ---------------- skeletal clips ---------------- */

export const CLIP_NAMES: Record<Gesture, string[]> = {
  idle: ['Idle_Breathe', 'Idle', 'Breathing_Idle', 'Idle_02', 'Standing_Idle'],
  talk: ['Talk_with_Hands_Open', 'Talking', 'Talk'],
  point: ['Pointing', 'Point_Forward', 'Pointing_Gesture', 'Point'],
  bow: ['Formal_Bow', 'Bow', 'Bowing'],
  wag: ['Finger_Wag_No', 'Wag_Finger', 'Head_Shake', 'Shaking_Head_No', 'No'],
  nod: ['Head_Nod_Yes', 'Nod', 'Yes', 'Acknowledging'],
  think: ['Thinking', 'Think', 'Pondering'],
  hop: ['Jump', 'Hop', 'Happy_Hop', 'Cheer'],
};

/** normalise a clip name for matching: drop "Armature|..." style prefixes, case, spaces, dashes and underscores */
export function normClip(name: string): string {
  const last = name.split('|').filter(Boolean).pop() ?? name;
  return last.toLowerCase().replace(/[\s_\-.]+/g, '');
}

/** Map the clip names a GLB provides onto gestures. Gestures with no clip are left out (procedural fallback). */
export function resolveClips(available: string[]): Partial<Record<Gesture, string>> {
  const byNorm = new Map<string, string>();
  for (const n of available) if (!byNorm.has(normClip(n))) byNorm.set(normClip(n), n);
  const out: Partial<Record<Gesture, string>> = {};
  for (const g of GESTURES) {
    for (const want of CLIP_NAMES[g]) {
      const hit = byNorm.get(normClip(want));
      if (hit) {
        out[g] = hit;
        break;
      }
    }
  }
  return out;
}
