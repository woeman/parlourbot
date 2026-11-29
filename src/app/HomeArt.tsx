/**
 * Pen-and-ink placeholder art for the home screen, in a gloomy-but-charming Victorian storybook style.
 * Supplied art (public/art/home.jpg, public/art/rooms/<room>.jpg) is layered on top by ArtImage and
 * hides these automatically.
 */
import type { RoomId } from '@/core/registry';

export type TimeOfDay = 'day' | 'dusk' | 'night';
export function timeOfDay(h = new Date().getHours()): TimeOfDay {
  return h >= 7 && h < 17 ? 'day' : h >= 17 && h < 20 ? 'dusk' : 'night';
}

/** Even the daytime sky is overcast. It is that sort of house. */
const SKY: Record<TimeOfDay, [string, string]> = {
  day: ['#7d8a91', '#b9bdb6'],
  dusk: ['#4c4659', '#9c8173'],
  night: ['#1b1f2b', '#363c4b'],
};
const INK = '#17110e';

/** A Victorian parlour: rain on a tall window, a gas lamp, a crooked portrait, cobwebs, a guttering candle. */
export function HeroScene({ time = timeOfDay() }: { time?: TimeOfDay }) {
  const [s1, s2] = SKY[time];
  return (
    <svg class="hero-scene" viewBox="0 0 800 320" preserveAspectRatio="xMidYMid slice" aria-hidden="true">
      <defs>
        <pattern id="hs-paper" width="44" height="60" patternUnits="userSpaceOnUse">
          <rect width="44" height="60" fill="#3a2d2b" />
          <rect x="0" width="14" height="60" fill="#40312e" />
          <path d="M29 8 c4 6 4 10 0 14 c-4 -4 -4 -8 0 -14 Z M29 38 c4 6 4 10 0 14 c-4 -4 -4 -8 0 -14 Z" fill="none" stroke="#5a4740" stroke-width="1" />
          <path d="M14 0 V60" stroke="#2a201e" stroke-width="1" />
        </pattern>
        <pattern id="hs-hatch" width="5" height="5" patternUnits="userSpaceOnUse" patternTransform="rotate(35)">
          <path d="M0 0 V5" stroke={INK} stroke-width="1" />
        </pattern>
        <pattern id="hs-xhatch" width="6" height="6" patternUnits="userSpaceOnUse" patternTransform="rotate(45)">
          <path d="M0 0 V6 M0 0 H6" stroke={INK} stroke-width="0.9" />
        </pattern>
        <pattern id="hs-rain" width="14" height="44" patternUnits="userSpaceOnUse">
          <path d="M10 0 L6 16 M4 22 L1 34" stroke="#dfe6ea" stroke-width="0.9" opacity="0.45" />
        </pattern>
        <linearGradient id="hs-sky" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stop-color={s1} />
          <stop offset="1" stop-color={s2} />
        </linearGradient>
        <linearGradient id="hs-wood" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stop-color="#3f2b1f" />
          <stop offset="1" stop-color="#22160f" />
        </linearGradient>
        <radialGradient id="hs-glow" cx="0.5" cy="0.5" r="0.5">
          <stop offset="0" stop-color="#f0c97e" stop-opacity="0.55" />
          <stop offset="0.4" stop-color="#d9a35a" stop-opacity="0.18" />
          <stop offset="1" stop-color="#d9a35a" stop-opacity="0" />
        </radialGradient>
        <linearGradient id="hs-curtain" x1="0" y1="0" x2="1" y2="0">
          <stop offset="0" stop-color="#3a2b40" />
          <stop offset="0.5" stop-color="#5a4865" />
          <stop offset="1" stop-color="#3a2b40" />
        </linearGradient>
        <radialGradient id="hs-vignette" cx="0.45" cy="0.45" r="0.75">
          <stop offset="0.55" stop-color="#000" stop-opacity="0" />
          <stop offset="1" stop-color="#000" stop-opacity="0.6" />
        </radialGradient>
        <clipPath id="hs-glass">
          <path d="M0 200 V56 Q0 22 45 0 Q90 22 90 56 V200 Z" />
        </clipPath>
      </defs>

      {/* faded wallpaper, picture rail */}
      <rect width="800" height="320" fill="url(#hs-paper)" />
      <rect width="800" height="320" fill="url(#hs-hatch)" opacity="0.12" />
      <rect y="16" width="800" height="5" fill="#4a3426" stroke={INK} stroke-width="1" />

      {/* cobwebs in the top-left corner (no one has dusted since 1887) */}
      <g stroke="#b9b1a3" stroke-width="0.8" fill="none" opacity="0.55">
        <path d="M0 22 L70 22 M0 22 L0 100 M0 22 L58 70 M0 22 L30 92 M0 22 L72 44" />
        <path d="M18 22 Q14 30 0 34 M34 22 Q30 40 0 48 M52 22 Q46 52 0 66 M68 22 Q62 66 0 86" />
        <path d="M72 44 L74 64" />
      </g>
      <circle cx="74" cy="66" r="2.4" fill={INK} />

      {/* tall, narrow window with rain */}
      <g transform="translate(486 26)">
        <g clip-path="url(#hs-glass)">
          <rect x="-10" y="-10" width="110" height="220" fill="url(#hs-sky)" />
          {/* crooked rooftops and a lonely chimney */}
          <path d="M-4 200 V150 l10 -8 v-10 h8 v14 l14 -10 14 12 V128 l12 -6 v-10 h6 v20 l20 10 V200 Z" fill="#000" opacity="0.32" />
          {time === 'night' && <circle cx="66" cy="44" r="7" fill="#d8d2bd" opacity="0.6" />}
          <rect class="hero-rain" x="-14" y="-60" width="130" height="280" fill="url(#hs-rain)" />
          {/* drips running down the glass */}
          <path d="M20 40 q2 20 -1 40 q-2 14 1 30 M64 70 q-2 16 1 30 q2 12 -1 28" stroke="#e8eef0" stroke-width="1.2" fill="none" opacity="0.35" />
        </g>
        <g fill="none" stroke={INK}>
          <path d="M0 200 V56 Q0 22 45 0 Q90 22 90 56 V200 Z" stroke-width="4" />
          <path d="M45 2 V200 M0 96 H90 M0 146 H90" stroke-width="2.6" />
        </g>
        <rect x="-10" y="198" width="110" height="8" fill="#4a3426" stroke={INK} stroke-width="1.4" />
        {/* drooping curtains in bruised violet */}
        <path d="M-40 -14 Q-10 70 -26 214 L4 214 Q-8 100 12 -14 Z" fill="url(#hs-curtain)" stroke={INK} stroke-width="1.6" />
        <path d="M-26 0 Q-20 100 -14 210 M-10 0 Q-12 100 -4 210" stroke={INK} stroke-width="0.9" opacity="0.5" fill="none" />
        <path d="M130 -14 Q100 70 116 214 L86 214 Q98 100 78 -14 Z" fill="url(#hs-curtain)" stroke={INK} stroke-width="1.6" />
        <path d="M116 0 Q110 100 104 210 M100 0 Q102 100 94 210" stroke={INK} stroke-width="0.9" opacity="0.5" fill="none" />
        <rect x="-50" y="-20" width="190" height="7" rx="3" fill="#6f5d34" stroke={INK} stroke-width="1.2" />
      </g>

      {/* a crooked portrait of a disappointed ancestor */}
      <g transform="translate(318 46) rotate(-5 46 56)">
        <path d="M46 -12 L30 0 M46 -12 L62 0" stroke={INK} stroke-width="1" />
        <rect width="92" height="112" rx="3" fill="#7a6838" stroke={INK} stroke-width="2" />
        <rect x="7" y="7" width="78" height="98" fill="#2c2a24" stroke={INK} stroke-width="1.4" />
        <ellipse cx="46" cy="58" rx="30" ry="40" fill="#3d3a30" />
        <circle cx="46" cy="46" r="14" fill="#8a847a" stroke={INK} stroke-width="1.2" />
        <path d="M24 100 Q24 64 46 60 Q68 64 68 100 Z" fill="#6c665d" stroke={INK} stroke-width="1.2" />
        <path d="M36 68 L46 96 L56 68 Z" fill="#5a2a30" />
        {/* a long-suffering stare */}
        <path d="M37 43 h6 M49 43 h6" stroke={INK} stroke-width="2" />
        <path d="M36 39 l8 -2 M48 37 l8 2" stroke={INK} stroke-width="1.2" />
        <circle cx="52" cy="44" r="4.5" fill="none" stroke="#9b8248" stroke-width="1.4" />
        <path d="M44 50 l-3 5 6 0 Z" fill={INK} />
        <rect x="7" y="7" width="78" height="98" fill="url(#hs-hatch)" opacity="0.25" />
      </g>

      {/* wainscot panelling */}
      <rect y="206" width="800" height="114" fill="url(#hs-wood)" />
      <rect y="200" width="800" height="8" fill="#4a3426" stroke={INK} stroke-width="1.4" />
      {Array.from({ length: 9 }, (_, i) => (
        <g transform={`translate(${i * 92 + 12} 222)`}>
          <rect width="76" height="62" rx="2" fill="none" stroke={INK} stroke-width="2.4" />
          <path d="M3 59 V3 H73" stroke="#6a4a34" stroke-width="1" fill="none" opacity="0.7" />
        </g>
      ))}
      <rect y="206" width="800" height="114" fill="url(#hs-hatch)" opacity="0.18" />
      <rect y="292" width="800" height="28" fill="#140d09" />

      {/* bookshelf, dusty, with a wilting flower under a bell jar */}
      <g transform="translate(662 104)">
        <rect width="118" height="200" fill="#24170f" stroke={INK} stroke-width="2.4" />
        {[56, 116, 176].map((y) => <rect x="4" y={y} width="110" height="6" fill="#3d2a1d" stroke={INK} stroke-width="1" />)}
        {[[8, '#5a2a30', 42], [21, '#34584a', 46], [34, '#6f5d34', 38], [47, '#3a3f52', 44], [60, '#5a4865', 40]].map(([x, c, h]) => (
          <rect x={x as number} y={56 - (h as number)} width="12" height={h as number} fill={c as string} stroke={INK} stroke-width="1" />
        ))}
        <path d="M74 56 L92 18 L101 21 L84 56 Z" fill="#4a3426" stroke={INK} stroke-width="1" />
        {[[8, '#3a3f52', 44], [21, '#5a2a30', 40], [35, '#34584a', 46], [49, '#6f5d34', 36]].map(([x, c, h]) => (
          <rect x={x as number} y={116 - (h as number)} width="13" height={h as number} fill={c as string} stroke={INK} stroke-width="1" />
        ))}
        <g transform="translate(78 116)">
          <path d="M-14 0 V-30 Q-14 -46 0 -46 Q14 -46 14 -30 V0 Z" fill="rgba(200,210,215,0.16)" stroke="#b9b1a3" stroke-width="1.2" />
          <path d="M0 0 V-22 q4 2 6 8" stroke="#5a6a4a" stroke-width="1.4" fill="none" />
          <path d="M6 -14 q4 4 2 8 q-5 -1 -2 -8 Z" fill="#6a4a58" />
          <rect x="-16" y="-2" width="32" height="4" fill="#3d2a1d" />
        </g>
        <rect width="118" height="200" fill="url(#hs-xhatch)" opacity="0.18" />
      </g>

      {/* gas lamp on the wall: the only cheerful thing in the room */}
      <circle class="hero-glow" cx="256" cy="112" r="150" fill="url(#hs-glow)" />
      <g transform="translate(242 84)">
        <path d="M14 34 Q14 54 -10 58 H-18" stroke={INK} stroke-width="3" fill="none" />
        <rect x="-24" y="50" width="8" height="18" fill="#6f5d34" stroke={INK} stroke-width="1.2" />
        <path d="M0 0 Q14 -6 28 0 L24 30 Q14 38 4 30 Z" fill="rgba(240,210,150,0.35)" stroke={INK} stroke-width="1.6" />
        <path class="hero-flame" d="M14 26 q-5 -7 0 -15 q5 8 0 15 Z" fill="#f3d48f" />
        <rect x="8" y="32" width="12" height="5" fill="#6f5d34" stroke={INK} stroke-width="1.2" />
      </g>

      {/* side table with a guttering candle and an untouched cup of tea, long gone cold */}
      <g transform="translate(70 196)">
        <rect x="-10" y="56" width="130" height="9" fill="#3f2b1f" stroke={INK} stroke-width="1.6" />
        <path d="M6 65 V110 M104 65 V110" stroke={INK} stroke-width="5" />
        <g transform="translate(34 0)">
          <path d="M-12 56 h24 l-4 -6 h-16 Z" fill="#6f5d34" stroke={INK} stroke-width="1.2" />
          <path d="M-5 50 V26 q0 -3 3 -3 h4 q3 0 3 3 V50 Z" fill="#e4dbc8" stroke={INK} stroke-width="1.2" />
          <path d="M-5 30 q-3 6 0 10 M5 28 q3 8 0 12" stroke="#cfc4ae" stroke-width="2" fill="none" />
          <path d="M0 23 V19" stroke={INK} stroke-width="1" />
          <path class="hero-flame hero-flame--candle" d="M0 19 q-4 -6 0 -12 q4 6 0 12 Z" fill="#f0c56e" />
        </g>
        <path d="M70 46 h20 q0 10 -10 10 q-10 0 -10 -10 Z" fill="#d8cfbd" stroke={INK} stroke-width="1.2" />
        <path d="M90 49 q6 0 4 5 q-2 3 -5 2" stroke={INK} stroke-width="1.2" fill="none" />
      </g>
      {/* long shadows from the lamp */}
      <path d="M0 320 L150 206 L250 206 L120 320 Z M800 320 L520 206 L600 206 L800 290 Z" fill="#000" opacity="0.18" />

      <rect width="800" height="320" fill="url(#hs-vignette)" />
    </svg>
  );
}

/** Small room-themed ink sketch for each door on the home screen. */
export function DoorDecor({ room }: { room: RoomId }) {
  switch (room) {
    case 'puzzle':
      return (
        <svg class="door-decor" viewBox="0 0 120 100" aria-hidden="true">
          <g transform="rotate(-7 60 50)">
            <rect x="18" y="10" width="78" height="78" fill="#efe6d2" stroke={INK} stroke-width="1.4" />
            <circle cx="80" cy="74" r="7" fill="rgba(140,95,45,0.15)" />
            <g stroke="#2c3550" fill="none">
              <rect x="24" y="16" width="66" height="66" stroke-width="2" />
              <path d="M46 16 V82 M68 16 V82 M24 38 H90 M24 60 H90" stroke-width="1.4" />
              <path d="M31.3 16 V82 M38.6 16 V82 M53.3 16 V82 M60.6 16 V82 M75.3 16 V82 M82.6 16 V82 M24 23.3 H90 M24 30.6 H90 M24 45.3 H90 M24 52.6 H90 M24 67.3 H90 M24 74.6 H90" stroke-width="0.5" opacity="0.6" />
            </g>
            <g font-family="Georgia, serif" font-size="6.4" fill="#2c3550" text-anchor="middle" font-style="italic">
              <text x="27.6" y="22">5</text><text x="42.3" y="29.3">3</text><text x="57" y="44">7</text>
              <text x="71.6" y="58.6">9</text><text x="34.9" y="66">8</text><text x="79" y="36.6">6</text>
            </g>
          </g>
          {/* dip pen and an ink blot */}
          <path d="M100 84 q8 -2 10 4 q-2 6 -10 4 q-6 2 -6 -3 q0 -6 6 -5 Z" fill="#2c3550" opacity="0.85" />
          <g transform="rotate(36 96 56)">
            <path d="M93 18 L99 18 L98 74 L94 74 Z" fill="#3a322c" stroke={INK} stroke-width="1" />
            <path d="M93 74 L96 92 L99 74 Z" fill="#9b8248" stroke={INK} stroke-width="1" />
          </g>
        </svg>
      );
    case 'cards':
      return (
        <svg class="door-decor" viewBox="0 0 120 100" aria-hidden="true">
          {[-22, -7, 8, 23].map((a, i) => (
            <g transform={`rotate(${a} 60 112)`}>
              <rect x="40" y="18" width="40" height="58" rx="4" fill="#ece3cf" stroke={INK} stroke-width="1.3" />
              <g transform="translate(46 26)" fill={i % 2 ? '#7b3940' : INK}>
                <text font-family="Georgia, serif" font-size="11" font-weight="700" y="4">{['A', 'K', 'Q', 'J'][i]}</text>
                <path transform="translate(14 24) scale(0.55)" d={i % 2 ? HEART : SPADE} />
              </g>
            </g>
          ))}
          {/* one lonely chip */}
          <g transform="translate(100 82)">
            <circle r="10" fill="#7b3940" stroke={INK} stroke-width="1.2" />
            <circle r="10" fill="none" stroke="#e4dbc8" stroke-width="2.4" stroke-dasharray="3.5 4.3" />
            <circle r="5.5" fill="none" stroke={INK} stroke-width="0.8" />
          </g>
        </svg>
      );
    case 'board':
      return (
        <svg class="door-decor" viewBox="0 0 120 100" aria-hidden="true">
          <g transform="translate(18 64) skewX(-18)" opacity="0.85">
            {Array.from({ length: 12 }, (_, i) => (
              <rect x={(i % 6) * 13} y={Math.floor(i / 6) * 13} width="13" height="13" fill={(i + Math.floor(i / 6)) % 2 ? '#1c120c' : '#b39a74'} stroke={INK} stroke-width="0.5" />
            ))}
          </g>
          {/* a knight, with a cobweb */}
          <path transform="translate(54 6) scale(1.05)" fill="#ddd2bb" stroke={INK} stroke-width="1.8"
            d="M8 58 H46 V52 H40 C40 40 46 32 44 20 C42 8 32 2 20 4 L16 0 L14 6 C8 8 4 14 2 22 L8 26 C10 24 14 24 16 26 C12 32 8 40 8 52 Z" />
          <circle cx="76" cy="18" r="2" fill={INK} />
          <path d="M98 8 L112 2 M98 8 L114 14 M98 8 L106 22 M103 6 q2 4 6 3 M104 12 q-1 4 3 6" stroke="#b9b1a3" stroke-width="0.7" fill="none" />
          {/* a fallen pawn */}
          <g transform="translate(20 48) rotate(-80)">
            <path fill="#1c120c" stroke="#ddd2bb" stroke-width="0.8" d="M10 0 a6 6 0 1 1 0.01 0 Z M5 12 H15 L13 16 C13 22 16 28 18 32 H2 C4 28 7 22 7 16 Z" />
          </g>
        </svg>
      );
    case 'word':
      return (
        <svg class="door-decor" viewBox="0 0 120 100" aria-hidden="true">
          {/* the tiles spell what they spell */}
          {[['W', 4], ['O', 1], ['E', 1]].map(([l, v], i) => (
            <g transform={`translate(${14 + i * 32} ${30 + (i === 1 ? -5 : 0)}) rotate(${[-6, 2, 8][i]} 14 14)`}>
              <rect width="28" height="28" rx="3" fill="#dccca6" stroke={INK} stroke-width="1.4" />
              <text x="13" y="20" text-anchor="middle" font-family="Georgia, serif" font-size="17" font-weight="700" fill={INK}>{l}</text>
              <text x="23" y="25" text-anchor="middle" font-family="Georgia, serif" font-size="6.5" fill={INK}>{v}</text>
            </g>
          ))}
          <g transform="translate(28 70)">
            <rect width="64" height="15" rx="2" fill="#3d2a1d" stroke={INK} stroke-width="1.2" />
            <path d="M4 5 H60" stroke="#6f5d34" stroke-width="1" />
          </g>
        </svg>
      );
  }
}

const HEART = 'M10 18 C-6 6 2 -4 10 4 C18 -4 26 6 10 18 Z';
const SPADE = 'M10 0 C2 8 -4 12 4 16 C7 17 9 15 9 14 L7 21 H13 L11 14 C11 15 13 17 16 16 C24 12 18 8 10 0 Z';
