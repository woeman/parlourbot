import { useEffect, useMemo, useRef, useState } from 'preact/hooks';
import type { ComponentChildren } from 'preact';
import { useStore } from '@/core/store';
import { settingsStore, prefersReducedMotion } from '@/core/settings';
import { detectCaps, why2D } from './decide';
import { loadPodrickModel } from './b64';
import './podrick3d.css';

type Phase = 'off' | 'loading' | 'video' | 'ready' | 'failed';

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
 * The home-screen Podrick: the 2D one (children) paints first and stays as the fallback. When the device and
 * settings allow, the filmed Podrick (src/podrick/video) replaces him; if the clips cannot play (no WebGL,
 * autoplay refused, files missing) the slowly turning 3D one is tried instead. The filmed one is lighter, so
 * he is also tried on low-memory devices that do not get 3D. The slot has a fixed size whenever either is
 * attempted, so the swap causes no layout shift.
 */
export function HeroPodrick({ children, label = 'Podrick the pigeon' }: { children: ComponentChildren; label?: string }) {
  const s = useStore(settingsStore);
  const why = useMemo(() => why2D(detectCaps(prefersReducedMotion()), s), [s.podrick3d, s.reducedMotion]);
  const videoOk = why === null || why === 'low-memory';
  const reason = videoOk ? null : why;
  const [phase, setPhase] = useState<Phase>('off');
  const canvas = useRef<HTMLCanvasElement>(null);
  const vcanvas = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    if (reason) { setPhase('off'); return; }
    setPhase('loading');
    let dead = false;
    let handle: { dispose(): void } | null = null;
    const try3D = () => {
      if (why) { setPhase('failed'); return; } // low memory: the drawn Podrick, not three.js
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
    };
    const cancelIdle = idle(() => {
      import('../video/videoPodrick')
        .then((m) => {
          if (dead || !vcanvas.current) return null;
          return m.mountVideoPodrick(vcanvas.current);
        })
        .then((h) => {
          if (!h) return;
          if (dead) { h.dispose(); return; }
          handle = h;
          setPhase('video');
        })
        .catch((e) => {
          console.warn('Filmed Podrick unavailable; trying 3D.', e);
          if (!dead) { setPhase('loading'); try3D(); }
        });
    });
    return () => {
      dead = true;
      cancelIdle();
      handle?.dispose();
      handle = null;
    };
  }, [reason, why]);

  if (reason) return <div class="home-hero__podrick">{children}</div>;
  const ready = phase === 'ready';
  const filmed = phase === 'video';
  return (
    <div class={`home-hero__podrick home-hero__podrick--3d${ready || filmed ? ' is-3d' : ''}${filmed ? ' is-video' : ''}`} data-podrick3d={phase}>
      {!ready && !filmed && children}
      {(phase === 'loading' || filmed) && (
        <canvas
          ref={vcanvas}
          class="podrick3d podrick-video"
          role="img"
          aria-label={label}
          aria-hidden={filmed ? undefined : true}
          title="Tap him, if you must."
        />
      )}
      {phase !== 'failed' && !filmed && (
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
