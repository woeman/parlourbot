/**
 * Original Staunton-style chess pieces, drawn as SVG in a 100 x 100 box (base sits at y = 88).
 * Ivory pieces: warm turned bone with a soft cylindrical gradient. Ebony: near-black wood with a lighter rim.
 *
 *   <PieceDefs idp="b1" />                       once inside an <svg> (gradients)
 *   <PieceShape type="n" color="w" idp="b1" />   draws a piece in the current 100x100 user space
 *   <PieceIcon type="q" color="b" size={28} />  standalone inline icon (own <svg>), handy in lessons
 */
import type { Color, PieceType } from './engine';

/** silhouettes: [main body path(s)], [detail strokes] */
const BASE = 'M22 88 C21 83 24 80 30 79 H70 C76 80 79 83 78 88 Z';
const BASE_SMALL = 'M25 88 C24 83 27 80.5 32 80 H68 C73 80.5 76 83 75 88 Z';

interface Shape { body: string[]; detail?: string[]; dots?: [number, number, number][] }

const SHAPES: Record<PieceType, Shape> = {
  p: {
    body: [
      BASE_SMALL,
      'M36 80 C39 70 42 63 43.5 57 H56.5 C58 63 61 70 64 80 Z',
      'M37 57 C37 53.5 41 52 50 52 C59 52 63 53.5 63 57 C63 59.5 59 60.5 50 60.5 C41 60.5 37 59.5 37 57 Z',
    ],
    dots: [[50, 41, 12.5]],
  },
  r: {
    body: [
      BASE,
      'M32 80 L35.5 47 H64.5 L68 80 Z',
      'M29 47.5 C29 44 31 42 34 42 H66 C69 42 71 44 71 47.5 C71 49 69 50 66 50 H34 C31 50 29 49 29 47.5 Z',
      'M31 42 V22 H40 V29 H45.5 V22 H54.5 V29 H60 V22 H69 V42 Z',
    ],
    detail: ['M35 34 H65', 'M36.5 62 H63.5'],
  },
  n: {
    body: [
      BASE,
      // horse head facing left
      'M32 80 C31 70 36 63 44 57 C39 57 33 58 28 55 C23.5 52.5 21.5 48 23.5 43.5 L37 27 C39 22 43.5 18.5 48 17.5 L50.5 9.5 L55.5 16.5 C66 18.5 73 29 73 44 C73 58 69 69 68 80 Z',
    ],
    detail: ['M24.5 46.5 C28 47.5 31 47.2 34 45.5', 'M57 20 C63 24 67 32 68 42', 'M60 26 C64 31 65 37 65.5 44', 'M44 57 C47 54 49 50 49 46', 'M30 50.5 L34.5 49.5'],
    dots: [[42.5, 31, 2.6]],
  },
  b: {
    body: [
      BASE_SMALL,
      'M35 80 C40 70 42.5 63 43.5 58 H56.5 C57.5 63 60 70 65 80 Z',
      'M36 58 C36 54.5 41 53 50 53 C59 53 64 54.5 64 58 C64 60.5 59 61.5 50 61.5 C41 61.5 36 60.5 36 58 Z',
      'M50 20.5 C61 28.5 65 39 60.5 52 H39.5 C35 39 39 28.5 50 20.5 Z',
    ],
    detail: ['M56.5 30 L47.5 41.5', 'M41.5 48 H58.5'],
    dots: [[50, 16.5, 4.2]],
  },
  q: {
    body: [
      BASE,
      'M33 80 C40 68 42 59 42.5 52 H57.5 C58 59 60 68 67 80 Z',
      'M35 52 C35 48.5 40 47 50 47 C60 47 65 48.5 65 52 C65 54.5 60 55.5 50 55.5 C40 55.5 35 54.5 35 52 Z',
      'M35 47.5 L28.5 27.5 L39.5 38.5 L40.5 22.5 L47 35.5 L50 19.5 L53 35.5 L59.5 22.5 L60.5 38.5 L71.5 27.5 L65 47.5 Z',
    ],
    detail: ['M38 43 H62', 'M38.5 68 H61.5'],
    dots: [[28, 25.5, 3.6], [40.5, 20.5, 3.6], [50, 16.5, 3.9], [59.5, 20.5, 3.6], [72, 25.5, 3.6]],
  },
  k: {
    body: [
      BASE,
      'M33 80 C40 68 42 60 42.5 53 H57.5 C58 60 60 68 67 80 Z',
      'M35 53 C35 49.5 40 48 50 48 C60 48 65 49.5 65 53 C65 55.5 60 56.5 50 56.5 C40 56.5 35 55.5 35 53 Z',
      'M36 48.5 C30 38 34 29 43 30 C46 30.5 48.5 32 50 34 C51.5 32 54 30.5 57 30 C66 29 70 38 64 48.5 Z',
      'M47 31 V22.5 H42 V17 H47 V10.5 H53 V17 H58 V22.5 H53 V31 Z',
    ],
    detail: ['M39 44 H61', 'M38.5 68 H61.5'],
  },
};

const PALETTE = {
  w: { stroke: '#3d2a19', detail: 'rgba(70,45,25,.55)', hi: 'rgba(255,252,240,.55)' },
  b: { stroke: '#050302', detail: 'rgba(205,180,140,.38)', hi: 'rgba(230,205,165,.28)' },
};

/** Gradients used by the pieces. Put once inside any <svg> that draws pieces; `idp` keeps ids unique per board. */
export function PieceDefs({ idp }: { idp: string }) {
  return (
    <>
      <linearGradient id={`${idp}-w`} x1="0" y1="0" x2="1" y2="0">
        <stop offset="0" stop-color="#fffaf0" />
        <stop offset="0.38" stop-color="#efe3c8" />
        <stop offset="0.75" stop-color="#d4c09a" />
        <stop offset="1" stop-color="#a88f66" />
      </linearGradient>
      <linearGradient id={`${idp}-b`} x1="0" y1="0" x2="1" y2="0">
        <stop offset="0" stop-color="#6b5848" />
        <stop offset="0.3" stop-color="#3a2d24" />
        <stop offset="0.7" stop-color="#1c1410" />
        <stop offset="1" stop-color="#0b0706" />
      </linearGradient>
      <radialGradient id={`${idp}-shadow`} cx="0.5" cy="0.5" r="0.5">
        <stop offset="0" stop-color="rgba(0,0,0,.42)" />
        <stop offset="1" stop-color="rgba(0,0,0,0)" />
      </radialGradient>
    </>
  );
}

/** One piece in a 100x100 user-space box. */
export function PieceShape({ type, color, idp, shadow = true }: { type: PieceType; color: Color; idp: string; shadow?: boolean }) {
  const sh = SHAPES[type];
  const pal = PALETTE[color];
  const fill = `url(#${idp}-${color})`;
  return (
    <g class="chess-piece">
      {shadow && <ellipse cx="52" cy="88.5" rx="30" ry="6" fill={`url(#${idp}-shadow)`} />}
      {sh.body.map((d) => (
        <path d={d} fill={fill} stroke={pal.stroke} stroke-width="2.2" stroke-linejoin="round" />
      ))}
      {sh.dots?.map(([cx, cy, r]) => (
        <circle cx={cx} cy={cy} r={r} fill={fill} stroke={pal.stroke} stroke-width="2.2" />
      ))}
      {sh.detail?.map((d) => (
        <path d={d} fill="none" stroke={pal.detail} stroke-width="1.6" stroke-linecap="round" />
      ))}
      {/* a soft highlight down the left flank, as on turned wood */}
      <path d={highlightFor(type)} fill="none" stroke={pal.hi} stroke-width="2.4" stroke-linecap="round" />
      {type === 'n' && <circle cx="42.5" cy="31" r="1.1" fill={color === 'w' ? '#2a1a0e' : '#d9c39c'} />}
    </g>
  );
}

function highlightFor(t: PieceType): string {
  switch (t) {
    case 'p': return 'M41.5 36 C42.5 33 45 31.5 47 31';
    case 'r': return 'M35 26 V39 M37.5 52 L35.5 75';
    case 'n': return 'M27 46 L38.5 31.5 C40 27 43 23 46.5 21.5';
    case 'b': return 'M42 47 C39.5 38 42 31 47 26';
    case 'q': return 'M44.5 56 C44 64 41 71 37 77';
    case 'k': return 'M44.5 57 C44 65 41 71 37 77';
  }
}

/** Standalone piece icon. */
export function PieceIcon({ type, color, size = 32, title }: { type: PieceType; color: Color; size?: number; title?: string }) {
  const idp = `pi-${color}`;
  return (
    <svg viewBox="0 0 100 100" width={String(size)} height={String(size)} role="img" aria-label={title ?? `${color === 'w' ? 'white' : 'black'} ${type}`} class="chess-icon">
      <defs><PieceDefs idp={idp} /></defs>
      <PieceShape type={type} color={color} idp={idp} shadow={false} />
    </svg>
  );
}
