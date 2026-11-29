import { useLayoutEffect, useRef } from 'preact/hooks';
import type { Ref } from 'preact';
import { isRed, rankLabel, cardName, type Card, type Suit } from './types';
import { prefersReducedMotion } from '@/core/settings';
import './cards.css';

/**
 * One playing card drawn in SVG (viewBox 0 0 250 350, the classic 5:7 poker ratio).
 * Size it with CSS: the card fills its container's width (set --card-w on a parent or width on the element).
 *
 * Drawing: every shape that repeats (suit glyphs, court figures, back pattern, paper gradient) lives ONCE in a
 * hidden sprite <svg id="pc-sprite"> injected into <body> on first import, and each card refers to it with
 * <use href="#pc-...">. So 104 cards on screen means 104 tiny SVGs and no duplicate ids.
 * Suit glyphs are paths (no font characters); ranks use the bundled display font.
 *
 * Props (all optional except card for a face):
 *   card, faceUp (default true), selected, disabled, highlight, class, style, onClick, data-*
 *   index:  'classic' (corner rank + suit, both ends; default) | 'large' (jumbo rank top-left and suit top-right,
 *           readable on 32-48px wide cards and in tightly fanned piles; centre art is shrunk underneath)
 *   label:  override the aria-label
 *   onPointerDown / onDblClick / onContextMenu: passed to the root element
 *   elRef:  ref to the root <div>
 *   flipAnim: animate a turn-over when faceUp changes (default true; respects reduced motion)
 * The root always carries data-flip-id={card.id} so `useFlip` in ./motion.ts can track it.
 */
export interface PlayingCardProps {
  card?: Card | null;
  faceUp?: boolean;
  selected?: boolean;
  /** dim a card that can't be played */
  disabled?: boolean;
  /** glow, e.g. hint or legal target */
  highlight?: boolean;
  /** 'classic' corner indices or 'large' jumbo indices for small cards / tight fans */
  index?: 'classic' | 'large';
  label?: string;
  class?: string;
  style?: string | Record<string, string | number>;
  onClick?: (e: MouseEvent) => void;
  onDblClick?: (e: MouseEvent) => void;
  onPointerDown?: (e: PointerEvent) => void;
  onContextMenu?: (e: MouseEvent) => void;
  elRef?: Ref<HTMLDivElement>;
  flipAnim?: boolean;
  title?: string;
  /** pass-through for drag handlers and data-tut */
  [k: `data-${string}`]: string | undefined;
}

export function PlayingCard({
  card, faceUp = true, selected, disabled, highlight, index = 'classic', label, class: cls = '', style, onClick, onDblClick,
  onPointerDown, onContextMenu, elRef, flipAnim = true, title, ...rest
}: PlayingCardProps) {
  ensureSprite();
  const aria = label ?? (!card ? 'Empty' : faceUp ? cardName(card) : 'Face-down card');
  const svgRef = useRef<HTMLDivElement>(null);
  const prevFace = useRef(faceUp);
  useLayoutEffect(() => {
    if (prevFace.current !== faceUp) {
      prevFace.current = faceUp;
      const el = svgRef.current;
      if (flipAnim && el && el.animate && !prefersReducedMotion()) {
        el.animate([{ transform: 'scaleX(0.05)' }, { transform: 'scaleX(1)' }], { duration: 200, easing: 'ease-out' });
      }
    }
  }, [faceUp]);
  return (
    <div
      ref={elRef}
      class={`pcard ${selected ? 'pcard--selected' : ''} ${disabled ? 'pcard--disabled' : ''} ${highlight ? 'pcard--hl' : ''} ${cls}`}
      style={style}
      role={onClick ? 'button' : 'img'}
      tabIndex={onClick ? 0 : undefined}
      aria-label={aria}
      title={title}
      data-flip-id={card?.id}
      onClick={onClick}
      onDblClick={onDblClick}
      onPointerDown={onPointerDown}
      onContextMenu={onContextMenu}
      onKeyDown={onClick ? (e) => (e.key === 'Enter' || e.key === ' ') && (e.preventDefault(), onClick(e as unknown as MouseEvent)) : undefined}
      {...rest}
    >
      <div class="pcard__inner" ref={svgRef}>
        {card && faceUp ? <CardFace card={card} index={index} /> : <CardBack />}
      </div>
    </div>
  );
}

/** An empty slot outline (foundation, free cell...). A short label (A, K, a suit letter S/H/D/C) is drawn inside. */
export function CardSlot({ label, class: cls = '', onClick, suit, ...rest }: {
  label?: string; class?: string; onClick?: () => void; suit?: Suit; [k: `data-${string}`]: string | undefined;
}) {
  ensureSprite();
  const sym = suit ?? (label && /^[SHDC]$/.test(label) ? (label as Suit) : undefined);
  return (
    <div class={`pcard pcard--slot ${cls}`} onClick={onClick} role={onClick ? 'button' : undefined} aria-label={label && label.length > 2 ? label : 'Empty space'} {...rest}>
      <svg viewBox="0 0 250 350" class="pcard__svg" aria-hidden="true">
        <rect x="8" y="8" width="234" height="334" rx="18" fill="none" stroke="currentColor" stroke-width="5" stroke-dasharray="16 10" opacity="0.45" />
        <rect x="24" y="24" width="202" height="302" rx="10" fill="none" stroke="currentColor" stroke-width="2" opacity="0.2" />
        {sym ? (
          <use href={`#pc-${sym}`} x="75" y="125" width="100" height="100" style={{ color: 'currentColor' }} opacity="0.32" />
        ) : label && label.length <= 2 ? (
          <text x="125" y="206" text-anchor="middle" font-size="96" fill="currentColor" opacity="0.35" font-family="var(--font-display)" font-weight="700">{label}</text>
        ) : null}
      </svg>
    </div>
  );
}

/** A suit glyph as inline SVG (same paths as the cards). Colour follows `color` unless `coloured`. */
export function SuitGlyph({ suit, size = '1em', coloured = true, class: cls = '' }: { suit: Suit; size?: string; coloured?: boolean; class?: string }) {
  ensureSprite();
  const col = coloured ? (suit === 'H' || suit === 'D' ? 'var(--card-red, #9a2b2b)' : 'var(--card-black, #1f1c1a)') : 'currentColor';
  return (
    <svg viewBox="0 0 100 100" width={size} height={size} class={`suitglyph ${cls}`} style={{ color: col }} aria-hidden="true">
      <use href={`#pc-${suit}`} width="100" height="100" />
    </svg>
  );
}

// ---------------------------------------------------------------------------------------------------------
// Face

/** pip centres [x, y, flipped] in a 250x350 card */
const L = 84, R = 166, C = 125, T = 68, B = 282, M = 175;
const q1 = T + (B - T) / 3, q2 = T + (2 * (B - T)) / 3;
const PIPS: Record<number, [number, number, boolean?][]> = {
  2: [[C, T], [C, B, true]],
  3: [[C, T], [C, M], [C, B, true]],
  4: [[L, T], [R, T], [L, B, true], [R, B, true]],
  5: [[L, T], [R, T], [C, M], [L, B, true], [R, B, true]],
  6: [[L, T], [R, T], [L, M], [R, M], [L, B, true], [R, B, true]],
  7: [[L, T], [R, T], [C, (T + M) / 2], [L, M], [R, M], [L, B, true], [R, B, true]],
  8: [[L, T], [R, T], [C, (T + M) / 2], [L, M], [R, M], [C, (M + B) / 2, true], [L, B, true], [R, B, true]],
  9: [[L, T], [R, T], [L, q1], [R, q1], [C, M], [L, q2, true], [R, q2, true], [L, B, true], [R, B, true]],
  10: [[L, T], [R, T], [C, (T + q1) / 2], [L, q1], [R, q1], [L, q2, true], [R, q2, true], [C, (q2 + B) / 2, true], [L, B, true], [R, B, true]],
};
const PIP_SIZE = 46;

function Pip({ suit, x, y, size, flip }: { suit: Suit | 'X'; x: number; y: number; size: number; flip?: boolean }) {
  return (
    <use
      href={`#pc-${suit}`}
      x={x - size / 2}
      y={y - size / 2}
      width={size}
      height={size}
      transform={flip ? `rotate(180 ${x} ${y})` : undefined}
    />
  );
}

function Index({ lab, suit, large }: { lab: string; suit: Suit | 'X'; large?: boolean }) {
  const ten = lab === '10';
  if (large) {
    return (
      <g>
        <text x="18" y="102" font-size="108" textLength={ten ? 118 : undefined} lengthAdjust="spacingAndGlyphs" class="pcard__rank">{lab}</text>
        <Pip suit={suit} x={ten ? 206 : 200} y={60} size={ten ? 60 : 72} />
      </g>
    );
  }
  return (
    <g>
      <text x="32" y="70" font-size="64" text-anchor="middle" textLength={ten ? 54 : undefined} lengthAdjust="spacingAndGlyphs" class="pcard__rank">{lab}</text>
      <Pip suit={suit} x={32} y={98} size={34} />
    </g>
  );
}

/** The face of a card (exported for previews and rules pages). */
export function CardFace({ card, index = 'classic' }: { card: Card; index?: 'classic' | 'large' }) {
  ensureSprite();
  const large = index === 'large';
  const ink = card.rank === 0 ? 'var(--card-black, #1f1c1a)' : isRed(card) ? 'var(--card-red, #9a2b2b)' : 'var(--card-black, #1f1c1a)';
  const centre = large ? 'translate(125 238) scale(0.64) translate(-125 -175)' : undefined;
  const pip = large ? 56 : PIP_SIZE;
  if (card.rank === 0) {
    return (
      <svg viewBox="0 0 250 350" class="pcard__svg" style={{ color: ink }} aria-hidden="true">
        <rect x="1.5" y="1.5" width="247" height="347" rx="17" class="pcard__paper" fill="url(#pc-paper-grad)" />
        <g class="pcard__joker-idx" fill="currentColor">
          <text x="30" y="56" font-size="40" text-anchor="middle" class="pcard__rank">J</text>
          <text x="30" y="92" font-size="30" text-anchor="middle" class="pcard__rank">O</text>
          <text x="30" y="122" font-size="30" text-anchor="middle" class="pcard__rank">K</text>
          <Pip suit="X" x={30} y={146} size={30} />
        </g>
        {!large && (
          <g transform="rotate(180 125 175)" fill="currentColor">
            <text x="30" y="56" font-size="40" text-anchor="middle" class="pcard__rank">J</text>
            <text x="30" y="92" font-size="30" text-anchor="middle" class="pcard__rank">O</text>
            <text x="30" y="122" font-size="30" text-anchor="middle" class="pcard__rank">K</text>
            <Pip suit="X" x={30} y={146} size={30} />
          </g>
        )}
        <use href="#pc-joker" transform={large ? 'translate(125 200) scale(0.8) translate(-125 -175)' : undefined} />
      </svg>
    );
  }
  const suit = card.suit as Suit;
  const lab = rankLabel(card.rank);
  const court = card.rank >= 11;
  return (
    <svg viewBox="0 0 250 350" class="pcard__svg" style={{ color: ink }} aria-hidden="true">
      <rect x="1.5" y="1.5" width="247" height="347" rx="17" class="pcard__paper" fill="url(#pc-paper-grad)" />
      <g fill="currentColor">
        <Index lab={lab} suit={suit} large={large} />
        {!large && (
          <g transform="rotate(180 125 175)">
            <Index lab={lab} suit={suit} />
          </g>
        )}
      </g>
      <g transform={centre}>
        {card.rank === 1 && (suit === 'S' ? <use href="#pc-ace-spades" /> : <Pip suit={suit} x={125} y={175} size={118} />)}
        {card.rank > 1 && card.rank <= 10 && PIPS[card.rank].map(([x, y, f]) => <Pip suit={suit} x={x} y={y} size={pip} flip={f} />)}
        {court && <Court rank={card.rank} suit={suit} />}
      </g>
    </svg>
  );
}

const COURT_KEY: Record<number, string> = { 11: 'J', 12: 'Q', 13: 'K' };

function Court({ rank, suit }: { rank: number; suit: Suit }) {
  const k = COURT_KEY[rank];
  return (
    <g class={`pcard__court pcard__court--${suit}`}>
      <use href="#pc-court-frame" />
      <use href={`#pc-${k}`} />
      <use href={`#pc-item-${k}${suit}`} />
      <Pip suit={suit} x={80} y={44} size={24} />
      <g transform="rotate(180 125 175)">
        <use href={`#pc-${k}`} />
        <use href={`#pc-item-${k}${suit}`} />
        <Pip suit={suit} x={80} y={44} size={24} />
      </g>
      <use href="#pc-court-divider" />
    </g>
  );
}

/** The back of a card: dusty claret with a tarnished-brass etched lattice and rosette. */
export function CardBack() {
  ensureSprite();
  return (
    <svg viewBox="0 0 250 350" class="pcard__svg" aria-hidden="true">
      <use href="#pc-back" />
    </svg>
  );
}

// ---------------------------------------------------------------------------------------------------------
// The shared sprite (defined once per document)

const INK = '#221c18';
const SKIN = '#efdcc2';
const GOLD = 'var(--pc-gold,#b39246)';
const ROBE = 'var(--pc-robe)';
const ROBE2 = 'var(--pc-robe2)';
const HAIR = 'var(--pc-hair)';
const JEWEL = 'var(--pc-jewel)';

const SUIT_PATHS: Record<string, string> = {
  H: '<path d="M50 93C43 83 5 61 5 33 5 17 17 7 30.5 7 39.5 7 46.5 12.5 50 21 53.5 12.5 60.5 7 69.5 7 83 7 95 17 95 33 95 61 57 83 50 93Z"/>',
  D: '<path d="M50 3Q63 30 87 50 63 70 50 97 37 70 13 50 37 30 50 3Z"/>',
  S: '<path d="M50 4C57 20 95 40 95 63 95 77 84 85 72 85 63 85 57 80 54 75 55 84 60 91 69 96H31C40 91 45 84 46 75 43 80 37 85 28 85 16 85 5 77 5 63 5 40 43 20 50 4Z"/>',
  C: '<circle cx="50" cy="28" r="20.5"/><circle cx="26" cy="59" r="20.5"/><circle cx="74" cy="59" r="20.5"/><path d="M44 40h12v24h-12z"/><path d="M50 56C51 76 57 88 69 96H31C43 88 49 76 50 56Z"/>',
  X: '<path d="M50 6l11.5 29.5 31.5 2-24.5 20 8 30.5L50 71l-26.5 17 8-30.5L7 37.5l31.5-2z"/>',
};

// Court figures: the TOP HALF only, in card coordinates (frame x 60..190, y 24..175). Mirrored by the card.
const hatch = (d: string) => `<path d="${d}" fill="url(#pc-hatch)"/>`;
const face = (cy: number) => `
  <ellipse cx="125" cy="${cy}" rx="17.5" ry="21.5" fill="${SKIN}" stroke="${INK}" stroke-width="2"/>
  <path d="M113 ${cy - 4}q5-4 9 0M128 ${cy - 4}q5-4 9 0" fill="none" stroke="${INK}" stroke-width="2" stroke-linecap="round"/>
  <circle cx="117.5" cy="${cy - 1.5}" r="1.8" fill="${INK}"/><circle cx="132.5" cy="${cy - 1.5}" r="1.8" fill="${INK}"/>
  <path d="M125.5 ${cy - 1}q-5 9 -1 11" fill="none" stroke="${INK}" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"/>`;

const KING = `
  <path d="M66 175L70 142Q74 120 98 112L112 107H138L152 112Q176 120 180 142L184 175Z" fill="${ROBE}" stroke="${INK}" stroke-width="2"/>
  ${hatch('M66 175L70 142Q74 120 98 112L112 107H138L152 112Q176 120 180 142L184 175Z')}
  <path d="M113 116H137L141 175H109Z" fill="${GOLD}" stroke="${INK}" stroke-width="1.6"/>
  <path d="M112 130H138M111 146H139M110 162H140" stroke="${INK}" stroke-width="1.3"/>
  <path d="M118 123l7 4 7-4M117 139l8 4 8-4M116 155l9 4 9-4M115 171l10 3 10-3" fill="none" stroke="${INK}" stroke-width="1.2"/>
  <path d="M72 146Q86 128 104 118" fill="none" stroke="${GOLD}" stroke-width="5"/>
  <path d="M178 146Q164 128 146 118" fill="none" stroke="${GOLD}" stroke-width="5"/>
  <path d="M90 113Q125 134 160 113L164 124Q125 150 86 124Z" fill="#efe6d2" stroke="${INK}" stroke-width="1.8"/>
  <path d="M100 122l2 6 2-6zM114 128l2 6 2-6zM132 128l2 6 2-6zM146 122l2 6 2-6z" fill="${INK}"/>
  <path d="M105 70Q96 86 101 104L109 96Q106 84 108 74ZM145 70Q154 86 149 104L141 96Q144 84 142 74Z" fill="${HAIR}" stroke="${INK}" stroke-width="1.4"/>
  ${face(78)}
  <path d="M106 86Q108 114 125 119Q142 114 144 86Q137 98 125 97Q113 98 106 86Z" fill="${HAIR}" stroke="${INK}" stroke-width="1.5"/>
  <path d="M112 113l4 4M119 116l2 4M131 116l-2 4M138 113l-4 4" stroke="${INK}" stroke-width="1" opacity=".6"/>
  <path d="M111 96Q118 89 125 93Q132 89 139 96Q132 99 125 96Q118 99 111 96Z" fill="${HAIR}" stroke="${INK}" stroke-width="1.2"/>
  <path d="M102 60L104 50L99 29L112 41L118 22L125 38L132 22L138 41L151 29L146 50L148 60Z" fill="${GOLD}" stroke="${INK}" stroke-width="2" stroke-linejoin="round"/>
  ${hatch('M102 60L104 50L99 29L112 41L118 22L125 38L132 22L138 41L151 29L146 50L148 60Z')}
  <rect x="103" y="50" width="44" height="10" fill="${GOLD}" stroke="${INK}" stroke-width="1.6"/>
  <circle cx="125" cy="55" r="3.4" fill="${JEWEL}" stroke="${INK}" stroke-width="1"/><circle cx="112" cy="55" r="2.4" fill="${JEWEL}"/><circle cx="138" cy="55" r="2.4" fill="${JEWEL}"/>
  <circle cx="99" cy="29" r="2.8" fill="${GOLD}" stroke="${INK}"/><circle cx="118" cy="22" r="2.8" fill="${GOLD}" stroke="${INK}"/><circle cx="132" cy="22" r="2.8" fill="${GOLD}" stroke="${INK}"/><circle cx="151" cy="29" r="2.8" fill="${GOLD}" stroke="${INK}"/>`;

const QUEEN = `
  <path d="M100 66Q125 38 150 66L158 116Q150 98 146 74Q125 58 104 74Q100 98 92 116Z" fill="${ROBE2}" stroke="${INK}" stroke-width="1.6"/>
  ${hatch('M100 66Q125 38 150 66L158 116Q150 98 146 74Q125 58 104 74Q100 98 92 116Z')}
  <path d="M66 175L70 144Q76 122 100 115H150Q174 122 180 144L184 175Z" fill="${ROBE}" stroke="${INK}" stroke-width="2"/>
  ${hatch('M66 175L70 144Q76 122 100 115H150Q174 122 180 144L184 175Z')}
  <path d="M110 118H140L132 175H118Z" fill="${GOLD}" stroke="${INK}" stroke-width="1.6"/>
  <path d="M114 130l11 7 11-7M116 146l9 6 9-6M118 162l7 5 7-5" fill="none" stroke="${INK}" stroke-width="1.3"/>
  <path d="M100 115Q125 136 150 115" fill="none" stroke="${INK}" stroke-width="1.6"/>
  <path d="M104 114Q125 130 146 114L144 110Q125 122 106 110Z" fill="${SKIN}" stroke="${INK}" stroke-width="1.2"/>
  <path d="M106 118Q125 132 144 118" fill="none" stroke="${JEWEL}" stroke-width="3" stroke-dasharray="1 4" stroke-linecap="round"/>
  <path d="M106 72Q98 96 103 118L112 108Q107 92 110 78ZM144 72Q152 96 147 118L138 108Q143 92 140 78Z" fill="${HAIR}" stroke="${INK}" stroke-width="1.4"/>
  ${face(84)}
  <path d="M120 97q5 3 10 0" fill="none" stroke="#8a3434" stroke-width="2.4" stroke-linecap="round"/>
  <path d="M108 72Q125 56 142 72Q134 66 125 67Q116 66 108 72Z" fill="${HAIR}" stroke="${INK}" stroke-width="1.2"/>
  <path d="M107 62L109 46L116 54L125 38L134 54L141 46L143 62Z" fill="${GOLD}" stroke="${INK}" stroke-width="1.8" stroke-linejoin="round"/>
  <circle cx="125" cy="56" r="3" fill="${JEWEL}" stroke="${INK}" stroke-width="1"/><circle cx="125" cy="38" r="2.6" fill="${GOLD}" stroke="${INK}"/>`;

const JACK = `
  <path d="M68 175L72 146Q78 126 102 119H148Q172 126 178 146L182 175Z" fill="${ROBE}" stroke="${INK}" stroke-width="2"/>
  ${hatch('M68 175L72 146Q78 126 102 119H148Q172 126 178 146L182 175Z')}
  <path d="M72 158H178" stroke="${GOLD}" stroke-width="6"/>
  <path d="M72 158H178" stroke="${INK}" stroke-width="1" stroke-dasharray="3 5"/>
  <path d="M117 122H133V175H117Z" fill="${ROBE2}" stroke="${INK}" stroke-width="1.4"/>
  <circle cx="125" cy="134" r="2.4" fill="${GOLD}"/><circle cx="125" cy="146" r="2.4" fill="${GOLD}"/><circle cx="125" cy="168" r="2.4" fill="${GOLD}"/>
  <path d="M98 117Q125 138 152 117L148 130Q125 148 102 130Z" fill="#efe6d2" stroke="${INK}" stroke-width="1.6"/>
  <path d="M106 76Q102 100 109 110L113 96Q110 86 112 78ZM144 76Q148 100 141 110L137 96Q140 86 138 78Z" fill="${HAIR}" stroke="${INK}" stroke-width="1.4"/>
  ${face(86)}
  <path d="M119 99q6 3 12 0" fill="none" stroke="${INK}" stroke-width="1.6" stroke-linecap="round"/>
  <path d="M146 58Q170 34 164 18Q160 34 150 44Q156 30 152 22Q148 40 140 56Z" fill="${JEWEL}" stroke="${INK}" stroke-width="1.4"/>
  <path d="M104 66Q118 34 148 58L146 66Z" fill="${ROBE2}" stroke="${INK}" stroke-width="1.8"/>
  ${hatch('M104 66Q118 34 148 58L146 66Z')}
  <path d="M98 70Q125 54 154 64L152 72Q125 64 100 78Z" fill="${GOLD}" stroke="${INK}" stroke-width="1.8"/>`;

// Items held, by rank+suit, in top-half coordinates.
const STEEL = '#cfc8b8';
const WOOD = '#6a4a32';
const sceptre = `<path d="M162 172L167 66" stroke="${INK}" stroke-width="7" stroke-linecap="round"/><path d="M162 172L167 66" stroke="${GOLD}" stroke-width="4"/>
  <circle cx="167.5" cy="60" r="7" fill="${GOLD}" stroke="${INK}" stroke-width="1.6"/><path d="M167.5 45v8M163.5 49h8" stroke="${INK}" stroke-width="2.2"/>`;
const hand = (x: number, y: number) => `<ellipse cx="${x}" cy="${y}" rx="7" ry="6" fill="${SKIN}" stroke="${INK}" stroke-width="1.5"/>`;
const sword = (x: number) => `<path d="M${x} 172V52l-4.5 -10 -4.5 10v120Z" transform="translate(4.5 0)" fill="${STEEL}" stroke="${INK}" stroke-width="1.6"/>
  <path d="M${x} 172V56" stroke="${INK}" stroke-width=".8" transform="translate(4.5 0)" opacity=".5"/>
  <path d="M${x - 10} 150H${x + 10}" transform="translate(4.5 0)" stroke="${INK}" stroke-width="6" stroke-linecap="round"/><path d="M${x - 10} 150H${x + 10}" transform="translate(4.5 0)" stroke="${GOLD}" stroke-width="3.5" stroke-linecap="round"/>`;
const axe = (x: number) => `<path d="M${x} 174L${x + 4} 62" stroke="${INK}" stroke-width="6" stroke-linecap="round"/><path d="M${x} 174L${x + 4} 62" stroke="${WOOD}" stroke-width="3.5"/>
  <path d="M${x + 4} 70Q${x + 26} 62 ${x + 22} 92Q${x + 12} 82 ${x + 3} 86Z" fill="${STEEL}" stroke="${INK}" stroke-width="1.6"/>`;
const orb = `<circle cx="160" cy="132" r="11" fill="${GOLD}" stroke="${INK}" stroke-width="1.8"/><path d="M149 132H171M160 121V143" stroke="${INK}" stroke-width="1.2"/>
  <path d="M160 121V110M155 114H165" stroke="${INK}" stroke-width="2.4"/>`;
const rose = (x: number, y: number) => `<path d="M${x + 6} ${y + 44}Q${x} ${y + 22} ${x + 2} ${y + 6}" fill="none" stroke="#3c6446" stroke-width="2.6"/>
  <path d="M${x + 4} ${y + 26}q-10 -6 -12 2q8 2 12 -2z" fill="#3c6446"/>
  <circle cx="${x + 2}" cy="${y}" r="8" fill="#8a3434" stroke="${INK}" stroke-width="1.4"/><path d="M${x - 3} ${y}q5 -5 10 0q-5 5 -10 0" fill="none" stroke="${INK}" stroke-width="1"/>`;
const halberd = `<path d="M164 174L168 40" stroke="${INK}" stroke-width="6" stroke-linecap="round"/><path d="M164 174L168 40" stroke="${WOOD}" stroke-width="3.5"/>
  <path d="M168 40l-4 -14 8 0z" fill="${STEEL}" stroke="${INK}" stroke-width="1.4"/><path d="M167 52Q184 50 184 66Q176 60 166 64Z" fill="${STEEL}" stroke="${INK}" stroke-width="1.5"/>`;
const leaf = `<path d="M84 172Q82 120 92 92" fill="none" stroke="#3c6446" stroke-width="3"/>
  <path d="M92 92q-14 -10 -8 -26q12 10 8 26zM88 116q-14 -4 -14 -18q12 4 14 18zM90 106q12 -8 18 -2q-8 10 -18 2z" fill="#4a5e34" stroke="${INK}" stroke-width="1.2"/>`;
const arrow = `<path d="M86 172L92 46" stroke="${INK}" stroke-width="5" stroke-linecap="round"/><path d="M86 172L92 46" stroke="${WOOD}" stroke-width="2.6"/>
  <path d="M92 36l-6 14h12z" fill="${STEEL}" stroke="${INK}" stroke-width="1.4"/><path d="M87 160l-6 10M87 160l6 10M87 152l-6 10M87 152l6 10" stroke="${JEWEL}" stroke-width="2.4"/>`;

const ITEMS: Record<string, string> = {
  KS: sceptre + hand(162, 142),
  KH: sword(80) + hand(84, 140),
  KD: axe(160) + hand(161, 140),
  KC: orb + hand(160, 148),
  QS: sceptre + hand(162, 146),
  QH: rose(88, 98) + hand(94, 142),
  QD: rose(158, 96) + hand(164, 142),
  QC: rose(88, 98) + hand(94, 142),
  JS: halberd + hand(165, 140),
  JH: leaf + hand(86, 146),
  JD: axe(162) + hand(163, 142),
  JC: arrow + hand(88, 146),
};

const COURT_FRAME = `
  <rect x="60" y="24" width="130" height="302" rx="6" fill="var(--pc-tint,#efe4cc)" stroke="currentColor" stroke-width="2.6"/>
  <rect x="60" y="24" width="130" height="302" rx="6" fill="url(#pc-hatch-fine)"/>
  <rect x="65" y="29" width="120" height="292" rx="4" fill="none" stroke="currentColor" stroke-width="1" opacity=".55"/>`;
const COURT_DIVIDER = `<path d="M62 175H188" stroke="${INK}" stroke-width="2"/><path d="M118 175l7-6 7 6-7 6z" fill="${GOLD}" stroke="${INK}" stroke-width="1.2"/>`;

const ACE_SPADES = `
  <circle cx="125" cy="175" r="86" fill="none" stroke="currentColor" stroke-width="1.5" opacity=".5"/>
  <circle cx="125" cy="175" r="80" fill="none" stroke="currentColor" stroke-width="5" stroke-dasharray="1.5 7" stroke-linecap="round" opacity=".55"/>
  <path d="M68 258Q40 175 68 92M182 258Q210 175 182 92" fill="none" stroke="currentColor" stroke-width="1.6" opacity=".4"/>
  <use href="#pc-S" x="62" y="108" width="126" height="126"/>
  <path d="M125 132C128 142 146 152 146 164 146 170 141 173 136 173 131 173 127 170 125 166 123 170 119 173 114 173 109 173 104 170 104 164 104 152 122 142 125 132Z" fill="var(--card-paper,#f8f1e1)" opacity=".9"/>
  <path d="M125 142C127 148 138 155 138 162 138 165 135 167 132 167" fill="none" stroke="currentColor" stroke-width="1.4"/>`;

const JOKER = `
  <rect x="58" y="34" width="134" height="282" rx="8" fill="#efe4cc" stroke="${INK}" stroke-width="2.4"/>
  <rect x="58" y="34" width="134" height="282" rx="8" fill="url(#pc-hatch-fine)"/>
  <path d="M76 300Q76 236 125 226Q174 236 174 300Z" fill="#5a4865" stroke="${INK}" stroke-width="2"/>
  ${hatch('M76 300Q76 236 125 226Q174 236 174 300Z')}
  <path d="M125 226V300" stroke="${GOLD}" stroke-width="4"/>
  <path d="M90 222L104 236 112 222 125 238 138 222 146 236 160 222 158 244 125 254 92 244Z" fill="#efe6d2" stroke="${INK}" stroke-width="1.6"/>
  <ellipse cx="125" cy="196" rx="24" ry="28" fill="${SKIN}" stroke="${INK}" stroke-width="2"/>
  <path d="M111 190q6 -5 11 0M128 190q6 -5 11 0" fill="none" stroke="${INK}" stroke-width="2" stroke-linecap="round"/>
  <path d="M112 208q13 12 26 0" fill="none" stroke="${INK}" stroke-width="2" stroke-linecap="round"/>
  <path d="M110 214l-4 6M140 214l4 6" stroke="${INK}" stroke-width="1.4"/>
  <circle cx="111" cy="203" r="3.5" fill="#8a3434" opacity=".5"/><circle cx="139" cy="203" r="3.5" fill="#8a3434" opacity=".5"/>
  <path d="M100 178Q96 140 66 120Q94 128 108 150Q110 112 125 92Q140 112 142 150Q156 128 184 120Q154 140 150 178Q125 166 100 178Z" fill="#7b3940" stroke="${INK}" stroke-width="2" stroke-linejoin="round"/>
  ${hatch('M100 178Q96 140 66 120Q94 128 108 150Q110 112 125 92Q140 112 142 150Q156 128 184 120Q154 140 150 178Q125 166 100 178Z')}
  <path d="M125 92Q132 120 130 168" fill="none" stroke="#34584a" stroke-width="10" opacity=".75"/>
  <circle cx="66" cy="120" r="7" fill="${GOLD}" stroke="${INK}" stroke-width="1.6"/><circle cx="125" cy="90" r="7" fill="${GOLD}" stroke="${INK}" stroke-width="1.6"/><circle cx="184" cy="120" r="7" fill="${GOLD}" stroke="${INK}" stroke-width="1.6"/>
  <path d="M100 178Q125 166 150 178L148 186Q125 176 102 186Z" fill="${GOLD}" stroke="${INK}" stroke-width="1.4"/>
  <text x="125" y="72" text-anchor="middle" font-size="26" font-family="var(--font-display)" font-style="italic" fill="${INK}" letter-spacing="2">Joker</text>`;

const BACK = `
  <rect x="1.5" y="1.5" width="247" height="347" rx="17" fill="var(--card-back,#6b2f37)" stroke="#2a1416" stroke-width="2.5"/>
  <rect x="1.5" y="1.5" width="247" height="347" rx="17" fill="url(#pc-back-sheen)"/>
  <rect x="14" y="14" width="222" height="322" rx="10" fill="none" stroke="var(--card-brass,#a88a4c)" stroke-width="3"/>
  <rect x="21" y="21" width="208" height="308" rx="7" fill="url(#pc-lattice)" stroke="var(--card-brass,#a88a4c)" stroke-width="1.2"/>
  <g fill="none" stroke="var(--card-brass,#a88a4c)">
    <ellipse cx="125" cy="175" rx="62" ry="86" fill="var(--card-back,#6b2f37)" stroke-width="3"/>
    <ellipse cx="125" cy="175" rx="54" ry="78" stroke-width="1.2"/>
    <ellipse cx="125" cy="175" rx="58" ry="82" stroke-width="2.6" stroke-dasharray="1 5" stroke-linecap="round"/>
    <g stroke-width="2.2" stroke-linejoin="round">
      <path d="M125 113Q138 150 125 175Q112 150 125 113Z M125 237Q138 200 125 175Q112 200 125 237Z"/>
      <path d="M77 175Q108 162 125 175Q108 188 77 175Z M173 175Q142 162 125 175Q142 188 173 175Z"/>
      <path d="M93 131Q120 146 125 175Q96 162 93 131Z M157 131Q130 146 125 175Q154 162 157 131Z M93 219Q120 204 125 175Q96 188 93 219Z M157 219Q130 204 125 175Q154 188 157 219Z" stroke-width="1.5"/>
    </g>
    <circle cx="125" cy="175" r="9" fill="var(--card-brass,#a88a4c)" stroke-width="0"/>
    <circle cx="125" cy="175" r="14" stroke-width="1.4"/>
  </g>
  <g fill="var(--card-brass,#a88a4c)">
    <path d="M30 30h18l-18 18z M220 30h-18l18 18z M30 320h18l-18-18z M220 320h-18l18-18z"/>
  </g>`;

const SPRITE = `
<defs>
  <radialGradient id="pc-paper-grad" cx="50%" cy="42%" r="75%">
    <stop offset="0" stop-color="var(--card-paper,#f8f1e1)"/>
    <stop offset=".78" stop-color="var(--card-paper,#f8f1e1)"/>
    <stop offset="1" stop-color="var(--card-paper-edge,#e6d8bb)"/>
  </radialGradient>
  <linearGradient id="pc-back-sheen" x1="0" y1="0" x2="1" y2="1">
    <stop offset="0" stop-color="#fff" stop-opacity=".12"/>
    <stop offset=".45" stop-color="#fff" stop-opacity="0"/>
    <stop offset="1" stop-color="#000" stop-opacity=".25"/>
  </linearGradient>
  <pattern id="pc-hatch" width="5" height="5" patternUnits="userSpaceOnUse" patternTransform="rotate(40)">
    <path d="M0 0V5" stroke="#221c18" stroke-width="1.1" opacity=".38"/>
  </pattern>
  <pattern id="pc-hatch-fine" width="6" height="6" patternUnits="userSpaceOnUse" patternTransform="rotate(-35)">
    <path d="M0 0V6" stroke="#221c18" stroke-width=".6" opacity=".12"/>
  </pattern>
  <pattern id="pc-lattice" width="20" height="20" patternUnits="userSpaceOnUse" x="125" y="175">
    <path d="M10 0L20 10 10 20 0 10Z" fill="none" stroke="var(--card-brass,#a88a4c)" stroke-width="1.1" opacity=".55"/>
    <circle cx="10" cy="10" r="1.7" fill="var(--card-brass,#a88a4c)" opacity=".7"/>
    <path d="M0 0l3 3M20 0l-3 3M0 20l3-3M20 20l-3-3" stroke="var(--card-brass,#a88a4c)" stroke-width=".8" opacity=".4"/>
  </pattern>
  ${Object.entries(SUIT_PATHS).map(([s, p]) => `<symbol id="pc-${s}" viewBox="0 0 100 100" overflow="visible"><g fill="currentColor">${p}</g></symbol>`).join('')}
  <g id="pc-K">${KING}</g>
  <g id="pc-Q">${QUEEN}</g>
  <g id="pc-J">${JACK}</g>
  ${Object.entries(ITEMS).map(([k, v]) => `<g id="pc-item-${k}">${v}</g>`).join('')}
  <g id="pc-court-frame">${COURT_FRAME}</g>
  <g id="pc-court-divider">${COURT_DIVIDER}</g>
  <g id="pc-ace-spades">${ACE_SPADES}</g>
  <g id="pc-joker">${JOKER}</g>
  <g id="pc-back">${BACK}</g>
</defs>`;

let injected = false;
/** Inject the shared defs once. Safe to call repeatedly; no-op outside a browser. */
export function ensureSprite() {
  if (injected || typeof document === 'undefined' || !document.body) return;
  injected = true;
  if (document.getElementById('pc-sprite')) return;
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  svg.setAttribute('id', 'pc-sprite');
  svg.setAttribute('aria-hidden', 'true');
  // not display:none: patterns and gradients inside a display:none svg do not render in some browsers
  svg.setAttribute('style', 'position:absolute;width:0;height:0;overflow:hidden;pointer-events:none');
  svg.innerHTML = SPRITE;
  document.body.prepend(svg);
}
