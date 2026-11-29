import { useEffect, useRef, useState } from 'preact/hooks';

/**
 * A drawn walnut cribbage board: three streets of forty holes, each street with one lane per player,
 * running left-right, right-left, left-right, then the game hole. Two start holes on the left.
 * Each player has two pegs; when a player scores, the back peg leapfrogs the front one.
 */
const W = 560, H = 142;
const STREET_Y = [24, 70, 116];
const LANE_DY = [7, -7]; // seat 0 (you) lane is below the street centre, seat 1 above
const holeX = (i: number) => 52 + i * 11 + Math.floor(i / 5) * 6; // i in 0..39

export function holeXY(seat: number, n: number): [number, number] {
  const dy = LANE_DY[seat];
  if (n <= 0) return [n === 0 ? 34 : 20, STREET_Y[0] + dy];
  if (n >= 121) return [W - 16, STREET_Y[2] + dy];
  const street = Math.floor((n - 1) / 40);
  const i = (n - 1) % 40;
  const x = street === 1 ? holeX(39 - i) : holeX(i);
  return [x, STREET_Y[street] + dy];
}

const PEG = [
  { fill: '#efe5cc', ring: '#6e5a38', shine: '#fffaf0' }, // ivory: you
  { fill: '#8c2f34', ring: '#3a1215', shine: '#d9878a' }, // claret: the opponent
];

interface PegState { a: number; b: number }

function useLeapfrog(score: number, back: number, still: boolean) {
  const [pegs, setPegs] = useState<PegState>({ a: back, b: score });
  const [anim, setAnim] = useState<{ which: 'a' | 'b'; from: number; to: number; t: number } | null>(null);
  const cur = useRef(pegs);
  cur.current = pegs;
  useEffect(() => {
    const p = cur.current;
    const want = new Set([score, back]);
    if (want.has(p.a) && want.has(p.b) && (p.a !== p.b || score === back)) return;
    // the peg that is not where it belongs moves to the hole that is unoccupied
    let which: 'a' | 'b';
    let to: number;
    if (p.a === back && p.b !== score) { which = 'b'; to = score; }
    else if (p.b === back && p.a !== score) { which = 'a'; to = score; }
    else if (p.a === score) { which = 'b'; to = back; }
    else if (p.b === score) { which = 'a'; to = back; }
    else {
      // a restored game or a new game: put both straight in place
      setPegs({ a: back, b: score });
      return;
    }
    const from = p[which];
    if (still || to < from) { setPegs({ ...p, [which]: to }); return; }
    const dur = Math.min(900, 180 + (to - from) * 45);
    const t0 = performance.now();
    let raf = 0;
    const step = (now: number) => {
      const t = Math.min(1, (now - t0) / dur);
      setAnim({ which, from, to, t });
      if (t < 1) raf = requestAnimationFrame(step);
      else { setAnim(null); setPegs((q) => ({ ...q, [which]: to })); }
    };
    raf = requestAnimationFrame(step);
    return () => { cancelAnimationFrame(raf); setAnim(null); setPegs((q) => ({ ...q, [which]: to })); };
  }, [score, back]);
  return { pegs, anim };
}

function pegPos(seat: number, from: number, to: number, t: number): [number, number, number] {
  const e = t < 0.5 ? 2 * t * t : 1 - (-2 * t + 2) ** 2 / 2;
  const f = from + (to - from) * e;
  const lo = Math.floor(f), hi = Math.min(to, lo + 1);
  const [x1, y1] = holeXY(seat, lo);
  const [x2, y2] = holeXY(seat, hi);
  const k = f - lo;
  const lift = Math.sin(Math.PI * t);
  return [x1 + (x2 - x1) * k, y1 + (y2 - y1) * k, lift];
}

function Peg({ seat, x, y, lift = 0 }: { seat: number; x: number; y: number; lift?: number }) {
  const c = PEG[seat];
  const r = 4.6 + lift * 2.2;
  return (
    <g class="crib-peg" transform={`translate(${x.toFixed(2)} ${(y - lift * 5).toFixed(2)})`}>
      <ellipse cx={1.2 + lift * 3} cy={1.8 + lift * 6} rx={r} ry={r * 0.8} fill="rgba(0,0,0,0.45)" />
      <circle r={r} fill={c.fill} stroke={c.ring} stroke-width="1.2" />
      <circle r={r * 0.42} cx={-r * 0.32} cy={-r * 0.36} fill={c.shine} opacity="0.75" />
    </g>
  );
}

export function PegBoard({ scores, back, names, still, highlight }: {
  scores: number[]; back: number[]; names: string[]; still: boolean; highlight?: number;
}) {
  const p0 = useLeapfrog(scores[0], back[0], still);
  const p1 = useLeapfrog(scores[1], back[1], still);
  const holes: preact.JSX.Element[] = [];
  for (let seat = 0; seat < 2; seat++) {
    for (let n = -1; n <= 121; n++) {
      const [x, y] = holeXY(seat, n);
      const big = n === 121 || n <= 0;
      holes.push(<circle cx={x} cy={y} r={big ? 3.2 : 2.3} class={`crib-hole ${n % 5 === 0 && n > 0 && n < 121 ? 'is-five' : ''}`} />);
    }
  }
  const render = (seat: number, st: ReturnType<typeof useLeapfrog>) =>
    (['a', 'b'] as const).map((k) => {
      if (st.anim && st.anim.which === k) {
        const [x, y, lift] = pegPos(seat, st.anim.from, st.anim.to, st.anim.t);
        return <Peg seat={seat} x={x} y={y} lift={lift} />;
      }
      const [x, y] = holeXY(seat, st.pegs[k]);
      return <Peg seat={seat} x={x} y={y} />;
    });
  // skunk lines: after 90 (street 3) and 60 (street 2)
  const [sx] = holeXY(0, 90), [sx2] = holeXY(0, 91);
  const [dx] = holeXY(0, 60), [dx2] = holeXY(0, 61);
  return (
    <div class={`crib-board ${highlight != null ? 'is-hl-' + highlight : ''}`} data-tut="board">
      <svg viewBox={`0 0 ${W} ${H}`} role="img" aria-label={`Peg board. ${names[0]} ${scores[0]}, ${names[1]} ${scores[1]}. First to 121.`}>
        <defs>
          <linearGradient id="crib-wood" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0" stop-color="#6b4a32" />
            <stop offset="0.45" stop-color="#553923" />
            <stop offset="1" stop-color="#3e2919" />
          </linearGradient>
          <pattern id="crib-grain" width="180" height="22" patternUnits="userSpaceOnUse">
            <path d="M0 6 C40 2 80 10 120 5 S170 8 180 6" stroke="#2a1a0f" stroke-width="0.7" fill="none" opacity="0.35" />
            <path d="M0 15 C30 18 70 12 110 16 S160 13 180 15" stroke="#2a1a0f" stroke-width="0.5" fill="none" opacity="0.28" />
            <path d="M0 20 C50 19 90 21 180 20" stroke="#d9b58a" stroke-width="0.4" fill="none" opacity="0.12" />
          </pattern>
          <pattern id="crib-hatch" width="5" height="5" patternUnits="userSpaceOnUse" patternTransform="rotate(45)">
            <path d="M0 0 V5" stroke="#000" stroke-width="0.6" opacity="0.2" />
          </pattern>
        </defs>
        <rect x="2" y="2" width={W - 4} height={H - 4} rx="16" fill="url(#crib-wood)" />
        <rect x="2" y="2" width={W - 4} height={H - 4} rx="16" fill="url(#crib-grain)" />
        <rect x="2" y="2" width={W - 4} height={H - 4} rx="16" fill="none" stroke="#1d120a" stroke-width="3" />
        <rect x="7" y="7" width={W - 14} height={H - 14} rx="12" fill="none" stroke="#b39257" stroke-width="1" opacity="0.6" />
        {/* streets: inlaid strips */}
        {STREET_Y.map((y) => (
          <g>
            <rect x="44" y={y - 13} width="482" height="26" rx="5" fill="#2e1e12" opacity="0.38" />
            <rect x="44" y={y - 13} width="482" height="26" rx="5" fill="url(#crib-hatch)" />
            <line x1="48" x2="522" y1={y} y2={y} stroke="#b39257" stroke-width="0.6" opacity="0.45" stroke-dasharray="2 3" />
          </g>
        ))}
        {/* lane tints: you below, them above */}
        {STREET_Y.map((y) => (
          <g opacity="0.9">
            <rect x="46" y={y + 2} width="478" height="10" rx="4" fill={PEG[0].fill} opacity="0.07" />
            <rect x="46" y={y - 12} width="478" height="10" rx="4" fill={PEG[1].fill} opacity="0.12" />
          </g>
        ))}
        {/* street turns */}
        <path d={`M528 ${STREET_Y[0]} C548 ${STREET_Y[0]} 548 ${STREET_Y[1]} 528 ${STREET_Y[1]}`} fill="none" stroke="#b39257" stroke-width="0.8" opacity="0.4" />
        <path d={`M42 ${STREET_Y[1]} C22 ${STREET_Y[1]} 22 ${STREET_Y[2]} 42 ${STREET_Y[2]}`} fill="none" stroke="#b39257" stroke-width="0.8" opacity="0.4" />
        {/* skunk lines */}
        <line x1={(sx + sx2) / 2} x2={(sx + sx2) / 2} y1={STREET_Y[2] - 13} y2={STREET_Y[2] + 13} stroke="#c9a24a" stroke-width="1.2" opacity="0.8" />
        <text x={(sx + sx2) / 2} y={STREET_Y[2] - 15} class="crib-boardlbl" text-anchor="middle">S</text>
        <line x1={(dx + dx2) / 2} x2={(dx + dx2) / 2} y1={STREET_Y[1] - 13} y2={STREET_Y[1] + 13} stroke="#c9a24a" stroke-width="1.2" opacity="0.55" />
        <text x={(dx + dx2) / 2} y={STREET_Y[1] - 15} class="crib-boardlbl" text-anchor="middle">SS</text>
        <text x="27" y={STREET_Y[0] - 14} class="crib-boardlbl" text-anchor="middle">start</text>
        <text x={W - 16} y={STREET_Y[2] - 14} class="crib-boardlbl" text-anchor="middle">121</text>
        {holes}
        {render(1, p1)}
        {render(0, p0)}
      </svg>
    </div>
  );
}
