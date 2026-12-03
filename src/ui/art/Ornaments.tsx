/**
 * House ornaments: brass baroque scrollwork with shells, wound with thorny bramble and small burgundy leaves.
 * Each uses ornaments/<id>.png when supplied, otherwise a drawn SVG/CSS stand-in in the same spirit (or nothing).
 */
import type { ComponentChildren } from 'preact';
import { useRef } from 'preact/hooks';
import { useArtChain } from './probe';
import { ornamentPath } from './paths';

const BRASS = '#a8894a';
const BRASS_HI = '#e2cc8e';
const BRASS_LO = '#5f4c26';
const THORN = '#4a2c25';
const LEAF = '#6e2430';

function Leaf({ x, y, r }: { x: number; y: number; r: number }) {
  return <path transform={`translate(${x} ${y}) rotate(${r})`} d="M0 0 C2 -3 6 -3 8 0 C6 3 2 3 0 0 Z" fill={LEAF} stroke="#3a1218" stroke-width="0.5" />;
}

/** Top-left corner: a C-scroll and a shell, with a bramble sprig. Mirror it for the other corners. */
export function DrawnCorner() {
  return (
    <svg viewBox="0 0 64 64" class="orn-svg" aria-hidden="true">
      <path d="M10 62 C16 46 12 34 22 26 C32 18 46 16 62 10" fill="none" stroke={THORN} stroke-width="1.2" />
      <path d="M15 47 l-3 -1 M19 33 l-3 -2 M33 21 l-1 -3 M47 15 l0 -3" stroke={THORN} stroke-width="1" />
      <Leaf x={14} y={41} r={-120} /><Leaf x={26} y={24} r={-40} /><Leaf x={44} y={16} r={-160} /><Leaf x={54} y={13} r={-20} />
      <path d="M4 62 V20 C4 10 10 4 20 4 H62" fill="none" stroke={BRASS_LO} stroke-width="4.2" stroke-linecap="round" />
      <path d="M4 62 V20 C4 10 10 4 20 4 H62" fill="none" stroke={BRASS} stroke-width="2.6" stroke-linecap="round" />
      <path d="M5 60 V21 C5 12 11 6 20 5" fill="none" stroke={BRASS_HI} stroke-width="0.7" opacity="0.8" />
      <path d="M4 34 C4 24 15 22 16 28 C17 33 10 34 10 29" fill="none" stroke={BRASS} stroke-width="2" stroke-linecap="round" />
      <path d="M34 4 C24 4 22 15 28 16 C33 17 34 10 29 10" fill="none" stroke={BRASS} stroke-width="2" stroke-linecap="round" />
      <path d="M7 7 L22 9 A15 15 0 0 1 9 22 Z" fill={BRASS} stroke={BRASS_LO} stroke-width="0.8" />
      <path d="M7 7 L20 13 M7 7 L16 18 M7 7 L12 20" stroke={BRASS_LO} stroke-width="0.7" />
    </svg>
  );
}

/** A 6:1 divider. */
export function Divider({ class: cls = '' }: { class?: string }) {
  const ref = useRef<HTMLDivElement>(null);
  const path = useArtChain([ornamentPath('divider')], { lazy: true, ref });
  return (
    <div ref={ref} class={`orn-divider ${cls}`} role="presentation">
      {path ? <img src={path} alt="" decoding="async" /> : (
        <svg viewBox="0 0 240 24" class="orn-svg" aria-hidden="true">
          <path d="M8 13 C40 6 70 20 104 12 M136 12 C170 20 200 6 232 13" fill="none" stroke={THORN} stroke-width="1" />
          <path d="M30 9 l-1 -3 M58 14 l1 3 M84 13 l0 3 M156 13 l0 3 M182 14 l-1 3 M210 9 l1 -3" stroke={THORN} stroke-width="0.9" />
          <Leaf x={44} y={10} r={-30} /><Leaf x={72} y={16} r={20} /><Leaf x={168} y={16} r={160} /><Leaf x={196} y={10} r={210} />
          <path d="M24 12 H96 M144 12 H216" stroke={BRASS} stroke-width="1.4" />
          <path d="M108 12 C100 4 90 8 92 14 C94 19 100 16 98 12 M132 12 C140 4 150 8 148 14 C146 19 140 16 142 12" fill="none" stroke={BRASS} stroke-width="1.8" stroke-linecap="round" />
          <path d="M120 3 L127 14 A8 8 0 0 1 113 14 Z" fill={BRASS} stroke={BRASS_LO} stroke-width="0.8" />
          <path d="M120 3 L117 15 M120 3 L120 16 M120 3 L123 15" stroke={BRASS_LO} stroke-width="0.6" />
          <circle cx="24" cy="12" r="1.8" fill={BRASS} /><circle cx="216" cy="12" r="1.8" fill={BRASS} />
        </svg>
      )}
    </div>
  );
}

/** Four corners for a panel or dialog (the parent needs position: relative). */
export function Corners() {
  const ref = useRef<HTMLSpanElement>(null);
  const path = useArtChain([ornamentPath('corner')], { lazy: true, ref });
  return (
    <span ref={ref} class="orn-corners" aria-hidden="true">
      {(['tl', 'tr', 'bl', 'br'] as const).map((c) => (
        <span class={`orn-corner orn-corner--${c}`}>{path ? <img src={path} alt="" decoding="async" /> : <DrawnCorner />}</span>
      ))}
    </span>
  );
}

/** Overlay frame for a 4:3 picture; the drawn stand-in is a brass double rule (CSS). */
export function FrameRect() {
  const path = useArtChain([ornamentPath('frame-rect')]);
  return <span class={`orn-frame orn-frame--rect ${path ? '' : 'orn-frame--drawn'}`} aria-hidden="true">{path && <img src={path} alt="" />}</span>;
}

/** Overlay frame for a 16:9 scene; the drawn stand-in is a brass rule with scrolled corners. */
export function FrameWide() {
  const path = useArtChain([ornamentPath('frame-wide')]);
  return (
    <span class={`orn-frame orn-frame--wide ${path ? '' : 'orn-frame--drawn'}`} aria-hidden="true">
      {path ? <img src={path} alt="" /> : (['tl', 'tr', 'bl', 'br'] as const).map((c) => <span class={`orn-corner orn-corner--${c}`}><DrawnCorner /></span>)}
    </span>
  );
}

/** Overlay frame for an oval portrait. Nothing drawn: the portrait has its own rim. */
export function FrameOval() {
  const path = useArtChain([ornamentPath('frame-oval')]);
  return path ? <span class="orn-frame orn-frame--oval" aria-hidden="true"><img src={path} alt="" /></span> : null;
}

/** A ribbon banner with a few words on it. */
export function Banner({ children, class: cls = '' }: { children: ComponentChildren; class?: string }) {
  const path = useArtChain([ornamentPath('banner')]);
  return (
    <span class={`orn-banner ${path ? 'orn-banner--art' : 'orn-banner--drawn'} ${cls}`}>
      {path && <img src={path} alt="" aria-hidden="true" />}
      <span class="orn-banner__text">{children}</span>
    </span>
  );
}

/** A wax seal. */
export function WaxSeal({ size = 44, class: cls = '', label }: { size?: number; class?: string; label?: string }) {
  const path = useArtChain([ornamentPath('wax-seal')]);
  const px = `${size}px`;
  return (
    <span class={`orn-seal ${cls}`} style={{ width: px, height: px }} role={label ? 'img' : undefined} aria-label={label} aria-hidden={label ? undefined : true}>
      {path ? <img src={path} alt="" /> : (
        <svg viewBox="0 0 48 48" class="orn-svg">
          <path d="M24 2 C30 3 33 1 37 5 C41 9 45 10 45 16 C46 21 47 25 45 30 C44 36 45 40 40 43 C35 46 30 46 24 46 C18 47 13 45 9 42 C4 39 3 35 3 29 C2 23 1 18 4 13 C7 8 11 4 17 3 C20 2 22 2 24 2 Z" fill={LEAF} />
          <circle cx="24" cy="24" r="15" fill="#5a1c26" stroke="#3a1218" stroke-width="1" />
          <circle cx="24" cy="24" r="12.5" fill="none" stroke="#8a3a48" stroke-width="0.8" stroke-dasharray="1.5 1.5" />
          <text x="24" y="30.5" text-anchor="middle" font-family="Cinzel Decorative, Georgia, serif" font-size="17" font-weight="700" fill="#8f3f4d">P</text>
          <path d="M13 12 q5 -4 10 -4" stroke="#b05a68" stroke-width="1.4" fill="none" stroke-linecap="round" opacity="0.6" />
        </svg>
      )}
    </span>
  );
}
