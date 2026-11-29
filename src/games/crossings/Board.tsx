/** The board, drawn in SVG: tooled oxblood leather, brass edging, worn ivory tiles. */
import { N, PREMIUM, CENTER, VALUES, isBlankTile, type Placement } from './engine';

export const CELL = 40;
export const MARGIN = 18;
export const BOARD_W = N * CELL + MARGIN * 2;

const LEGEND: Record<string, string> = { TW: '3W', DW: '2W', TL: '3L', DL: '2L' };
const FILL: Record<string, string> = { TW: 'url(#cr-tw)', DW: 'url(#cr-dw)', TL: 'url(#cr-tl)', DL: 'url(#cr-dl)', '': 'url(#cr-sq)' };

export interface BoardProps {
  board: string[];
  pending: Placement[];
  last: number[];
  /** squares of a suggested move, shown as ghost letters */
  ghost: Placement[];
  cursor: { sq: number; across: boolean } | null;
  /** squares of words that failed the dictionary */
  badSquares: Set<number>;
  onCell: (sq: number, e: PointerEvent) => void;
  onPendingDown: (sq: number, e: PointerEvent) => void;
  still: boolean;
  moveNo: number;
}

function Tile({ letter, blank, x, y, cls }: { letter: string; blank: boolean; x: number; y: number; cls: string }) {
  const L = letter.toUpperCase();
  return (
    <g class={`crossings-tile ${cls}`} transform={`translate(${x} ${y})`}>
      <rect x="1.6" y="2.6" width={CELL - 3} height={CELL - 3} rx="4" fill="rgba(10,3,2,0.45)" />
      <rect x="1.5" y="1.5" width={CELL - 3} height={CELL - 3} rx="4" fill="url(#cr-ivory)" stroke="#6a5a42" stroke-width="0.9" />
      <rect x="3" y="3" width={CELL - 6} height={CELL - 6} rx="3" fill="url(#cr-wear)" />
      <text x={CELL / 2 - (blank ? 0 : 2)} y={CELL / 2 + 8} text-anchor="middle" class={`crossings-tile__l ${blank ? 'is-blank' : ''}`}>{L}</text>
      {!blank && <text x={CELL - 5} y={CELL - 5} text-anchor="end" class="crossings-tile__v">{VALUES[L]}</text>}
    </g>
  );
}

export function BoardDefs() {
  return (
    <defs>
      <linearGradient id="cr-ivory" x1="0" y1="0" x2="0.6" y2="1">
        <stop offset="0" stop-color="#f4ead3" />
        <stop offset="0.55" stop-color="#e4d6b6" />
        <stop offset="1" stop-color="#c9b58e" />
      </linearGradient>
      <radialGradient id="cr-wear" cx="30%" cy="25%" r="90%">
        <stop offset="0" stop-color="rgba(255,255,255,0.18)" />
        <stop offset="0.7" stop-color="rgba(255,255,255,0)" />
        <stop offset="1" stop-color="rgba(90,60,30,0.12)" />
      </radialGradient>
      <linearGradient id="cr-frame" x1="0" y1="0" x2="1" y2="1">
        <stop offset="0" stop-color="#6b2a2e" />
        <stop offset="0.5" stop-color="#4a1b1f" />
        <stop offset="1" stop-color="#2e0f12" />
      </linearGradient>
      <linearGradient id="cr-brass" x1="0" y1="0" x2="1" y2="1">
        <stop offset="0" stop-color="#d4bb7c" />
        <stop offset="0.5" stop-color="#9b8248" />
        <stop offset="1" stop-color="#6f5d34" />
      </linearGradient>
      <radialGradient id="cr-sq" cx="40%" cy="35%" r="80%">
        <stop offset="0" stop-color="#6a3034" />
        <stop offset="1" stop-color="#521f24" />
      </radialGradient>
      <radialGradient id="cr-tw" cx="40%" cy="35%" r="80%">
        <stop offset="0" stop-color="#9a3b33" />
        <stop offset="1" stop-color="#742721" />
      </radialGradient>
      <radialGradient id="cr-dw" cx="40%" cy="35%" r="80%">
        <stop offset="0" stop-color="#a0675d" />
        <stop offset="1" stop-color="#7e4b44" />
      </radialGradient>
      <radialGradient id="cr-tl" cx="40%" cy="35%" r="80%">
        <stop offset="0" stop-color="#3f5467" />
        <stop offset="1" stop-color="#2c3c4c" />
      </radialGradient>
      <radialGradient id="cr-dl" cx="40%" cy="35%" r="80%">
        <stop offset="0" stop-color="#6f8288" />
        <stop offset="1" stop-color="#55666c" />
      </radialGradient>
      <pattern id="cr-tool" width="8" height="8" patternUnits="userSpaceOnUse">
        <path d="M0 8L8 0M-2 2L2 -2M6 10L10 6" stroke="#1a0709" stroke-width="0.5" opacity="0.35" />
      </pattern>
      <pattern id="cr-crack" width="90" height="90" patternUnits="userSpaceOnUse">
        <path d="M0 22 L17 25 L22 45 L44 48 M22 45 L19 69 L39 90 M44 48 L63 37 L90 43 M63 37 L68 15 L90 9" fill="none" stroke="#1a0709" stroke-width="0.5" opacity="0.22" />
      </pattern>
    </defs>
  );
}

export function Board(p: BoardProps) {
  const pendingAt = new Map(p.pending.map((t) => [t.sq, t]));
  const ghostAt = new Map(p.ghost.map((t) => [t.sq, t]));
  const lastSet = new Set(p.last);
  const inner = N * CELL;
  const cells = [];
  for (let sq = 0; sq < N * N; sq++) {
    const x = MARGIN + (sq % N) * CELL, y = MARGIN + Math.floor(sq / N) * CELL;
    const prem = PREMIUM[sq];
    cells.push(
      <g key={`c${sq}`} transform={`translate(${x} ${y})`}>
        <rect width={CELL} height={CELL} fill={FILL[prem]} />
        {prem && sq !== CENTER && <text x={CELL / 2} y={CELL / 2 + 4} text-anchor="middle" class={`crossings-legend crossings-legend--${prem}`}>{LEGEND[prem]}</text>}
        {sq === CENTER && (
          <path transform={`translate(${CELL / 2} ${CELL / 2})`} class="crossings-star"
            d="M0 -11 L3 -3.5 L11 -3.5 L4.6 1.4 L7 9.5 L0 4.7 L-7 9.5 L-4.6 1.4 L-11 -3.5 L-3 -3.5Z" />
        )}
      </g>,
    );
  }
  const tiles = [];
  for (let sq = 0; sq < N * N; sq++) {
    const t = p.board[sq];
    if (!t) continue;
    const x = MARGIN + (sq % N) * CELL, y = MARGIN + Math.floor(sq / N) * CELL;
    const isLast = lastSet.has(sq);
    tiles.push(
      <g key={isLast ? `t${sq}-${p.moveNo}` : `t${sq}`}>
        <Tile letter={t} blank={isBlankTile(t)} x={x} y={y} cls={isLast ? `is-last ${p.still ? '' : 'is-drop'}` : ''} />
        {isLast && <rect x={x + 1} y={y + 1} width={CELL - 2} height={CELL - 2} rx="4" class="crossings-lastmark" />}
      </g>,
    );
  }
  return (
    <svg viewBox={`0 0 ${BOARD_W} ${BOARD_W}`} class="crossings-svg" role="img" aria-label="The board">
      <BoardDefs />
      <rect x="1" y="1" width={BOARD_W - 2} height={BOARD_W - 2} rx="10" fill="url(#cr-frame)" stroke="#1d0a0c" stroke-width="2" />
      <rect x="1" y="1" width={BOARD_W - 2} height={BOARD_W - 2} rx="10" fill="url(#cr-tool)" />
      <rect x="5" y="5" width={BOARD_W - 10} height={BOARD_W - 10} rx="7" fill="none" stroke="url(#cr-brass)" stroke-width="2.2" />
      {[[9, 9], [BOARD_W - 9, 9], [9, BOARD_W - 9], [BOARD_W - 9, BOARD_W - 9]].map(([x, y]) => (
        <g transform={`translate(${x} ${y})`}><circle r="4.2" fill="url(#cr-brass)" stroke="#3a2a12" stroke-width="0.8" /><path d="M-2 0H2" stroke="#3a2a12" stroke-width="0.8" /></g>
      ))}
      {Array.from({ length: N }, (_, i) => (
        <>
          <text x={MARGIN + i * CELL + CELL / 2} y={MARGIN - 6} text-anchor="middle" class="crossings-coord">{String.fromCharCode(65 + i)}</text>
          <text x={MARGIN / 2 + 1} y={MARGIN + i * CELL + CELL / 2 + 3} text-anchor="middle" class="crossings-coord">{i + 1}</text>
        </>
      ))}
      <g>{cells}</g>
      <rect x={MARGIN} y={MARGIN} width={inner} height={inner} fill="url(#cr-crack)" pointer-events="none" />
      {Array.from({ length: N + 1 }, (_, i) => (
        <>
          <line x1={MARGIN + i * CELL} y1={MARGIN} x2={MARGIN + i * CELL} y2={MARGIN + inner} class="crossings-grid" />
          <line x1={MARGIN} y1={MARGIN + i * CELL} x2={MARGIN + inner} y2={MARGIN + i * CELL} class="crossings-grid" />
        </>
      ))}
      <rect x={MARGIN - 1} y={MARGIN - 1} width={inner + 2} height={inner + 2} fill="none" stroke="#b39a5e" stroke-width="1.4" opacity="0.75" />
      <g>{tiles}</g>
      {p.ghost.length > 0 && p.ghost.map((t) => {
        const x = MARGIN + (t.sq % N) * CELL, y = MARGIN + Math.floor(t.sq / N) * CELL;
        return (
          <g class="crossings-ghost" transform={`translate(${x} ${y})`}>
            <rect x="2" y="2" width={CELL - 4} height={CELL - 4} rx="4" />
            <text x={CELL / 2} y={CELL / 2 + 7} text-anchor="middle">{t.letter}</text>
          </g>
        );
      })}
      {p.pending.map((t) => {
        const x = MARGIN + (t.sq % N) * CELL, y = MARGIN + Math.floor(t.sq / N) * CELL;
        return (
          <g data-sq={t.sq} data-pending="1" class={`crossings-pending ${p.badSquares.has(t.sq) ? 'is-bad' : ''}`}
            onPointerDown={(e) => p.onPendingDown(t.sq, e as unknown as PointerEvent)}>
            <Tile letter={t.blank ? t.letter.toLowerCase() : t.letter} blank={!!t.blank} x={x} y={y - 1} cls="is-pending" />
            <rect x={x + 1} y={y} width={CELL - 2} height={CELL - 2} rx="4" class="crossings-pendmark" />
          </g>
        );
      })}
      {p.cursor && (() => {
        const sq = p.cursor.sq;
        const x = MARGIN + (sq % N) * CELL, y = MARGIN + Math.floor(sq / N) * CELL;
        return (
          <g class="crossings-cursor" transform={`translate(${x} ${y})`} pointer-events="none">
            <rect x="1.5" y="1.5" width={CELL - 3} height={CELL - 3} rx="3" />
            <path d={p.cursor.across ? `M${CELL - 13} ${CELL / 2 - 6} L${CELL - 6} ${CELL / 2} L${CELL - 13} ${CELL / 2 + 6}` : `M${CELL / 2 - 6} ${CELL - 13} L${CELL / 2} ${CELL - 6} L${CELL / 2 + 6} ${CELL - 13}`} />
          </g>
        );
      })()}
      {/* hit targets for empty squares, on top so taps always land */}
      <g>
        {Array.from({ length: N * N }, (_, sq) => (p.board[sq] || pendingAt.has(sq) ? null : (
          <rect key={`h${sq}`} data-sq={sq} data-tut={`cell-${String.fromCharCode(65 + (sq % N))}${Math.floor(sq / N) + 1}`} class={`crossings-hit ${ghostAt.has(sq) ? 'is-ghost' : ''}`}
            x={MARGIN + (sq % N) * CELL} y={MARGIN + Math.floor(sq / N) * CELL} width={CELL} height={CELL} fill="transparent"
            onPointerUp={(e) => p.onCell(sq, e as unknown as PointerEvent)} />
        )))}
      </g>
    </svg>
  );
}

/** A rack tile in HTML (buttons are easier to drag, focus and read aloud). */
export function RackTile({ t, letter }: { t: string; letter?: string }) {
  const blank = t === '?';
  return (
    <span class={`crossings-rtile ${blank ? 'is-blank' : ''}`} aria-hidden="true">
      <span class="crossings-rtile__l">{blank ? letter ?? '' : t}</span>
      {!blank && <span class="crossings-rtile__v">{VALUES[t]}</span>}
    </span>
  );
}
