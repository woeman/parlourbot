/**
 * Pure decision logic for the 3D Podrick on the home screen: given what the device can do and what the
 * player has chosen, should we even try to load three.js and the model? Kept free of DOM access so it is testable;
 * `detectCaps()` gathers the inputs from the browser.
 */
export interface Caps3D {
  webgl: boolean;
  reducedMotion: boolean;
  /** navigator.deviceMemory in GB, when the browser reports it */
  deviceMemory?: number;
  /** navigator.connection.saveData */
  saveData?: boolean;
}

export type Why2D = 'setting' | 'no-webgl' | 'reduced-motion' | 'low-memory' | 'save-data' | null;

/** The reason to stay 2D, or null when 3D is worth a try. Order matters only for which reason is reported. */
export function why2D(caps: Caps3D, settings: { podrick3d: boolean }): Why2D {
  if (!settings.podrick3d) return 'setting';
  if (!caps.webgl) return 'no-webgl';
  if (caps.reducedMotion) return 'reduced-motion';
  if (typeof caps.deviceMemory === 'number' && caps.deviceMemory < 4) return 'low-memory';
  if (caps.saveData) return 'save-data';
  return null;
}

export const shouldUse3D = (caps: Caps3D, settings: { podrick3d: boolean }) => why2D(caps, settings) === null;

let webglCache: boolean | undefined;
/** Probe for WebGL once per page (cheap: the probe context is released immediately). */
export function hasWebGL(): boolean {
  if (webglCache !== undefined) return webglCache;
  try {
    const c = document.createElement('canvas');
    const gl = (c.getContext('webgl2') ?? c.getContext('webgl')) as WebGLRenderingContext | null;
    webglCache = !!gl;
    gl?.getExtension('WEBGL_lose_context')?.loseContext();
  } catch {
    webglCache = false;
  }
  return webglCache;
}

export function detectCaps(reducedMotion: boolean): Caps3D {
  const nav = (typeof navigator !== 'undefined' ? navigator : {}) as Navigator & {
    deviceMemory?: number;
    connection?: { saveData?: boolean };
  };
  return {
    webgl: typeof document !== 'undefined' && hasWebGL(),
    reducedMotion,
    deviceMemory: nav.deviceMemory,
    saveData: nav.connection?.saveData,
  };
}

/**
 * One step of the turntable: while dragging the caller sets the angle directly; otherwise the spin
 * velocity (rad/s) relaxes from whatever the fling left it at back towards the slow idle turn.
 */
export const IDLE_SPIN = 0.35;
export function relaxSpin(velocity: number, dt: number, idle = IDLE_SPIN, rate = 2.2): number {
  return idle + (velocity - idle) * Math.exp(-rate * dt);
}

/**
 * Podrick faces the room: no full turns. He sways gently around facing forward, a drag can turn him at most
 * MAX_YAW either way, and on release he eases back towards the sway.
 */
export const MAX_YAW = (35 * Math.PI) / 180;
export const clampYaw = (yaw: number, max = MAX_YAW) => Math.max(-max, Math.min(max, yaw));
/** the idle sway angle at time t seconds: a slow, small look left and right */
export const swayYaw = (t: number) => 0.16 * Math.sin(t * 0.55) + 0.04 * Math.sin(t * 1.3);
/** ease the current angle towards a target (exponential, frame-rate independent) */
export const easeYaw = (yaw: number, target: number, dt: number, rate = 3.2) => target + (yaw - target) * Math.exp(-rate * dt);

/** Height of the little hop at time t seconds into it (0 outside the hop). */
export const HOP_TIME = 0.45;
export function hopHeight(t: number, h = 0.12): number {
  if (t <= 0 || t >= HOP_TIME) return 0;
  return Math.sin((Math.PI * t) / HOP_TIME) * h;
}
