/** A play-money chip ("button") drawn in SVG. Shared by Blackjack and Hold'em. */
import './Chip.css';
export const CHIP_COLOURS: Record<number, [string, string]> = {
  1: ['#d9cdb4', '#3a322c'],
  5: ['#e7dcc3', '#5a2a30'],
  10: ['#3a4a6b', '#e9dfca'],
  25: ['#34584a', '#efe6cf'],
  50: ['#8a6a2e', '#f3ecdc'],
  100: ['#221c18', '#d8bf7c'],
  500: ['#7b3940', '#f3ecdc'],
  1000: ['#5a4865', '#f3ecdc'],
  5000: ['#6a4a32', '#f3ecdc'],
};
export const chipColour = (v: number): [string, string] => {
  const keys = Object.keys(CHIP_COLOURS).map(Number).sort((a, b) => b - a);
  for (const k of keys) if (v >= k) return CHIP_COLOURS[k];
  return CHIP_COLOURS[1];
};

export function Chip({ value, size = 44, label, class: cls = '' }: { value: number; size?: number; label?: string; class?: string }) {
  const [fill, ink] = chipColour(value);
  const text = label ?? (value >= 1000 ? `${value / 1000}k` : String(value));
  return (
    <svg class={`chip ${cls}`} viewBox="0 0 64 64" width={size} height={size} aria-hidden="true">
      <circle cx="32" cy="32" r="30" fill={fill} stroke="#120d0a" stroke-width="2" />
      {/* edge spots */}
      <g fill={ink} opacity="0.85">
        {[0, 1, 2, 3, 4, 5].map((i) => (
          <rect x="28" y="2" width="8" height="10" rx="1.5" transform={`rotate(${i * 60} 32 32)`} />
        ))}
      </g>
      <circle cx="32" cy="32" r="19" fill={fill} stroke={ink} stroke-width="1.6" stroke-dasharray="3 2.4" />
      <text x="32" y="33" text-anchor="middle" dominant-baseline="central" font-size={text.length > 3 ? 13 : 17} font-weight="700" fill={ink} font-family="var(--font-display)">{text}</text>
    </svg>
  );
}

/** Break an amount into chip denominations, largest first. */
export function chipsFor(amount: number, denoms = [5000, 1000, 500, 100, 50, 25, 10, 5, 1]): number[] {
  const out: number[] = [];
  let left = Math.floor(amount);
  for (const d of denoms) while (left >= d && out.length < 12) { out.push(d); left -= d; }
  return out;
}

/** A small leaning stack of chips for a bet. */
export function ChipStack({ amount, size = 30, max = 6 }: { amount: number; size?: number; max?: number }) {
  const chips = chipsFor(amount).slice(0, max).reverse();
  return (
    <span class="chipstack" style={{ width: `${size}px`, height: `${size + (chips.length - 1) * 4}px` }}>
      {chips.map((v, i) => (
        <span class="chipstack__chip" style={{ bottom: `${i * 4}px` }}><Chip value={v} size={size} /></span>
      ))}
    </span>
  );
}

/** "1,250" and "37½" (blackjack pays 3:2, so halves happen). */
export function fmtChips(n: number): string {
  const neg = n < 0;
  const a = Math.abs(n);
  const whole = Math.floor(a + 1e-9);
  const half = a - whole >= 0.5 - 1e-9;
  return `${neg ? '−' : ''}${whole.toLocaleString('en-GB')}${half ? '½' : ''}`;
}
