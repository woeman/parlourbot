/**
 * Original tile faces, drawn as SVG symbols (viewBox 0 0 60 78) and reused with <use>.
 * Suits: Teacups (claret), Keys (tarnished brass), Quills (iron-gall blue), 1-9 with a big numeral and pips.
 * Weathervanes N/E/S/W, honours Candle/Crow/Moon, four flowers and four seasons.
 */
import { FACE_COUNT, FLOWER0, SEASON0 } from './engine';

const INK = '#221c18';
const SUIT_COL = ['#7b2f36', '#7a5a1e', '#2b3d66'];
const FONT = "'IM Fell English SC', Georgia, serif";

/** small suit icons, centred on 0,0 in a 20x20 box */
function Teacup({ c }: { c: string }) {
  return (
    <g>
      <path d="M-8 -5h14v3a7 7 0 0 1-7 7a7 7 0 0 1-7-7z" fill={c} stroke={INK} stroke-width="1.1" stroke-linejoin="round" />
      <path d="M6 -3.5a3.2 3.2 0 0 1 0 6.4" fill="none" stroke={INK} stroke-width="1.6" />
      <path d="M-10 6.5h18" stroke={INK} stroke-width="1.6" stroke-linecap="round" />
      <path d="M-4 -9c1-1.5-1-2 0-3.5M0 -9c1-1.5-1-2 0-3.5" fill="none" stroke={c} stroke-width="0.9" stroke-linecap="round" opacity="0.7" />
    </g>
  );
}
function Key({ c }: { c: string }) {
  return (
    <g>
      <circle cx="-5" cy="-4" r="4.5" fill="none" stroke={c} stroke-width="2.6" />
      <circle cx="-5" cy="-4" r="4.5" fill="none" stroke={INK} stroke-width="0.6" />
      <path d="M-2 -1l9.5 9.5" stroke={c} stroke-width="2.8" stroke-linecap="round" />
      <path d="M4 5l2.6-2.6M6.6 7.6l2.6-2.6" stroke={c} stroke-width="2.4" stroke-linecap="round" />
    </g>
  );
}
function Quill({ c }: { c: string }) {
  return (
    <g>
      <path d="M8.5 -9.5C1 -8 -5 -1 -6.5 7c4-1 12-6 15-16.5z" fill={c} stroke={INK} stroke-width="0.9" stroke-linejoin="round" />
      <path d="M8 -9L-7.5 9" stroke="#efe6cf" stroke-width="0.9" />
      <path d="M-7.5 9l-2 2" stroke={INK} stroke-width="1.5" stroke-linecap="round" />
    </g>
  );
}
const ICON = [Teacup, Key, Quill];

/** pip centres in the lower part of the face */
const PIPS: [number, number][][] = [
  [[30, 50]],
  [[30, 38], [30, 63]],
  [[17, 37], [30, 50], [43, 63]],
  [[19, 38], [41, 38], [19, 63], [41, 63]],
  [[18, 37], [42, 37], [30, 50], [18, 63], [42, 63]],
  [[19, 36], [41, 36], [19, 50], [41, 50], [19, 64], [41, 64]],
  [[18, 36], [42, 36], [18, 50], [42, 50], [18, 64], [42, 64], [30, 43]],
  [[18, 36], [42, 36], [18, 50], [42, 50], [18, 64], [42, 64], [30, 43], [30, 57]],
  [[16, 36], [30, 36], [44, 36], [16, 50], [30, 50], [44, 50], [16, 64], [30, 64], [44, 64]],
];

function SuitFace({ suit, rank }: { suit: number; rank: number }) {
  const c = SUIT_COL[suit];
  const I = ICON[suit];
  const pips = PIPS[rank - 1];
  const scale = rank === 1 ? 1.9 : rank <= 4 ? 0.95 : rank <= 6 ? 0.8 : 0.66;
  return (
    <g>
      <text x="6" y="25" font-family={FONT} font-weight="700" font-size="25" fill={c} stroke={INK} stroke-width="0.4">{rank}</text>
      <g transform="translate(46 13) scale(0.62)"><I c={c} /></g>
      {pips.map(([x, y]) => <g transform={`translate(${x} ${y}) scale(${scale})`}><I c={c} /></g>)}
    </g>
  );
}

function Weathervane({ dir }: { dir: 'N' | 'E' | 'S' | 'W' }) {
  return (
    <g>
      <text x="30" y="34" text-anchor="middle" font-family={FONT} font-weight="700" font-size="30" fill={INK}>{dir}</text>
      {/* the vane: an arrow on a post with a little crowing cockerel */}
      <g stroke={INK} stroke-linecap="round" fill="none">
        <path d="M30 46v24M25 70h10" stroke-width="1.8" />
        <path d="M14 50h32" stroke-width="1.6" />
        <path d="M46 50l-5-3.5M46 50l-5 3.5" stroke-width="1.6" />
        <path d="M14 50l-2-3.5h5zM14 50l-2 3.5h5z" fill={INK} stroke-width="1" />
      </g>
      <path d="M26 62c0-4 3-6 6-5l2-3 1.5 2.5 2-.5-1.2 2.5c1.5 2 1 5-2 6h-6z" fill="#7b2f36" stroke={INK} stroke-width="0.8" />
    </g>
  );
}

function Candle() {
  return (
    <g>
      <ellipse cx="30" cy="68" rx="15" ry="4" fill="#7a5a1e" stroke={INK} stroke-width="1" />
      <path d="M44 66c4 0 5 4 1 5" fill="none" stroke={INK} stroke-width="1.6" />
      <rect x="23" y="30" width="14" height="37" rx="2" fill="#efe3c4" stroke={INK} stroke-width="1.2" />
      <path d="M26 30v9c0 2 2.5 2 2.5 0v-5" fill="none" stroke="#cdbf9f" stroke-width="1.4" />
      <path d="M30 30v-4" stroke={INK} stroke-width="1.2" />
      <path d="M30 9c5 6 6 10 0 17c-6-7-5-11 0-17z" fill="#d0a03f" stroke="#7a5a1e" stroke-width="1" />
      <path d="M30 15c2 4 2 6 0 9c-2-3-2-5 0-9z" fill="#f6ecd8" />
      <path d="M18 12c-2 3-2 6 0 9M42 12c2 3 2 6 0 9" fill="none" stroke="#d0a03f" stroke-width="0.9" opacity="0.7" />
    </g>
  );
}
function Crow() {
  return (
    <g>
      <path d="M12 70h36" stroke="#5e544b" stroke-width="2.2" stroke-linecap="round" />
      <path
        d="M41 22c-4-2-9 0-10 5l-2 6c-8 2-14 9-15 17l-6 9 9-3c4 4 10 5 16 3l3 11h2l-1-11 2-1 3 12h2l-2-13c5-5 6-13 3-20l1-9 6-2z"
        fill="#1c1816" stroke={INK} stroke-width="0.8" stroke-linejoin="round"
      />
      <circle cx="39" cy="26" r="1.4" fill="#d0a03f" />
      <path d="M22 46c4 3 10 3 14-1" fill="none" stroke="#5e544b" stroke-width="1" />
    </g>
  );
}
function Moon() {
  return (
    <g>
      <path d="M38 14a26 26 0 1 0 0 52a20 20 0 0 1 0-52z" fill="#e4cf91" stroke={INK} stroke-width="1.5" />
      <path d="M38 14a20 20 0 0 0 0 52" fill="none" stroke="#b89a55" stroke-width="1" opacity="0.6" />
      <path d="M20 34c1.5-1.5 4-1.5 5.5 0" fill="none" stroke={INK} stroke-width="1.6" stroke-linecap="round" />
      <path d="M18 48c3 2.5 7 2.5 10 0" fill="none" stroke={INK} stroke-width="1.6" stroke-linecap="round" />
      <circle cx="22.5" cy="38" r="1.4" fill={INK} />
      <g fill="#5a4865"><path d="M48 22l1.3 3 3 1.3-3 1.3-1.3 3-1.3-3-3-1.3 3-1.3z" /><path d="M50 52l1 2.4 2.4 1-2.4 1-1 2.4-1-2.4-2.4-1 2.4-1z" /></g>
    </g>
  );
}
function FlowerFace({ k }: { k: number }) {
  const cols = ['#8e3b42', '#efe6cf', '#6f5486', '#b8683a'];
  const petals = [5, 6, 8, 4][k];
  const c = cols[k];
  const ps = [];
  for (let i = 0; i < petals; i++) {
    const a = (i / petals) * 360;
    ps.push(<ellipse cx="30" cy={k === 2 ? 24 : 25} rx={k === 2 ? 3 : 5.5} ry={k === 2 ? 9 : 8.5} transform={`rotate(${a} 30 34)`} fill={c} stroke={INK} stroke-width="0.9" />);
  }
  return (
    <g>
      <path d="M30 42c0 10-1 18 0 28" stroke="#4d7652" stroke-width="2.2" fill="none" />
      <path d="M30 58c-6-6-12-4-14-1c5 2 10 3 14 1zM30 52c6-6 12-4 14-1c-5 2-10 3-14 1z" fill="#4d7652" stroke={INK} stroke-width="0.7" />
      {ps}
      <circle cx="30" cy="34" r={k === 2 ? 5 : 4} fill={k === 1 ? '#d0a03f' : '#2b2724'} stroke={INK} stroke-width="0.8" />
    </g>
  );
}

function SeasonFace({ k }: { k: number }) {
  if (k === 0)
    return (
      <g>
        <path d="M14 66h32" stroke="#6a4a32" stroke-width="3" stroke-linecap="round" />
        <path d="M30 66V38" stroke="#4d7652" stroke-width="2.4" />
        <path d="M30 44c-10 0-15-8-15-15c9 0 15 6 15 15zM30 38c8-1 14-8 14-16c-9 1-14 8-14 16z" fill="#6e9b6e" stroke={INK} stroke-width="0.9" />
      </g>
    );
  if (k === 1) {
    const rays = [];
    for (let i = 0; i < 12; i++) rays.push(<path d="M30 16v-6" transform={`rotate(${i * 30} 30 40)`} stroke="#b8862b" stroke-width="2.2" stroke-linecap="round" />);
    return (
      <g>
        {rays}
        <circle cx="30" cy="40" r="15" fill="#d0a03f" stroke={INK} stroke-width="1.1" />
        <path d="M24 37h.1M36 37h.1" stroke={INK} stroke-width="2.4" stroke-linecap="round" />
        <path d="M24 46c4-2 8-2 12 0" fill="none" stroke={INK} stroke-width="1.3" stroke-linecap="round" />
      </g>
    );
  }
  if (k === 2)
    return (
      <g>
        <path d="M30 14c10 8 16 18 12 30c-3 8-8 12-12 14c-4-2-9-6-12-14c-4-12 2-22 12-30z" fill="#b8683a" stroke={INK} stroke-width="1.1" />
        <path d="M30 18v52M30 30l-7-5M30 30l7-5M30 40l-9-5M30 40l9-5M30 50l-7-4M30 50l7-4" stroke="#5a2a20" stroke-width="1.1" fill="none" />
      </g>
    );
  const arms = [];
  for (let i = 0; i < 6; i++)
    arms.push(
      <g transform={`rotate(${i * 60} 30 40)`} stroke="#2f4677" stroke-width="2" stroke-linecap="round" fill="none">
        <path d="M30 40V20" />
        <path d="M30 26l-5-4M30 26l5-4" />
      </g>,
    );
  return <g>{arms}<circle cx="30" cy="40" r="3" fill="#2f4677" /></g>;
}

/** a band at the foot marks the flower and season groups */
function GroupBand({ kind }: { kind: 'flower' | 'season' }) {
  return (
    <g>
      <rect x="3" y="3" width="54" height="72" rx="5" fill="none" stroke={kind === 'flower' ? '#4d7652' : '#9b8248'} stroke-width="1.6" stroke-dasharray={kind === 'flower' ? '0' : '4 2'} />
      <text x="30" y="75" text-anchor="middle" font-family={FONT} font-size="7.5" font-style="italic" fill={INK} opacity="0.85">{kind}</text>
    </g>
  );
}

export function faceArt(f: number) {
  if (f < 27) return <SuitFace suit={Math.floor(f / 9)} rank={(f % 9) + 1} />;
  if (f < 31) return <Weathervane dir={(['N', 'E', 'S', 'W'] as const)[f - 27]} />;
  if (f === 31) return <Candle />;
  if (f === 32) return <Crow />;
  if (f === 33) return <Moon />;
  if (f < SEASON0) return <g><FlowerFace k={f - FLOWER0} /><GroupBand kind="flower" /></g>;
  return <g><SeasonFace k={f - SEASON0} /><GroupBand kind="season" /></g>;
}

/** Hidden <svg> with every face as a <symbol>; render once per board. */
export function FaceDefs() {
  const out = [];
  for (let f = 0; f < FACE_COUNT; f++) out.push(<symbol id={`tt-face-${f}`} viewBox="0 0 60 78">{faceArt(f)}</symbol>);
  return <svg width="0" height="0" style={{ position: 'absolute' }} aria-hidden="true"><defs>{out}</defs></svg>;
}
