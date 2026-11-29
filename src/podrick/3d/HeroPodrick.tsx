import { useEffect, useMemo, useRef, useState } from 'preact/hooks';
import type { ComponentChildren } from 'preact';
import { useStore } from '@/core/store';
import { settingsStore, prefersReducedMotion } from '@/core/settings';
import { detectCaps, why2D } from './decide';
import { loadPodrickModel } from './b64';
import './podrick3d.css';

type Phase = 'off' | 'loading' | 'ready' | 'failed';

const idle = (f: () => void): (() => void) => {
  const w = window as Window & { requestIdleCallback?: (cb: () => void, o?: { timeout: number }) => number; cancelIdleCallback?: (h: number) => void };
  if (w.requestIdleCallback) {
    const h = w.requestIdleCallback(f, { timeout: 2500 });
    return () => w.cancelIdleCallback?.(h);
  }
  const h = setTimeout(f, 300);
  return () => clearTimeout(h);
};

/**
 * The home-screen Podrick: the 2D one (children) paints first and stays as the fallback; a slowly turning
 * 3D one replaces him once three.js and the model have loaded, when the device and settings allow.
 * The slot has a fixed size whenever 3D is attempted, so the swap causes no layout shift.
 */
export function HeroPodrick({ children, label = 'Podrick the pigeon' }: { children: ComponentChildren; label?: string }) {
  const s = useStore(settingsStore);
  const reason = useMemo(() => why2D(detectCaps(prefersReducedMotion()), s), [s.podrick3d, s.reducedMotion]);
  const [phase, setPhase] = useState<Phase>('off');
  const canvas = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    if (reason) { setPhase('off'); return; }
    setPhase('loading');
    let dead = false;
    let handle: { dispose(): void } | null = null;
    const cancelIdle = idle(() => {
      Promise.all([import('./scene'), loadPodrickModel()])
        .then(([m, buf]) => {
          if (dead || !canvas.current) return null;
          return m.mountPodrick3D(canvas.current, buf, undefined, () => { if (!dead) setPhase('failed'); });
        })
        .then((h) => {
          if (!h) return;
          if (dead) { h.dispose(); return; }
          handle = h;
          setPhase('ready');
        })
        .catch((e) => {
          console.warn('3D Podrick unavailable; staying 2D.', e);
          if (!dead) setPhase('failed');
        });
    });
    return () => {
      dead = true;
      cancelIdle();
      handle?.dispose();
      handle = null;
    };
  }, [reason]);

  if (reason) return <div class="home-hero__podrick">{children}</div>;
  const ready = phase === 'ready';
  return (
    <div class={`home-hero__podrick home-hero__podrick--3d${ready ? ' is-3d' : ''}`} data-podrick3d={phase}>
      {!ready && children}
      {phase !== 'failed' && (
        <canvas
          ref={canvas}
          class="podrick3d"
          role="img"
          aria-label={label}
          aria-hidden={ready ? undefined : true}
          title="Drag to turn him round. Tap, if you must."
        />
      )}
    </div>
  );
}
