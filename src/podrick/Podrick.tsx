import { useState } from 'preact/hooks';

export type PodrickPose = 'idle' | 'wave' | 'point' | 'think' | 'cheer' | 'oops' | 'bow' | 'sleep';

/** Supplied artwork goes in public/art/podrick/<pose>.png (transparent background). */
const ART_BASE = 'art/podrick/';
const missingArt = new Set<string>();

interface Props {
  pose?: PodrickPose;
  size?: number;
  class?: string;
  /** set false to always use the drawn placeholder */
  useArt?: boolean;
}

export function Podrick({ pose = 'idle', size = 96, class: cls = '', useArt = true }: Props) {
  const [failed, setFailed] = useState(missingArt.has(pose));
  if (useArt && !failed) {
    return (
      <img
        class={`podrick ${cls}`}
        src={`${ART_BASE}${pose}.png`}
        width={size}
        height={size * 1.1}
        alt="Podrick the pigeon"
        style={{ objectFit: 'contain' }}
        onError={() => {
          missingArt.add(pose);
          setFailed(true);
        }}
      />
    );
  }
  return <PodrickSvg pose={pose} size={size} class={cls} />;
}

/** Hand-drawn placeholder Podrick. Grey pigeon, iridescent neck, burgundy waistcoat, bow tie, monocle. */
export function PodrickSvg({ pose = 'idle', size = 96, class: cls = '' }: { pose?: PodrickPose; size?: number; class?: string }) {
  const p = POSES[pose];
  return (
    <svg
      class={`podrick podrick--${pose} ${cls}`}
      width={size}
      height={size * 1.1}
      viewBox="0 0 200 220"
      role="img"
      aria-label="Podrick the pigeon"
    >
      <defs>
        <linearGradient id="pd-neck" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stop-color="#5b9a7c" />
          <stop offset="0.55" stop-color="#4c7f86" />
          <stop offset="1" stop-color="#7d5a93" />
        </linearGradient>
        <radialGradient id="pd-body" cx="0.45" cy="0.35" r="0.75">
          <stop offset="0" stop-color="#b9c1ca" />
          <stop offset="1" stop-color="#8a949f" />
        </radialGradient>
        <linearGradient id="pd-coat" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stop-color="#8e2b3b" />
          <stop offset="1" stop-color="#6a1d2a" />
        </linearGradient>
      </defs>
      <g transform={`rotate(${p.tilt} 100 140)`}>
        {/* tail */}
        <path d="M70 178 L44 206 L84 196 Z" fill="#6f7884" />
        {/* feet */}
        <g fill="none" stroke="#d9707a" stroke-width="5" stroke-linecap="round">
          <path d="M86 192 v16 M86 208 l-9 5 M86 208 l9 5" />
          <path d="M114 192 v16 M114 208 l-9 5 M114 208 l9 5" />
        </g>
        {/* body */}
        <ellipse cx="100" cy="148" rx="52" ry="50" fill="url(#pd-body)" />
        {/* waistcoat */}
        <path d="M66 120 Q100 108 134 120 L140 168 Q100 196 60 168 Z" fill="url(#pd-coat)" />
        <path d="M100 116 L88 178 M100 116 L112 178" stroke="#4d1420" stroke-width="2" fill="none" opacity="0.5" />
        <path d="M100 118 L92 150 L100 186 L108 150 Z" fill="#f1eadb" />
        {[140, 156, 172].map((y) => (
          <circle cx="100" cy={y} r="3.4" fill="#d4a845" stroke="#8a6a1e" stroke-width="1" />
        ))}
        {/* pocket + watch chain */}
        <path d="M118 150 h14" stroke="#4d1420" stroke-width="2.5" />
        <path d="M108 160 q12 8 22 -8" stroke="#d4a845" stroke-width="1.6" fill="none" />
        {/* wings */}
        <Wing side="left" angle={p.leftWing} />
        <Wing side="right" angle={p.rightWing} />
        {/* neck */}
        <path d="M70 112 Q100 88 130 112 Q130 128 100 130 Q70 128 70 112 Z" fill="url(#pd-neck)" />
        {/* bow tie */}
        <g transform="translate(100 122)">
          <path d="M0 0 L-17 -9 L-17 9 Z M0 0 L17 -9 L17 9 Z" fill="#1f2a3a" />
          <circle r="4.5" fill="#2c3b52" />
        </g>
        {/* head */}
        <g transform={`translate(0 ${p.headY}) rotate(${p.headTilt} 100 78)`}>
          <circle cx="100" cy="74" r="34" fill="#939daa" />
          <path d="M70 84 Q100 112 130 84 Q128 100 100 104 Q72 100 70 84Z" fill="url(#pd-neck)" opacity="0.7" />
          {/* beak */}
          <path d="M100 80 L92 92 Q100 98 108 92 Z" fill="#3b3f46" />
          <ellipse cx="100" cy="80" rx="7" ry="4" fill="#e8e3da" />
          <Eyes expr={p.expr} />
          {/* monocle on Podrick's left eye (viewer's right) */}
          <g>
            <circle cx="116" cy="70" r="11" fill="rgba(220,235,245,0.25)" stroke="#d4a845" stroke-width="3" />
            <path d="M126 76 Q136 104 128 132" stroke="#d4a845" stroke-width="1.4" fill="none" />
          </g>
          {p.expr === 'sleep' && (
            <text x="140" y="40" font-family="serif" font-size="20" fill="#6a7480">z</text>
          )}
        </g>
      </g>
    </svg>
  );
}

function Wing({ side, angle }: { side: 'left' | 'right'; angle: number }) {
  const s = side === 'left' ? 1 : -1;
  const cx = side === 'left' ? 58 : 142;
  return (
    <g transform={`rotate(${angle * s} ${cx} 128)`}>
      <path
        d={side === 'left'
          ? 'M58 126 Q36 150 46 182 Q62 176 70 150 Z'
          : 'M142 126 Q164 150 154 182 Q138 176 130 150 Z'}
        fill="#7f8995"
        stroke="#6a737e"
        stroke-width="1.5"
      />
      {/* the two dark wing bars every pigeon has */}
      <path d={side === 'left' ? 'M50 160 L66 156 M52 170 L65 166' : 'M150 160 L134 156 M148 170 L135 166'} stroke="#3e444c" stroke-width="3" stroke-linecap="round" />
    </g>
  );
}

function Eyes({ expr }: { expr: Expr }) {
  const eye = (x: number) => {
    if (expr === 'happy' || expr === 'sleep')
      return <path d={`M${x - 7} 70 q7 -7 14 0`} stroke="#2a2a2a" stroke-width="3" fill="none" stroke-linecap="round" />;
    const r = expr === 'surprised' ? 7.5 : 6.5;
    return (
      <g>
        <circle cx={x} cy="70" r={r} fill="#e98a2e" />
        <circle cx={x + (expr === 'think' ? 2 : 0)} cy={expr === 'think' ? 67 : 70} r={r * 0.5} fill="#1b1b1b" />
        <circle cx={x - 1.8} cy="67.5" r="1.5" fill="#fff" />
      </g>
    );
  };
  return (
    <g>
      {eye(84)}
      {eye(116)}
      {expr === 'think' && <path d="M76 58 q8 -5 16 -1" stroke="#555" stroke-width="2.5" fill="none" />}
      {expr === 'surprised' && <path d="M76 56 q8 -5 16 0 M108 56 q8 -5 16 0" stroke="#555" stroke-width="2.5" fill="none" />}
      {(expr === 'happy' || expr === 'neutral') && (
        <g fill="#e5a3a8" opacity="0.55">
          <ellipse cx="78" cy="84" rx="6" ry="3.5" />
          <ellipse cx="122" cy="84" rx="6" ry="3.5" />
        </g>
      )}
    </g>
  );
}

type Expr = 'neutral' | 'happy' | 'think' | 'surprised' | 'sleep';
const POSES: Record<PodrickPose, { leftWing: number; rightWing: number; headTilt: number; headY: number; tilt: number; expr: Expr }> = {
  idle: { leftWing: 0, rightWing: 0, headTilt: 0, headY: 0, tilt: 0, expr: 'neutral' },
  wave: { leftWing: 0, rightWing: 115, headTilt: 6, headY: 0, tilt: 0, expr: 'happy' },
  point: { leftWing: 0, rightWing: 80, headTilt: 8, headY: 0, tilt: 2, expr: 'neutral' },
  think: { leftWing: 0, rightWing: 50, headTilt: -10, headY: 0, tilt: 0, expr: 'think' },
  cheer: { leftWing: 120, rightWing: 120, headTilt: 0, headY: -4, tilt: 0, expr: 'happy' },
  oops: { leftWing: 40, rightWing: 40, headTilt: -6, headY: 2, tilt: -3, expr: 'surprised' },
  bow: { leftWing: 20, rightWing: -10, headTilt: 18, headY: 12, tilt: 8, expr: 'happy' },
  sleep: { leftWing: 0, rightWing: 0, headTilt: 14, headY: 6, tilt: 0, expr: 'sleep' },
};
