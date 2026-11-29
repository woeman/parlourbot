/**
 * <Board>: a reusable, controlled chess board (SVG). Walnut frame, ivory/ebony inlaid squares,
 * original Staunton-style pieces, tap-to-move and drag, legal-move dots, last-move / check highlights,
 * promotion picker, flip, move animation, arrows, square marks, fog and sounds.
 *
 * It is CONTROLLED: you pass `fen`; when the player makes a move the board calls `onMove(move)` and
 * does nothing else. Update `fen` yourself (e.g. with engine.playMove / Chess.move) to accept it, or
 * leave it unchanged to reject it (the piece slides back). Typical use:
 *
 *   const [g, setG] = useState(newGame());
 *   <Board fen={g.fen} lastMove={lastOf(g)} onMove={(m) => { const n = playMove(g, m.uci); if (n) setG(n); }} />
 *
 * Lessons and puzzles:
 *   - restrict moves:        allowMove={(m) => m.uci === 'e2e4'}   (others are not offered; `onRejected` fires if tried)
 *                            movable="w" | "b" | "both" | "none"    (default "turn": whoever is to move)
 *   - scripted replies:      after onMove, set fen to the position after your scripted reply (animates both)
 *   - any FEN, either side:  fen="8/8/... b - - 0 1" with orientation="b"
 *   - arrows:                arrows={[{ from: 'g1', to: 'f3', color: 'good' }]}   (knight moves draw an L)
 *   - square marks:          marks={[{ square: 'f7', kind: 'ring', color: 'bad', label: '!' }]}
 *   - hide pieces / fog:     hidden={['d8']} hides pieces; fog={['a8','b8',...]} draws mist and hides pieces there
 *   - taps on squares:       onSquareClick={(sq, piece) => ...}   (fires for every tap; good for "tap the square" drills)
 *   - inputs off:            interactive={false}
 * Colours for arrows/marks: 'good' (green), 'bad' (claret), 'info' (blue), 'warn' (brass) or any CSS colour.
 */
import { useEffect, useMemo, useRef, useState } from 'preact/hooks';
import { prefersReducedMotion } from '@/core/settings';
import { playSound } from '@/ui/sound';
import { Chess, sqName, sqIndex, type Color, type MoveInfo, type PieceType, type Sq } from './engine';
import { PieceDefs, PieceShape } from './pieces';
import './style.css';

export type MarkColor = 'good' | 'bad' | 'info' | 'warn' | (string & {});
export interface Arrow { from: Sq; to: Sq; color?: MarkColor }
export interface Mark {
  square: Sq;
  /** 'fill' tints the square (default), 'ring' circles it, 'dot' puts a dot, 'cross' strikes it out */
  kind?: 'fill' | 'ring' | 'dot' | 'cross';
  color?: MarkColor;
  /** short text (1-2 chars) in the corner, e.g. '1', '?', '!' */
  label?: string;
}

export interface BoardProps {
  /** position to show (only the placement / side / castling / ep fields matter) */
  fen: string;
  /** which side is at the bottom (default 'w') */
  orientation?: Color;
  /** who may be moved by the user: 'turn' (default) = side to move; 'w' / 'b' only that side when it is to move; 'both' any piece of the side to move; 'none' */
  movable?: 'turn' | Color | 'both' | 'none';
  /** filter which legal moves the user may play */
  allowMove?: (m: MoveInfo) => boolean;
  /** user played a (legal, allowed) move */
  onMove?: (m: MoveInfo) => void;
  /** user tried a legal move that `allowMove` refused, or an illegal one (m = null) */
  onRejected?: (attempt: { from: Sq; to: Sq }, m: MoveInfo | null) => void;
  /** every tap/click on a square (after the board's own handling) */
  onSquareClick?: (sq: Sq, piece: { type: PieceType; color: Color } | null) => void;
  /** squares of the last move (highlighted) */
  lastMove?: { from: Sq; to: Sq } | null;
  /** highlight the king in check (default true) */
  showCheck?: boolean;
  /** show legal move dots when a piece is selected (default true) */
  showLegal?: boolean;
  /** coordinates inside the edge squares (default true) */
  coords?: boolean;
  arrows?: Arrow[];
  marks?: Mark[];
  /** squares whose pieces are not drawn */
  hidden?: Sq[];
  /** squares drawn under mist (pieces there are hidden too) */
  fog?: Sq[];
  /** animate moves (default true; also off with reduced motion) */
  animate?: boolean;
  /** play move sounds when fen changes (default true) */
  sound?: boolean;
  /** promotions always to a queen, no picker */
  autoQueen?: boolean;
  /** inputs on (default true) */
  interactive?: boolean;
  /** accessible label */
  label?: string;
  /** data-tut attribute for tutorials */
  tut?: string;
}

const COLORS: Record<string, string> = {
  good: 'rgba(72, 128, 80, 0.78)',
  bad: 'rgba(150, 40, 48, 0.78)',
  info: 'rgba(60, 96, 150, 0.78)',
  warn: 'rgba(196, 150, 54, 0.85)',
};
const colorOf = (c?: MarkColor) => (c ? COLORS[c] ?? c : COLORS.good);

let boardSeq = 0;
const S = 100; // square size in user units
const ANIM_MS = 220;

interface Placed { id: number; code: string; sq: number }

/** keep stable ids for pieces across positions so they can slide */
function assignIds(prev: Placed[], board: (string | null)[], nextId: { n: number }): Placed[] {
  const out: Placed[] = [];
  const used = new Set<number>();
  const pending: { code: string; sq: number }[] = [];
  const prevAt = new Map(prev.map((p) => [p.sq, p]));
  board.forEach((code, sq) => {
    if (!code) return;
    const p = prevAt.get(sq);
    if (p && p.code === code) { out.push({ ...p }); used.add(p.id); } else pending.push({ code, sq });
  });
  const dist = (a: number, b: number) => Math.abs((a & 7) - (b & 7)) + Math.abs((a >> 3) - (b >> 3));
  let moved = 0;
  for (const n of pending) {
    let best: Placed | null = null;
    for (const p of prev) {
      if (used.has(p.id)) continue;
      const same = p.code === n.code;
      const promo = !same && p.code[1] === 'p' && p.code[0] === n.code[0] && ((n.sq >> 3) === 7 || (n.sq >> 3) === 0);
      if (!same && !promo) continue;
      if (!best || dist(p.sq, n.sq) < dist(best.sq, n.sq)) best = p;
    }
    if (best) { used.add(best.id); out.push({ id: best.id, code: n.code, sq: n.sq }); moved++; }
    else out.push({ id: nextId.n++, code: n.code, sq: n.sq });
  }
  // a jump to an unrelated position: do not fly pieces around the board
  if (moved > 3) return board.flatMap((code, sq) => (code ? [{ id: nextId.n++, code, sq }] : []));
  return out;
}

export function Board(props: BoardProps) {
  const {
    fen, orientation = 'w', movable = 'turn', allowMove, onMove, onRejected, onSquareClick, lastMove,
    showCheck = true, showLegal = true, coords = true, arrows = [], marks = [], hidden = [], fog = [],
    animate = true, sound = true, autoQueen = false, interactive = true, label = 'Chess board', tut = 'board',
  } = props;
  const idp = useMemo(() => `cb${++boardSeq}`, []);
  const chess = useMemo(() => {
    try { return new Chess(fen); } catch { return null; }
  }, [fen]);
  const turn: Color = chess?.turn() ?? 'w';
  const flipped = orientation === 'b';

  const board = useMemo(() => {
    const b: (string | null)[] = new Array(64).fill(null);
    if (chess) for (const [sq, p] of Object.entries(chess.pieces())) b[sqIndex(sq)] = p.color + p.type;
    return b;
  }, [chess]);

  // stable piece ids for animation
  const ids = useRef<{ placed: Placed[]; next: { n: number } }>({ placed: [], next: { n: 1 } });
  const placed = useMemo(() => {
    const p = assignIds(ids.current.placed, board, ids.current.next);
    ids.current.placed = p;
    return p;
  }, [board]);

  const legal = useMemo(() => (chess && !chess.isGameOver() ? chess.moves() : []), [chess]);
  const canMoveColor = (c: Color) => {
    if (!interactive || movable === 'none' || c !== turn) return false;
    if (movable === 'w' || movable === 'b') return movable === c;
    return true;
  };
  const allowed = useMemo(() => legal.filter((m) => canMoveColor(m.color) && (!allowMove || allowMove(m))), [legal, allowMove, movable, interactive]);

  const [selected, setSelected] = useState<number | null>(null);
  const [promo, setPromo] = useState<{ from: Sq; to: Sq } | null>(null);
  const [drag, setDrag] = useState<{ sq: number; x: number; y: number; active: boolean } | null>(null);
  const [cursor, setCursor] = useState<number | null>(null);
  const dropped = useRef<number | null>(null);
  const svgRef = useRef<SVGSVGElement>(null);
  const still = !animate || prefersReducedMotion();

  // reset selection whenever the position changes
  useEffect(() => { setSelected(null); setPromo(null); setDrag(null); }, [fen]);

  // sounds on position change
  const prevFen = useRef(fen);
  useEffect(() => {
    if (prevFen.current === fen) return;
    const before = prevFen.current;
    prevFen.current = fen;
    if (!sound || !lastMove || !chess) return;
    const captured = before.split(' ')[0].replace(/[^a-z]/gi, '').length > fen.split(' ')[0].replace(/[^a-z]/gi, '').length;
    if (chess.inCheck()) playSound('chime');
    else {
      playSound(captured ? 'piece-capture' : 'piece-chess');
      // Atomic: a capture is an explosion, so it gets a second bang
      if (captured && chess.variant() === 'atomic') setTimeout(() => playSound('piece-capture'), 110);
    }
  }, [fen]);

  const toXY = (sq: number) => {
    const f = sq & 7, r = sq >> 3;
    return flipped ? { x: (7 - f) * S, y: r * S } : { x: f * S, y: (7 - r) * S };
  };
  const fromPoint = (clientX: number, clientY: number): { sq: number; x: number; y: number } | null => {
    const svg = svgRef.current;
    if (!svg) return null;
    const rect = svg.getBoundingClientRect();
    const vb = 800 + 2 * FRAME;
    const x = ((clientX - rect.left) / rect.width) * vb - FRAME;
    const y = ((clientY - rect.top) / rect.height) * vb - FRAME;
    const fx = Math.floor(x / S), fy = Math.floor(y / S);
    if (fx < 0 || fx > 7 || fy < 0 || fy > 7) return { sq: -1, x, y };
    const f = flipped ? 7 - fx : fx, r = flipped ? fy : 7 - fy;
    return { sq: r * 8 + f, x, y };
  };

  const movesFrom = (sq: number) => allowed.filter((m) => m.from === sqName(sq));
  const pieceAt = (sq: number) => {
    const c = board[sq];
    return c ? { color: c[0] as Color, type: c[1] as PieceType } : null;
  };

  const tryMove = (from: number, to: number): boolean => {
    const f = sqName(from), t = sqName(to);
    const cands = allowed.filter((m) => m.from === f && m.to === t);
    if (cands.length === 0) {
      const anyLegal = legal.find((m) => m.from === f && m.to === t) ?? null;
      if (from !== to && pieceAt(from)?.color === turn) onRejected?.({ from: f, to: t }, anyLegal);
      return false;
    }
    if (cands.length > 1 && cands[0].promotion) {
      if (autoQueen) { onMove?.(cands.find((m) => m.promotion === 'q') ?? cands[0]); return true; }
      setPromo({ from: f, to: t });
      return true;
    }
    onMove?.(cands[0]);
    return true;
  };

  const tapSquare = (sq: number) => {
    if (promo) return;
    const p = pieceAt(sq);
    if (selected != null && selected !== sq) {
      const isTarget = movesFrom(selected).some((m) => m.to === sqName(sq));
      if (isTarget) { tryMove(selected, sq); setSelected(null); onSquareClick?.(sqName(sq), p); return; }
    }
    if (p && canMoveColor(p.color) && selected !== sq) setSelected(sq);
    else {
      if (selected != null && selected !== sq) tryMove(selected, sq); // reports rejected attempts
      setSelected(null);
    }
    onSquareClick?.(sqName(sq), p);
  };

  // ---- pointer handling (tap + drag) ----
  const onPointerDown = (e: PointerEvent) => {
    if (!interactive || promo) return;
    const pt = fromPoint(e.clientX, e.clientY);
    if (!pt || pt.sq < 0) return;
    const p = pieceAt(pt.sq);
    if (p && canMoveColor(p.color) && !(selected != null && selected !== pt.sq && movesFrom(selected).some((m) => m.to === sqName(pt.sq)))) {
      (e.currentTarget as Element).setPointerCapture?.(e.pointerId);
      setDrag({ sq: pt.sq, x: pt.x, y: pt.y, active: false });
      e.preventDefault();
    }
  };
  const onPointerMove = (e: PointerEvent) => {
    if (!drag) return;
    const pt = fromPoint(e.clientX, e.clientY);
    if (!pt) return;
    const o = toXY(drag.sq);
    const far = Math.hypot(pt.x - (o.x + S / 2), pt.y - (o.y + S / 2)) > 18;
    if (drag.active || far) {
      if (!drag.active) setSelected(drag.sq);
      setDrag({ ...drag, x: pt.x, y: pt.y, active: true });
    }
  };
  const onPointerUp = (e: PointerEvent) => {
    const pt = fromPoint(e.clientX, e.clientY);
    if (drag) {
      const d = drag;
      setDrag(null);
      if (d.active) {
        if (pt && pt.sq >= 0 && pt.sq !== d.sq) {
          dropped.current = placed.find((p) => p.sq === d.sq)?.id ?? null;
          if (!tryMove(d.sq, pt.sq)) dropped.current = null;
          setSelected(null);
        }
        return; // dropped back on its own square: keep it selected
      }
      tapSquare(d.sq);
      return;
    }
    if (pt && pt.sq >= 0 && interactive) tapSquare(pt.sq);
  };

  // ---- keyboard: arrows move a cursor, Enter/Space taps ----
  const onKeyDown = (e: KeyboardEvent) => {
    if (!interactive) return;
    const c = cursor ?? (selected ?? (turn === 'w' ? 12 : 52));
    let f = c & 7, r = c >> 3;
    const dir = flipped ? -1 : 1;
    if (e.key === 'ArrowUp') r = Math.min(7, Math.max(0, r + dir));
    else if (e.key === 'ArrowDown') r = Math.min(7, Math.max(0, r - dir));
    else if (e.key === 'ArrowRight') f = Math.min(7, Math.max(0, f + dir));
    else if (e.key === 'ArrowLeft') f = Math.min(7, Math.max(0, f - dir));
    else if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); tapSquare(c); setCursor(c); return; }
    else if (e.key === 'Escape') { setSelected(null); return; }
    else return;
    e.preventDefault();
    setCursor(r * 8 + f);
  };

  const checkSq = showCheck && chess?.inCheck() ? sqIndex(chess.checkSquare()!) : -1;
  const selMoves = selected != null && showLegal ? movesFrom(selected) : [];
  const hiddenSet = new Set([...hidden, ...fog].map(sqIndex));
  const lastFrom = lastMove ? sqIndex(lastMove.from) : -1, lastTo = lastMove ? sqIndex(lastMove.to) : -1;

  // remember the id that was just dropped so it does not animate from its old square
  const justDropped = dropped.current;
  useEffect(() => { dropped.current = null; }, [fen]);

  const squares = [];
  for (let sq = 0; sq < 64; sq++) {
    const { x, y } = toXY(sq);
    const light = ((sq >> 3) + (sq & 7)) % 2 === 1;
    squares.push(<rect x={x} y={y} width={S} height={S} fill={`url(#${idp}-${light ? 'lt' : 'dk'})`} />);
  }

  const coordEls = [];
  if (coords) {
    for (let i = 0; i < 8; i++) {
      const fileSq = flipped ? 7 - i : i; // square index on the bottom rank
      const bottomRank = flipped ? 7 : 0;
      const fsq = bottomRank * 8 + fileSq;
      const light = ((fsq >> 3) + (fsq & 7)) % 2 === 1;
      coordEls.push(<text x={i * S + S - 7} y={8 * S - 8} class={`chess-coord ${light ? 'is-on-light' : 'is-on-dark'}`} text-anchor="end">{'abcdefgh'[fileSq]}</text>);
      const rank = flipped ? i : 7 - i;
      const leftFile = flipped ? 7 : 0;
      const rsq = rank * 8 + leftFile;
      const l2 = ((rsq >> 3) + (rsq & 7)) % 2 === 1;
      coordEls.push(<text x={6} y={i * S + 22} class={`chess-coord ${l2 ? 'is-on-light' : 'is-on-dark'}`}>{rank + 1}</text>);
    }
  }

  const tint = (sq: number, fill: string, key: string) => {
    const { x, y } = toXY(sq);
    return <rect key={key} x={x} y={y} width={S} height={S} fill={fill} />;
  };

  const vb = 800 + 2 * FRAME;
  return (
    <div class="chess-board" data-tut={tut}>
      <svg
        ref={svgRef}
        viewBox={`${-FRAME} ${-FRAME} ${vb} ${vb}`}
        role="application"
        aria-label={`${label}. ${turn === 'w' ? 'White' : 'Black'} to move.`}
        tabIndex={interactive ? 0 : -1}
        onPointerDown={onPointerDown as never}
        onPointerMove={onPointerMove as never}
        onPointerUp={onPointerUp as never}
        onPointerCancel={() => setDrag(null)}
        onKeyDown={onKeyDown as never}
        onBlur={() => setCursor(null)}
        style={{ touchAction: interactive ? 'none' : 'auto' }}
      >
        <defs>
          <PieceDefs idp={idp} />
          <linearGradient id={`${idp}-frame`} x1="0" y1="0" x2="1" y2="1">
            <stop offset="0" stop-color="#5a3a26" />
            <stop offset="0.5" stop-color="#3d2617" />
            <stop offset="1" stop-color="#26170e" />
          </linearGradient>
          <linearGradient id={`${idp}-lt`} x1="0" y1="0" x2="1" y2="1">
            <stop offset="0" stop-color="#eadfc6" />
            <stop offset="1" stop-color="#dccdaa" />
          </linearGradient>
          <linearGradient id={`${idp}-dk`} x1="0" y1="0" x2="1" y2="1">
            <stop offset="0" stop-color="#8a6446" />
            <stop offset="1" stop-color="#6f4e35" />
          </linearGradient>
          <radialGradient id={`${idp}-check`} cx="0.5" cy="0.55" r="0.55">
            <stop offset="0" stop-color="rgba(200,40,40,.9)" />
            <stop offset="0.55" stop-color="rgba(170,30,30,.45)" />
            <stop offset="1" stop-color="rgba(150,20,20,0)" />
          </radialGradient>
          <filter id={`${idp}-grain`} x="0" y="0" width="100%" height="100%">
            <feTurbulence type="fractalNoise" baseFrequency="0.012 0.22" numOctaves="2" seed="7" />
            <feColorMatrix values="0 0 0 0 0.2  0 0 0 0 0.12  0 0 0 0 0.05  0 0 0 0.9 -0.35" />
          </filter>
          <pattern id={`${idp}-fog`} width="14" height="14" patternUnits="userSpaceOnUse">
            <rect width="14" height="14" fill="rgba(70,62,58,.82)" />
            <path d="M-2 16 L16 -2 M-2 2 L2 -2 M12 16 L16 12" stroke="rgba(230,220,200,.18)" stroke-width="1.4" />
          </pattern>
          {['good', 'bad', 'info', 'warn'].map((c) => (
            <marker id={`${idp}-ah-${c}`} viewBox="0 0 10 10" refX="5" refY="5" markerWidth="3.2" markerHeight="3.2" orient="auto-start-reverse">
              <path d="M0 0 L10 5 L0 10 Z" fill={COLORS[c]} />
            </marker>
          ))}
        </defs>

        {/* walnut frame with a brass inlay */}
        <rect x={-FRAME} y={-FRAME} width={vb} height={vb} rx="14" fill={`url(#${idp}-frame)`} />
        <rect x={-FRAME} y={-FRAME} width={vb} height={vb} rx="14" filter={`url(#${idp}-grain)`} opacity="0.55" />
        <rect x={-9} y={-9} width={818} height={818} fill="none" stroke="#a88b52" stroke-width="2.5" opacity="0.85" />
        <rect x={-3} y={-3} width={806} height={806} fill="#140c07" />

        <g class="chess-squares">{squares}</g>
        <rect x="0" y="0" width="800" height="800" filter={`url(#${idp}-grain)`} opacity="0.35" pointer-events="none" />

        {lastFrom >= 0 && tint(lastFrom, 'rgba(204, 170, 82, 0.42)', 'lf')}
        {lastTo >= 0 && tint(lastTo, 'rgba(204, 170, 82, 0.52)', 'lt')}
        {marks.filter((m) => (m.kind ?? 'fill') === 'fill').map((m, i) => tint(sqIndex(m.square), colorOf(m.color).replace(/[\d.]+\)$/, '0.5)'), `mk${i}`))}
        {selected != null && tint(selected, 'rgba(96, 132, 84, 0.55)', 'sel')}
        {checkSq >= 0 && (() => { const { x, y } = toXY(checkSq); return <rect x={x} y={y} width={S} height={S} fill={`url(#${idp}-check)`} />; })()}
        {coordEls}

        {/* pieces */}
        <g class="chess-pieces">
          {placed.map((p) => {
            if (hiddenSet.has(p.sq)) return null;
            const { x, y } = toXY(p.sq);
            const dragging = drag?.active && drag.sq === p.sq;
            const noAnim = still || p.id === justDropped;
            return (
              <g
                key={p.id}
                class={`chess-pc ${dragging ? 'is-lifted' : ''}`}
                style={{ transform: `translate(${x}px, ${y}px)`, transition: noAnim ? 'none' : `transform ${ANIM_MS}ms cubic-bezier(.3,.7,.3,1)`, opacity: dragging ? '0.35' : '1' }}
              >
                <PieceShape type={p.code[1] as PieceType} color={p.code[0] as Color} idp={idp} />
              </g>
            );
          })}
        </g>

        {fog.map((s) => { const { x, y } = toXY(sqIndex(s)); return <rect x={x} y={y} width={S} height={S} fill={`url(#${idp}-fog)`} />; })}

        {/* legal-move hints */}
        {selMoves.map((m) => {
          const t = sqIndex(m.to);
          const { x, y } = toXY(t);
          return m.captured
            ? <circle cx={x + S / 2} cy={y + S / 2} r="44" fill="none" stroke="rgba(30, 20, 12, 0.42)" stroke-width="8" />
            : <circle cx={x + S / 2} cy={y + S / 2} r="14" fill="rgba(30, 20, 12, 0.38)" />;
        })}

        {/* other marks */}
        {marks.map((m) => {
          const kind = m.kind ?? 'fill';
          const { x, y } = toXY(sqIndex(m.square));
          const c = colorOf(m.color);
          return (
            <g pointer-events="none">
              {kind === 'ring' && <circle cx={x + 50} cy={y + 50} r="43" fill="none" stroke={c} stroke-width="7" />}
              {kind === 'dot' && <circle cx={x + 50} cy={y + 50} r="16" fill={c} />}
              {kind === 'cross' && <path d={`M${x + 22} ${y + 22} L${x + 78} ${y + 78} M${x + 78} ${y + 22} L${x + 22} ${y + 78}`} stroke={c} stroke-width="9" stroke-linecap="round" />}
              {m.label && (
                <g>
                  <circle cx={x + 82} cy={y + 18} r="15" fill={c} />
                  <text x={x + 82} y={y + 24.5} class="chess-mark-label" text-anchor="middle">{m.label}</text>
                </g>
              )}
            </g>
          );
        })}

        {/* arrows */}
        <g pointer-events="none" opacity="0.92">
          {arrows.map((a) => {
            const f = sqIndex(a.from), t = sqIndex(a.to);
            if (f < 0 || t < 0) return null;
            const A = toXY(f), Bp = toXY(t);
            const x1 = A.x + 50, y1 = A.y + 50, x2 = Bp.x + 50, y2 = Bp.y + 50;
            const named = ['good', 'bad', 'info', 'warn'].includes(a.color ?? 'good') ? a.color ?? 'good' : null;
            const stroke = colorOf(a.color);
            const df = Math.abs((f & 7) - (t & 7)), dr = Math.abs((f >> 3) - (t >> 3));
            const knight = (df === 1 && dr === 2) || (df === 2 && dr === 1);
            const shorten = (ax: number, ay: number, bx: number, by: number) => {
              const len = Math.hypot(bx - ax, by - ay) || 1;
              return { x: bx - ((bx - ax) / len) * 26, y: by - ((by - ay) / len) * 26 };
            };
            let d: string;
            if (knight) {
              // go the long leg first, then turn
              const mx = Math.abs(x2 - x1) > Math.abs(y2 - y1) ? x2 : x1;
              const my = Math.abs(x2 - x1) > Math.abs(y2 - y1) ? y1 : y2;
              const e = shorten(mx, my, x2, y2);
              d = `M${x1} ${y1} L${mx} ${my} L${e.x} ${e.y}`;
            } else {
              const e = shorten(x1, y1, x2, y2);
              d = `M${x1} ${y1} L${e.x} ${e.y}`;
            }
            return (
              <path d={d} fill="none" stroke={stroke} stroke-width="17" stroke-linecap="round" stroke-linejoin="round"
                marker-end={named ? `url(#${idp}-ah-${named})` : undefined} />
            );
          })}
        </g>

        {/* keyboard cursor */}
        {cursor != null && (() => { const { x, y } = toXY(cursor); return <rect x={x + 3} y={y + 3} width={S - 6} height={S - 6} fill="none" stroke="#d8bf7c" stroke-width="6" />; })()}

        {/* dragged piece follows the pointer */}
        {drag?.active && board[drag.sq] && (
          <g style={{ transform: `translate(${drag.x - 50}px, ${drag.y - 62}px) scale(1.08)` }} pointer-events="none">
            <PieceShape type={board[drag.sq]![1] as PieceType} color={board[drag.sq]![0] as Color} idp={idp} />
          </g>
        )}

        {/* promotion picker */}
        {promo && (() => {
          const t = sqIndex(promo.to);
          const { x } = toXY(t);
          const c = turn;
          const top = toXY(t).y === 0;
          const types: PieceType[] = ['q', 'r', 'b', 'n'];
          return (
            <g class="chess-promo">
              <rect x="0" y="0" width="800" height="800" fill="rgba(15,8,4,.55)" onPointerUp={(e) => { e.stopPropagation(); setPromo(null); }} />
              {types.map((ty, i) => {
                const y = top ? i * S : 700 - i * S;
                const m = allowed.find((mv) => mv.from === promo.from && mv.to === promo.to && mv.promotion === ty);
                return (
                  <g
                    role="button"
                    aria-label={`Promote to ${ty === 'q' ? 'queen' : ty === 'r' ? 'rook' : ty === 'b' ? 'bishop' : 'knight'}`}
                    onPointerUp={(e) => { e.stopPropagation(); setPromo(null); if (m) onMove?.(m); }}
                    style={{ cursor: 'pointer', opacity: m ? '1' : '0.35' }}
                  >
                    <rect x={x + 2} y={y + 2} width={S - 4} height={S - 4} rx="12" fill="#efe4cc" stroke="#a88b52" stroke-width="4" />
                    <g style={{ transform: `translate(${x}px, ${y}px)` }}><PieceShape type={ty} color={c} idp={idp} shadow={false} /></g>
                  </g>
                );
              })}
            </g>
          );
        })()}
      </svg>
    </div>
  );
}

const FRAME = 26;

/** helper: last move of a ChessGame-like record as {from,to} for the `lastMove` prop */
export function lastMoveOf(g: { moves: string[] }): { from: Sq; to: Sq } | null {
  const u = g.moves[g.moves.length - 1];
  return u ? { from: u.slice(0, 2), to: u.slice(2, 4) } : null;
}
