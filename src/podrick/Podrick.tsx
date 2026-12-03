import { useEffect, useId, useState } from 'preact/hooks';

import { PODRICK_POSES, SVG_POSE, podrickArtPath, standinChain, type OriginalPose, type PodrickPose } from './poses';
import { artStatus, markArt } from '@/ui/art/probe';
import { useStore } from '@/core/store';
import { outfitStore } from '@/core/wardrobe';
import { dressedNow, dressedUrl, isPlain } from './dress';
import { OUTFIT_ART, outfitArtPath, outfitById, type Outfit } from './outfits';
import { hatSvg } from './hats';

export { PODRICK_POSES, type PodrickPose };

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
  /** dress him in this outfit id instead of today's (the Wardrobe uses it for previews) */
  outfit?: string;
}

/** The painted pose in the outfit: the dressed blob URL once ready, the plain path for livery or on failure. */
function useDressed(path: string | null, outfit: Outfit): { src: string | null; waiting: boolean } {
  const ready = path ? (isPlain(outfit) ? path : dressedNow(path, outfit)) : null;
  const [, bump] = useState(0);
  const [failed, setFailed] = useState<string | null>(null);
  const k = path ? outfit.id + '|' + path : '';
  useEffect(() => {
    if (!path || ready) return;
    let live = true;
    dressedUrl(path, outfit).then(
      () => live && bump((n) => n + 1),
      () => live && setFailed(k),
    );
    return () => { live = false; };
  }, [k, ready]);
  if (!path) return { src: null, waiting: false };
  if (ready) return { src: ready, waiting: false };
  if (failed === k) return { src: path, waiting: false };
  return { src: path, waiting: true };
}

export function Podrick({ pose = 'idle', size = 96, class: cls = '', useArt = true, animate = true, label = 'Podrick the pigeon', outfit }: Props) {
  const worn = useStore(outfitStore);
  const dressIn = outfitById(outfit ?? worn);
  // Try the pose's own art, then its stand-ins (ending at idle), then the drawn placeholder.
  const pick = () => standinChain(pose).find((p) => artStatus(podrickArtPath(p)) !== 'missing') ?? null;
  const [, bump] = useState(0);
  const src = useArt ? pick() : null;
  // hand-painted outfit art wins over dressing in code, once delivered
  const painted = src && OUTFIT_ART[dressIn.id]?.includes(src) && artStatus(outfitArtPath(dressIn.id, src)) !== 'missing'
    ? outfitArtPath(dressIn.id, src) : null;
  const path = src ? podrickArtPath(src) : null;
  const dressed = useDressed(painted ? null : path, dressIn);
  if (src && path && painted) {
    return (
      <img
        key={painted}
        class={`podrick podrick--art podrick--${pose} ${animate ? 'podrick--anim' : ''} ${cls}`}
        data-outfit={dressIn.id}
        src={painted}
        width={size}
        height={Math.round(size * 1.1)}
        alt={label}
        aria-hidden={label ? undefined : true}
        style={{ objectFit: 'contain' }}
        onLoad={() => markArt(painted, 'ok')}
        onError={() => {
          markArt(painted, 'missing');
          bump((n) => n + 1);
        }}
      />
    );
  }
  if (src && path) {
    return (
      <img
        key={src}
        class={`podrick podrick--art podrick--${pose} ${animate ? 'podrick--anim' : ''} ${cls}`}
        data-outfit={dressIn.id}
        src={dressed.src ?? path}
        width={size}
        height={Math.round(size * 1.1)}
        alt={label}
        aria-hidden={label ? undefined : true}
        style={{ objectFit: 'contain', visibility: dressed.waiting ? 'hidden' : undefined }}
        onLoad={() => markArt(path, 'ok')}
        onError={() => {
          if (dressed.src && dressed.src !== path) return;
          markArt(path, 'missing');
          bump((n) => n + 1);
        }}
      />
    );
  }
  return <PodrickSvg pose={pose} size={size} class={cls} animate={animate} label={label} outfit={dressIn} />;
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
const POSES: Record<OriginalPose, PoseDef> = {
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
 * Hand-drawn placeholder Podrick, in an etched pen-and-ink style with faded washes: a grey-sepia pigeon,
 * a dusty claret waistcoat (slightly rumpled), charcoal bow tie, tarnished brass monocle on a chain, pink feet.
 * Long-suffering expression: droopy lids and a faintly worried brow. Every gradient/pattern id is unique per instance.
 */
const INK = '#2b2320';
/** A waistcoat gradient (top, bottom) for an outfit; the house claret when the outfit keeps it. */
function coatStops(o?: Outfit): [string, string] {
  if (!o?.coat) return ['#874550', '#5c2c33'];
  const { h, s, l } = o.coat;
  const hsl = (dl: number) => `hsl(${h} ${Math.round(s * 100)}% ${Math.round(Math.max(0.04, Math.min(0.9, l + dl)) * 100)}%)`;
  return [hsl(0.06), hsl(-0.06)];
}

export function PodrickSvg({ pose = 'idle', size = 96, class: cls = '', animate = true, label = 'Podrick the pigeon', outfit }: {
  pose?: PodrickPose; size?: number; class?: string; animate?: boolean; label?: string; outfit?: Outfit;
}) {
  const uid = 'pd' + useId().replace(/[^a-zA-Z0-9_-]/g, '');
  const id = (n: string) => `${uid}-${n}`;
  const url = (n: string) => `url(#${id(n)})`;
  const base = SVG_POSE[pose] ?? 'idle';
  const p = POSES[base];
  const ink = { stroke: INK, 'stroke-width': 2.4, 'stroke-linejoin': 'round' as const, 'stroke-linecap': 'round' as const };
  return (
    <svg
      class={`podrick podrick--svg podrick--${pose} podrick--as-${base} ${animate ? 'podrick--anim' : ''} ${cls}`}
      width={size}
      height={Math.round(size * 1.1)}
      viewBox="0 0 200 220"
      role={label ? 'img' : undefined}
      aria-label={label || undefined}
      aria-hidden={label ? undefined : true}
    >
      <defs>
        <radialGradient id={id('head')} cx="0.38" cy="0.3" r="0.85">
          <stop offset="0" stop-color="#cfc9bf" />
          <stop offset="0.6" stop-color="#aaa39a" />
          <stop offset="1" stop-color="#857e76" />
        </radialGradient>
        <radialGradient id={id('body')} cx="0.4" cy="0.25" r="0.85">
          <stop offset="0" stop-color="#bdb6ac" />
          <stop offset="1" stop-color="#7f786f" />
        </radialGradient>
        <linearGradient id={id('neck')} x1="0" y1="0" x2="1" y2="0.4">
          <stop offset="0" stop-color="#6a5878" />
          <stop offset="0.4" stop-color="#4f7068" />
          <stop offset="0.65" stop-color="#628274" />
          <stop offset="1" stop-color="#735f80" />
        </linearGradient>
        <linearGradient id={id('coat')} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stop-color={coatStops(outfit)[0]} />
          <stop offset="1" stop-color={coatStops(outfit)[1]} />
        </linearGradient>
        <linearGradient id={id('wing')} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stop-color="#a39c92" />
          <stop offset="1" stop-color="#78716a" />
        </linearGradient>
        <radialGradient id={id('brass')} cx="0.35" cy="0.3" r="0.75">
          <stop offset="0" stop-color="#e3d3a0" />
          <stop offset="0.5" stop-color="#ad9452" />
          <stop offset="1" stop-color="#6e5c2e" />
        </radialGradient>
        <pattern id={id('hatch')} width="4" height="4" patternUnits="userSpaceOnUse" patternTransform="rotate(40)">
          <path d="M0 0 V4" stroke={INK} stroke-width="1" />
        </pattern>
        <clipPath id={id('bodyclip')}>
          <ellipse cx="100" cy="160" rx="49" ry="44" />
        </clipPath>
        <clipPath id={id('headclip')}>
          <circle cx="100" cy="68" r="46" />
        </clipPath>
      </defs>

      {/* a long, gloomy shadow */}
      <ellipse class="podrick__shadow" cx="122" cy="214" rx="58" ry="5" fill="rgba(30,20,15,0.22)" />
      <g transform={`rotate(${p.lean} 100 210)`}>
        <g class="podrick__bob">
          {/* tail */}
          <path d="M78 190 L58 212 Q76 210 92 200 Z" fill="#6f685f" {...ink} />
          {/* feet */}
          <g fill="none" stroke="#b98080" stroke-width="5" stroke-linecap="round" stroke-linejoin="round">
            <path d="M86 198 v12 m0 0 l-8 4 m8 -4 l0 5 m0 -5 l8 4" />
            <path d="M114 198 v12 m0 0 l-8 4 m8 -4 l0 5 m0 -5 l8 4" />
          </g>
          {/* body */}
          <ellipse cx="100" cy="160" rx="49" ry="44" fill={url('body')} />
          {/* waistcoat, clipped to the body; a touch rumpled */}
          <g clip-path={url('bodyclip')}>
            <path d="M40 133 Q100 117 160 131 L160 186 Q134 196 113 208 L101 197 L88 203 Q68 192 40 184 Z" fill={url('coat')} />
            <path d="M84 118 L100 166 L116 118 Z" fill="#ece3cf" />
            <path d="M84 120 L100 166 L116 120" fill="none" stroke={INK} stroke-width="2" stroke-linejoin="round" />
            {/* creases and a darned patch */}
            <path d="M58 150 q8 6 6 16 M140 146 q-6 8 -2 18 M118 182 q6 -2 10 2" stroke="#3e1c21" stroke-width="1.4" fill="none" opacity="0.7" />
            <path d="M66 176 l6 4 M72 176 l-6 4 M70 182 l6 4 M76 182 l-6 4" stroke="#c4a27a" stroke-width="1" opacity="0.8" />
            {/* pocket welts */}
            <path d="M62 167 q8 -2 16 1 M121 166 q8 -2 16 0" stroke={INK} stroke-width="2" stroke-linecap="round" fill="none" />
            {/* buttons, one not quite straight */}
            {[[100, 173], [101.5, 187]].map(([x, y]) => (
              <circle cx={x} cy={y} r="4" fill={url('brass')} stroke={INK} stroke-width="1.2" />
            ))}
            {/* etched shading on the shadow side */}
            <ellipse cx="136" cy="176" rx="30" ry="34" fill={url('hatch')} opacity="0.35" />
          </g>
          <ellipse cx="100" cy="160" rx="49" ry="44" fill="none" {...ink} />
          {/* iridescent neck ruff, faded */}
          <ellipse cx="100" cy="117" rx="38" ry="15" fill={url('neck')} {...ink} stroke-width="1.8" />
          {/* bow tie, a fraction askew */}
          <g transform="translate(100 124) rotate(-6)">
            <path d="M0 0 C-6 -8 -16 -11 -19 -8 C-21 -3 -21 3 -19 8 C-16 11 -6 8 0 0 Z" fill="#30343d" {...ink} stroke-width="1.6" />
            <path d="M0 0 C6 -8 16 -11 19 -8 C21 -3 21 3 19 8 C16 11 6 8 0 0 Z" fill="#30343d" {...ink} stroke-width="1.6" />
            <rect x="-4.5" y="-5" width="9" height="10" rx="3" fill="#434956" stroke={INK} stroke-width="1.4" />
          </g>
          {/* wings */}
          <Wing side="left" angle={p.left} fill={url('wing')} />
          {!p.rightInFront && <Wing side="right" angle={p.right} fill={url('wing')} />}

          {/* head */}
          <g class="podrick__head" transform={`translate(0 ${p.headY}) rotate(${p.headTilt} 100 104)`}>
            {/* one tired tuft */}
            <path d="M97 25 q4 -14 16 -10 q-9 1 -9 11 Z" fill="#8f877e" {...ink} stroke-width="1.6" />
            <circle cx="100" cy="68" r="46" fill={url('head')} />
            <g clip-path={url('headclip')}>
              <path d="M62 92 Q100 124 138 92 Q136 112 100 116 Q64 112 62 92 Z" fill={url('neck')} opacity="0.7" />
              <path d="M120 30 A46 46 0 0 1 140 100 Q130 80 118 32 Z" fill={url('hatch')} opacity="0.3" />
            </g>
            <circle cx="100" cy="68" r="46" fill="none" {...ink} />
            {/* faint cheeks */}
            {p.expr !== 'surprised' && (
              <g fill="#c99a98" opacity="0.4">
                <ellipse cx="70" cy="89" rx="7" ry="4" />
                <ellipse cx="130" cy="89" rx="7" ry="4" />
              </g>
            )}
            <Eyes expr={p.expr} />
            {/* beak with the pale cere pigeons have */}
            <path d="M93 86 Q100 82 107 86 L101 99 Q100 101 99 99 Z" fill="#3e3a38" {...ink} stroke-width="1.4" />
            <ellipse cx="100" cy="85" rx="7.5" ry="3.6" fill="#e4ddd0" stroke={INK} stroke-width="1.2" />
            {/* tarnished monocle on his left eye (the viewer's right) and its chain */}
            <path d="M134 79 C150 100 148 128 126 150" stroke="#9c8650" stroke-width="1.8" fill="none" stroke-dasharray="3 2" />
            <circle cx="120" cy="70" r="16" fill="rgba(200,210,205,0.18)" stroke={url('brass')} stroke-width="4" />
            <circle cx="120" cy="70" r="18" fill="none" stroke={INK} stroke-width="1.1" />
            <path d="M111 62 q4 -4 10 -5" stroke="#f4efe2" stroke-width="1.8" stroke-linecap="round" fill="none" opacity="0.6" />
            {outfit?.hat && (
              // brim BRIM_DROP head-widths below the top of his head (y 22), HAT_SCALE times the head (92 wide)
              <g transform="translate(100 48) scale(1.06)" dangerouslySetInnerHTML={{ __html: hatSvg(outfit.hat.id, uid + '-hat', outfit.hat) }} />
            )}
          </g>

          {p.rightInFront && <Wing side="right" angle={p.right} fill={url('wing')} />}
          {/* pose extras */}
          {base === 'cheer' && (
            <g fill="#c8b06a" stroke={INK} stroke-width="1">
              <Sparkle x={28} y={52} s={0.9} />
              <Sparkle x={172} y={44} s={0.7} />
            </g>
          )}
          {base === 'think' && (
            <g fill="#ddd6c8" stroke={INK} stroke-width="1.4">
              <circle cx="150" cy="30" r="4" />
              <circle cx="162" cy="17" r="6" />
            </g>
          )}
          {base === 'oops' && <path d="M148 40 q6 9 0 13 q-6 -4 0 -13 Z" fill="#9db4bf" stroke={INK} stroke-width="1.2" />}
          {base === 'sleep' && (
            <g class="podrick__z" font-family="Georgia, serif" font-style="italic" font-weight="700" fill="#5d564f">
              <text x="146" y="34" font-size="22">z</text>
              <text x="164" y="16" font-size="15">z</text>
            </g>
          )}
          <PoseProp pose={pose} />
          {base === 'wave' && (
            <path d="M178 54 q8 8 4 20 M186 46 q10 12 4 30" stroke="#8c7b5c" stroke-width="2" fill="none" stroke-linecap="round" opacity="0.8" />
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
        <path d="M4 -4 C-12 0 -20 22 -16 46 C-15 52 -9 54 -6 50 C-2 44 4 34 8 20 C10 10 9 0 4 -4 Z" fill={fill} stroke={INK} stroke-width="2.2" stroke-linejoin="round" />
        <path d="M-15 26 L2 22 M-13 37 L0 33" stroke="#3a3430" stroke-width="3.2" stroke-linecap="round" />
        <path d="M-15 46 l3 -6 M-10 50 l2 -7 M-5 47 l1 -6" stroke={INK} stroke-width="1.2" stroke-linecap="round" />
      </g>
    </g>
  );
}

function Eyes({ expr }: { expr: Expr }) {
  const eye = (x: number, side: -1 | 1) => {
    if (expr === 'happy')
      return <path d={`M${x - 10} 73 q10 -9 20 0`} stroke={INK} stroke-width="3.6" fill="none" stroke-linecap="round" />;
    if (expr === 'sleep')
      return <path d={`M${x - 10} 70 q10 7 20 0`} stroke={INK} stroke-width="3.4" fill="none" stroke-linecap="round" />;
    const r = expr === 'surprised' ? 13 : 12;
    const pr = expr === 'surprised' ? 5.5 : 8;
    const dx = expr === 'think' ? 3 : 0;
    const dy = expr === 'think' ? -2 : 2;
    // heavy, put-upon eyelid: covers the top of the eye, drooping towards the outside
    const lidY = expr === 'surprised' ? null : expr === 'think' ? 64 : 66;
    return (
      <g>
        <circle cx={x} cy="70" r={r} fill="#efe9dc" stroke={INK} stroke-width="1.8" />
        <circle cx={x + dx * 0.5} cy={70 + dy * 0.5} r={r - 2.8} fill="#b9823e" />
        <circle cx={x + dx} cy={70 + dy} r={pr} fill="#1a1614" />
        <circle cx={x - 3.5 + dx} cy={68 + dy} r="2.6" fill="#fff" opacity="0.9" />
        {lidY != null && (
          <path
            d={`M${x - r - 1} ${lidY + side * -2} A${r + 1} ${r + 1} 0 0 1 ${x + r + 1} ${lidY + side * 2} Z`}
            fill="#a59e95"
            stroke={INK}
            stroke-width="2"
            stroke-linejoin="round"
          />
        )}
      </g>
    );
  };
  return (
    <g class={expr === 'neutral' || expr === 'think' ? 'podrick__eyes podrick__eyes--blink' : 'podrick__eyes'}>
      {eye(80, -1)}
      {eye(120, 1)}
      <g stroke={INK} stroke-width="2.6" fill="none" stroke-linecap="round">
        {/* faintly worried brows: inner ends raised */}
        {(expr === 'neutral' || expr === 'happy' || expr === 'sleep') && <path d="M67 53 L89 47 M111 47 L133 53" />}
        {expr === 'think' && <path d="M67 50 q11 -8 22 -3 M111 49 L133 53" />}
        {expr === 'surprised' && <path d="M68 48 q11 -8 22 -1 M110 47 q11 -7 22 1" />}
      </g>
    </g>
  );
}

/** Small props that tell the new poses apart while the drawn Podrick stands in for them. */
function PoseProp({ pose }: { pose: PodrickPose }) {
  const s = { stroke: INK, 'stroke-width': 1.4, 'stroke-linejoin': 'round' as const };
  switch (pose) {
    case 'tea':
      return (
        <g {...s}>
          <ellipse cx="36" cy="190" rx="20" ry="5" fill="#ece3cf" />
          <path d="M24 172 h24 q0 16 -12 17 q-12 -1 -12 -17 Z" fill="#ece3cf" />
          <path d="M48 176 q8 0 6 7 q-2 4 -8 3" fill="none" />
          <path d="M30 166 q-4 -6 2 -12 M40 166 q-4 -6 2 -12" stroke="#8c7b5c" fill="none" opacity="0.7" />
        </g>
      );
    case 'umbrella':
      return (
        <g {...s}>
          <path d="M160 40 V150 q0 10 -9 9" fill="none" stroke-width="2.4" />
          <path d="M114 44 Q160 -20 198 44 Q188 37 179 44 Q170 37 160 44 Q150 37 141 44 Q132 37 123 44 Q118 41 114 44 Z" fill="#2f2b2e" />
          <path d="M158 12 V5" stroke-width="2" />
          <g stroke="#7d93a0" stroke-width="1.3" opacity="0.6"><path d="M24 60 l-4 10 M14 96 l-4 10 M188 62 l-4 10 M192 102 l-4 10" /></g>
        </g>
      );
    case 'candle':
      return (
        <g {...s}>
          <circle cx="34" cy="150" r="20" fill="#f1c46a" opacity="0.18" stroke="none" />
          <path d="M22 204 h24 l-4 -6 h-16 Z" fill="#9b8248" />
          <rect x="29" y="160" width="10" height="38" fill="#ece3cf" />
          <path d="M34 160 v-4" />
          <path d="M34 140 q6 8 0 14 q-6 -6 0 -14 Z" fill="#e8a84a" stroke="#9a5a1e" />
        </g>
      );
    case 'magnify':
      return (
        <g {...s}>
          <path d="M172 186 L190 206" stroke-width="5" stroke="#5a3a26" stroke-linecap="round" />
          <circle cx="162" cy="174" r="16" fill="rgba(200,215,215,0.35)" stroke="#9b8248" stroke-width="4" />
          <circle cx="162" cy="174" r="18" fill="none" stroke-width="1" />
        </g>
      );
    case 'pencil':
      return (
        <g {...s}>
          <path d="M150 204 L186 150 L194 155 L158 209 Z" fill="#c9a24a" />
          <path d="M150 204 L158 209 L148 214 Z" fill="#ece3cf" />
          <path d="M186 150 L194 155 L197 150 L190 145 Z" fill="#b98080" />
        </g>
      );
    case 'party':
      return (
        <g {...s}>
          <path d="M84 30 L104 6 L120 26 Q102 34 84 30 Z" fill="#7b3940" />
          <path d="M92 22 L113 17 M98 14 L108 11" stroke="#c8b06a" stroke-width="2.4" />
          <circle cx="104" cy="6" r="4" fill="#c8b06a" />
          <g stroke="none"><rect x="24" y="40" width="5" height="3" fill="#7b3940" transform="rotate(30 26 41)" /><rect x="170" y="70" width="5" height="3" fill="#34584a" transform="rotate(-20 172 71)" /><rect x="160" y="30" width="5" height="3" fill="#c8b06a" /></g>
        </g>
      );
    case 'weep':
      return (
        <g fill="#9db4bf" stroke={INK} stroke-width="1">
          <path d="M74 84 q4 8 0 11 q-4 -3 0 -11 Z" />
          <path d="M126 86 q4 8 0 11 q-4 -3 0 -11 Z" />
          <path d="M70 104 q4 7 0 10 q-4 -3 0 -10 Z" />
        </g>
      );
    case 'trophy':
      return (
        <g {...s}>
          <path d="M150 156 h28 q0 22 -14 24 q-14 -2 -14 -24 Z" fill="#c8b06a" />
          <path d="M150 160 q-8 0 -6 8 q2 5 8 5 M178 160 q8 0 6 8 q-2 5 -8 5" fill="none" />
          <path d="M160 180 h8 v10 h6 v5 h-20 v-5 h6 Z" fill="#9b8248" />
        </g>
      );
    case 'dice':
      return (
        <g {...s}>
          <rect x="146" y="184" width="22" height="22" rx="4" fill="#ece3cf" transform="rotate(-12 157 195)" />
          <rect x="170" y="190" width="20" height="20" rx="4" fill="#ece3cf" transform="rotate(10 180 200)" />
          <g fill={INK} stroke="none"><circle cx="151" cy="192" r="2" /><circle cx="157" cy="195" r="2" /><circle cx="163" cy="198" r="2" /><circle cx="176" cy="196" r="2" /><circle cx="184" cy="204" r="2" /></g>
        </g>
      );
    case 'deal':
      return (
        <g {...s} fill="#ece3cf">
          <rect x="160" y="150" width="20" height="28" rx="3" transform="rotate(-18 170 176)" />
          <rect x="166" y="148" width="20" height="28" rx="3" />
          <rect x="172" y="150" width="20" height="28" rx="3" transform="rotate(18 182 176)" />
          <path d="M180 158 l4 6 l-4 6 l-4 -6 Z" fill="#7b3940" stroke="none" transform="rotate(18 182 176)" />
        </g>
      );
    case 'chess':
      return (
        <g {...s} fill="#2e2a28">
          <circle cx="36" cy="168" r="7" />
          <path d="M30 176 h12 l3 20 h-18 Z" />
          <path d="M24 196 h24 v6 h-24 Z" />
        </g>
      );
    case 'read':
      return (
        <g {...s}>
          <path d="M22 186 q14 -8 26 0 v-26 q-12 -8 -26 0 Z" fill="#ece3cf" />
          <path d="M48 186 q12 -8 24 0 v-26 q-12 -8 -24 0 Z" fill="#e4dac4" />
          <path d="M27 168 h14 M27 174 h14 M53 168 h14 M53 174 h12" stroke="#8c7b5c" stroke-width="1" />
        </g>
      );
    case 'teach':
      return <path d="M166 136 L198 98" stroke="#5a3a26" stroke-width="3.4" stroke-linecap="round" />;
    case 'sigh':
      return <path d="M128 100 q10 -2 12 6 q8 -2 8 6 q-6 6 -14 2 q-8 2 -8 -6 q-4 -4 2 -8 Z" fill="#e4ddd0" stroke={INK} stroke-width="1" opacity="0.8" />;
    case 'peek':
      return <text x="150" y="40" font-family="Georgia, serif" font-size="30" font-weight="700" fill="#5d564f">?</text>;
    default:
      return null;
  }
}
