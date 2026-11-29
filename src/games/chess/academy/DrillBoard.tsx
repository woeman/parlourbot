/**
 * <DrillBoard>: the Academy's board for positions that are not chess positions (no kings): piece drills,
 * Pawn Wars and the hidden queen. Same walnut frame and pieces as <Board>, but no rules: the parent says
 * which squares are tappable and what happens. Tap a square, or use arrow keys and Enter.
 */
import { useMemo, useState } from 'preact/hooks';
import { prefersReducedMotion } from '@/core/settings';
import { sqIndex, sqName, type Color, type PieceType, type Sq } from '../engine';
import { PieceDefs, PieceShape } from '../pieces';

export interface DrillPieceAt { sq: Sq; type: PieceType; color: Color; id?: string | number }
export type DrillMark =
  | { sq: Sq; kind: 'star' }
  | { sq: Sq; kind: 'danger' }
  | { sq: Sq; kind: 'dot' }
  | { sq: Sq; kind: 'hit' }
  | { sq: Sq; kind: 'miss' }
  | { sq: Sq; kind: 'fog' }
  | { sq: Sq; kind: 'select' }
  | { sq: Sq; kind: 'ring'; color?: string }
  | { sq: Sq; kind: 'cross' }
  | { sq: Sq; kind: 'last' };

const S = 100, FRAME = 26;
let seq = 0;

export function DrillBoard({ pieces, marks = [], onSquare, orientation = 'w', label = 'Drill board', arrows = [] }: {
  pieces: DrillPieceAt[];
  marks?: DrillMark[];
  onSquare?: (sq: Sq) => void;
  orientation?: Color;
  label?: string;
  arrows?: { from: Sq; to: Sq }[];
}) {
  const idp = useMemo(() => `db${++seq}`, []);
  const [cursor, setCursor] = useState<number | null>(null);
  const flipped = orientation === 'b';
  const still = prefersReducedMotion();
  const xy = (s: number) => {
    const f = s & 7, r = s >> 3;
    return flipped ? { x: (7 - f) * S, y: r * S } : { x: f * S, y: (7 - r) * S };
  };
  const at = (name: Sq) => xy(sqIndex(name));

  const click = (e: MouseEvent) => {
    if (!onSquare) return;
    const svg = e.currentTarget as SVGSVGElement;
    const rect = svg.getBoundingClientRect();
    const vb = 800 + 2 * FRAME;
    const x = ((e.clientX - rect.left) / rect.width) * vb - FRAME;
    const y = ((e.clientY - rect.top) / rect.height) * vb - FRAME;
    const fx = Math.floor(x / S), fy = Math.floor(y / S);
    if (fx < 0 || fx > 7 || fy < 0 || fy > 7) return;
    const f = flipped ? 7 - fx : fx, r = flipped ? fy : 7 - fy;
    onSquare(sqName(r * 8 + f));
  };
  const key = (e: KeyboardEvent) => {
    if (!onSquare) return;
    const c = cursor ?? 27;
    let f = c & 7, r = c >> 3;
    const d = flipped ? -1 : 1;
    if (e.key === 'ArrowUp') r = Math.min(7, Math.max(0, r + d));
    else if (e.key === 'ArrowDown') r = Math.min(7, Math.max(0, r - d));
    else if (e.key === 'ArrowRight') f = Math.min(7, Math.max(0, f + d));
    else if (e.key === 'ArrowLeft') f = Math.min(7, Math.max(0, f - d));
    else if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); onSquare(sqName(c)); setCursor(c); return; }
    else return;
    e.preventDefault();
    setCursor(r * 8 + f);
  };

  const squares = [];
  for (let s = 0; s < 64; s++) {
    const { x, y } = xy(s);
    const light = ((s >> 3) + (s & 7)) % 2 === 1;
    squares.push(<rect x={x} y={y} width={S} height={S} fill={`url(#${idp}-${light ? 'lt' : 'dk'})`} />);
  }
  const coords = [];
  for (let i = 0; i < 8; i++) {
    const file = flipped ? 7 - i : i, rank = flipped ? i : 7 - i;
    const bottom = (flipped ? 7 : 0) * 8 + file, left = rank * 8 + (flipped ? 7 : 0);
    const tone = (q: number) => (((q >> 3) + (q & 7)) % 2 === 1 ? 'is-on-light' : 'is-on-dark');
    coords.push(<text x={i * S + S - 7} y={8 * S - 8} class={`chess-coord ${tone(bottom)}`} text-anchor="end">{'abcdefgh'[file]}</text>);
    coords.push(<text x={6} y={i * S + 22} class={`chess-coord ${tone(left)}`}>{rank + 1}</text>);
  }
  const UNDER = new Set(['danger', 'last', 'select', 'hit']);
  const under = marks.filter((m) => UNDER.has(m.kind));
  const over = marks.filter((m) => !UNDER.has(m.kind));
  const vb = 800 + 2 * FRAME;

  return (
    <div class="chess-board chess-ac-drillboard" data-tut="board">
      <svg viewBox={`${-FRAME} ${-FRAME} ${vb} ${vb}`} role="application" aria-label={label} tabIndex={onSquare ? 0 : -1}
        onClick={click as never} onKeyDown={key as never} onBlur={() => setCursor(null)}>
        <defs>
          <PieceDefs idp={idp} />
          <linearGradient id={`${idp}-frame`} x1="0" y1="0" x2="1" y2="1">
            <stop offset="0" stop-color="#5a3a26" /><stop offset="0.5" stop-color="#3d2617" /><stop offset="1" stop-color="#26170e" />
          </linearGradient>
          <linearGradient id={`${idp}-lt`} x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#eadfc6" /><stop offset="1" stop-color="#dccdaa" /></linearGradient>
          <linearGradient id={`${idp}-dk`} x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#8a6446" /><stop offset="1" stop-color="#6f4e35" /></linearGradient>
          <pattern id={`${idp}-hatch`} width="12" height="12" patternUnits="userSpaceOnUse">
            <rect width="12" height="12" fill="rgba(140,36,44,.34)" />
            <path d="M-2 14 L14 -2" stroke="rgba(90,14,20,.45)" stroke-width="2" />
          </pattern>
          <pattern id={`${idp}-fog`} width="14" height="14" patternUnits="userSpaceOnUse">
            <rect width="14" height="14" fill="rgba(70,62,58,.3)" />
            <path d="M-2 16 L16 -2" stroke="rgba(230,220,200,.16)" stroke-width="1.4" />
          </pattern>
          <marker id={`${idp}-ah`} viewBox="0 0 10 10" refX="5" refY="5" markerWidth="3.2" markerHeight="3.2" orient="auto-start-reverse">
            <path d="M0 0 L10 5 L0 10 Z" fill="rgba(72, 128, 80, 0.85)" />
          </marker>
        </defs>
        <rect x={-FRAME} y={-FRAME} width={vb} height={vb} rx="14" fill={`url(#${idp}-frame)`} />
        <rect x={-9} y={-9} width={818} height={818} fill="none" stroke="#a88b52" stroke-width="2.5" opacity="0.85" />
        <rect x={-3} y={-3} width={806} height={806} fill="#140c07" />
        {squares}
        {under.map((m) => {
          const { x, y } = at(m.sq);
          if (m.kind === 'danger') return <rect x={x} y={y} width={S} height={S} fill={`url(#${idp}-hatch)`} />;
          if (m.kind === 'hit') return <rect x={x} y={y} width={S} height={S} fill="rgba(150, 40, 48, 0.62)" />;
          if (m.kind === 'select') return <rect x={x} y={y} width={S} height={S} fill="rgba(96, 132, 84, 0.55)" />;
          return <rect x={x} y={y} width={S} height={S} fill="rgba(204, 170, 82, 0.45)" />;
        })}
        {coords}
        {pieces.map((p) => {
          const { x, y } = at(p.sq);
          return (
            <g key={p.id ?? p.sq} style={{ transform: `translate(${x}px, ${y}px)`, transition: still ? 'none' : 'transform 220ms cubic-bezier(.3,.7,.3,1)' }}>
              <PieceShape type={p.type} color={p.color} idp={idp} />
            </g>
          );
        })}
        {over.map((m) => {
          const { x, y } = at(m.sq);
          const cx = x + 50, cy = y + 50;
          switch (m.kind) {
            case 'star': return <path d={starPath(cx, cy, 30, 13)} fill="#d8b25a" stroke="#6a4a1a" stroke-width="3" class="chess-ac-star" />;
            case 'dot': return <circle cx={cx} cy={cy} r="14" fill="rgba(30, 20, 12, 0.4)" />;
            case 'miss': return <circle cx={cx} cy={cy} r="20" fill="rgba(238, 232, 214, 0.92)" stroke="rgba(40, 32, 26, 0.75)" stroke-width="5" />;
            case 'fog': return <rect x={x} y={y} width={S} height={S} fill={`url(#${idp}-fog)`} />;
            case 'ring': return <circle cx={cx} cy={cy} r="43" fill="none" stroke={m.color ?? 'rgba(196,150,54,.9)'} stroke-width="7" />;
            case 'cross': return <path d={`M${x + 24} ${y + 24} L${x + 76} ${y + 76} M${x + 76} ${y + 24} L${x + 24} ${y + 76}`} stroke="rgba(150,40,48,.9)" stroke-width="9" stroke-linecap="round" />;
            default: return null;
          }
        })}
        {arrows.map((a) => {
          const A = at(a.from), B = at(a.to);
          const x1 = A.x + 50, y1 = A.y + 50, x2 = B.x + 50, y2 = B.y + 50;
          const len = Math.hypot(x2 - x1, y2 - y1) || 1;
          return <path d={`M${x1} ${y1} L${x2 - ((x2 - x1) / len) * 26} ${y2 - ((y2 - y1) / len) * 26}`} stroke="rgba(72, 128, 80, 0.85)" stroke-width="17" stroke-linecap="round" marker-end={`url(#${idp}-ah)`} pointer-events="none" />;
        })}
        {cursor != null && (() => { const { x, y } = xy(cursor); return <rect x={x + 3} y={y + 3} width={S - 6} height={S - 6} fill="none" stroke="#d8bf7c" stroke-width="6" />; })()}
      </svg>
    </div>
  );
}

function starPath(cx: number, cy: number, R: number, r: number): string {
  let d = '';
  for (let i = 0; i < 10; i++) {
    const a = -Math.PI / 2 + (i * Math.PI) / 5;
    const rr = i % 2 ? r : R;
    d += `${i ? 'L' : 'M'}${(cx + Math.cos(a) * rr).toFixed(1)} ${(cy + Math.sin(a) * rr).toFixed(1)} `;
  }
  return d + 'Z';
}
