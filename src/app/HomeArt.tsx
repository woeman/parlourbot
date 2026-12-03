/**
 * Pen-and-ink placeholder art for the home screen, in a gloomy-but-charming Victorian storybook style:
 * dense directional linework, dark-brown ink, soft muted colour underneath and a faintly aged paper finish.
 * Supplied art (public/art/home.jpg, public/art/rooms/<room>.jpg) is layered on top by ArtImage and
 * hides these automatically.
 */
import type { RoomId } from '@/core/registry';
import { useRef } from 'preact/hooks';
import { useStormFlash } from '@/ui/live/useStormFlash';

export type TimeOfDay = 'day' | 'dusk' | 'night';
export function timeOfDay(h = new Date().getHours()): TimeOfDay {
  return h >= 7 && h < 17 ? 'day' : h >= 17 && h < 20 ? 'dusk' : 'night';
}

/** Even the daytime sky is overcast. It is that sort of house. */
const SKY: Record<TimeOfDay, [string, string]> = {
  day: ['#7f8b8c', '#bdbcae'],
  dusk: ['#4e4459', '#a5826c'],
  night: ['#1c1f2b', '#3a3c4a'],
};
const INK = '#2a1c16';

/* ---------- deterministic pen strokes, generated once ---------- */

function rand(seed: number) {
  let s = seed >>> 0;
  return () => (s = (Math.imul(s, 1664525) + 1013904223) >>> 0) / 4294967296;
}
const f = (n: number) => (Math.round(n * 10) / 10).toString();

/** Short strokes scattered in a box, all leaning one way: hatching that follows a form. */
function strokes(x: number, y: number, w: number, h: number, n: number, angle: number, len: number, seed: number, bend = 1) {
  const r = rand(seed);
  const a = (angle * Math.PI) / 180;
  const dx = Math.cos(a), dy = Math.sin(a);
  let d = '';
  for (let i = 0; i < n; i++) {
    const px = x + r() * w, py = y + r() * h, l = len * (0.55 + r() * 0.8), c = (r() - 0.5) * bend;
    d += `M${f(px)} ${f(py)}q${f((dx * l) / 2 - dy * c)} ${f((dy * l) / 2 + dx * c)} ${f(dx * l)} ${f(dy * l)}`;
  }
  return d;
}

/** Long, gently wandering lines: wood grain or floorboards. */
function grain(x: number, y: number, w: number, h: number, rows: number, seed: number) {
  const r = rand(seed);
  let d = '';
  for (let i = 0; i < rows; i++) {
    let px = x + r() * w * 0.4;
    let py = y + ((i + r()) * h) / rows;
    const end = Math.min(x + w, px + w * (0.3 + r() * 0.7));
    d += `M${f(px)} ${f(py)}`;
    while (px < end) {
      const s = 8 + r() * 22, dy = (r() - 0.5) * 1.6;
      d += `q${f(s / 2)} ${f(dy * 1.5)} ${f(s)} ${f(dy)}`;
      px += s;
      py += dy;
    }
  }
  return d;
}

/** Fold lines for the left curtain (the right one is a mirror image). */
function folds(n: number, seed: number) {
  const r = rand(seed);
  let d = '';
  for (let i = 0; i < n; i++) {
    const t = (i + 0.5 + (r() - 0.5) * 0.5) / n;
    const xt = 268 + t * 66, xm = 270 + t * 26, xb = 262 + t * 50 + (r() - 0.5) * 3;
    const top = 26 + r() * 10, bot = 214 - r() * 30 * (t > 0.3 && t < 0.7 ? 0 : 1);
    d += `M${f(xt)} ${f(top)}C${f(xt + (xm - xt) * 0.2)} 72 ${f(xm + (xt - xm) * 0.3)} 110 ${f(xm)} 132C${f(xm)} 160 ${f(xb)} 186 ${f(xb)} ${f(bot)}`;
  }
  return d;
}

/** Twenty dartboard wedges, alternating. */
function wedges(r0: number, r1: number, odd: boolean) {
  let d = '';
  for (let i = odd ? 1 : 0; i < 20; i += 2) {
    const a0 = ((i * 18 - 9 - 90) * Math.PI) / 180, a1 = a0 + (18 * Math.PI) / 180;
    const p = (rr: number, a: number) => `${f(Math.cos(a) * rr)} ${f(Math.sin(a) * rr)}`;
    d += `M${p(r0, a0)}L${p(r1, a0)}A${r1} ${r1} 0 0 1 ${p(r1, a1)}L${p(r0, a1)}A${r0} ${r0} 0 0 0 ${p(r0, a0)}Z`;
  }
  return d;
}

const SCALLOPS = Array.from({ length: 11 }, (_, i) => `Q${258 + i * 20 + 10} ${i % 2 ? 40 : 44} ${258 + (i + 1) * 20} 32`).join('');

const PELMET = `M258 10 H478 V32${Array.from({ length: 11 }, (_, i) => `Q${478 - i * 20 - 10} ${i % 2 ? 40 : 44} ${478 - (i + 1) * 20} 32`).join('')}Z`;

const ART = {
  wallTex: strokes(-10, 22, 820, 190, 900, 92, 7, 11, 1.2),
  wallTexLight: strokes(-10, 22, 820, 190, 300, 88, 5, 12, 1),
  railShade: strokes(-10, 22, 820, 14, 380, 62, 6, 13, 0.6),
  cornerShade: strokes(-10, 22, 70, 190, 160, 75, 9, 14, 1) + strokes(600, 22, 70, 80, 70, 75, 8, 15, 1),
  wainGrain: grain(-10, 214, 820, 74, 46, 21),
  wainGrainLight: grain(-10, 214, 820, 74, 18, 22),
  dadoShade: strokes(-10, 213, 820, 6, 260, 70, 5, 23, 0.4),
  floorGrain: grain(-10, 298, 820, 26, 16, 24),
  curtainFolds: folds(15, 31),
  curtainLight: folds(7, 32),
  curtainNap: strokes(262, 30, 70, 184, 160, 84, 6, 33, 1.5),
  fringe: strokes(258, 33, 220, 8, 170, 88, 7, 34, 0.3),
  frameHatch: strokes(0, 0, 92, 7, 46, 90, 5, 41, 0.3) + strokes(0, 105, 92, 7, 46, 90, 5, 42, 0.3) +
    strokes(0, 7, 7, 98, 46, 0, 5, 43, 0.3) + strokes(85, 7, 7, 98, 46, 0, 5, 44, 0.3),
  canvasCrackle: strokes(9, 9, 74, 94, 70, 30, 6, 45, 3),
  headFeathers: strokes(32, 27, 28, 28, 70, 120, 3.4, 46, 1.5),
  coatHatch: strokes(16, 78, 62, 26, 90, 105, 6, 47, 1),
  marbleVeins: strokes(488, 170, 154, 120, 34, 112, 22, 51, 10) + strokes(488, 170, 154, 120, 50, 70, 7, 55, 3),
  surroundShade: strokes(612, 170, 30, 120, 90, 100, 8, 52, 1) + strokes(486, 168, 156, 8, 110, 70, 5, 53, 0.4),
  sootHatch: strokes(522, 210, 86, 60, 120, 80, 8, 54, 2),
  shelfGrain: grain(668, 104, 106, 196, 26, 61),
  shelfBackShade: strokes(668, 104, 106, 196, 260, 95, 9, 62, 1),
  sillGrain: grain(308, 200, 120, 7, 4, 63),
  mantelGrain: grain(474, 158, 182, 10, 5, 64),
  clothStrokes: strokes(-10, -10, 820, 30, 260, 90, 6, 65, 0.8),
};

/** Book spines: [x, width, height, colour]. */
const BOOKS_TOP: [number, number, number, string][] = [
  [8, 11, 42, '#6e2a31'], [19, 9, 46, '#3d6a63'], [28, 12, 38, '#8a6a34'], [40, 10, 44, '#45405a'],
  [50, 8, 40, '#5b3f5f'], [58, 11, 45, '#6e2a31'],
];
const BOOKS_LOW: [number, number, number, string][] = [
  [8, 12, 34, '#3d6a63'], [20, 10, 38, '#6e2a31'], [30, 9, 32, '#7a6236'], [39, 12, 37, '#45405a'],
];

/** A Victorian games room on a wet evening: a rain-streaked window, a gas lamp, a dartboard nobody can hit,
 * a crooked portrait of a stern pigeon ancestor over a fire that has given up, and a great deal of dust. */
export function HeroScene({ time = timeOfDay() }: { time?: TimeOfDay }) {
  const [s1, s2] = SKY[time];
  const lit = time !== 'day';
  // the same lightning as the house pictures, seen through the window and faintly on the walls
  const glassFlash = useRef<SVGRectElement>(null);
  const roomFlash = useRef<SVGRectElement>(null);
  useStormFlash([[glassFlash, 0.55], [roomFlash, 0.07]]);
  const curtain = (
    <g>
      <path d="M268 26 H334 C326 70 300 110 296 132 C302 160 310 190 312 214 H262 C266 180 270 150 270 132 C266 100 266 60 268 26 Z" fill="url(#hs-velvet)" />
      <path d={ART.curtainNap} stroke="#1c0f0e" stroke-width="0.5" opacity="0.35" fill="none" />
      <path d={ART.curtainFolds} stroke={INK} stroke-width="1" opacity="0.6" fill="none" />
      <path d={ART.curtainLight} stroke="#b4626a" stroke-width="0.8" opacity="0.45" fill="none" transform="translate(2.4 0)" />
      <path d="M268 26 H334 C326 70 300 110 296 132 C302 160 310 190 312 214 H262 C266 180 270 150 270 132 C266 100 266 60 268 26 Z" fill="none" stroke={INK} stroke-width="1.5" />
      {/* brass tie-back and tassel */}
      <path d="M266 128 Q284 136 300 128 L300 134 Q284 142 266 134 Z" fill="#b8923f" stroke={INK} stroke-width="0.9" />
      <path d="M270 134 q-2 6 1 10 l-3 14 h8 l-3 -14 q3 -4 1 -10 Z" fill="#a8843a" stroke={INK} stroke-width="0.8" />
      <path d="M269 150 v8 M271 150 v8 M273 150 v8 M275 150 v8" stroke={INK} stroke-width="0.4" />
    </g>
  );
  return (
    <svg class="hero-scene" viewBox="0 0 800 320" preserveAspectRatio="xMidYMid slice" aria-hidden="true">
      <defs>
        {/* the pen: a slight, slow wobble on every ink line */}
        <filter id="hs-ink" filterUnits="userSpaceOnUse" x="-12" y="-12" width="824" height="344" color-interpolation-filters="sRGB">
          <feTurbulence type="fractalNoise" baseFrequency="0.045" numOctaves="2" seed="4" result="n" />
          <feDisplacementMap in="SourceGraphic" in2="n" scale="2.2" xChannelSelector="R" yChannelSelector="B" />
        </filter>
        {/* fibrous paper and a mottled, aged wash, multiplied over everything */}
        <filter id="hs-grain" filterUnits="userSpaceOnUse" x="0" y="0" width="800" height="320" color-interpolation-filters="sRGB">
          <feTurbulence type="fractalNoise" baseFrequency="0.8 0.36" numOctaves="2" seed="7" result="fib" />
          <feColorMatrix in="fib" type="matrix" values="0 0 0 0 0.36  0 0 0 0 0.26  0 0 0 0 0.18  1.25 0 0 0 -0.58" result="fibA" />
          <feTurbulence type="fractalNoise" baseFrequency="0.014" numOctaves="3" seed="11" result="mot" />
          <feColorMatrix in="mot" type="matrix" values="0 0 0 0 0.55  0 0 0 0 0.42  0 0 0 0 0.28  0 1.5 0 0 -0.52" result="motA" />
          <feMerge>
            <feMergeNode in="motA" />
            <feMergeNode in="fibA" />
          </feMerge>
        </filter>

        <pattern id="hs-paper" width="40" height="56" patternUnits="userSpaceOnUse">
          <rect width="40" height="56" fill="#505c56" />
          <rect width="9" height="56" fill="#5b675e" />
          <path d="M0.4 0 V56 M8.6 0 V56" stroke={INK} stroke-width="0.6" opacity="0.4" />
          <path d="M4.5 0 V56" stroke="#a9a68f" stroke-width="0.4" opacity="0.25" stroke-dasharray="3 2" />
          <g transform="translate(25 10)">
            <path d="M0 0 c5 5 7 11 2 16 c4 1 7 4 7 8 c-4 0 -7 -2 -8 -5 l-1 9 l-1 -9 c-1 3 -4 5 -8 5 c0 -4 3 -7 7 -8 c-5 -5 -3 -11 2 -16 Z"
              fill="#3f4945" stroke={INK} stroke-width="0.6" stroke-opacity="0.75" />
            <path d="M0 3 V15 M-2 6 q2 2 0 7 M2 6 q-2 2 0 7 M-6 22 q2 -2 5 -2 M6 22 q-2 -2 -5 -2" stroke="#cfc6a8" stroke-width="0.5" fill="none" opacity="0.5" />
            <circle cy="32" r="1.3" fill="#c9c2a8" opacity="0.25" />
            <path d="M-4 38 q4 -3 8 0 q-4 3 -8 0 Z" fill="none" stroke={INK} stroke-width="0.45" opacity="0.45" />
          </g>
        </pattern>
        <pattern id="hs-rain" width="14" height="44" patternUnits="userSpaceOnUse">
          <path d="M10 0 L6 16 M4 22 L1 34" stroke="#dfe6ea" stroke-width="0.8" opacity="0.45" />
        </pattern>
        <linearGradient id="hs-sky" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stop-color={s1} />
          <stop offset="1" stop-color={s2} />
        </linearGradient>
        <linearGradient id="hs-wallshade" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stop-color="#140c09" stop-opacity="0.55" />
          <stop offset="0.35" stop-color="#140c09" stop-opacity="0.05" />
          <stop offset="0.85" stop-color="#140c09" stop-opacity="0.12" />
          <stop offset="1" stop-color="#140c09" stop-opacity="0.4" />
        </linearGradient>
        <linearGradient id="hs-wood" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stop-color="#5a3b27" />
          <stop offset="1" stop-color="#321f14" />
        </linearGradient>
        <linearGradient id="hs-wood2" x1="0" y1="0" x2="1" y2="0">
          <stop offset="0" stop-color="#3a2618" />
          <stop offset="0.4" stop-color="#4e3423" />
          <stop offset="1" stop-color="#2a1a11" />
        </linearGradient>
        <linearGradient id="hs-velvet" x1="0" y1="0" x2="1" y2="0" gradientUnits="userSpaceOnUse" gradientTransform="translate(262 0) scale(72 1)">
          <stop offset="0" stop-color="#4a1b21" />
          <stop offset="0.3" stop-color="#7a2e35" />
          <stop offset="0.55" stop-color="#5e2229" />
          <stop offset="0.8" stop-color="#83363d" />
          <stop offset="1" stop-color="#4a1b21" />
        </linearGradient>
        <linearGradient id="hs-brass" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stop-color="#d1ad5c" />
          <stop offset="0.45" stop-color="#b8923f" />
          <stop offset="1" stop-color="#6e5222" />
        </linearGradient>
        <radialGradient id="hs-canvas" cx="0.45" cy="0.4" r="0.7">
          <stop offset="0" stop-color="#5a5440" />
          <stop offset="1" stop-color="#211d16" />
        </radialGradient>
        <linearGradient id="hs-iris" x1="0" y1="0" x2="0.3" y2="1">
          <stop offset="0" stop-color="#8c8892" />
          <stop offset="0.35" stop-color="#4f9384" />
          <stop offset="0.75" stop-color="#6f4f80" />
          <stop offset="1" stop-color="#4c3a5c" />
        </linearGradient>
        <radialGradient id="hs-head" cx="0.38" cy="0.32" r="0.75">
          <stop offset="0" stop-color="#aaa6ad" />
          <stop offset="0.6" stop-color="#85808b" />
          <stop offset="1" stop-color="#5b5662" />
        </radialGradient>
        <linearGradient id="hs-marble" x1="0" y1="0" x2="1" y2="0">
          <stop offset="0" stop-color="#857c70" />
          <stop offset="0.35" stop-color="#a69c8c" />
          <stop offset="1" stop-color="#635a50" />
        </linearGradient>
        <linearGradient id="hs-shade" x1="0" y1="0" x2="1" y2="0">
          <stop offset="0" stop-color="#d8cfbd" stop-opacity="0.55" />
          <stop offset="1" stop-color="#e6c88c" stop-opacity="0.3" />
        </linearGradient>
        <radialGradient id="hs-glow" cx="0.5" cy="0.5" r="0.5">
          <stop offset="0" stop-color="#f2c97a" stop-opacity="0.6" />
          <stop offset="0.35" stop-color="#d9a35a" stop-opacity="0.2" />
          <stop offset="1" stop-color="#d9a35a" stop-opacity="0" />
        </radialGradient>
        <radialGradient id="hs-ember" cx="0.5" cy="0.5" r="0.5">
          <stop offset="0" stop-color="#e06a30" stop-opacity="0.6" />
          <stop offset="0.5" stop-color="#a33a22" stop-opacity="0.12" />
          <stop offset="1" stop-color="#a33a22" stop-opacity="0" />
        </radialGradient>
        <radialGradient id="hs-gloom" cx="90" cy="330" r="360" gradientUnits="userSpaceOnUse">
          <stop offset="0" stop-color="#0d0705" stop-opacity="0.72" />
          <stop offset="0.55" stop-color="#0d0705" stop-opacity="0.38" />
          <stop offset="1" stop-color="#0d0705" stop-opacity="0" />
        </radialGradient>
        <radialGradient id="hs-vignette" cx="0.5" cy="0.45" r="0.75">
          <stop offset="0.5" stop-color="#120a06" stop-opacity="0" />
          <stop offset="1" stop-color="#120a06" stop-opacity="0.7" />
        </radialGradient>
        <clipPath id="hs-glass">
          <path d="M320 200 V88 Q320 58 368 38 Q416 58 416 88 V200 Z" />
        </clipPath>
      </defs>

      {/* ===== through the window: sky, rooftops, rain (drawn first, the wall has a hole for it) ===== */}
      <g clip-path="url(#hs-glass)">
        <rect x="310" y="30" width="116" height="180" fill="url(#hs-sky)" />
        <path d="M318 74 q20 -6 40 -2 q18 4 40 -3 M330 96 q24 -5 50 1 q14 3 34 -2" stroke="#e8e4d6" stroke-width="3" fill="none" opacity="0.08" stroke-linecap="round" />
        {time === 'night' && <circle cx="396" cy="80" r="7" fill="#d8d2bd" opacity="0.55" />}
        <path d="M316 204 V170 l8 -6 v-12 h6 v8 l12 -9 12 10 v-14 l10 -5 v-11 h7 v18 l14 6 V156 h8 v-9 h5 v9 l10 8 V204 Z" fill="#1c1a20" opacity="0.6" />
        {lit && <rect x="346" y="176" width="4" height="5" fill="#e3b062" opacity="0.7" />}
        <rect class="hero-rain" x="300" y="-30" width="136" height="260" fill="url(#hs-rain)" />
        <rect ref={glassFlash} x="310" y="30" width="116" height="180" fill="#e6ecf4" opacity="0" />
        <path d="M338 92 q2 18 -1 36 q-2 14 1 28 M392 110 q-2 16 1 30 q2 12 -1 26 M362 70 q1 10 0 18" stroke="#eef2f2" stroke-width="1.1" fill="none" opacity="0.35" />
        <g fill="#eef2f2" opacity="0.4">
          <circle cx="337" cy="156" r="1.3" /><circle cx="392" cy="166" r="1.2" /><circle cx="374" cy="128" r="0.9" /><circle cx="350" cy="140" r="0.8" />
        </g>
      </g>

      {/* ===== the room, inked: one displacement pass over every static line ===== */}
      <g filter="url(#hs-ink)">
        {/* faded damask wallpaper with a hole for the window */}
        <path fill-rule="evenodd" fill="url(#hs-paper)" d="M-12 -12 H812 V216 H-12 Z M320 200 V88 Q320 58 368 38 Q416 58 416 88 V200 Z" />
        <path d={ART.wallTex} stroke={INK} stroke-width="0.45" opacity="0.28" fill="none" />
        <path d={ART.wallTexLight} stroke="#c9c2a8" stroke-width="0.4" opacity="0.14" fill="none" />
        <rect x="-12" y="-12" width="824" height="226" fill="url(#hs-wallshade)" />
        <path d={ART.cornerShade} stroke={INK} stroke-width="0.6" opacity="0.4" fill="none" />
        {/* water stain, from a leak everyone agrees not to mention */}
        <path d="M444 24 q18 -4 30 6 q10 12 -2 22 q-6 10 -18 6 q-16 -2 -16 -16 q0 -14 6 -18 Z" fill="#7a5c38" opacity="0.14" stroke="#3a2a1a" stroke-width="0.7" stroke-opacity="0.3" />

        {/* frieze and picture rail */}
        <rect x="-12" y="-12" width="824" height="28" fill="#2c221e" />
        <path d={ART.clothStrokes} stroke="#120a08" stroke-width="0.5" opacity="0.5" fill="none" />
        <rect x="-12" y="15" width="824" height="7" fill="#5a3e28" stroke={INK} stroke-width="1.2" />
        <path d="M-12 16.6 H812" stroke="#9a7a52" stroke-width="0.7" opacity="0.6" />
        <path d={ART.railShade} stroke={INK} stroke-width="0.5" opacity="0.45" fill="none" />

        {/* peeling wallpaper by the bookcase */}
        <path d="M638 53 L657 53 L655 82 Z" fill="#6f665a" opacity="0.8" />
        <path d="M638 53 L657 53 Q646 60 650 76 Q640 70 638 53 Z" fill="#d3c8ae" stroke={INK} stroke-width="0.8" />
        <path d="M641 57 q4 6 7 14 M645 55 q3 6 5 12" stroke={INK} stroke-width="0.4" opacity="0.5" fill="none" />

        {/* cobweb in the corner (no one has dusted since 1887) */}
        <g stroke="#cbc2b0" stroke-width="0.55" fill="none" opacity="0.55">
          <path d="M0 22 L78 22 M0 22 L0 104 M0 22 L64 72 M0 22 L34 96 M0 22 L76 46 M0 22 L14 100" />
          <path d="M14 22 Q12 27 0 30 M28 22 Q24 34 0 42 M44 22 Q38 46 0 56 M60 22 Q54 60 0 72 M74 22 Q68 74 0 90" />
          <path d="M20 22 q-2 8 -10 12 M50 22 q-6 22 -26 34" opacity="0.6" />
        </g>
        <path d="M66 22 V72" stroke="#cbc2b0" stroke-width="0.4" opacity="0.5" />
        <g transform="translate(66 75)">
          <ellipse rx="2.6" ry="3.2" fill={INK} />
          <path d="M-2 -1 l-4 -3 M-2 1 l-5 0 M-2 2 l-4 4 M2 -1 l4 -3 M2 1 l5 0 M2 2 l4 4" stroke={INK} stroke-width="0.6" />
        </g>

        {/* a dartboard nobody has ever hit; the wall has fared worse */}
        <g transform="translate(148 92)">
          <circle cx="3" cy="4" r="26" fill="#0e0806" opacity="0.35" />
          <circle r="25" fill="#2a1e17" stroke={INK} stroke-width="1.4" />
          <path d={strokes(-25, -25, 50, 50, 60, 45, 4, 71, 0.5)} stroke="#120a08" stroke-width="0.5" opacity="0.6" />
          <circle r="19" fill="#241914" />
          <path d={wedges(0, 19, false)} fill="#d6ccb2" />
          <path d={wedges(16.5, 19, false)} fill="#7a2e35" />
          <path d={wedges(16.5, 19, true)} fill="#3f6e62" />
          <path d={wedges(9.5, 11.5, false)} fill="#7a2e35" />
          <path d={wedges(9.5, 11.5, true)} fill="#3f6e62" />
          <circle r="19" fill="none" stroke="#a8915a" stroke-width="0.5" />
          <circle r="11.5" fill="none" stroke="#a8915a" stroke-width="0.4" />
          <circle r="3.2" fill="#3f6e62" stroke={INK} stroke-width="0.5" />
          <circle r="1.4" fill="#7a2e35" />
          <circle r="25" fill="none" stroke="#5a4232" stroke-width="0.8" opacity="0.7" />
          <path d="M-19 -2 a19 19 0 0 1 12 -16" stroke="#efe6cf" stroke-width="0.8" fill="none" opacity="0.35" />
        </g>
        <g fill="#140c09" opacity="0.8">
          <circle cx="114" cy="62" r="0.9" /><circle cx="186" cy="118" r="0.8" /><circle cx="122" cy="128" r="1" /><circle cx="181" cy="70" r="0.8" />
          <circle cx="104" cy="96" r="0.9" /><circle cx="196" cy="94" r="0.7" /><circle cx="160" cy="132" r="0.8" />
        </g>
        {[[188, 58, 200], [112, 136, 150], [178, 20, 215]].map(([x, y, a]) => (
          <g transform={`translate(${x} ${y}) rotate(${a})`}>
            <path d="M0 0 L5 0" stroke="#8e8a84" stroke-width="0.8" />
            <path d="M5 -1.3 H14 V1.3 H5 Z" fill="#b8923f" stroke={INK} stroke-width="0.6" />
            <path d="M14 0 H18" stroke={INK} stroke-width="0.8" />
            <path d="M17 0 L24 -5 L25 0 Z M17 0 L24 5 L25 0 Z" fill="#7a2e35" stroke={INK} stroke-width="0.5" />
          </g>
        ))}

        {/* wainscot panelling, dado rail, skirting */}
        <rect x="-12" y="210" width="824" height="90" fill="url(#hs-wood)" />
        <path d={ART.wainGrain} stroke="#170d08" stroke-width="0.6" opacity="0.55" fill="none" />
        <path d={ART.wainGrainLight} stroke="#8a6644" stroke-width="0.5" opacity="0.3" fill="none" />
        {Array.from({ length: 9 }, (_, i) => (
          <g transform={`translate(${i * 92 + 12} 222)`}>
            <rect width="76" height="60" fill="#3c281b" fill-opacity="0.55" stroke={INK} stroke-width="1.6" />
            <rect x="6" y="6" width="64" height="48" fill="#4a3322" fill-opacity="0.4" stroke={INK} stroke-width="0.9" />
            <path d="M1.6 58.4 V1.6 H74.4" stroke="#8a6a48" stroke-width="0.9" fill="none" opacity="0.55" />
            <path d="M6.8 53.2 H69.2 V6.8" stroke="#140b07" stroke-width="1.6" fill="none" opacity="0.65" />
            <path d="M1 1 L6 6 M75 1 L70 6 M1 59 L6 54 M75 59 L70 54" stroke={INK} stroke-width="0.6" />
          </g>
        ))}
        <rect x="-12" y="204" width="824" height="9" fill="#5a3e28" stroke={INK} stroke-width="1.2" />
        <path d="M-12 205.6 H812" stroke="#a07c52" stroke-width="0.7" opacity="0.6" />
        <path d={ART.dadoShade} stroke={INK} stroke-width="0.5" opacity="0.5" fill="none" />
        <rect x="-12" y="288" width="824" height="10" fill="#2e1e14" stroke={INK} stroke-width="1.2" />
        <path d="M-12 289.6 H812" stroke="#7a5a3e" stroke-width="0.6" opacity="0.5" />
        <rect x="-12" y="298" width="824" height="34" fill="#1d130d" />
        <path d={ART.floorGrain} stroke="#4a3222" stroke-width="0.5" opacity="0.5" fill="none" />
        <path d="M-12 306 H812 M-12 315 H812 M84 298 V306 M260 306 V315 M430 298 V306 M690 306 V315" stroke="#0c0705" stroke-width="0.9" />

        {/* fireplace: marble surround, cast-iron insert, a fire that has quite given up */}
        <g>
          <path d="M486 168 H644 V292 H486 Z" fill="url(#hs-marble)" stroke={INK} stroke-width="1.6" />
          <path d={ART.marbleVeins} stroke="#3e3630" stroke-width="0.6" opacity="0.5" fill="none" />
          <path d={ART.surroundShade} stroke={INK} stroke-width="0.55" opacity="0.5" fill="none" />
          <path d="M498 176 H632 V292 M498 176 V292" stroke={INK} stroke-width="0.8" fill="none" opacity="0.7" />
          <path d="M512 292 V230 Q512 202 565 198 Q618 202 618 230 V292 Z" fill="#2a2320" stroke={INK} stroke-width="1.4" />
          <path d="M516 292 V231 Q516 206 565 202 Q614 206 614 231 V292" fill="none" stroke="#8c6c32" stroke-width="0.8" opacity="0.8" />
          <path d="M522 292 V234 Q522 212 565 210 Q608 212 608 234 V292 Z" fill="#110a08" stroke={INK} stroke-width="1" />
          <path d={ART.sootHatch} stroke="#3a2c26" stroke-width="0.5" opacity="0.6" fill="none" />
          <g transform="translate(0 -5)">
          <ellipse cx="565" cy="284" rx="40" ry="16" fill="url(#hs-ember)" />
          {/* coals, one of them sulking */}
          <path d="M538 286 q2 -8 10 -8 q4 -6 12 -3 q6 -5 13 -1 q8 -2 11 5 q8 1 8 7 Z" fill="#2e211c" stroke={INK} stroke-width="0.9" />
          <path d="M546 282 q3 -2 5 1 M558 278 q4 1 6 -1 M570 279 q3 3 7 2 M582 283 q2 -2 5 0 M552 286 q4 -2 8 0" stroke="#d8662e" stroke-width="1.1" fill="none" opacity="0.95" />
          <path d="M560 284 q3 -1 5 0 M574 285 q2 -1 4 0" stroke="#f0a456" stroke-width="0.9" fill="none" opacity="0.9" />
          <g transform="translate(566 279)">
            <path d="M-6 3 q0 -7 6 -7 q6 0 6 7 Z" fill="#3a2a22" stroke={INK} stroke-width="0.7" />
            <path d="M-3.4 -0.4 q1.2 -0.8 2.4 0 M1 -0.4 q1.2 -0.8 2.4 0" stroke="#e8964a" stroke-width="0.7" fill="none" />
            <path d="M-3.6 -1.6 l2.6 0.6 M3.6 -1.6 l-2.6 0.6" stroke={INK} stroke-width="0.5" />
          </g>
          <path d="M534 290 H596 M538 290 V272 M550 290 V270 M562 290 V269 M574 290 V269 M586 290 V270 M594 290 V272 M534 274 Q565 266 598 274" stroke="#4a3a30" stroke-width="1.6" fill="none" />
          <path d="M565 270 q-6 -8 0 -14 q6 -6 -1 -14 q-5 -6 2 -12" stroke="#8a847c" stroke-width="0.8" fill="none" opacity="0.3" />
          </g>
          <rect x="474" y="292" width="182" height="8" fill="#56514c" stroke={INK} stroke-width="1.2" />
          <path d="M478 294 h40 M540 296 h50 M610 294 h40" stroke="#2a2420" stroke-width="0.5" opacity="0.6" />
          {/* mantel shelf with corbels */}
          <path d="M474 158 H656 V168 H474 Z" fill="#4c3222" stroke={INK} stroke-width="1.4" />
          <path d={ART.mantelGrain} stroke="#170d08" stroke-width="0.5" opacity="0.6" fill="none" />
          <path d="M474 159.6 H656" stroke="#a07c52" stroke-width="0.7" opacity="0.6" />
          <path d="M488 168 v8 q0 6 8 6 v-14 Z M642 168 v8 q0 6 -8 6 v-14 Z" fill="#3c281b" stroke={INK} stroke-width="0.9" />
          <path d="M486 168 H644" stroke="#0e0806" stroke-width="2" opacity="0.6" />
        </g>

        {/* a crooked portrait of Great-Grandpapa, who did not approve of games */}
        <path d="M544 21 L566 10 L590 21" stroke={INK} stroke-width="0.7" fill="none" />
        <circle cx="566" cy="10" r="1.4" fill="#b8923f" stroke={INK} stroke-width="0.5" />
        <g transform="translate(521 36) rotate(-6 46 56)">
          <rect x="4" y="5" width="92" height="112" fill="#0d0705" opacity="0.35" />
          <rect width="92" height="112" rx="2" fill="url(#hs-brass)" stroke={INK} stroke-width="1.6" />
          <path d={ART.frameHatch} stroke="#4a3412" stroke-width="0.5" opacity="0.7" />
          <rect x="4.5" y="4.5" width="83" height="103" fill="none" stroke={INK} stroke-width="0.7" />
          <path d="M3 3 l6 6 M89 3 l-6 6 M3 109 l6 -6 M89 109 l-6 -6" stroke={INK} stroke-width="0.6" />
          <g fill="#e2c57a" opacity="0.7"><circle cx="4" cy="4" r="1.6" /><circle cx="88" cy="4" r="1.6" /><circle cx="4" cy="108" r="1.6" /><circle cx="88" cy="108" r="1.6" /></g>
          <rect x="9" y="9" width="74" height="94" fill="url(#hs-canvas)" stroke={INK} stroke-width="1.1" />
          {/* coat, epaulettes, medal */}
          <path d="M14 103 C15 85 24 77 34 74 L58 74 C68 77 77 85 78 103 Z" fill="#37334b" stroke={INK} stroke-width="1" />
          <path d={ART.coatHatch} stroke="#17131f" stroke-width="0.5" opacity="0.7" fill="none" />
          <path d="M46 80 V103 M40 78 L46 88 L52 78" stroke={INK} stroke-width="0.7" fill="none" />
          <circle cx="46" cy="92" r="1.2" fill="#c9a24e" /><circle cx="46" cy="98" r="1.2" fill="#c9a24e" />
          <ellipse cx="25" cy="80" rx="9" ry="3.6" fill="#b8923f" stroke={INK} stroke-width="0.7" transform="rotate(-18 25 80)" />
          <ellipse cx="67" cy="80" rx="9" ry="3.6" fill="#b8923f" stroke={INK} stroke-width="0.7" transform="rotate(18 67 80)" />
          <path d="M17 83 v5 M19 84 v5 M21 84 v5 M23 85 v5 M25 85 v5 M27 85 v4 M65 85 v4 M67 85 v5 M69 85 v5 M71 84 v5 M73 84 v5 M75 83 v5" stroke="#8c6c32" stroke-width="0.7" />
          <path d="M57 84 h5 l-1 5 h-3 Z" fill="#7a2e35" stroke={INK} stroke-width="0.4" />
          <circle cx="59.5" cy="91.5" r="2.4" fill="#c9a24e" stroke={INK} stroke-width="0.5" />
          {/* iridescent neck and a stiff white stock */}
          <path d="M33 50 C30 60 29 68 31 76 L61 76 C63 68 62 58 59 50 Z" fill="url(#hs-iris)" stroke={INK} stroke-width="0.9" />
          <path d={strokes(31, 52, 30, 22, 46, 70, 3, 48, 1.4)} stroke="#2a3a40" stroke-width="0.45" opacity="0.6" fill="none" />
          <path d={strokes(31, 54, 28, 18, 18, 75, 2.6, 49, 1)} stroke="#9ed0bd" stroke-width="0.45" opacity="0.5" fill="none" />
          <path d="M35 72 Q46 78 57 72 L56 79 Q46 84 36 79 Z" fill="#e2d9c3" stroke={INK} stroke-width="0.7" />
          {/* head, stern */}
          <ellipse cx="46" cy="41" rx="15" ry="16" fill="url(#hs-head)" stroke={INK} stroke-width="1" />
          <path d={ART.headFeathers} stroke="#4c4752" stroke-width="0.45" opacity="0.55" fill="none" />
          <path d="M42 27 q8 -2 12 4" stroke="#e4e0dc" stroke-width="0.8" fill="none" opacity="0.4" />
          <path d="M57 46 q7 4 6 12 q-4 -5 -8 -5" fill="#77727c" stroke={INK} stroke-width="0.6" />
          <path d="M33.6 39.4 q-3.4 -1 -4.4 2 q2 1.4 4.6 0.4 Z" fill="#d9d1c0" stroke={INK} stroke-width="0.5" />
          <path d="M31 42 L21.5 48 L31.6 46.4 Z" fill="#4a4448" stroke={INK} stroke-width="0.7" />
          <circle cx="39" cy="38.6" r="3.2" fill="#d27e2c" stroke={INK} stroke-width="0.7" />
          <circle cx="38.6" cy="38.9" r="1.4" fill={INK} />
          <path d="M35.5 38.3 Q39 35 42.4 38.1 L42.3 38.9 Q39 37.2 35.6 39.1 Z" fill="#7d7884" stroke={INK} stroke-width="0.5" />
          <path d="M45 33 L34 36.6" stroke={INK} stroke-width="1.4" stroke-linecap="round" />
          <path d="M41 45 q2 2 5 1" stroke={INK} stroke-width="0.5" fill="none" />
          <path d={ART.canvasCrackle} stroke="#0d0907" stroke-width="0.3" opacity="0.35" fill="none" />
          <rect x="35" y="104.5" width="22" height="5" fill="#d1b268" stroke={INK} stroke-width="0.5" />
          <path d="M38 107 h16" stroke={INK} stroke-width="0.5" stroke-dasharray="2 1" />
        </g>

        {/* mantel things: a candle, a stopped clock, dice, an abandoned hand of cards */}
        <g>
          <ellipse cx="490" cy="157" rx="7" ry="2" fill="#b8923f" stroke={INK} stroke-width="0.7" />
          <path d="M487 156 q3 -4 1 -10 h4 q-2 6 1 10 Z" fill="#a8843a" stroke={INK} stroke-width="0.6" />
          <path d="M484 146 h12 l-2 -3 h-8 Z" fill="#c9a24e" stroke={INK} stroke-width="0.6" />
          <path d="M486.5 143 V126 q0 -2 2 -2 h3 q2 0 2 2 V143 Z" fill="#e6ddc8" stroke={INK} stroke-width="0.7" />
          <path d="M487 128 q-2 5 0 8 M493 127 q2 6 0 10" stroke="#cbbfa5" stroke-width="1.3" fill="none" />
          <path d="M490 124 V120" stroke={INK} stroke-width="0.8" />
          <g transform="translate(510 151)">
            <rect width="7" height="7" fill="#e2d9c3" stroke={INK} stroke-width="0.6" />
            <circle cx="2" cy="2" r="0.7" fill={INK} /><circle cx="5" cy="5" r="0.7" fill={INK} />
            <rect x="8" y="1.5" width="5.5" height="5.5" fill="#d3c8ae" stroke={INK} stroke-width="0.6" transform="rotate(14 10 4)" />
            <circle cx="10.6" cy="4.4" r="0.6" fill={INK} />
          </g>
          <g transform="translate(594 158)">
            <path d="M0 0 l14 -3 l1 3 Z" fill="#e2d9c3" stroke={INK} stroke-width="0.5" />
            <path d="M3 0 l13 -5 l1 3 Z" fill="#ece3cf" stroke={INK} stroke-width="0.5" />
            <path d="M14 -4 l1.4 0.6" stroke="#7a2e35" stroke-width="1" />
          </g>
          <g transform="translate(634 158)">
            <path d="M-13 0 V-18 Q-13 -30 0 -30 Q13 -30 13 -18 V0 Z" fill="#4e3423" stroke={INK} stroke-width="1" />
            <path d={grain(-12, -28, 24, 28, 6, 81)} stroke="#170d08" stroke-width="0.4" opacity="0.6" fill="none" />
            <circle cy="-17" r="8" fill="#e2d9c3" stroke="#b8923f" stroke-width="1.4" />
            <circle cy="-17" r="8.7" fill="none" stroke={INK} stroke-width="0.5" />
            <path d="M0 -24 v1.4 M7 -17 h-1.4 M0 -10 v-1.4 M-7 -17 h1.4" stroke={INK} stroke-width="0.6" />
            <path d="M0 -17 L-3 -21 M0 -17 L2.6 -14" stroke={INK} stroke-width="0.8" />
            <rect x="-15" y="-2" width="30" height="2.5" fill="#3a2618" stroke={INK} stroke-width="0.6" />
          </g>
        </g>

        {/* bookcase: books, stacked game boxes, a wilted flower under a bell jar */}
        <g transform="translate(662 104)">
          <rect x="-4" y="-8" width="126" height="10" fill="#4e3423" stroke={INK} stroke-width="1.3" />
          <path d="M-4 -6.4 H122" stroke="#a07c52" stroke-width="0.6" opacity="0.6" />
          <rect width="118" height="200" fill="url(#hs-wood2)" stroke={INK} stroke-width="1.8" />
          <rect x="6" y="2" width="106" height="196" fill="#1c120c" stroke={INK} stroke-width="0.8" />
        </g>
        <path d={ART.shelfGrain} stroke="#3a2618" stroke-width="0.5" opacity="0.7" fill="none" />
        <path d={ART.shelfBackShade} stroke="#0a0604" stroke-width="0.5" opacity="0.55" fill="none" />
        <g transform="translate(662 104)">
          {BOOKS_TOP.map(([x, w, h, c]) => (
            <g>
              <rect x={x} y={56 - h} width={w} height={h} fill={c} stroke={INK} stroke-width="0.8" />
              <path d={`M${x + w - 2.2} ${57 - h}V56`} stroke="#0d0806" stroke-width="2" opacity="0.35" />
              <path d={`M${x + 1} ${60 - h}h${w - 2}M${x + 1} ${62 - h}h${w - 2}M${x + 1} 51h${w - 2}`} stroke="#c9a24e" stroke-width="0.6" opacity="0.75" />
              <rect x={x + 2} y={64 - h} width={w - 4} height="5" fill="#d3c8ae" opacity="0.35" />
            </g>
          ))}
          <path d="M74 56 L94 20 L104 24 L85 56 Z" fill="#4a3426" stroke={INK} stroke-width="0.8" />
          <path d="M80 50 L97 24 M83 52 L100 25" stroke="#c9a24e" stroke-width="0.5" opacity="0.6" />
          {/* game boxes, lids askew */}
          <rect x="8" y="104" width="50" height="12" fill="#3d6a63" stroke={INK} stroke-width="0.8" />
          <path d="M8 107 h50" stroke={INK} stroke-width="0.5" />
          <rect x="11" y="94" width="44" height="10" fill="#6e2a31" stroke={INK} stroke-width="0.8" />
          <path d="M11 97 h44 M30 99 h8" stroke="#c9a24e" stroke-width="0.5" />
          <rect x="9" y="86" width="40" height="8" fill="#8a6a34" stroke={INK} stroke-width="0.8" transform="rotate(-3 29 90)" />
          <path d="M14 89 h12" stroke={INK} stroke-width="0.5" transform="rotate(-3 29 90)" />
          <g transform="translate(84 116)">
            <rect x="-15" y="-3" width="30" height="3.5" fill="#3d2a1d" stroke={INK} stroke-width="0.7" />
            <path d="M0 -3 V-22 q4 2 6 8" stroke="#5a6a4a" stroke-width="1.2" fill="none" />
            <path d="M6 -14 q4 4 2 8 q-5 -1 -2 -8 Z M-1 -9 q-4 1 -5 4 q4 0 5 -4 Z" fill="#6a4a58" stroke={INK} stroke-width="0.4" />
            <path d="M3 -3 l1 0 M-4 -3 l1.4 0" stroke="#6a4a58" stroke-width="1" />
            <path d="M-13 -3 V-30 Q-13 -45 0 -45 Q13 -45 13 -30 V-3" fill="#c8d2d6" fill-opacity="0.12" stroke="#cbc2b0" stroke-width="0.9" />
            <path d="M-9 -30 q0 -9 6 -11" stroke="#f0ece2" stroke-width="1" fill="none" opacity="0.5" />
          </g>
          {BOOKS_LOW.map(([x, w, h, c]) => (
            <g>
              <rect x={x} y={176 - h} width={w} height={h} fill={c} stroke={INK} stroke-width="0.8" />
              <path d={`M${x + w - 2.2} ${177 - h}V176`} stroke="#0d0806" stroke-width="2" opacity="0.35" />
              <path d={`M${x + 1} ${180 - h}h${w - 2}M${x + 1} 171h${w - 2}`} stroke="#c9a24e" stroke-width="0.6" opacity="0.75" />
            </g>
          ))}
          {/* a chessboard leaning on its side */}
          <g transform="translate(58 176) rotate(-12)">
            <rect y="-42" width="40" height="42" fill="#d3c8ae" stroke={INK} stroke-width="0.8" />
            {Array.from({ length: 16 }, (_, i) => ((i % 4) + Math.floor(i / 4)) % 2 ? null : (
              <rect x={(i % 4) * 10} y={-42 + Math.floor(i / 4) * 10.5} width="10" height="10.5" fill="#2a1c16" opacity="0.85" />
            ))}
            <rect y="-42" width="40" height="42" fill="none" stroke={INK} stroke-width="0.8" />
          </g>
          <path d="M112 178 L94 178 M112 178 L112 196 M112 178 L98 190 M112 178 L104 196 M106 178 q-2 4 6 5 M100 178 q-2 8 12 10" stroke="#cbc2b0" stroke-width="0.45" fill="none" opacity="0.5" />
          {[56, 116, 176].map((y) => (
            <g>
              <rect x="5" y={y} width="108" height="6" fill="#4e3423" stroke={INK} stroke-width="0.9" />
              <path d={`M5 ${y + 1.4}H113`} stroke="#a07c52" stroke-width="0.5" opacity="0.6" />
              <path d={strokes(7, y + 6, 104, 6, 40, 80, 4, y, 0.5)} stroke="#0a0604" stroke-width="0.5" opacity="0.6" />
            </g>
          ))}
        </g>

        {/* window: frame, glazing bars, sill */}
        <g fill="none">
          <path d="M320 200 V88 Q320 58 368 38 Q416 58 416 88 V200 Z" stroke={INK} stroke-width="8" />
          <path d="M320 200 V88 Q320 58 368 38 Q416 58 416 88 V200 Z" stroke="#4a3122" stroke-width="5" />
          <path d="M318.6 200 V88 Q318.6 57 368 36.4" stroke="#9a7a52" stroke-width="0.8" opacity="0.55" />
          <path d="M368 40 V200 M320 112 H416 M320 156 H416" stroke={INK} stroke-width="4" />
          <path d="M368 40 V200 M320 112 H416 M320 156 H416" stroke="#4a3122" stroke-width="2" />
        </g>
        <rect x="306" y="198" width="124" height="8" fill="#5a3e28" stroke={INK} stroke-width="1.2" />
        <path d={ART.sillGrain} stroke="#170d08" stroke-width="0.5" opacity="0.6" fill="none" />
        <path d="M306 199.6 H430" stroke="#a07c52" stroke-width="0.6" opacity="0.6" />

        {/* drooping velvet curtains under a fringed pelmet */}
        {curtain}
        <g transform="translate(736 0) scale(-1 1)">{curtain}</g>
        <path d={PELMET} fill="#6a252c" />
        <path d={strokes(258, 12, 220, 22, 240, 88, 7, 35, 1.2)} stroke="#1c0f0e" stroke-width="0.5" opacity="0.4" fill="none" />
        <path d={`M258 32 ${SCALLOPS}`} stroke="#c9a24e" stroke-width="1.4" fill="none" />
        <path d={ART.fringe} stroke="#b8923f" stroke-width="0.6" opacity="0.85" fill="none" />
        <path d={PELMET} fill="none" stroke={INK} stroke-width="1.3" />
        <path d="M258 14 H478" stroke="#c9a24e" stroke-width="0.8" opacity="0.7" />

        {/* brass gas sconce with a frosted tulip shade */}
        <g>
          <ellipse cx="214" cy="138" rx="5" ry="10" fill="url(#hs-brass)" stroke={INK} stroke-width="1" />
          <path d="M217 136 Q238 138 238 122" stroke={INK} stroke-width="4.4" fill="none" />
          <path d="M217 136 Q238 138 238 122" stroke="#b8923f" stroke-width="2.2" fill="none" />
          <circle cx="224" cy="137.6" r="2" fill="#c9a24e" stroke={INK} stroke-width="0.6" />
          <rect x="231" y="114" width="14" height="7" fill="#b8923f" stroke={INK} stroke-width="1" />
          <path d="M226 114 Q223 100 221 86 Q238 79 255 86 Q253 100 250 114 Q238 118 226 114 Z" fill="url(#hs-shade)" stroke={INK} stroke-width="1.2" />
          <path d="M229 113 Q226 100 225 86.5 M234 115 Q232 100 232 84 M242 115 Q244 100 244 84 M247 113 Q250 100 251 86.5" stroke={INK} stroke-width="0.45" opacity="0.45" fill="none" />
          <path d="M221 86 Q238 92 255 86" stroke={INK} stroke-width="0.7" fill="none" />
        </g>
      </g>

      {/* ===== living light, kept out of the filtered layer ===== */}
      <path class="hero-flame" d="M238 110 q-5 -7 0 -15 q5 8 0 15 Z" fill="#f3d48f" />
      <path class="hero-flame hero-flame--candle" d="M490 120 q-3.6 -5 0 -11 q3.6 6 0 11 Z" fill="#f0c56e" />
      <circle class="hero-glow" cx="238" cy="102" r="160" fill="url(#hs-glow)" />
      <circle class="hero-glow" cx="490" cy="116" r="40" fill="url(#hs-glow)" opacity="0.6" />
      <ellipse class="hero-glow" cx="565" cy="282" rx="70" ry="34" fill="url(#hs-ember)" opacity="0.7" />

      {/* gloom where the company sits, aged paper over everything, a dim edge */}
      <rect width="800" height="320" fill="#d79a5a" opacity="0.22" style={{ mixBlendMode: 'soft-light' }} />
      <rect width="800" height="320" fill="url(#hs-gloom)" />
      <rect ref={roomFlash} width="800" height="320" fill="#dfe6f0" opacity="0" style={{ mixBlendMode: 'screen' }} />
      <rect width="800" height="320" filter="url(#hs-grain)" style={{ mixBlendMode: 'multiply' }} />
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
