/**
 * CSS/SVG placeholder art for the home screen. Supplied art (public/art/home.jpg,
 * public/art/rooms/<room>.jpg) is layered on top by ArtImage and hides these automatically.
 */
import type { RoomId } from '@/core/registry';

export type TimeOfDay = 'day' | 'dusk' | 'night';
export function timeOfDay(h = new Date().getHours()): TimeOfDay {
  return h >= 7 && h < 17 ? 'day' : h >= 17 && h < 20 ? 'dusk' : 'night';
}

const SKY: Record<TimeOfDay, [string, string]> = {
  day: ['#9cc3df', '#e6eef0'],
  dusk: ['#3d4a7a', '#e89a6a'],
  night: ['#0f1a33', '#2c3a5e'],
};

/** A games room: damask wallpaper, walnut wainscot, an arched window, a portrait, books and a warm lamp. */
export function HeroScene({ time = timeOfDay() }: { time?: TimeOfDay }) {
  const [s1, s2] = SKY[time];
  return (
    <svg class="hero-scene" viewBox="0 0 800 320" preserveAspectRatio="xMidYMid slice" aria-hidden="true">
      <defs>
        <pattern id="hs-damask" width="40" height="56" patternUnits="userSpaceOnUse">
          <rect width="40" height="56" fill="#4a2a2a" />
          <path d="M20 6 C27 16 27 22 20 28 C13 22 13 16 20 6 Z M20 28 C27 38 27 44 20 50 C13 44 13 38 20 28 Z" fill="#5a3533" />
          <path d="M0 28 C7 38 7 44 0 50 M40 28 C33 38 33 44 40 50" fill="#5a3533" />
          <rect x="0" width="2" height="56" fill="#3e2222" opacity="0.6" />
        </pattern>
        <linearGradient id="hs-sky" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stop-color={s1} />
          <stop offset="1" stop-color={s2} />
        </linearGradient>
        <linearGradient id="hs-wood" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stop-color="#6b3f24" />
          <stop offset="1" stop-color="#40220f" />
        </linearGradient>
        <linearGradient id="hs-floor" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stop-color="#3a1f10" />
          <stop offset="1" stop-color="#1e0f07" />
        </linearGradient>
        <radialGradient id="hs-glow" cx="0.5" cy="0.5" r="0.5">
          <stop offset="0" stop-color="#ffd98a" stop-opacity="0.75" />
          <stop offset="0.45" stop-color="#ffb84d" stop-opacity="0.25" />
          <stop offset="1" stop-color="#ffb84d" stop-opacity="0" />
        </radialGradient>
        <linearGradient id="hs-shade" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stop-color="#f6d48f" />
          <stop offset="1" stop-color="#d9973f" />
        </linearGradient>
        <linearGradient id="hs-curtain" x1="0" y1="0" x2="1" y2="0">
          <stop offset="0" stop-color="#5e1622" />
          <stop offset="0.5" stop-color="#8e2b3b" />
          <stop offset="1" stop-color="#5e1622" />
        </linearGradient>
      </defs>

      {/* wallpaper and picture rail */}
      <rect width="800" height="320" fill="url(#hs-damask)" />
      <rect y="18" width="800" height="6" fill="#7a4a2a" />
      <rect y="24" width="800" height="2" fill="#2a160b" opacity="0.6" />

      {/* window */}
      <g transform="translate(470 40)">
        <path d="M0 150 V60 A70 60 0 0 1 140 60 V150 Z" fill="url(#hs-sky)" />
        {time === 'night' && (
          <g fill="#fff">
            <circle cx="98" cy="46" r="13" fill="#f3ecd2" />
            <circle cx="104" cy="42" r="11" fill={s1} />
            <circle cx="30" cy="40" r="1.4" /><circle cx="58" cy="26" r="1.1" /><circle cx="120" cy="90" r="1.2" /><circle cx="40" cy="88" r="1" />
          </g>
        )}
        {time === 'day' && <g fill="#fff" opacity="0.85"><ellipse cx="44" cy="70" rx="22" ry="7" /><ellipse cx="96" cy="50" rx="16" ry="5" /></g>}
        {time === 'dusk' && <circle cx="70" cy="140" r="22" fill="#f6c27a" opacity="0.8" />}
        {/* distant rooftops */}
        <path d="M0 150 V128 h20 v-10 h14 v10 h22 v-16 l12 -8 12 8 v16 h26 v-6 h16 v6 h18 V150 Z" fill="#000" opacity="0.28" />
        <g fill="none" stroke="#5a341f" stroke-width="6">
          <path d="M0 150 V60 A70 60 0 0 1 140 60 V150 Z" />
          <path d="M70 0 V150 M0 92 H140" stroke-width="5" />
        </g>
        <rect x="-10" y="148" width="160" height="10" rx="2" fill="#7a4a2a" />
        {/* curtains */}
        <path d="M-34 -8 Q-12 70 -20 170 L6 170 Q-4 90 14 -8 Z" fill="url(#hs-curtain)" />
        <path d="M174 -8 Q152 70 160 170 L134 170 Q144 90 126 -8 Z" fill="url(#hs-curtain)" />
        <rect x="-44" y="-14" width="228" height="8" rx="4" fill="#b88a2c" />
        <circle cx="-44" cy="-10" r="7" fill="#d4a845" /><circle cx="184" cy="-10" r="7" fill="#d4a845" />
      </g>

      {/* portrait of a distinguished ancestor */}
      <g transform="translate(250 52)">
        <rect width="92" height="112" rx="4" fill="#b88a2c" />
        <rect x="7" y="7" width="78" height="98" rx="2" fill="#24301f" />
        <ellipse cx="46" cy="56" rx="30" ry="40" fill="#3b4a35" />
        {/* a stately pigeon in silhouette */}
        <circle cx="46" cy="46" r="14" fill="#9aa3ad" />
        <path d="M24 100 Q24 64 46 60 Q68 64 68 100 Z" fill="#7f8995" />
        <path d="M36 68 L46 96 L56 68 Z" fill="#8e2b3b" />
        <circle cx="51" cy="44" r="4.5" fill="none" stroke="#d4a845" stroke-width="1.6" />
        <path d="M44 50 l-3 5 6 0 Z" fill="#33363c" />
      </g>

      {/* wainscot panelling */}
      <rect y="200" width="800" height="120" fill="url(#hs-wood)" />
      <rect y="196" width="800" height="8" fill="#8a5632" />
      <rect y="204" width="800" height="2" fill="#2a160b" />
      {Array.from({ length: 9 }, (_, i) => (
        <g transform={`translate(${i * 92 + 12} 218)`}>
          <rect width="76" height="62" rx="3" fill="none" stroke="#2f1809" stroke-width="3" />
          <rect x="2" y="2" width="72" height="58" rx="2" fill="none" stroke="#8a5632" stroke-width="1.2" opacity="0.7" />
        </g>
      ))}
      <rect y="290" width="800" height="30" fill="url(#hs-floor)" />

      {/* bookshelf on the right */}
      <g transform="translate(660 110)">
        <rect width="118" height="190" fill="#3a1f10" />
        <rect x="6" y="6" width="106" height="178" fill="#24130a" />
        {[0, 60, 120].map((y) => <rect x="6" y={y + 54} width="106" height="6" fill="#5a341f" />)}
        {[[10, '#6e1f2b', 40], [22, '#2f5d50', 46], [34, '#a8741a', 38], [46, '#2b4c7e', 44], [58, '#5b3a6e', 42], [72, '#7a4a2a', 46]].map(([x, c, h]) => (
          <rect x={x as number} y={60 - (h as number)} width="11" height={h as number} fill={c as string} />
        ))}
        {[[10, '#2b4c7e', 44], [22, '#8c2f39', 40], [36, '#3f6e2a', 46], [50, '#d4a845', 36], [64, '#45535e', 44], [86, '#6e1f2b', 42]].map(([x, c, h]) => (
          <rect x={x as number} y={120 - (h as number)} width="12" height={h as number} fill={c as string} />
        ))}
        <path d="M84 120 L100 76 L108 79 L92 120 Z" fill="#2f5d50" />
        {/* a chess knight bookend and a globe */}
        <circle cx="36" cy="162" r="16" fill="#2f5d50" /><path d="M20 162 h32 M36 146 v32" stroke="#d4a845" stroke-width="1.2" />
        <rect x="70" y="168" width="34" height="12" fill="#6e4630" />
      </g>

      {/* lamp glow (drawn before the lamp so the shade sits in it) */}
      <circle class="hero-glow" cx="120" cy="160" r="150" fill="url(#hs-glow)" />
      <g transform="translate(70 120)">
        {/* side table */}
        <rect x="-10" y="132" width="120" height="10" rx="3" fill="#6b3f24" />
        <rect x="6" y="142" width="8" height="40" fill="#4a2814" />
        <rect x="86" y="142" width="8" height="40" fill="#4a2814" />
        {/* lamp */}
        <path d="M46 132 h12 l-2 -10 h-8 Z" fill="#b88a2c" />
        <rect x="50" y="62" width="4" height="62" fill="#b88a2c" />
        <path d="M18 66 L36 22 H68 L86 66 Z" fill="url(#hs-shade)" />
        <path d="M18 66 L86 66" stroke="#a8741a" stroke-width="3" />
        {/* a teacup */}
        <path d="M70 120 h18 q0 12 -9 12 q-9 0 -9 -12 Z" fill="#f4ecdd" />
        <path d="M88 123 q6 0 4 5 q-2 3 -5 2" stroke="#f4ecdd" stroke-width="2" fill="none" />
      </g>
    </svg>
  );
}

/** Small room-themed decoration for each door on the home screen. */
export function DoorDecor({ room }: { room: RoomId }) {
  switch (room) {
    case 'puzzle':
      return (
        <svg class="door-decor" viewBox="0 0 120 100" aria-hidden="true">
          <g transform="rotate(-6 60 50)">
            <rect x="18" y="10" width="78" height="78" fill="#fffdf8" stroke="#c9bfa8" />
            <g stroke="#23406e" fill="none">
              <rect x="24" y="16" width="66" height="66" stroke-width="2" />
              <path d="M46 16 V82 M68 16 V82 M24 38 H90 M24 60 H90" stroke-width="1.4" />
              <path d="M31.3 16 V82 M38.6 16 V82 M53.3 16 V82 M60.6 16 V82 M75.3 16 V82 M82.6 16 V82 M24 23.3 H90 M24 30.6 H90 M24 45.3 H90 M24 52.6 H90 M24 67.3 H90 M24 74.6 H90" stroke-width="0.5" opacity="0.6" />
            </g>
            <g font-family="Georgia, serif" font-size="6.4" fill="#23406e" text-anchor="middle">
              <text x="27.6" y="22">5</text><text x="42.3" y="29.3">3</text><text x="57" y="44">7</text>
              <text x="71.6" y="58.6">9</text><text x="86.3" y="73.3">1</text><text x="34.9" y="66">8</text>
              <text x="64.3" y="80.6">4</text><text x="79" y="36.6">6</text>
            </g>
          </g>
          {/* fountain pen */}
          <g transform="rotate(38 96 60)">
            <rect x="90" y="22" width="9" height="58" rx="4" fill="#1d2b44" />
            <rect x="90" y="40" width="9" height="4" fill="#d4a845" />
            <path d="M90 80 L94.5 94 L99 80 Z" fill="#d4a845" />
          </g>
        </svg>
      );
    case 'cards':
      return (
        <svg class="door-decor" viewBox="0 0 120 100" aria-hidden="true">
          {[-24, -8, 8, 24].map((a, i) => (
            <g transform={`rotate(${a} 60 112)`}>
              <rect x="40" y="18" width="40" height="58" rx="5" fill="#fbf7ef" stroke="#c9bfa8" stroke-width="1" />
              <g transform="translate(46 26)" fill={i % 2 ? '#a3222f' : '#1d1a17'}>
                <text font-family="Georgia, serif" font-size="11" font-weight="700" y="4">{['A', 'K', 'Q', 'J'][i]}</text>
                <path transform="translate(14 24) scale(0.55)" d={i % 2 ? HEART : SPADE} />
              </g>
            </g>
          ))}
          {/* a chip */}
          <g transform="translate(98 80)">
            <circle r="11" fill="#8c2f39" /><circle r="11" fill="none" stroke="#fff" stroke-width="3" stroke-dasharray="4 4.6" /><circle r="6" fill="#a43a46" stroke="#fff" stroke-width="0.8" />
          </g>
        </svg>
      );
    case 'board':
      return (
        <svg class="door-decor" viewBox="0 0 120 100" aria-hidden="true">
          <g transform="translate(20 62) skewX(-18)" opacity="0.9">
            {Array.from({ length: 12 }, (_, i) => (
              <rect x={(i % 6) * 13} y={Math.floor(i / 6) * 13} width="13" height="13" fill={(i + Math.floor(i / 6)) % 2 ? '#2a1408' : '#d9b483'} opacity="0.85" />
            ))}
          </g>
          {/* knight */}
          <path transform="translate(54 6) scale(1.05)" fill="#f4ecdd" stroke="#2a1408" stroke-width="1.5"
            d="M8 58 H46 V52 H40 C40 40 46 32 44 20 C42 8 32 2 20 4 L16 0 L14 6 C8 8 4 14 2 22 L8 26 C10 24 14 24 16 26 C12 32 8 40 8 52 Z" />
          <circle cx="76" cy="18" r="2" fill="#2a1408" />
          {/* pawn */}
          <path transform="translate(28 22)" fill="#2a1408" stroke="#f4ecdd" stroke-width="1"
            d="M10 0 a6 6 0 1 1 0.01 0 Z M5 12 H15 L13 16 C13 22 16 28 18 32 H2 C4 28 7 22 7 16 Z" />
        </svg>
      );
    case 'word':
      return (
        <svg class="door-decor" viewBox="0 0 120 100" aria-hidden="true">
          {[['P', 3], ['O', 1], ['D', 2]].map(([l, v], i) => (
            <g transform={`translate(${14 + i * 32} ${30 + (i === 1 ? -6 : 0)}) rotate(${[-6, 2, 7][i]} 14 14)`}>
              <rect width="28" height="28" rx="4" fill="#f1dfb4" stroke="#b08a4e" />
              <rect x="1.5" y="1.5" width="25" height="25" rx="3" fill="none" stroke="#fff" opacity="0.5" />
              <text x="13" y="20" text-anchor="middle" font-family="Georgia, serif" font-size="17" font-weight="700" fill="#2a1a0e">{l}</text>
              <text x="23" y="25" text-anchor="middle" font-family="Georgia, serif" font-size="6.5" fill="#2a1a0e">{v}</text>
            </g>
          ))}
          <g transform="translate(30 70)">
            <rect width="62" height="16" rx="3" fill="#6e4630" />
            <rect x="2" y="2" width="58" height="5" fill="#8a5a36" opacity="0.6" />
          </g>
        </svg>
      );
  }
}

const HEART = 'M10 18 C-6 6 2 -4 10 4 C18 -4 26 6 10 18 Z';
const SPADE = 'M10 0 C2 8 -4 12 4 16 C7 17 9 15 9 14 L7 21 H13 L11 14 C11 15 13 17 16 16 C24 12 18 8 10 0 Z';
