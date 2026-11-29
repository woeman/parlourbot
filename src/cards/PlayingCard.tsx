import { isRed, rankLabel, SUIT_SYMBOL, cardName, type Card, type Suit } from './types';
import './cards.css';

/**
 * One playing card drawn in SVG (viewBox 0 0 250 350, the classic 5:7 poker ratio).
 * Size it with CSS: the card fills its container's width (set --card-w on a parent or width on the element).
 * API is stable; the Card Table builders may improve the drawing.
 */
export interface PlayingCardProps {
  card?: Card | null;
  faceUp?: boolean;
  selected?: boolean;
  /** dim a card that can't be played */
  disabled?: boolean;
  /** glow, e.g. hint or legal target */
  highlight?: boolean;
  class?: string;
  style?: string | Record<string, string | number>;
  onClick?: (e: MouseEvent) => void;
  /** pass-through for drag handlers and data-tut */
  [k: `data-${string}`]: string | undefined;
}

export function PlayingCard({ card, faceUp = true, selected, disabled, highlight, class: cls = '', style, onClick, ...rest }: PlayingCardProps) {
  const label = !card ? 'Empty' : faceUp ? cardName(card) : 'Face-down card';
  return (
    <div
      class={`pcard ${selected ? 'pcard--selected' : ''} ${disabled ? 'pcard--disabled' : ''} ${highlight ? 'pcard--hl' : ''} ${cls}`}
      style={style}
      role={onClick ? 'button' : 'img'}
      tabIndex={onClick ? 0 : undefined}
      aria-label={label}
      onClick={onClick}
      onKeyDown={onClick ? (e) => (e.key === 'Enter' || e.key === ' ') && onClick(e as unknown as MouseEvent) : undefined}
      {...rest}
    >
      {card && faceUp ? <Face card={card} /> : <Back />}
    </div>
  );
}

/** An empty slot outline (foundation, free cell...). */
export function CardSlot({ label, class: cls = '', onClick, ...rest }: { label?: string; class?: string; onClick?: () => void; [k: `data-${string}`]: string | undefined }) {
  return (
    <div class={`pcard pcard--slot ${cls}`} onClick={onClick} role={onClick ? 'button' : undefined} aria-label={label ?? 'Empty space'} {...rest}>
      <svg viewBox="0 0 250 350">
        <rect x="6" y="6" width="238" height="338" rx="18" fill="none" stroke="currentColor" stroke-width="5" stroke-dasharray="14 10" opacity="0.5" />
        {label && label.length <= 2 && (
          <text x="125" y="200" text-anchor="middle" font-size="90" fill="currentColor" opacity="0.35" font-family="var(--font-display)">{label}</text>
        )}
      </svg>
    </div>
  );
}

const PIPS: Record<number, [number, number, boolean?][]> = {
  // [x, y, flipped] in a 250x350 card; columns at 75 / 125 / 175
  1: [[125, 175]],
  2: [[125, 70], [125, 280, true]],
  3: [[125, 70], [125, 175], [125, 280, true]],
  4: [[78, 70], [172, 70], [78, 280, true], [172, 280, true]],
  5: [[78, 70], [172, 70], [125, 175], [78, 280, true], [172, 280, true]],
  6: [[78, 70], [172, 70], [78, 175], [172, 175], [78, 280, true], [172, 280, true]],
  7: [[78, 70], [172, 70], [125, 122], [78, 175], [172, 175], [78, 280, true], [172, 280, true]],
  8: [[78, 70], [172, 70], [125, 122], [78, 175], [172, 175], [125, 228, true], [78, 280, true], [172, 280, true]],
  9: [[78, 70], [172, 70], [78, 140], [172, 140], [125, 175], [78, 210, true], [172, 210, true], [78, 280, true], [172, 280, true]],
  10: [[78, 70], [172, 70], [125, 105], [78, 140], [172, 140], [78, 210, true], [172, 210, true], [125, 245, true], [78, 280, true], [172, 280, true]],
};

function SuitShape({ suit, x, y, size, flip }: { suit: Suit; x: number; y: number; size: number; flip?: boolean }) {
  return (
    <text
      x={x}
      y={y}
      font-size={size}
      text-anchor="middle"
      dominant-baseline="central"
      transform={flip ? `rotate(180 ${x} ${y})` : undefined}
      font-family="'DejaVu Sans', 'Segoe UI Symbol', 'Apple Symbols', serif"
    >
      {SUIT_SYMBOL[suit]}
    </text>
  );
}

function Face({ card }: { card: Card }) {
  const red = isRed(card);
  const ink = red ? 'var(--card-red, #8f2a2a)' : 'var(--card-black, #1f1c1a)';
  if (card.rank === 0) {
    return (
      <svg viewBox="0 0 250 350" class="pcard__svg">
        <rect x="2" y="2" width="246" height="346" rx="18" class="pcard__paper" />
        <g fill={ink}>
          <text x="125" y="160" text-anchor="middle" font-size="64" font-family="var(--font-display)" font-style="italic">Joker</text>
          <text x="125" y="240" text-anchor="middle" font-size="70">{'★'}</text>
        </g>
      </svg>
    );
  }
  const suit = card.suit as Suit;
  const lab = rankLabel(card.rank);
  const court = card.rank >= 11;
  return (
    <svg viewBox="0 0 250 350" class="pcard__svg">
      <rect x="2" y="2" width="246" height="346" rx="18" class="pcard__paper" />
      <g fill={ink}>
        {/* corner indices */}
        <g>
          <text x="28" y="54" text-anchor="middle" font-size={lab === '10' ? 40 : 48} font-family="var(--font-display)" font-weight="700">{lab}</text>
          <SuitShape suit={suit} x={28} y={84} size={34} />
        </g>
        <g transform="rotate(180 125 175)">
          <text x="28" y="54" text-anchor="middle" font-size={lab === '10' ? 40 : 48} font-family="var(--font-display)" font-weight="700">{lab}</text>
          <SuitShape suit={suit} x={28} y={84} size={34} />
        </g>
        {!court && card.rank === 1 && <SuitShape suit={suit} x={125} y={175} size={150} />}
        {!court && card.rank > 1 && PIPS[card.rank].map(([x, y, f]) => <SuitShape suit={suit} x={x} y={y} size={58} flip={f} />)}
        {court && <Court rank={card.rank} suit={suit} ink={ink} />}
      </g>
    </svg>
  );
}

/** Simple engraved-style court card: framed, mirrored bust with crown/hat, rank letter and suit. */
function Court({ rank, suit, ink }: { rank: number; suit: Suit; ink: string }) {
  const half = (
    <g>
      {/* shoulders and robe */}
      <path d="M70 175 Q70 128 125 122 Q180 128 180 175 Z" fill={ink} opacity="0.16" />
      <path d="M80 175 Q84 140 125 136 Q166 140 170 175" fill="none" stroke={ink} stroke-width="3" />
      {/* head */}
      <circle cx="125" cy="100" r="22" fill="var(--card-paper, #fbf6ea)" stroke={ink} stroke-width="3" />
      {/* headwear */}
      {rank === 13 && <path d="M101 82 l6 -24 l10 14 l8 -18 l8 18 l10 -14 l6 24 z" fill="var(--card-gold, #b38a2e)" stroke={ink} stroke-width="2" />}
      {rank === 12 && <path d="M104 82 q21 -30 42 0 l-4 -14 q-17 -16 -34 0 z" fill="var(--card-gold, #b38a2e)" stroke={ink} stroke-width="2" />}
      {rank === 11 && <path d="M100 84 q25 -22 50 0 l-6 -8 q-19 -10 -38 0 z M140 72 q14 -8 18 4" fill="var(--card-gold, #b38a2e)" stroke={ink} stroke-width="2" />}
      {/* face */}
      <path d="M116 98 q3 -2 6 0 M128 98 q3 -2 6 0 M118 110 q7 4 14 0" stroke={ink} stroke-width="2.2" fill="none" stroke-linecap="round" />
      {rank === 13 && <path d="M110 112 q15 18 30 0 q-4 14 -15 16 q-11 -2 -15 -16z" fill={ink} opacity="0.7" />}
      <SuitShape suit={suit} x={150} y={156} size={30} />
    </g>
  );
  return (
    <g>
      <rect x="54" y="38" width="142" height="274" rx="8" fill="none" stroke={ink} stroke-width="2.5" />
      <rect x="60" y="44" width="130" height="262" rx="6" fill="var(--card-gold, #b38a2e)" opacity="0.08" />
      {half}
      <g transform="rotate(180 125 175)">{half}</g>
      <path d="M60 175 H190" stroke={ink} stroke-width="1.5" opacity="0.5" />
    </g>
  );
}

function Back() {
  return (
    <svg viewBox="0 0 250 350" class="pcard__svg">
      <defs>
        <pattern id="pcard-back-hatch" width="14" height="14" patternUnits="userSpaceOnUse" patternTransform="rotate(45)">
          <path d="M0 0 V14" stroke="rgba(255,240,210,0.18)" stroke-width="3" />
        </pattern>
      </defs>
      <rect x="2" y="2" width="246" height="346" rx="18" fill="var(--card-back, #4a1f26)" stroke="#1d1410" stroke-width="3" />
      <rect x="16" y="16" width="218" height="318" rx="10" fill="url(#pcard-back-hatch)" stroke="var(--card-gold, #b38a2e)" stroke-width="3" />
      <g transform="translate(125 175)" fill="none" stroke="var(--card-gold, #b38a2e)" stroke-width="3">
        <ellipse rx="44" ry="60" />
        <circle r="18" />
        <path d="M0 -60 V-18 M0 18 V60 M-44 0 H-18 M18 0 H44" />
      </g>
    </svg>
  );
}
