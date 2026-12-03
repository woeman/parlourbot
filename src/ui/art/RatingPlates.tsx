/** Drawn stand-ins for the Ratings plates: small etched diagrams, accurate to the formulas on the page. */
const INK = '#3a322c';
const curve = (f: (x: number) => number, x0: number, x1: number, n = 60) =>
  Array.from({ length: n + 1 }, (_, i) => { const x = x0 + ((x1 - x0) * i) / n; return `${i ? 'L' : 'M'}${x.toFixed(1)} ${f(x).toFixed(1)}`; }).join(' ');

/** Expected score against rating difference (Elo). */
export function EloDiagram() {
  // x: 20..220 maps rating difference -800..800; y: 100 (score 0) .. 16 (score 1)
  const y = (x: number) => { const d = ((x - 120) / 100) * 800; return 100 - 84 / (1 + 10 ** (-d / 400)); };
  return (
    <svg viewBox="0 0 240 124" role="img" aria-label="Expected score rises from 0 to 1 as your rating advantage grows; level ratings expect half the points.">
      <path d="M20 100 H220 M120 104 V12" stroke={INK} stroke-width="0.8" opacity="0.5" />
      <path d="M20 58 H220" stroke={INK} stroke-width="0.6" stroke-dasharray="2 3" opacity="0.4" />
      <path d={curve(y, 20, 220)} fill="none" stroke="#7b3940" stroke-width="2" />
      <g font-family="Libre Caslon Text, Georgia, serif" font-size="8" fill={INK}>
        <text x="20" y="114">−800</text><text x="113" y="114">0</text><text x="204" y="114">+800</text>
        <text x="124" y="20">1</text><text x="114" y="54" text-anchor="end">½</text>
        <text x="120" y="122" text-anchor="middle" font-style="italic">your rating minus theirs</text>
      </g>
    </svg>
  );
}

/** Rating deviation: the same rating, held with more or less certainty (Glicko). */
export function GlickoDiagram() {
  // equal-area bells: the narrower the spread, the taller the peak
  const bell = (sd: number) => (x: number) => 100 - (80 * 14 / sd) * Math.exp(-(((x - 120) / sd) ** 2) / 2);
  return (
    <svg viewBox="0 0 240 124" role="img" aria-label="Three curves around one rating: a newcomer's is wide and flat, a settled player's narrow and tall.">
      <path d="M20 100 H220" stroke={INK} stroke-width="0.8" opacity="0.5" />
      <path d={curve(bell(60), 20, 220)} fill="none" stroke={INK} stroke-width="1.3" stroke-dasharray="3 2" opacity="0.7" />
      <path d={curve(bell(28), 20, 220)} fill="none" stroke="#9b8248" stroke-width="1.6" />
      <path d={curve(bell(14), 50, 190, 80)} fill="none" stroke="#7b3940" stroke-width="2" />
      <g font-family="Libre Caslon Text, Georgia, serif" font-size="8" fill={INK}>
        <text x="220" y="113" text-anchor="end" font-style="italic">newcomer: wide</text>
        <text x="138" y="26" font-style="italic">settled: narrow</text>
        <text x="20" y="113">rating</text>
      </g>
    </svg>
  );
}
