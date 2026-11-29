import { createStore } from '@/core/store';
import type { PodrickPose } from './Podrick';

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
}
export const speechStore = createStore<Speech | null>(null);
let n = 0;
let timer: ReturnType<typeof setTimeout> | undefined;

export function say(
  text: string,
  pose: PodrickPose = 'idle',
  opts: { timeoutMs?: number; actions?: Speech['actions']; footer?: string; dismissible?: boolean; dock?: 'top' | 'bottom'; compact?: boolean } = {},
) {
  clearTimeout(timer);
  const id = ++n;
  speechStore.set({ id, text, pose, actions: opts.actions, footer: opts.footer, dismissible: opts.dismissible ?? true, dock: opts.dock, compact: opts.compact });
  const t = opts.timeoutMs ?? (opts.actions ? 0 : Math.min(12000, 3500 + text.length * 45));
  if (t > 0) timer = setTimeout(() => speechStore.get()?.id === id && speechStore.set(null), t);
}
export function hush() {
  clearTimeout(timer);
  speechStore.set(null);
}
