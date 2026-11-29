import { useMemo, useRef, useState } from 'preact/hooks';
import { mulberry32 } from '@/core/rng';
import { FLEET, ROWS, SIZE, cellName, type ShipPlace } from './engine';

export interface DrawShip {
  idx: number;
  place: ShipPlace;
  sunk?: boolean;
  selected?: boolean;
}

export interface ChartProps {
  id: string;
  /** shots landed on this chart: 0 none, 1 miss, 2 hit */
  shots: number[];
  ships: DrawShip[];
  preview?: { place: ShipPlace; len: number; ok: boolean } | null;
  interactive: boolean;
  onCell?: (cell: number) => void;
  onCellDown?: (cell: number, e: PointerEvent) => void;
  glow?: number[];
  /** cells shot most recently, for the splash animation */
  fresh?: number;
  label: string;
  tut?: string;
  heat?: number[] | null;
}

const H = 0.8; // header band for coordinates

export function cellFromPoint(svg: SVGSVGElement | null, x: number, y: number): number {
  if (!svg) return -1;
  const r = svg.getBoundingClientRect();
  const span = SIZE + H;
  const ux = ((x - r.left) / r.width) * span - H;
  const uy = ((y - r.top) / r.height) * span - H;
  if (ux < 0 || uy < 0 || ux >= SIZE || uy >= SIZE) return -1;
  return Math.floor(uy) * SIZE + Math.floor(ux);
}

function splashPath(seed: number): { blob: string; drops: { x: number; y: number; r: number }[] } {
  const rng = mulberry32(seed * 7919 + 13);
  const n = 11;
  const pts: [number, number][] = [];
  for (let i = 0; i < n; i++) {
    const a = (i / n) * Math.PI * 2;
    const rad = 0.24 + rng() * 0.12 + (rng() < 0.3 ? 0.09 : 0);
    pts.push([Math.cos(a) * rad, Math.sin(a) * rad]);
  }
  let d = '';
  for (let i = 0; i < n; i++) {
    const [x0, y0] = pts[i];
    const [x1, y1] = pts[(i + 1) % n];
    const mx = (x0 + x1) / 2;
    const my = (y0 + y1) / 2;
    d += i === 0 ? `M${((pts[n - 1][0] + x0) / 2).toFixed(3)} ${((pts[n - 1][1] + y0) / 2).toFixed(3)}` : '';
    d += ` Q${x0.toFixed(3)} ${y0.toFixed(3)} ${mx.toFixed(3)} ${my.toFixed(3)}`;
  }
  const drops = Array.from({ length: 4 }, () => {
    const a = rng() * Math.PI * 2;
    const rr = 0.38 + rng() * 0.08;
    return { x: Math.cos(a) * rr, y: Math.sin(a) * rr, r: 0.025 + rng() * 0.035 };
  });
  return { blob: d + 'Z', drops };
}

/** Hull drawn lying east-west, length L, in a 1-unit-high strip. */
function Hull({ len, id, sunk }: { len: number; id: string; sunk?: boolean }) {
  const L = len;
  const d = `M0.2 0.16 L${L - 0.7} 0.16 Q${L - 0.12} 0.22 ${L - 0.05} 0.5 Q${L - 0.12} 0.78 ${L - 0.7} 0.84 L0.2 0.84 Q0.05 0.5 0.2 0.16 Z`;
  return (
    <g class={`bs-hull ${sunk ? 'is-sunk' : ''}`}>
      <path d={d} class="bs-hull__body" />
      <path d={d} fill={`url(#${id}-hatch)`} class="bs-hull__hatch" />
      <path d={`M0.32 0.5 L${L - 0.35} 0.5`} class="bs-hull__deck" />
      <path d={`M0.3 0.27 L${L - 0.75} 0.27 M0.3 0.73 L${L - 0.75} 0.73`} class="bs-hull__rail" />
      {Array.from({ length: Math.max(1, L - 1) }, (_, k) => (
        <circle class="bs-hull__mast" cx={L === 2 ? 0.9 : 0.8 + k * ((L - 1.75) / Math.max(1, L - 2))} cy="0.5" r="0.1" />
      ))}
      {Array.from({ length: L * 2 - 2 }, (_, k) => (
        <>
          <rect class="bs-hull__port" x={0.4 + k * 0.5} y="0.18" width="0.13" height="0.06" />
          <rect class="bs-hull__port" x={0.4 + k * 0.5} y="0.76" width="0.13" height="0.06" />
        </>
      ))}
    </g>
  );
}

export function ShipGlyph({ len, sunk }: { len: number; sunk?: boolean }) {
  return (
    <svg class="bs-glyph" viewBox={`0 0 ${len} 1`} aria-hidden="true" style={{ width: `${len * 15}px`, height: '15px' }}>
      <defs>
        <pattern id={`g${len}-hatch`} width="0.16" height="0.16" patternUnits="userSpaceOnUse" patternTransform="rotate(45)">
          <line x1="0" y1="0" x2="0" y2="0.16" stroke="#2a2420" stroke-width="0.05" />
        </pattern>
      </defs>
      <Hull len={len} id={`g${len}`} sunk={sunk} />
    </svg>
  );
}

export function Chart(p: ChartProps) {
  const ref = useRef<SVGSVGElement>(null);
  const [cursor, setCursor] = useState(44);
  const [kbd, setKbd] = useState(false);
  const [hover, setHover] = useState(-1);
  const span = SIZE + H;
  const id = p.id;
  const splashes = useMemo(() => Array.from({ length: SIZE * SIZE }, (_, c) => splashPath(c)), []);
  const xy = (c: number) => [c % SIZE, Math.floor(c / SIZE)] as const;

  const onKey = (e: KeyboardEvent) => {
    const [x, y] = xy(cursor);
    let nx = x;
    let ny = y;
    if (e.key === 'ArrowLeft') nx = Math.max(0, x - 1);
    else if (e.key === 'ArrowRight') nx = Math.min(SIZE - 1, x + 1);
    else if (e.key === 'ArrowUp') ny = Math.max(0, y - 1);
    else if (e.key === 'ArrowDown') ny = Math.min(SIZE - 1, y + 1);
    else if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault();
      if (p.interactive) p.onCell?.(cursor);
      return;
    } else return;
    e.preventDefault();
    setKbd(true);
    setCursor(ny * SIZE + nx);
  };

  const shipG = (s: DrawShip, cls = '') => {
    const len = FLEET[s.idx].len;
    const t = s.place.dir === 'h' ? `translate(${s.place.c} ${s.place.r})` : `translate(${s.place.c + 1} ${s.place.r}) rotate(90)`;
    return (
      <g class={`bs-ship ${s.selected ? 'is-selected' : ''} ${cls}`} transform={t}>
        <Hull len={len} id={id} sunk={s.sunk} />
      </g>
    );
  };

  const hoverOk = p.interactive && hover >= 0 && !p.shots[hover] && !p.preview;

  return (
    <svg
      ref={ref}
      class={`bs-chart ${p.interactive ? 'is-live' : ''}`}
      viewBox={`${-H} ${-H} ${span} ${span}`}
      role="group"
      aria-label={p.label}
      tabIndex={p.interactive ? 0 : -1}
      data-tut={p.tut}
      onKeyDown={onKey}
      onBlur={() => setKbd(false)}
      onPointerMove={(e) => e.pointerType === 'mouse' && setHover(cellFromPoint(ref.current, e.clientX, e.clientY))}
      onPointerLeave={() => setHover(-1)}
      onPointerDown={(e) => {
        const c = cellFromPoint(ref.current, e.clientX, e.clientY);
        if (c >= 0) p.onCellDown?.(c, e);
      }}
      onClick={(e) => {
        const c = cellFromPoint(ref.current, e.clientX, e.clientY);
        if (c >= 0 && p.interactive) p.onCell?.(c);
      }}
    >
      <defs>
        <pattern id={`${id}-waves`} width="1" height="0.5" patternUnits="userSpaceOnUse">
          <path d="M0 0.3 Q0.25 0.18 0.5 0.3 T1 0.3" fill="none" stroke="#3d4f5e" stroke-width="0.018" />
        </pattern>
        <pattern id={`${id}-hatch`} width="0.16" height="0.16" patternUnits="userSpaceOnUse" patternTransform="rotate(45)">
          <line x1="0" y1="0" x2="0" y2="0.16" stroke="#2a2420" stroke-width="0.035" />
        </pattern>
        <radialGradient id={`${id}-age`} cx="0.5" cy="0.45" r="0.75">
          <stop offset="0.6" stop-color="#8a6a3a" stop-opacity="0" />
          <stop offset="1" stop-color="#8a6a3a" stop-opacity="0.28" />
        </radialGradient>
      </defs>
      <rect class="bs-paper" x={-H} y={-H} width={span} height={span} rx="0.15" />
      <rect x="0" y="0" width={SIZE} height={SIZE} fill={`url(#${id}-waves)`} class="bs-waves" />
      {/* faint compass rose, as on an old Admiralty chart */}
      <g class="bs-rose" transform={`translate(${SIZE / 2} ${SIZE / 2})`}>
        <circle r="2.6" />
        <circle r="2.25" />
        <path d="M0 -3.1 L0.35 -0.35 L3.1 0 L0.35 0.35 L0 3.1 L-0.35 0.35 L-3.1 0 L-0.35 -0.35 Z" />
        <path d="M2 -2 L0.25 -0.25 L2 2 L-0.25 0.25 L-2 2 L0.25 0.25 L-2 -2 L0.25 -0.25 Z" class="bs-rose__minor" />
      </g>
      <g class="bs-grid">
        {Array.from({ length: SIZE + 1 }, (_, k) => (
          <>
            <line x1="0" y1={k} x2={SIZE} y2={k} />
            <line x1={k} y1="0" x2={k} y2={SIZE} />
          </>
        ))}
      </g>
      <rect class="bs-frame" x="-0.06" y="-0.06" width={SIZE + 0.12} height={SIZE + 0.12} />
      <g class="bs-coords">
        {Array.from({ length: SIZE }, (_, k) => (
          <>
            <text x={k + 0.5} y={-0.25}>{k + 1}</text>
            <text x={-0.4} y={k + 0.64}>{ROWS[k]}</text>
          </>
        ))}
      </g>
      {p.heat && (
        <g class="bs-heat">
          {p.heat.map((v, c) => (v > 0 ? <rect x={c % SIZE + 0.06} y={Math.floor(c / SIZE) + 0.06} width="0.88" height="0.88" style={{ opacity: String((v * v * 0.6).toFixed(3)) }} /> : null))}
        </g>
      )}
      {p.ships.filter((s) => !s.selected).map((s) => shipG(s))}
      {p.ships.filter((s) => s.selected).map((s) => shipG(s))}
      {p.preview && (
        <g class={`bs-preview ${p.preview.ok ? 'is-ok' : 'is-bad'}`}>
          {shipG({ idx: FLEET.findIndex((f) => f.len === p.preview!.len), place: p.preview.place }, 'is-preview')}
        </g>
      )}
      {p.shots.map((v, c) => {
        if (!v) return null;
        const [x, y] = xy(c);
        if (v === 1) {
          return (
            <g class={`bs-miss ${p.fresh === c ? 'is-fresh' : ''}`} transform={`translate(${x + 0.5} ${y + 0.5})`}>
              <circle r="0.36" class="bs-miss__r3" />
              <circle r="0.23" class="bs-miss__r2" />
              <circle r="0.09" class="bs-miss__dot" />
            </g>
          );
        }
        const sp = splashes[c];
        return (
          <g class={`bs-hit ${p.fresh === c ? 'is-fresh' : ''}`} transform={`translate(${x + 0.5} ${y + 0.5})`}>
            <path d={sp.blob} class="bs-hit__blob" />
            {sp.drops.map((d) => <circle cx={d.x} cy={d.y} r={d.r} class="bs-hit__drop" />)}
            <path d="M-0.13 -0.13 L0.13 0.13 M0.13 -0.13 L-0.13 0.13" class="bs-hit__x" />
          </g>
        );
      })}
      {hoverOk && <rect class="bs-hover" x={hover % SIZE + 0.05} y={Math.floor(hover / SIZE) + 0.05} width="0.9" height="0.9" />}
      {p.glow?.map((g) => <rect class="bs-glow" x={g % SIZE + 0.04} y={Math.floor(g / SIZE) + 0.04} width="0.92" height="0.92" rx="0.08" />)}
      {kbd && p.interactive && <rect class="bs-cursor" x={cursor % SIZE + 0.04} y={Math.floor(cursor / SIZE) + 0.04} width="0.92" height="0.92" />}
      <rect x={-H} y={-H} width={span} height={span} fill={`url(#${id}-age)`} pointer-events="none" />
      <g class="bs-anchors">
        {Array.from({ length: SIZE * SIZE }, (_, c) => (
          <rect x={c % SIZE} y={Math.floor(c / SIZE)} width="1" height="1" data-tut={`${p.tut}-${cellName(c)}`} />
        ))}
      </g>
    </svg>
  );
}
