/**
 * Small club-room helpers shared in spirit by Reversi, Mancala and Morris (each game keeps its own copy
 * so its folder stands alone): a Web Worker asker with a synchronous fallback, the new-game dialog,
 * and the player name plates.
 */
import type { ComponentChildren } from 'preact';
import { useState } from 'preact/hooks';
import type { BotLevel } from '@/core/registry';
import { BotPicker } from '@/cards/BotPicker';
import { Modal } from '@/ui/Modal';
import { Segmented } from '@/ui/Segmented';

/** Ask a worker; falls back to running `local` on the main thread if workers are unavailable. */
export function makeAsker<Req, Res>(create: () => Worker, local: (r: Req) => Res) {
  let w: Worker | null | undefined;
  let seq = 0;
  const pending = new Map<number, { req: Req; res: (r: Res) => void }>();
  const fallback = () => {
    w = null;
    for (const [k, p] of pending) { pending.delete(k); setTimeout(() => p.res(local(p.req)), 0); }
  };
  return (req: Req): Promise<Res> =>
    new Promise((res) => {
      if (w === undefined) {
        try {
          w = typeof Worker !== 'undefined' ? create() : null;
          if (w) {
            w.onmessage = (e: MessageEvent<{ id: number; out: Res }>) => {
              const p = pending.get(e.data.id);
              pending.delete(e.data.id);
              p?.res(e.data.out);
            };
            w.onerror = fallback;
          }
        } catch {
          w = null;
        }
      }
      if (!w) { setTimeout(() => res(local(req)), 0); return; }
      const id = ++seq;
      pending.set(id, { req, res });
      w.postMessage({ id, req });
    });
}

export type Mode = 'bot' | 'local';
export type Side = 'first' | 'second' | 'random';
export interface BaseSetup { mode: Mode; level: string; side: Side }

export function SetupDialog<S extends BaseSetup>({ title, bots, initial, sideLabels, extra, onStart, onClose, inProgress }: {
  title: string;
  bots: BotLevel[];
  initial: S;
  /** labels for first / second player, e.g. 'Dark (moves first)' */
  sideLabels: [string, string];
  /** extra options; receives the draft and a setter */
  extra?: (d: S, set: (p: Partial<S>) => void) => ComponentChildren;
  onStart: (s: S) => void;
  onClose: () => void;
  inProgress: boolean;
}) {
  const [d, setD] = useState<S>(initial);
  const set = (p: Partial<S>) => setD((o) => ({ ...o, ...p }));
  return (
    <Modal onClose={onClose} label={title}>
      <h2>{title}</h2>
      <div class="reversi-setup">
        <div class="reversi-setup__row">
          <span class="reversi-setup__label">Opponent</span>
          <Segmented label="Opponent" value={d.mode} onChange={(mode) => set({ mode } as Partial<S>)}
            options={[{ id: 'bot', label: 'A club member' }, { id: 'local', label: 'Pass and play' }]} />
        </div>
        {d.mode === 'bot' ? (
          <>
            <BotPicker bots={bots} value={d.level} onChange={(level) => set({ level } as Partial<S>)} />
            <div class="reversi-setup__row">
              <span class="reversi-setup__label">You play</span>
              <Segmented label="You play" value={d.side} onChange={(side) => set({ side } as Partial<S>)}
                options={[{ id: 'first', label: sideLabels[0] }, { id: 'second', label: sideLabels[1] }, { id: 'random', label: 'Either' }]} />
            </div>
          </>
        ) : (
          <p class="reversi-setup__note">Two players, one device. Hand it across the table after each move. Results are not rated.</p>
        )}
        {extra?.(d, set)}
        {inProgress && d.mode === 'bot' && <p class="reversi-setup__note">Leaving a rated game unfinished counts as a loss.</p>}
      </div>
      <div class="modal__actions">
        <button class="btn" onClick={onClose}>Cancel</button>
        <button class="btn btn--primary" onClick={() => onStart(d)}>Start</button>
      </div>
    </Modal>
  );
}

export function Plate({ name, detail, active, swatch, tut }: { name: string; detail: ComponentChildren; active: boolean; swatch: ComponentChildren; tut?: string }) {
  return (
    <div class={`reversi-plate ${active ? 'is-active' : ''}`} data-tut={tut} aria-current={active ? 'true' : undefined}>
      <span class="reversi-plate__swatch" aria-hidden="true">{swatch}</span>
      <span class="reversi-plate__text">
        <strong>{name}</strong>
        <small>{detail}</small>
      </span>
    </div>
  );
}
