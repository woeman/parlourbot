import { createStore } from '@/core/store';
import type { PodrickPose } from './Podrick';
import type { Gesture } from './3d/gestures';

export interface Speech {
  id: number;
  text: string;
  pose: PodrickPose;
  /** custom buttons in the bubble (used by tutorials) */
  actions?: { label: string; primary?: boolean; onClick: () => void }[];
  footer?: string;
  dismissible?: boolean;
  /** where the bubble sits; 'top' keeps it clear of controls at the bottom of the screen */
  dock?: 'top' | 'bottom';
  /** compact layout (smaller Podrick, tighter bubble), used by tutorials */
  compact?: boolean;
  /** what the 3D Podrick does while saying it (defaults from the pose) */
  gesture?: Gesture;
  /** CSS selector he points at when the gesture is 'point' */
  aimAt?: string;
  /**
   * A lesson bubble: a plain hush() (from a screen unmounting, say) leaves it alone, and so does ordinary chatter.
   * Only hush({ force: true }) or another sticky bubble replaces it.
   */
  sticky?: boolean;
}
export type SayOpts = {
  timeoutMs?: number;
  actions?: Speech['actions'];
  footer?: string;
  dismissible?: boolean;
  dock?: 'top' | 'bottom';
  compact?: boolean;
  gesture?: Gesture;
  aimAt?: string;
  sticky?: boolean;
};
/**
 * Which Podrick the dock shows: the 3D tutor only while a lesson or the house tour is speaking (sticky bubbles);
 * everything else (chatter, hints, results, offers) keeps the 2D Podrick and his pose art.
 */
export const dockUses3D = (s: Pick<Speech, 'sticky'> | null | undefined): boolean => !!s?.sticky;

export const speechStore = createStore<Speech | null>(null);
let n = 0;
let timer: ReturnType<typeof setTimeout> | undefined;

export function say(text: string, pose: PodrickPose = 'idle', opts: SayOpts = {}) {
  if (speechStore.get()?.sticky && !opts.sticky) return;
  clearTimeout(timer);
  const id = ++n;
  speechStore.set({
    id, text, pose, actions: opts.actions, footer: opts.footer, dismissible: opts.dismissible ?? true, dock: opts.dock, compact: opts.compact,
    gesture: opts.gesture, aimAt: opts.aimAt, sticky: opts.sticky,
  });
  const t = opts.timeoutMs ?? (opts.actions ? 0 : Math.min(12000, 3500 + text.length * 45));
  if (t > 0) timer = setTimeout(() => speechStore.get()?.id === id && speechStore.set(null), t);
}
export function hush(opts: { force?: boolean } = {}) {
  if (speechStore.get()?.sticky && !opts.force) return;
  clearTimeout(timer);
  speechStore.set(null);
}
