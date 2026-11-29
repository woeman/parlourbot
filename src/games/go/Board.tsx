import { useMemo, useRef, useState } from 'preact/hooks';
import { mulberry32 } from '@/core/rng';
import { COLS, pointName, starPoints } from './engine';

export interface BoardProps {
  N: number;
  board: number[];
  /** last move (engine index) or -1 */
  last: number;
  ko: number;
  dead?: Set<number>;
  /** territory owner per point (scoring display) */
  owner?: number[] | null;
  /** colour of the hover ghost stone (1/2), 0 = no ghost */
  ghost: number;
  interactive: boolean;
  onPoint: (i: number) => void;
  /** small dots (e.g. liberties in the tutorial) */
  marks?: number[];
  /** glowing points (hints, tutorial) */
  glow?: number[];
  /** stones that were just captured, fading out */
  fading?: { p: number; c: number }[];
  label: string;
}

const M = 0.95; // margin in board units (coordinates live here)

function grain(N: number): string[] {
  const r = mulberry32(31 + N);
  const lines: string[] = [];
  const x0 = -M;
  const x1 = N - 1 + M;
  const span = N - 1 + 2 * M;
  for (let k = 0; k < 26; k++) {
    const y = -M + r() * span;
    const a = (r() - 0.5) * 0.9;
    const b = (r() - 0.5) * 0.9;
    lines.push(`M${x0} ${y.toFixed(2)} Q${(x0 + span * 0.33).toFixed(2)} ${(y + a).toFixed(2)} ${(x0 + span / 2).toFixed(2)} ${(y + (a + b) / 3).toFixed(2)} T${x1} ${(y + b * 0.6).toFixed(2)}`);
  }
  return lines;
}

export function GoBoard(p: BoardProps) {
  const { N } = p;
  const svgRef = useRef<SVGSVGElement>(null);
  const [hover, setHover] = useState(-1);
  const [cursor, setCursor] = useState(Math.floor((N * N) / 2));
  const [kbd, setKbd] = useState(false);
  const stars = useMemo(() => starPoints(N), [N]);
  const grains = useMemo(() => grain(N), [N]);
  const span = N - 1 + 2 * M;
  const xy = (i: number) => [i % N, Math.floor(i / N)] as const;

  const pointFromEvent = (e: MouseEvent | PointerEvent): number => {
    const svg = svgRef.current;
    if (!svg) return -1;
    const r = svg.getBoundingClientRect();
    const x = ((e.clientX - r.left) / r.width) * span - M;
    const y = ((e.clientY - r.top) / r.height) * span - M;
    const gx = Math.round(x);
    const gy = Math.round(y);
    if (gx < 0 || gy < 0 || gx >= N || gy >= N) return -1;
    if (Math.hypot(x - gx, y - gy) > 0.62) return -1;
    return gy * N + gx;
  };

  const onKey = (e: KeyboardEvent) => {
    const [x, y] = xy(cursor);
    let nx = x;
    let ny = y;
    if (e.key === 'ArrowLeft') nx = Math.max(0, x - 1);
    else if (e.key === 'ArrowRight') nx = Math.min(N - 1, x + 1);
    else if (e.key === 'ArrowUp') ny = Math.max(0, y - 1);
    else if (e.key === 'ArrowDown') ny = Math.min(N - 1, y + 1);
    else if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault();
      if (p.interactive) p.onPoint(cursor);
      return;
    } else return;
    e.preventDefault();
    setKbd(true);
    setCursor(ny * N + nx);
  };

  const showGhost = p.interactive && p.ghost && hover >= 0 && !p.board[hover];
  const stone = (i: number, c: number, cls = '') => {
    const [x, y] = xy(i);
    const isDead = p.dead?.has(i);
    return (
      <g key={`s${i}-${c}`} transform={`translate(${x} ${y})`}><g class={`go-stone ${cls} ${isDead ? 'is-dead' : ''}`}>
        <circle class="go-stone__shadow" cx="0.05" cy="0.07" r="0.47" />
        <circle r="0.47" fill={c === 1 ? 'url(#go-slate)' : 'url(#go-shell)'} stroke={c === 1 ? '#0b0a09' : '#9c917b'} stroke-width="0.02" />
        {c === 2 && (
          <g class="go-stone__shell" clip-path="url(#go-clip)">
            <path d="M-0.5 -0.12 Q0 -0.22 0.5 -0.1 M-0.5 0.06 Q0 -0.04 0.5 0.08 M-0.5 0.24 Q0 0.14 0.5 0.26" />
          </g>
        )}
        {isDead && <path class="go-stone__x" d="M-0.18 -0.18L0.18 0.18M0.18 -0.18L-0.18 0.18" />}
      </g></g>
    );
  };

  const stones: preact.JSX.Element[] = [];
  for (let i = 0; i < N * N; i++) if (p.board[i]) stones.push(stone(i, p.board[i]));

  return (
    <svg
      ref={svgRef}
      class={`go-board ${p.interactive ? 'is-live' : ''}`}
      viewBox={`${-M} ${-M} ${span} ${span}`}
      role="group"
      aria-label={p.label}
      tabIndex={0}
      data-tut="board"
      onKeyDown={onKey}
      onBlur={() => setKbd(false)}
      onPointerMove={(e) => e.pointerType === 'mouse' && setHover(pointFromEvent(e))}
      onPointerLeave={() => setHover(-1)}
      onClick={(e) => {
        const i = pointFromEvent(e);
        if (i >= 0 && p.interactive) p.onPoint(i);
      }}
    >
      <defs>
        <linearGradient id="go-wood" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stop-color="#d2ab6a" />
          <stop offset="0.55" stop-color="#c49a58" />
          <stop offset="1" stop-color="#ad8146" />
        </linearGradient>
        <radialGradient id="go-glow" cx="0.35" cy="0.25" r="0.9">
          <stop offset="0" stop-color="#fff3d0" stop-opacity="0.28" />
          <stop offset="1" stop-color="#fff3d0" stop-opacity="0" />
        </radialGradient>
        <radialGradient id="go-slate" cx="0.36" cy="0.32" r="0.7">
          <stop offset="0" stop-color="#6a655d" />
          <stop offset="0.35" stop-color="#2c2925" />
          <stop offset="1" stop-color="#0e0d0b" />
        </radialGradient>
        <radialGradient id="go-shell" cx="0.38" cy="0.32" r="0.75">
          <stop offset="0" stop-color="#fffcf2" />
          <stop offset="0.6" stop-color="#ece3cf" />
          <stop offset="1" stop-color="#c4b89d" />
        </radialGradient>
        <clipPath id="go-clip"><circle r="0.45" /></clipPath>
      </defs>
      {/* the kaya board */}
      <rect class="go-wood" x={-M} y={-M} width={span} height={span} rx="0.12" fill="url(#go-wood)" />
      <g class="go-grain">{grains.map((d) => <path d={d} />)}</g>
      <rect x={-M} y={-M} width={span} height={span} rx="0.12" fill="url(#go-glow)" />
      <rect class="go-edge" x={-M + 0.04} y={-M + 0.04} width={span - 0.08} height={span - 0.08} rx="0.1" />
      {/* coordinates */}
      <g class="go-coords">
        {Array.from({ length: N }, (_, k) => (
          <>
            <text x={k} y={-M + 0.42}>{COLS[k]}</text>
            <text x={k} y={N - 1 + M - 0.22}>{COLS[k]}</text>
            <text x={-M + 0.32} y={k + 0.12}>{N - k}</text>
            <text x={N - 1 + M - 0.32} y={k + 0.12}>{N - k}</text>
          </>
        ))}
      </g>
      {/* lines */}
      <g class="go-lines">
        {Array.from({ length: N }, (_, k) => (
          <>
            <line x1="0" y1={k} x2={N - 1} y2={k} />
            <line x1={k} y1="0" x2={k} y2={N - 1} />
          </>
        ))}
        <rect class="go-lines__frame" x="0" y="0" width={N - 1} height={N - 1} />
      </g>
      {stars.map((s) => <circle class="go-star" cx={s % N} cy={Math.floor(s / N)} r="0.1" />)}
      {/* territory */}
      {p.owner && (
        <g class="go-terr">
          {p.owner.map((o, i) => {
            if (!o || (p.board[i] && !p.dead?.has(i))) return null;
            const [x, y] = xy(i);
            return <rect class={`go-terr__${o === 1 ? 'b' : 'w'}`} x={x - 0.17} y={y - 0.17} width="0.34" height="0.34" />;
          })}
        </g>
      )}
      {p.ko >= 0 && !p.board[p.ko] && (
        <rect class="go-ko" x={(p.ko % N) - 0.2} y={Math.floor(p.ko / N) - 0.2} width="0.4" height="0.4"><title>Ko: cannot be retaken this turn</title></rect>
      )}
      {p.fading?.map((f) => stone(f.p, f.c, 'is-fading'))}
      {stones}
      {p.last >= 0 && p.board[p.last] && (
        <circle class="go-last" cx={p.last % N} cy={Math.floor(p.last / N)} r="0.19" stroke={p.board[p.last] === 1 ? '#e9dcc0' : '#7b3940'} />
      )}
      {p.marks?.map((m) => <circle class="go-mark" cx={m % N} cy={Math.floor(m / N)} r="0.14" />)}
      {p.glow?.map((g) => <circle class="go-glowpt" cx={g % N} cy={Math.floor(g / N)} r="0.4" />)}
      {showGhost && (
        <circle class="go-ghost" cx={hover % N} cy={Math.floor(hover / N)} r="0.45" fill={p.ghost === 1 ? '#1a1816' : '#f3ecdc'} />
      )}
      {kbd && <rect class="go-cursor" x={(cursor % N) - 0.5} y={Math.floor(cursor / N) - 0.5} width="1" height="1" rx="0.12" />}
      {/* invisible per-point anchors for the tutorial spotlight and screen readers */}
      <g class="go-anchors">
        {Array.from({ length: N * N }, (_, i) => (
          <circle cx={i % N} cy={Math.floor(i / N)} r="0.5" data-tut={`pt-${pointName(N, i)}`} />
        ))}
      </g>
    </svg>
  );
}
