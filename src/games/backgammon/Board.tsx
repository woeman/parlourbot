/**
 * The backgammon board, drawn in SVG. Landscape on wide screens, rotated a quarter turn (portrait) on phones
 * so the checkers stay big enough to tap. Everything is laid out in landscape "logical" coordinates (u, v)
 * and mapped to the screen by `map`.
 *
 * Points are given in SEAT 0 numbering (1..24, 25 = bar, 0 = off). Seat 0 sits at the bottom, home board bottom right
 * (landscape) or bottom left (portrait).
 */
import { useRef, useState } from 'preact/hooks';
import type { JSX } from 'preact';

export interface Geo {
  portrait: boolean;
  F: number; W: number; B: number; T: number; L: number; G: number; U: number; V: number;
}
export function geometry(portrait: boolean): Geo {
  const g = portrait
    ? { F: 14, W: 40, B: 40, T: 44, L: 168, G: 50 }
    : { F: 18, W: 44, B: 48, T: 56, L: 220, G: 40 };
  const U = g.F + 6 * g.W + g.B + 6 * g.W + g.F + g.T + g.F;
  const V = g.F + g.L + g.G + g.L + g.F;
  return { portrait, ...g, U, V };
}

export interface CheckerView {
  id: number;
  seat: 0 | 1;
  /** seat-0 numbering: 1..24, 25 bar, 0 off */
  point: number;
  index: number;
  count: number;
}

export interface BoardProps {
  geo: Geo;
  checkers: CheckerView[];
  /** dice for display, with used flags */
  dice: { value: number; used: boolean; seat?: 0 | 1 }[];
  diceSeat: 0 | 1;
  rolling: boolean;
  cube: { value: number; owner: -1 | 0 | 1 };
  /** cube is being offered (wobble) */
  cubeOffered?: boolean;
  /** seat-0 points whose top checker can move */
  movable: Set<number>;
  selected: number | null;
  /** seat-0 destinations for the selected checker */
  targets: Set<number>;
  /** a suggested move (hint), as seat-0 [from, to] pairs */
  hintSteps?: [number, number][];
  /** last move by the opponent, for a faint trail */
  lastSteps?: { seat: 0 | 1; steps: [number, number][] };
  onTapPoint?: (p: number) => void;
  onDrop?: (from: number, to: number) => void;
  onTapDie?: (i: number) => void;
  onTapCube?: () => void;
  interactive: boolean;
  still: boolean;
  mini?: boolean;
  /** seat-0 point labels, from the viewer's perspective */
  labels?: boolean;
}

/** logical (u, v) -> screen (x, y) */
export function mapper(g: Geo) {
  return g.portrait ? (u: number, v: number): [number, number] => [g.V - v, u] : (u: number, v: number): [number, number] => [u, v];
}
function unmapper(g: Geo) {
  return g.portrait ? (x: number, y: number): [number, number] => [y, g.V - x] : (x: number, y: number): [number, number] => [x, y];
}

/** centre u of a point column and whether it is on the top row */
export function pointCol(g: Geo, p: number): { u: number; top: boolean } {
  const uR0 = g.F + 6 * g.W + g.B;
  if (p >= 1 && p <= 6) return { u: uR0 + 6 * g.W - (p - 0.5) * g.W, top: false };
  if (p >= 7 && p <= 12) return { u: g.F + 6 * g.W - (p - 6.5) * g.W, top: false };
  if (p >= 13 && p <= 18) return { u: g.F + (p - 12.5) * g.W, top: true };
  return { u: uR0 + (p - 18.5) * g.W, top: true };
}
const barU = (g: Geo) => g.F + 6 * g.W + g.B / 2;
const trayU = (g: Geo) => g.F + 12 * g.W + g.B + g.F + g.T / 2;

/** logical centre of a checker */
export function checkerUV(g: Geo, c: { seat: 0 | 1; point: number; index: number; count: number }): [number, number] {
  const r = g.W / 2;
  if (c.point === 25) {
    // bar: seat 1 above the middle, seat 0 below
    const room = g.L - g.W * 0.9;
    const sp = c.count > 1 ? Math.min(g.W * 0.92, room / (c.count - 1)) : 0;
    const v0 = g.V / 2 + (c.seat === 0 ? 1 : -1) * (r + 6);
    return [barU(g), v0 + (c.seat === 0 ? 1 : -1) * c.index * sp];
  }
  if (c.point === 0) {
    const slab = (g.L - 6) / 15;
    const v = c.seat === 0 ? g.V - g.F - 3 - (c.index + 0.5) * slab : g.F + 3 + (c.index + 0.5) * slab;
    return [trayU(g), v];
  }
  const { u, top } = pointCol(g, c.point);
  const max = Math.floor(g.L / g.W);
  const sp = c.count > max ? (g.L - g.W) / (c.count - 1) : g.W;
  const d = r + c.index * sp;
  return [u, top ? g.F + d : g.V - g.F - d];
}

/** which seat-0 point a logical position falls on (-1 if none) */
function hitTest(g: Geo, u: number, v: number): number {
  const uR0 = g.F + 6 * g.W + g.B;
  const tray0 = g.F + 12 * g.W + g.B + g.F;
  if (u >= tray0 - 4) return 0;
  if (u >= g.F + 6 * g.W && u < uR0) return 25;
  const top = v < g.V / 2;
  let col: number;
  if (u < g.F + 6 * g.W) col = Math.floor((u - g.F) / g.W); // 0..5 left half
  else col = 6 + Math.floor((u - uR0) / g.W); // 6..11 right half
  col = Math.max(0, Math.min(11, col));
  if (top) return 13 + col;
  return col < 6 ? 12 - col : 12 - col; // bottom: left half 12..7, right half 6..1
}

const PIPS: Record<number, [number, number][]> = {
  1: [[0.5, 0.5]],
  2: [[0.27, 0.27], [0.73, 0.73]],
  3: [[0.27, 0.27], [0.5, 0.5], [0.73, 0.73]],
  4: [[0.27, 0.27], [0.73, 0.27], [0.27, 0.73], [0.73, 0.73]],
  5: [[0.27, 0.27], [0.73, 0.27], [0.5, 0.5], [0.27, 0.73], [0.73, 0.73]],
  6: [[0.27, 0.25], [0.73, 0.25], [0.27, 0.5], [0.73, 0.5], [0.27, 0.75], [0.73, 0.75]],
};

export function Die({ x, y, size, value, dark, used, rolling, onClick, tut, delay = 0 }: {
  x: number; y: number; size: number; value: number; dark: boolean; used?: boolean; rolling?: boolean; onClick?: () => void; tut?: string; delay?: number;
}) {
  const s = size;
  return (
    <g
      class={`backgammon-die ${rolling ? 'is-rolling' : ''} ${used ? 'is-used' : ''} ${onClick ? 'is-tappable' : ''}`}
      transform={`translate(${x - s / 2} ${y - s / 2})`}
      onClick={onClick}
      data-tut={tut}
      role={onClick ? 'button' : undefined}
      aria-label={`die showing ${value}${used ? ', used' : ''}`}
    >
      <g class="backgammon-die__body" style={{ transformOrigin: `${s / 2}px ${s / 2}px`, animationDelay: `${delay}ms` }}>
        <rect x="1.5" y="2.5" width={s - 2} height={s - 2} rx={s * 0.18} fill="rgba(0,0,0,.45)" />
        <rect width={s - 2} height={s - 2} rx={s * 0.18} fill={dark ? 'url(#backgammon-die-dark)' : 'url(#backgammon-die-ivory)'} stroke={dark ? '#0b0806' : '#8d7b5c'} stroke-width="1" />
        <rect x="2" y="2" width={s - 6} height={s - 6} rx={s * 0.14} fill="none" stroke={dark ? 'rgba(255,240,210,.12)' : 'rgba(255,255,255,.55)'} stroke-width="1" />
        {PIPS[value]?.map(([px, py]) => (
          <circle cx={px * (s - 2)} cy={py * (s - 2)} r={s * 0.085} fill={dark ? '#e9dcc0' : '#2a1b14'} />
        ))}
      </g>
    </g>
  );
}

function CheckerShape({ seat, r }: { seat: 0 | 1; r: number }) {
  const ivory = seat === 0;
  return (
    <>
      <circle r={r} cy="1.6" fill="rgba(0,0,0,.45)" />
      <circle r={r} fill={ivory ? 'url(#backgammon-ivory)' : 'url(#backgammon-ebony)'} stroke={ivory ? '#7d6a4c' : '#050403'} stroke-width="1.2" />
      {/* turned rings */}
      <circle r={r * 0.78} fill="none" stroke={ivory ? 'rgba(110,88,55,.55)' : 'rgba(255,235,200,.13)'} stroke-width="1.1" />
      <circle r={r * 0.56} fill={ivory ? 'url(#backgammon-ivory-in)' : 'url(#backgammon-ebony-in)'} stroke={ivory ? 'rgba(110,88,55,.35)' : 'rgba(255,235,200,.08)'} stroke-width="0.8" />
      <circle r={r * 0.2} fill="none" stroke={ivory ? 'rgba(110,88,55,.3)' : 'rgba(255,235,200,.08)'} stroke-width="0.7" />
      <path d={`M ${-r * 0.7} ${-r * 0.35} A ${r * 0.8} ${r * 0.8} 0 0 1 ${r * 0.35} ${-r * 0.72}`} fill="none" stroke={ivory ? 'rgba(255,255,255,.7)' : 'rgba(255,240,215,.22)'} stroke-width="1.4" stroke-linecap="round" />
    </>
  );
}

export function Board(props: BoardProps) {
  const { geo: g, checkers } = props;
  const m = mapper(g);
  const um = unmapper(g);
  const svgRef = useRef<SVGSVGElement>(null);
  const [drag, setDrag] = useState<{ from: number; id: number; x: number; y: number; sx: number; sy: number; moved: boolean } | null>(null);
  const r = g.W / 2 - 1.5;
  const W = g.portrait ? g.V : g.U;
  const H = g.portrait ? g.U : g.V;

  const rect = (u0: number, v0: number, u1: number, v1: number) => {
    const [x0, y0] = m(u0, v0);
    const [x1, y1] = m(u1, v1);
    return { x: Math.min(x0, x1), y: Math.min(y0, y1), width: Math.abs(x1 - x0), height: Math.abs(y1 - y0) };
  };
  const poly = (pts: [number, number][]) => pts.map(([u, v]) => m(u, v).join(',')).join(' ');

  const toSvg = (e: PointerEvent): [number, number] => {
    const svg = svgRef.current!;
    const pt = svg.createSVGPoint();
    pt.x = e.clientX;
    pt.y = e.clientY;
    const ctm = svg.getScreenCTM();
    if (!ctm) return [0, 0];
    const p = pt.matrixTransform(ctm.inverse());
    return [p.x, p.y];
  };

  const onDown = (e: PointerEvent, c: CheckerView) => {
    if (!props.interactive || c.seat !== props.diceSeat) return;
    const top = checkers.filter((k) => k.seat === c.seat && k.point === c.point).sort((a, b) => b.index - a.index)[0];
    if (!props.movable.has(c.point)) { props.onTapPoint?.(c.point); return; }
    const [x, y] = toSvg(e);
    (e.currentTarget as Element).setPointerCapture?.(e.pointerId);
    setDrag({ from: c.point, id: top.id, x, y, sx: x, sy: y, moved: false });
    e.preventDefault();
  };
  const onMove = (e: PointerEvent) => {
    if (!drag) return;
    const [x, y] = toSvg(e);
    const moved = drag.moved || Math.hypot(x - drag.sx, y - drag.sy) > 8;
    setDrag({ ...drag, x, y, moved });
  };
  const onUp = (e: PointerEvent) => {
    if (!drag) return;
    const d = drag;
    setDrag(null);
    if (!d.moved) { props.onTapPoint?.(d.from); return; }
    const [x, y] = toSvg(e);
    const [u, v] = um(x, y);
    const to = hitTest(g, u, v);
    if (to >= 0 && to !== d.from) props.onDrop?.(d.from, to);
  };

  const pointsSvg: JSX.Element[] = [];
  for (let p = 1; p <= 24; p++) {
    const { u, top } = pointCol(g, p);
    const base = top ? g.F : g.V - g.F;
    const tip = top ? g.F + g.L - 6 : g.V - g.F - g.L + 6;
    const hw = g.W / 2 - 1;
    const claret = p % 2 === 0;
    const isTarget = props.targets.has(p);
    pointsSvg.push(
      <g class={`backgammon-point ${isTarget ? 'is-target' : ''}`} data-tut={`point-${p}`} onClick={() => props.interactive && props.onTapPoint?.(p)}>
        <rect {...rect(u - g.W / 2, top ? g.F : g.V / 2, u + g.W / 2, top ? g.V / 2 : g.V - g.F)} fill="transparent" />
        <polygon points={poly([[u - hw, base], [u + hw, base], [u, tip]])} fill={claret ? 'url(#backgammon-claret)' : 'url(#backgammon-bone)'} stroke={claret ? '#3d1a1e' : '#7f6d50'} stroke-width="0.8" />
        <polygon points={poly([[u - hw + 4, base], [u + hw - 4, base], [u, tip + (top ? -14 : 14)]])} fill="none" stroke={claret ? 'rgba(230,180,160,.16)' : 'rgba(90,70,40,.22)'} stroke-width="0.8" />
        {isTarget && <polygon class="backgammon-point__glow" points={poly([[u - hw, base], [u + hw, base], [u, tip]])} />}
      </g>,
    );
  }

  const labels: JSX.Element[] = [];
  if (props.labels !== false && !props.mini) {
    for (let p = 1; p <= 24; p++) {
      const { u, top } = pointCol(g, p);
      const [x, y] = m(u, top ? g.F / 2 : g.V - g.F / 2);
      labels.push(<text x={x} y={y} class="backgammon-label" text-anchor="middle" dominant-baseline="central">{p}</text>);
    }
  }

  // dice
  const diceEls: JSX.Element[] = [];
  for (const seat of [0, 1] as const) {
    const group = props.dice.map((d, i) => ({ d, i })).filter(({ d }) => (d.seat ?? props.diceSeat) === seat);
    const nd = group.length;
    if (!nd) continue;
    const size = g.portrait ? 40 : 36;
    const half = seat === 0 ? g.F + 6 * g.W + g.B + 3 * g.W : g.F + 3 * g.W;
    const gapU = size + 8;
    const els: JSX.Element[] = [];
    group.forEach(({ d, i }, k) => {
      const u = half + (k - (nd - 1) / 2) * gapU;
      const [x, y] = m(u, g.V / 2);
      els.push(
        <Die x={x} y={y} size={size} value={d.value} dark={seat === 1} used={d.used} rolling={props.rolling && !props.still} delay={k * 40}
          onClick={props.onTapDie && props.interactive ? () => props.onTapDie!(i) : undefined} />,
      );
    });
    diceEls.push(<g data-tut={seat === props.diceSeat ? 'dice' : undefined}>{els}</g>);
  }

  // cube: centred in the tray gap, or at the owner's end of the bar
  const cubeSize = g.portrait ? 34 : 34;
  const [cu, cv] = props.cube.owner === -1 ? [trayU(g), g.V / 2] : [barU(g), props.cube.owner === 0 ? g.V - g.F - cubeSize / 2 - 4 : g.F + cubeSize / 2 + 4];
  const [cx, cy] = m(cu, cv);
  const cubeVal = props.cube.owner === -1 && props.cube.value === 1 ? 64 : props.cube.value;

  const hintEls: JSX.Element[] = [];
  const arrow = (steps: [number, number][], cls: string, seat: 0 | 1) => {
    for (const [f, t] of steps) {
      const a = endUV(g, f, seat);
      const b = endUV(g, t, seat);
      const [x1, y1] = m(a[0], a[1]);
      const [x2, y2] = m(b[0], b[1]);
      hintEls.push(<line class={`backgammon-${cls}`} x1={x1} y1={y1} x2={x2} y2={y2} marker-end={`url(#backgammon-arrow-${cls})`} />);
    }
  };
  if (props.lastSteps) arrow(props.lastSteps.steps, 'trail', props.lastSteps.seat);
  if (props.hintSteps) arrow(props.hintSteps, 'hint', 0);

  return (
    <svg
      ref={svgRef}
      class={`backgammon-board ${g.portrait ? 'is-portrait' : ''} ${props.mini ? 'is-mini' : ''} ${props.still ? 'is-still' : ''}`}
      viewBox={`0 0 ${W} ${H}`}
      onPointerMove={(e) => onMove(e as unknown as PointerEvent)}
      onPointerUp={(e) => onUp(e as unknown as PointerEvent)}
      onPointerCancel={() => setDrag(null)}
      role="img"
      aria-label="Backgammon board"
      data-tut="board"
    >
      <Defs />
      {/* frame */}
      <rect width={W} height={H} rx="10" fill="url(#backgammon-walnut)" />
      <rect width={W} height={H} rx="10" fill="url(#backgammon-grain)" opacity=".55" />
      <rect x="1.5" y="1.5" width={W - 3} height={H - 3} rx="9" fill="none" stroke="rgba(255,225,180,.12)" stroke-width="1.5" />
      {/* felt fields */}
      <rect {...rect(g.F, g.F, g.F + 6 * g.W, g.V - g.F)} fill="url(#backgammon-felt)" class="backgammon-field" />
      <rect {...rect(g.F + 6 * g.W + g.B, g.F, g.F + 12 * g.W + g.B, g.V - g.F)} fill="url(#backgammon-felt)" class="backgammon-field" />
      <rect {...rect(g.F, g.F, g.F + 6 * g.W, g.V - g.F)} fill="url(#backgammon-feltnoise)" opacity=".5" />
      <rect {...rect(g.F + 6 * g.W + g.B, g.F, g.F + 12 * g.W + g.B, g.V - g.F)} fill="url(#backgammon-feltnoise)" opacity=".5" />
      {/* bar */}
      <rect {...rect(g.F + 6 * g.W, 0, g.F + 6 * g.W + g.B, g.V)} fill="url(#backgammon-walnut-bar)" />
      <rect {...rect(g.F + 6 * g.W + 3, g.F, g.F + 6 * g.W + g.B - 3, g.V - g.F)} fill="rgba(0,0,0,.22)" rx="4" data-tut="bar" />
      {/* tray */}
      <rect {...rect(g.F + 12 * g.W + g.B + g.F, g.F, g.U - g.F, g.F + g.L)} fill="url(#backgammon-tray)" rx="4" stroke="rgba(0,0,0,.5)" />
      <rect {...rect(g.F + 12 * g.W + g.B + g.F, g.V - g.F - g.L, g.U - g.F, g.V - g.F)} fill="url(#backgammon-tray)" rx="4" stroke="rgba(0,0,0,.5)" data-tut="tray" />
      <g class={`backgammon-trayhit ${props.targets.has(0) ? 'is-target' : ''}`} onClick={() => props.interactive && props.onTapPoint?.(0)}>
        <rect {...rect(g.F + 12 * g.W + g.B + g.F, g.V - g.F - g.L, g.U - g.F, g.V - g.F)} rx="4" />
      </g>
      {/* hinges */}
      {[0.18, 0.82].map((f) => {
        const [x, y] = m(g.F + 6 * g.W + g.B / 2, g.V * f);
        return <g><circle cx={x} cy={y} r="4.5" fill="url(#backgammon-brass)" stroke="#3a2a12" stroke-width=".8" /><path d={`M ${x - 2.5} ${y} h5`} stroke="#4a3818" stroke-width=".9" /></g>;
      })}
      {/* shadow along the inner frame edge */}
      <rect {...rect(g.F, g.F, g.F + 12 * g.W + g.B, g.V - g.F)} fill="none" stroke="rgba(0,0,0,.45)" stroke-width="3" />
      {pointsSvg}
      {labels}
      {hintEls}
      {/* checkers */}
      {checkers.map((c) => {
        if (drag && drag.id === c.id) return null;
        const [u, v] = checkerUV(g, c);
        const [x, y] = m(u, v);
        const isTop = c.index === c.count - 1;
        const movable = props.interactive && c.seat === props.diceSeat && isTop && props.movable.has(c.point);
        const sel = isTop && props.selected === c.point && c.seat === props.diceSeat;
        if (c.point === 0) {
          const slab = (g.L - 6) / 15;
          const w = g.T - 12;
          const [ex, ey] = m(u, v);
          const rw = g.portrait ? slab - 2 : w;
          const rh = g.portrait ? w : slab - 2;
          return (
            <g key={c.id} class="backgammon-checker backgammon-checker--off" style={{ transform: `translate(${ex}px, ${ey}px)` }}>
              <rect x={-rw / 2} y={-rh / 2} width={rw} height={rh} rx="2.5" fill={c.seat === 0 ? 'url(#backgammon-ivory-side)' : 'url(#backgammon-ebony-side)'} stroke={c.seat === 0 ? '#7d6a4c' : '#000'} stroke-width=".8" />
            </g>
          );
        }
        return (
          <g
            key={c.id}
            class={`backgammon-checker ${movable ? 'is-movable' : ''} ${sel ? 'is-selected' : ''}`}
            style={{ transform: `translate(${x}px, ${y}px)` }}
            onPointerDown={(e) => onDown(e as unknown as PointerEvent, c)}
            data-tut={isTop && c.seat === 0 ? `checker-${c.point}` : undefined}
          >
            {sel && <circle r={r + 4} class="backgammon-checker__ring" />}
            <CheckerShape seat={c.seat} r={r} />
            {isTop && c.count > (c.point === 25 ? 3 : Math.floor(g.L / g.W)) && (
              <text class={`backgammon-count ${c.seat === 0 ? 'on-ivory' : 'on-ebony'}`} text-anchor="middle" dominant-baseline="central">{c.count}</text>
            )}
          </g>
        );
      })}
      {/* targets on the bar/tray dots */}
      {[...props.targets].filter((t) => t >= 1 && t <= 24).map((t) => {
        const n = checkers.filter((c) => c.point === t && c.seat === props.diceSeat).length;
        const [u, v] = checkerUV(g, { seat: props.diceSeat, point: t, index: Math.min(n, Math.floor(g.L / g.W) - 1), count: n + 1 });
        const [x, y] = m(u, v);
        return <circle class="backgammon-target-dot" cx={x} cy={y} r={r * 0.55} onClick={() => props.onTapPoint?.(t)} />;
      })}
      {props.targets.has(0) && (() => {
        const [x, y] = m(trayU(g), g.V - g.F - g.L / 2);
        return <text class="backgammon-off-label" x={x} y={y} text-anchor="middle" dominant-baseline="central" onClick={() => props.onTapPoint?.(0)}>OFF</text>;
      })()}
      {diceEls}
      <g
        class={`backgammon-cube ${props.cubeOffered ? 'is-offered' : ''} ${props.onTapCube ? 'is-tappable' : ''}`}
        transform={`translate(${cx} ${cy})`}
        onClick={props.onTapCube}
        data-tut="cube"
        aria-label={`doubling cube at ${props.cube.value}`}
      >
        <g class="backgammon-cube__body">
          <rect x={-cubeSize / 2 + 1.5} y={-cubeSize / 2 + 2.5} width={cubeSize} height={cubeSize} rx="5" fill="rgba(0,0,0,.45)" />
          <rect x={-cubeSize / 2} y={-cubeSize / 2} width={cubeSize} height={cubeSize} rx="5" fill="url(#backgammon-die-ivory)" stroke="#6f5d34" stroke-width="1.4" />
          <rect x={-cubeSize / 2 + 3} y={-cubeSize / 2 + 3} width={cubeSize - 6} height={cubeSize - 6} rx="3" fill="none" stroke="rgba(111,93,52,.5)" stroke-width=".8" />
          <text class="backgammon-cube__num" text-anchor="middle" dominant-baseline="central" y="1">{cubeVal}</text>
        </g>
      </g>
      {drag && (
        <g class="backgammon-checker is-dragging" style={{ transform: `translate(${drag.x}px, ${drag.y}px)` }}>
          <CheckerShape seat={props.diceSeat} r={r * 1.08} />
        </g>
      )}
    </svg>
  );
}

/** logical location used for arrow ends (top of the stack area) */
function endUV(g: Geo, p: number, seat: 0 | 1): [number, number] {
  if (p === 0) return [trayU(g), seat === 0 ? g.V - g.F - g.L / 2 : g.F + g.L / 2];
  if (p === 25) return [barU(g), g.V / 2 + (seat === 0 ? 1 : -1) * g.W];
  const { u, top } = pointCol(g, p);
  return [u, top ? g.F + g.W * 1.4 : g.V - g.F - g.W * 1.4];
}

function Defs() {
  return (
    <defs>
      <linearGradient id="backgammon-walnut" x1="0" y1="0" x2="1" y2="1">
        <stop offset="0" stop-color="#4a2f20" />
        <stop offset=".45" stop-color="#3a2418" />
        <stop offset="1" stop-color="#26170f" />
      </linearGradient>
      <linearGradient id="backgammon-walnut-bar" x1="0" y1="0" x2="1" y2="0">
        <stop offset="0" stop-color="#2a1a11" />
        <stop offset=".5" stop-color="#4a3022" />
        <stop offset="1" stop-color="#2a1a11" />
      </linearGradient>
      <pattern id="backgammon-grain" width="120" height="14" patternUnits="userSpaceOnUse" patternTransform="rotate(8)">
        <path d="M0 3 Q30 1 60 4 T120 3" fill="none" stroke="rgba(0,0,0,.35)" stroke-width=".7" />
        <path d="M0 9 Q40 11 70 8 T120 10" fill="none" stroke="rgba(255,210,160,.08)" stroke-width=".6" />
        <path d="M0 12 Q25 13 55 12 T120 12.5" fill="none" stroke="rgba(0,0,0,.2)" stroke-width=".5" />
      </pattern>
      <radialGradient id="backgammon-felt" cx=".5" cy=".45" r=".75">
        <stop offset="0" stop-color="#34463a" />
        <stop offset="1" stop-color="#1d2a22" />
      </radialGradient>
      <pattern id="backgammon-feltnoise" width="5" height="5" patternUnits="userSpaceOnUse">
        <path d="M0 5L5 0" stroke="rgba(0,0,0,.25)" stroke-width=".5" />
        <circle cx="1" cy="1" r=".35" fill="rgba(255,255,255,.05)" />
      </pattern>
      <linearGradient id="backgammon-claret" x1="0" y1="0" x2="1" y2="0">
        <stop offset="0" stop-color="#5e2a30" />
        <stop offset=".5" stop-color="#7a3a40" />
        <stop offset="1" stop-color="#5a272d" />
      </linearGradient>
      <linearGradient id="backgammon-bone" x1="0" y1="0" x2="1" y2="0">
        <stop offset="0" stop-color="#b9a988" />
        <stop offset=".5" stop-color="#d6c7a6" />
        <stop offset="1" stop-color="#b3a381" />
      </linearGradient>
      <linearGradient id="backgammon-tray" x1="0" y1="0" x2="1" y2="0">
        <stop offset="0" stop-color="#140c08" />
        <stop offset=".3" stop-color="#2a3a30" />
        <stop offset="1" stop-color="#18241d" />
      </linearGradient>
      <radialGradient id="backgammon-ivory" cx=".38" cy=".32" r=".8">
        <stop offset="0" stop-color="#fbf4e2" />
        <stop offset=".6" stop-color="#e4d6b6" />
        <stop offset="1" stop-color="#bfa97f" />
      </radialGradient>
      <radialGradient id="backgammon-ivory-in" cx=".6" cy=".65" r=".8">
        <stop offset="0" stop-color="#f3e9d1" />
        <stop offset="1" stop-color="#d8c7a2" />
      </radialGradient>
      <radialGradient id="backgammon-ebony" cx=".38" cy=".32" r=".85">
        <stop offset="0" stop-color="#4c3a30" />
        <stop offset=".55" stop-color="#241a15" />
        <stop offset="1" stop-color="#0b0706" />
      </radialGradient>
      <radialGradient id="backgammon-ebony-in" cx=".6" cy=".65" r=".8">
        <stop offset="0" stop-color="#2e221c" />
        <stop offset="1" stop-color="#140e0b" />
      </radialGradient>
      <linearGradient id="backgammon-ivory-side" x1="0" y1="0" x2="0" y2="1">
        <stop offset="0" stop-color="#f6eedb" />
        <stop offset="1" stop-color="#c7b38c" />
      </linearGradient>
      <linearGradient id="backgammon-ebony-side" x1="0" y1="0" x2="0" y2="1">
        <stop offset="0" stop-color="#4a382e" />
        <stop offset="1" stop-color="#0d0907" />
      </linearGradient>
      <linearGradient id="backgammon-die-ivory" x1="0" y1="0" x2="1" y2="1">
        <stop offset="0" stop-color="#fbf5e6" />
        <stop offset="1" stop-color="#d8c8a6" />
      </linearGradient>
      <linearGradient id="backgammon-die-dark" x1="0" y1="0" x2="1" y2="1">
        <stop offset="0" stop-color="#5a2a30" />
        <stop offset="1" stop-color="#2c1216" />
      </linearGradient>
      <radialGradient id="backgammon-brass" cx=".35" cy=".35" r=".8">
        <stop offset="0" stop-color="#e8d090" />
        <stop offset=".6" stop-color="#a88a48" />
        <stop offset="1" stop-color="#5e4a22" />
      </radialGradient>
      <marker id="backgammon-arrow-hint" viewBox="0 0 10 10" refX="6" refY="5" markerWidth="5" markerHeight="5" orient="auto-start-reverse">
        <path d="M0 0 L10 5 L0 10 z" fill="#e3c77d" />
      </marker>
      <marker id="backgammon-arrow-trail" viewBox="0 0 10 10" refX="6" refY="5" markerWidth="4" markerHeight="4" orient="auto-start-reverse">
        <path d="M0 0 L10 5 L0 10 z" fill="rgba(235,220,190,.5)" />
      </marker>
    </defs>
  );
}
