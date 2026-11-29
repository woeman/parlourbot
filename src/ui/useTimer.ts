import { useEffect, useRef, useState } from 'preact/hooks';

/** Stopwatch that pauses while the tab is hidden. */
export function useTimer(running: boolean, initialMs = 0) {
  const [ms, setMs] = useState(initialMs);
  const base = useRef(initialMs);
  const start = useRef<number | null>(null);
  useEffect(() => {
    if (!running) return;
    start.current = performance.now();
    const tick = () => {
      if (start.current != null) setMs(base.current + performance.now() - start.current);
    };
    const id = setInterval(tick, 250);
    const vis = () => {
      if (document.hidden) {
        tick();
        base.current = base.current + (performance.now() - (start.current ?? performance.now()));
        start.current = null;
      } else start.current = performance.now();
    };
    document.addEventListener('visibilitychange', vis);
    return () => {
      clearInterval(id);
      document.removeEventListener('visibilitychange', vis);
      if (start.current != null) base.current += performance.now() - start.current;
      start.current = null;
    };
  }, [running]);
  const reset = (to = 0) => {
    base.current = to;
    start.current = running ? performance.now() : null;
    setMs(to);
  };
  return { ms, reset };
}
