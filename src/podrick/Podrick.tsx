import { useId, useState } from 'preact/hooks';

export type PodrickPose = 'idle' | 'wave' | 'point' | 'think' | 'cheer' | 'oops' | 'bow' | 'sleep';
export const PODRICK_POSES: PodrickPose[] = ['idle', 'wave', 'point', 'think', 'cheer', 'oops', 'bow', 'sleep'];

/** Supplied artwork goes in public/art/podrick/<pose>.png (transparent background). */
const ART_BASE = 'art/podrick/';
const missingArt = new Set<string>();

interface Props {
  pose?: PodrickPose;
  size?: number;
  class?: string;
  /** set false to always use the drawn placeholder */
  useArt?: boolean;
  /** gentle idle bob and blink (default true; always off with reduced motion) */
  animate?: boolean;
  /** accessible name; pass '' to hide him from screen readers when he is decorative */
  label?: string;
}

export function Podrick({ pose = 'idle', size = 96, class: cls = '', useArt = true, animate = true, label = 'Podrick the pigeon' }: Props) {
  const [failed, setFailed] = useState(missingArt.has(pose));
  if (useArt && !failed && !missingArt.has(pose)) {
    return (
      <img
        class={`podrick podrick--art ${animate ? 'podrick--anim' : ''} ${cls}`}
        src={`${ART_BASE}${pose}.png`}
        width={size}
        height={Math.round(size * 1.1)}
        alt={label}
        aria-hidden={label ? undefined : true}
        style={{ objectFit: 'contain' }}
        onError={() => {
          missingArt.add(pose);
          setFailed(true);
        }}
      />
    );
  }
  return <PodrickSvg pose={pose} size={size} class={cls} animate={animate} label={label} />;
}

type Expr = 'neutral' | 'happy' | 'think' | 'surprised' | 'sleep';
interface PoseDef {
  /** wing angles in degrees; positive lifts the wing outward/upward, negative folds it across the chest */
  left: number;
  right: number;
  headTilt: number;
  headY: number;
  /** whole-body lean, around the feet */
  lean: number;
  expr: Expr;
  /** draw the right wing in front of the head (chin-stroking) */
  rightInFront?: boolean;
}
const POSES: Record<PodrickPose, PoseDef> = {
  idle: { left: 6, right: 6, headTilt: 0, headY: 0, lean: 0, expr: 'neutral' },
  wave: { left: 6, right: 140, headTilt: -6, headY: 0, lean: 0, expr: 'happy' },
  point: { left: 6, right: 92, headTilt: 7, headY: 0, lean: 2, expr: 'neutral' },
  think: { left: -30, right: -150, headTilt: -8, headY: 0, lean: 0, expr: 'think', rightInFront: true },
  cheer: { left: 150, right: 150, headTilt: 0, headY: -5, lean: 0, expr: 'happy' },
  oops: { left: 62, right: 62, headTilt: -8, headY: 3, lean: -3, expr: 'surprised' },
  bow: { left: -72, right: 58, headTilt: 4, headY: 15, lean: 3, expr: 'happy' },
  sleep: { left: 2, right: 2, headTilt: 13, headY: 7, lean: 0, expr: 'sleep' },
};

/**
 * Hand-drawn placeholder Podrick: round grey pigeon, iridescent neck, burgundy waistcoat with brass buttons,
 * navy bow tie, gold monocle on a chain, pink feet. Every gradient id is unique per instance.
 */
export function PodrickSvg({ pose = 'idle', size = 96, class: cls = '', animate = true, label = 'Podrick the pigeon' }: {
  pose?: PodrickPose; size?: number; class?: string; animate?: boolean; label?: string;
}) {
  const uid = 'pd' + useId().replace(/[^a-zA-Z0-9_-]/g, '');
  const id = (n: string) => `${uid}-${n}`;
  const url = (n: string) => `url(#${id(n)})`;
  const p = POSES[pose] ?? POSES.idle;
  return (
    <svg
      class={`podrick podrick--svg podrick--${pose} ${animate ? 'podrick--anim' : ''} ${cls}`}
      width={size}
      height={Math.round(size * 1.1)}
      viewBox="0 0 200 220"
      role={label ? 'img' : undefined}
      aria-label={label || undefined}
      aria-hidden={label ? undefined : true}
    >
      <defs>
        <radialGradient id={id('head')} cx="0.38" cy="0.3" r="0.8">
          <stop offset="0" stop-color="#c9d0d9" />
          <stop offset="0.6" stop-color="#a3adb9" />
          <stop offset="1" stop-color="#848f9c" />
        </radialGradient>
        <radialGradient id={id('body')} cx="0.4" cy="0.25" r="0.85">
          <stop offset="0" stop-color="#bcc4ce" />
          <stop offset="1" stop-color="#7e8996" />
        </radialGradient>
        <linearGradient id={id('neck')} x1="0" y1="0" x2="1" y2="0.4">
          <stop offset="0" stop-color="#7a5c9e" />
          <stop offset="0.35" stop-color="#3f8f7d" />
          <stop offset="0.65" stop-color="#55a58a" />
          <stop offset="1" stop-color="#8a5fa0" />
        </linearGradient>
        <linearGradient id={id('coat')} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stop-color="#9b3043" />
          <stop offset="1" stop-color="#651a28" />
        </linearGradient>
        <linearGradient id={id('wing')} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stop-color="#97a1ad" />
          <stop offset="1" stop-color="#717c89" />
        </linearGradient>
        <radialGradient id={id('brass')} cx="0.35" cy="0.3" r="0.7">
          <stop offset="0" stop-color="#fbe7a6" />
          <stop offset="0.5" stop-color="#d9ab45" />
          <stop offset="1" stop-color="#8f6a1d" />
        </radialGradient>
        <clipPath id={id('bodyclip')}>
          <ellipse cx="100" cy="160" rx="49" ry="44" />
        </clipPath>
      </defs>

      <ellipse class="podrick__shadow" cx="100" cy="214" rx="40" ry="5" fill="rgba(0,0,0,0.18)" />
      <g transform={`rotate(${p.lean} 100 210)`}>
        <g class="podrick__bob">
          {/* tail */}
          <path d="M78 190 L58 212 Q76 210 92 200 Z" fill="#66717d" />
          {/* feet */}
          <g fill="none" stroke="#e8899a" stroke-width="5.5" stroke-linecap="round" stroke-linejoin="round">
            <path d="M86 198 v12 m0 0 l-8 4 m8 -4 l0 5 m0 -5 l8 4" />
            <path d="M114 198 v12 m0 0 l-8 4 m8 -4 l0 5 m0 -5 l8 4" />
          </g>
          {/* body */}
          <ellipse cx="100" cy="160" rx="49" ry="44" fill={url('body')} />
          {/* waistcoat, clipped to the body */}
          <g clip-path={url('bodyclip')}>
            <path d="M40 132 Q100 118 160 132 L160 186 Q132 194 112 206 L100 196 L88 206 Q68 194 40 186 Z" fill={url('coat')} />
            {/* shirt front */}
            <path d="M84 118 L100 166 L116 118 Z" fill="#f6f0e2" />
            {/* lapel edges */}
            <path d="M84 120 L100 166 L116 120" fill="none" stroke="#4d1420" stroke-width="2" stroke-linejoin="round" />
            {/* pocket welts */}
            <path d="M64 168 q8 -2 16 0 M120 168 q8 -2 16 0" stroke="#4d1420" stroke-width="2.4" stroke-linecap="round" fill="none" />
            {[172, 186].map((y) => (
              <g>
                <circle cx="100" cy={y} r="4.2" fill={url('brass')} stroke="#7a5915" stroke-width="0.8" />
                <circle cx="98.8" cy={y - 1.3} r="1.1" fill="#fff6d6" opacity="0.9" />
              </g>
            ))}
          </g>
          {/* iridescent neck ruff */}
          <ellipse cx="100" cy="117" rx="38" ry="15" fill={url('neck')} />
          {/* bow tie */}
          <g transform="translate(100 124)">
            <path d="M0 0 C-6 -8 -16 -11 -19 -8 C-21 -3 -21 3 -19 8 C-16 11 -6 8 0 0 Z" fill="#1f2c45" />
            <path d="M0 0 C6 -8 16 -11 19 -8 C21 -3 21 3 19 8 C16 11 6 8 0 0 Z" fill="#1f2c45" />
            <path d="M-15 -5 q4 4 0 9 M15 -5 q-4 4 0 9" stroke="#34466a" stroke-width="1.6" fill="none" />
            <rect x="-4.5" y="-5" width="9" height="10" rx="3" fill="#2c3d61" />
          </g>
          {/* wings */}
          <Wing side="left" angle={p.left} fill={url('wing')} />
          {!p.rightInFront && <Wing side="right" angle={p.right} fill={url('wing')} />}

          {/* head */}
          <g class="podrick__head" transform={`translate(0 ${p.headY}) rotate(${p.headTilt} 100 104)`}>
            {/* tuft */}
            <path d="M96 26 q2 -12 12 -12 q-6 4 -4 12 Z" fill="#8f99a6" />
            <circle cx="100" cy="68" r="46" fill={url('head')} />
            {/* neck shimmer rising into the head */}
            <path d="M62 92 Q100 124 138 92 Q136 112 100 116 Q64 112 62 92 Z" fill={url('neck')} opacity="0.75" />
            {/* cheeks */}
            {p.expr !== 'surprised' && (
              <g fill="#f0a1aa" opacity="0.55">
                <ellipse cx="70" cy="88" rx="8" ry="4.5" />
                <ellipse cx="130" cy="88" rx="8" ry="4.5" />
              </g>
            )}
            <Eyes expr={p.expr} />
            {/* beak with the pale cere pigeons have */}
            <path d="M93 86 Q100 82 107 86 L101 99 Q100 101 99 99 Z" fill="#3c4048" />
            <ellipse cx="100" cy="85" rx="7.5" ry="3.6" fill="#ece7de" />
            {/* monocle on his left eye (the viewer's right) and its chain */}
            <path d="M134 79 C150 100 148 128 126 150" stroke="#d4a845" stroke-width="1.8" fill="none" stroke-dasharray="3 2" />
            <circle cx="120" cy="70" r="16" fill="rgba(215,235,250,0.22)" stroke={url('brass')} stroke-width="4" />
            <path d="M110 62 q5 -5 12 -5" stroke="#fff" stroke-width="2.2" stroke-linecap="round" fill="none" opacity="0.75" />
          </g>

          {p.rightInFront && <Wing side="right" angle={p.right} fill={url('wing')} />}
          {/* pose extras */}
          {pose === 'cheer' && (
            <g fill="#e9c257">
              <Sparkle x={28} y={52} s={1} />
              <Sparkle x={172} y={44} s={0.8} />
              <Sparkle x={160} y={96} s={0.55} />
            </g>
          )}
          {pose === 'think' && (
            <g fill="#c3cad3" stroke="#8a949f" stroke-width="1.5">
              <circle cx="150" cy="30" r="4" />
              <circle cx="162" cy="17" r="6" />
            </g>
          )}
          {pose === 'oops' && <path d="M148 40 q6 9 0 13 q-6 -4 0 -13 Z" fill="#8cc6e8" stroke="#5b9cc4" stroke-width="1.2" />}
          {pose === 'sleep' && (
            <g class="podrick__z" font-family="Georgia, serif" font-weight="700" fill="#7d8894">
              <text x="146" y="34" font-size="22">z</text>
              <text x="164" y="16" font-size="15">z</text>
            </g>
          )}
          {pose === 'wave' && (
            <path d="M178 54 q8 8 4 20 M186 46 q10 12 4 30" stroke="#c9b07a" stroke-width="2.4" fill="none" stroke-linecap="round" opacity="0.8" />
          )}
        </g>
      </g>
    </svg>
  );
}

function Sparkle({ x, y, s }: { x: number; y: number; s: number }) {
  return <path transform={`translate(${x} ${y}) scale(${s})`} d="M0 -10 Q2 -2 10 0 Q2 2 0 10 Q-2 2 -10 0 Q-2 -2 0 -10 Z" />;
}

function Wing({ side, angle, fill }: { side: 'left' | 'right'; angle: number; fill: string }) {
  const s = side === 'left' ? 1 : -1;
  const px = side === 'left' ? 58 : 142;
  return (
    <g class={`podrick__wing podrick__wing--${side}`} transform={`translate(${px} 134) rotate(${angle * s}) scale(${s} 1)`}>
      <g class="podrick__wing-inner">
        {/* local coords: pivot at 0,0, wing hangs down (+y), outer edge towards -x */}
        <path d="M4 -4 C-12 0 -20 22 -16 46 C-15 52 -9 54 -6 50 C-2 44 4 34 8 20 C10 10 9 0 4 -4 Z" fill={fill} stroke="#646f7b" stroke-width="1.4" />
        <path d="M-15 26 L2 22 M-13 37 L0 33" stroke="#3b424b" stroke-width="3.4" stroke-linecap="round" />
        <path d="M-15 46 l3 -6 M-10 50 l2 -7" stroke="#5c6672" stroke-width="1.4" stroke-linecap="round" />
      </g>
    </g>
  );
}

function Eyes({ expr }: { expr: Expr }) {
  const eye = (x: number) => {
    if (expr === 'happy')
      return <path d={`M${x - 10} 73 q10 -11 20 0`} stroke="#23262b" stroke-width="4" fill="none" stroke-linecap="round" />;
    if (expr === 'sleep')
      return <path d={`M${x - 10} 70 q10 8 20 0`} stroke="#23262b" stroke-width="3.6" fill="none" stroke-linecap="round" />;
    const r = expr === 'surprised' ? 13 : 12;
    const pr = expr === 'surprised' ? 6 : 8.5;
    const dx = expr === 'think' ? 3 : 0;
    const dy = expr === 'think' ? -4 : 1;
    return (
      <g>
        <circle cx={x} cy="70" r={r} fill="#f4f1ea" />
        <circle cx={x + dx * 0.5} cy={70 + dy * 0.5} r={r - 2.5} fill="#e7892d" />
        <circle cx={x + dx} cy={70 + dy} r={pr} fill="#16181b" />
        <circle cx={x - 3.5 + dx} cy={66 + dy} r="3.2" fill="#fff" />
        <circle cx={x + 3.5 + dx} cy={74 + dy} r="1.4" fill="#fff" opacity="0.85" />
      </g>
    );
  };
  return (
    <g class={expr === 'neutral' || expr === 'think' ? 'podrick__eyes podrick__eyes--blink' : 'podrick__eyes'}>
      {eye(80)}
      {eye(120)}
      {expr === 'think' && <path d="M68 52 q11 -7 22 -2" stroke="#5a626c" stroke-width="3" fill="none" stroke-linecap="round" />}
      {expr === 'surprised' && <path d="M68 50 q11 -7 22 0 M110 50 q11 -7 22 0" stroke="#5a626c" stroke-width="3" fill="none" stroke-linecap="round" />}
    </g>
  );
}
