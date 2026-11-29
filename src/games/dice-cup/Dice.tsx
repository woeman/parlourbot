/** SVG dice and the leather dice cup. */

const PIPS: Record<number, [number, number][]> = {
  1: [[50, 50]],
  2: [[30, 30], [70, 70]],
  3: [[28, 28], [50, 50], [72, 72]],
  4: [[30, 30], [70, 30], [30, 70], [70, 70]],
  5: [[29, 29], [71, 29], [50, 50], [29, 71], [71, 71]],
  6: [[30, 26], [70, 26], [30, 50], [70, 50], [30, 74], [70, 74]],
};

/** Shared gradients, rendered once per page. */
export function DiceDefs() {
  return (
    <svg width="0" height="0" style={{ position: 'absolute' }} aria-hidden="true" focusable="false">
      <defs>
        <linearGradient id="dice-cup-edge" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stop-color="#fbf5e6" />
          <stop offset="0.55" stop-color="#d9cbaa" />
          <stop offset="1" stop-color="#a8966f" />
        </linearGradient>
        <radialGradient id="dice-cup-face" cx="0.38" cy="0.32" r="0.8">
          <stop offset="0" stop-color="#fffdf6" />
          <stop offset="0.6" stop-color="#f2e9d4" />
          <stop offset="1" stop-color="#ddd0b2" />
        </radialGradient>
        <radialGradient id="dice-cup-pip" cx="0.5" cy="0.38" r="0.62">
          <stop offset="0" stop-color="#050302" />
          <stop offset="0.7" stop-color="#1c1410" />
          <stop offset="1" stop-color="#4a3c30" />
        </radialGradient>
        <linearGradient id="dice-cup-leather" x1="0" y1="0" x2="1" y2="0">
          <stop offset="0" stop-color="#2b160e" />
          <stop offset="0.22" stop-color="#5d3420" />
          <stop offset="0.45" stop-color="#7a4a2c" />
          <stop offset="0.7" stop-color="#4f2c1a" />
          <stop offset="1" stop-color="#231109" />
        </linearGradient>
        <linearGradient id="dice-cup-brass" x1="0" y1="0" x2="1" y2="0">
          <stop offset="0" stop-color="#5a4a26" />
          <stop offset="0.3" stop-color="#c9ad6a" />
          <stop offset="0.5" stop-color="#e8d49a" />
          <stop offset="0.75" stop-color="#9b8248" />
          <stop offset="1" stop-color="#4a3c1e" />
        </linearGradient>
        <radialGradient id="dice-cup-mouth" cx="0.5" cy="0.5" r="0.5">
          <stop offset="0" stop-color="#0b0604" />
          <stop offset="1" stop-color="#2a170d" />
        </radialGradient>
      </defs>
    </svg>
  );
}

export function Die({ value, size = 56, tilt = 0, faded = false }: { value: number; size?: number; tilt?: number; faded?: boolean }) {
  return (
    <svg class="dice-cup-die-svg" width={String(size)} height={String(size)} viewBox="-8 -8 116 116" aria-hidden="true"
      style={{ transform: `rotate(${tilt}deg)`, opacity: faded ? '0.55' : '1' }}>
      {/* shadow on the felt */}
      <rect x="4" y="10" width="96" height="96" rx="22" fill="rgba(0,0,0,.38)" />
      {/* rounded body: the lit bevel and darker lower edges give the cube its depth */}
      <rect x="0" y="0" width="100" height="100" rx="22" fill="url(#dice-cup-edge)" stroke="#6b5a3e" stroke-width="1.5" />
      <rect x="9" y="8" width="82" height="82" rx="15" fill="url(#dice-cup-face)" />
      <path d="M12 20 Q14 10 24 9 L76 9" fill="none" stroke="#fff" stroke-width="2.4" stroke-linecap="round" opacity=".7" />
      {PIPS[value]?.map(([x, y]) => (
        <g>
          <circle cx={String(x)} cy={String(y + 1.2)} r="8.6" fill="rgba(255,255,255,.55)" />
          <circle cx={String(x)} cy={String(y)} r="8.2" fill="url(#dice-cup-pip)" />
        </g>
      ))}
    </svg>
  );
}

export function Cup({ shaking }: { shaking: boolean }) {
  return (
    <svg class={`dice-cup-cup-svg ${shaking ? 'is-shaking' : ''}`} viewBox="0 0 120 150" aria-hidden="true">
      <ellipse cx="60" cy="142" rx="42" ry="7" fill="rgba(0,0,0,.4)" />
      {/* body: a tapered leather cylinder */}
      <path d="M16 22 L28 136 Q60 146 92 136 L104 22 Z" fill="url(#dice-cup-leather)" stroke="#1a0c06" stroke-width="1.5" />
      {/* tooled bands */}
      <path d="M22 62 Q60 72 98 62" fill="none" stroke="#2a150b" stroke-width="5" opacity=".55" />
      <path d="M22 62 Q60 72 98 62" fill="none" stroke="#b07a4e" stroke-width="1" opacity=".5" transform="translate(0 -3)" />
      <path d="M25.5 98 Q60 108 94.5 98" fill="none" stroke="#2a150b" stroke-width="5" opacity=".55" />
      <path d="M25.5 98 Q60 108 94.5 98" fill="none" stroke="#b07a4e" stroke-width="1" opacity=".45" transform="translate(0 -3)" />
      {/* stitching down the seam */}
      <path d="M60 30 L60 138" stroke="#d8b98a" stroke-width="1.4" stroke-dasharray="4 4" opacity=".55" />
      {/* a worn scuff */}
      <ellipse cx="44" cy="84" rx="7" ry="12" fill="#a77450" opacity=".18" />
      {/* brass rim and the dark mouth */}
      <ellipse cx="60" cy="22" rx="44" ry="11" fill="url(#dice-cup-brass)" stroke="#3e3218" stroke-width="1.2" />
      <ellipse cx="60" cy="21" rx="38" ry="7.5" fill="url(#dice-cup-mouth)" />
      <path d="M28 18 Q60 10 92 18" fill="none" stroke="#f3e2ad" stroke-width="1.2" opacity=".6" />
      {/* brass foot */}
      <path d="M27.4 130 Q60 141 92.6 130 L92 136 Q60 147 28 136 Z" fill="url(#dice-cup-brass)" opacity=".9" />
    </svg>
  );
}
