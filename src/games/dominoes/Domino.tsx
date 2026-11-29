/** Ivory dominoes with ebony pips and a brass pin, drawn in SVG (user units: a tile is 2 x 1). */

const S = 0.25;
export const PIP_POS: Record<number, [number, number][]> = {
  0: [],
  1: [[0, 0]],
  2: [[-S, -S], [S, S]],
  3: [[-S, -S], [0, 0], [S, S]],
  4: [[-S, -S], [S, -S], [-S, S], [S, S]],
  5: [[-S, -S], [S, -S], [0, 0], [-S, S], [S, S]],
  6: [[-S, -0.27], [S, -0.27], [-S, 0], [S, 0], [-S, 0.27], [S, 0.27]],
};

export function DominoDefs() {
  return (
    <svg width="0" height="0" style={{ position: 'absolute' }} aria-hidden="true" focusable="false">
      <defs>
        <linearGradient id="dominoes-ivory" x1="0" y1="0" x2="0.35" y2="1">
          <stop offset="0" style={{ stopColor: 'var(--dom-ivory-1, #fffaee)' }} />
          <stop offset="0.5" style={{ stopColor: 'var(--dom-ivory-2, #efe5cd)' }} />
          <stop offset="1" style={{ stopColor: 'var(--dom-ivory-3, #d4c4a0)' }} />
        </linearGradient>
        <radialGradient id="dominoes-pip" cx="0.45" cy="0.35" r="0.65">
          <stop offset="0" stop-color="#000" />
          <stop offset="0.75" stop-color="#1b130e" />
          <stop offset="1" stop-color="#3b2e24" />
        </radialGradient>
        <linearGradient id="dominoes-ebony" x1="0" y1="0" x2="0.3" y2="1">
          <stop offset="0" style={{ stopColor: 'var(--dom-back-1, #3a2a22)' }} />
          <stop offset="0.5" style={{ stopColor: 'var(--dom-back-2, #1d1410)' }} />
          <stop offset="1" style={{ stopColor: 'var(--dom-back-3, #0b0705)' }} />
        </linearGradient>
        <radialGradient id="dominoes-brass" cx="0.4" cy="0.35" r="0.7">
          <stop offset="0" stop-color="#f3e2ad" />
          <stop offset="0.6" stop-color="#b59649" />
          <stop offset="1" stop-color="#5a4724" />
        </radialGradient>
      </defs>
    </svg>
  );
}

/** A tile centred on (0,0), horizontal: value p on the left, q on the right. */
export function TileShape({ p, q, back = false, vertical = false }: { p: number; q: number; back?: boolean; vertical?: boolean }) {
  const shadow = vertical
    ? <rect x="-0.41" y="-0.91" width="0.94" height="1.94" rx="0.13" fill="rgba(0,0,0,.42)" />
    : <rect x="-0.92" y="-0.40" width="1.94" height="0.94" rx="0.13" fill="rgba(0,0,0,.42)" />;
  const rot = vertical ? 'rotate(90)' : undefined;
  if (back) {
    return (
      <g>
        {shadow}
        <g transform={rot}>
        <rect x="-0.97" y="-0.47" width="1.94" height="0.94" rx="0.13" fill="url(#dominoes-ebony)" stroke="#000" stroke-width="0.03" />
        <rect x="-0.86" y="-0.36" width="1.72" height="0.72" rx="0.08" fill="none" stroke="#6f5d34" stroke-width="0.025" opacity=".7" />
        <circle cx="0" cy="0" r="0.07" fill="url(#dominoes-brass)" />
        </g>
      </g>
    );
  }
  return (
    <g>
      {shadow}
      <g transform={rot}>
      <rect x="-0.97" y="-0.47" width="1.94" height="0.94" rx="0.13" fill="url(#dominoes-ivory)" stroke="#5c4a34" stroke-width="0.03" />
      <path d="M-0.86 -0.4 H0.86" stroke="#fff" stroke-width="0.03" opacity=".7" stroke-linecap="round" />
      <path d="M0 -0.36 V0.36" stroke="#2a201a" stroke-width="0.04" stroke-linecap="round" />
      {PIP_POS[p]?.map(([x, y]) => <circle cx={String(x - 0.5)} cy={String(y)} r="0.085" fill="url(#dominoes-pip)" />)}
      {PIP_POS[q]?.map(([x, y]) => <circle cx={String(x + 0.5)} cy={String(y)} r="0.085" fill="url(#dominoes-pip)" />)}
      <circle cx="0" cy="0" r="0.055" fill="url(#dominoes-brass)" stroke="#3e3218" stroke-width="0.012" />
      </g>
    </g>
  );
}

/** A standalone vertical tile (for the hand): p on top, q at the bottom. */
export function TileSvg({ p, q, back = false, class: cls = '' }: { p: number; q: number; back?: boolean; class?: string }) {
  return (
    <svg class={`dominoes-tile-svg ${cls}`} viewBox="-0.56 -1.04 1.16 2.14" aria-hidden="true">
      <TileShape p={p} q={q} back={back} vertical />
    </svg>
  );
}
