/**
 * Nine Men's Morris. Pure rules, no DOM.
 *
 * Points 0..23, read left to right, top to bottom:
 *
 *   0-----------1-----------2
 *   |   3-------4-------5   |
 *   |   |   6---7---8   |   |
 *   9--10--11       12--13--14
 *   |   |  15--16--17   |   |
 *   |  18------19------20   |
 *  21----------22----------23
 *
 * A move is one JSON object: place (from = -1) or move/fly (from = a point), plus the
 * opponent piece removed when the move closes a mill. Seat 0 (light) moves first.
 */
import type { MatchEngine } from '@/core/match';

export const POINTS = 24;
export const ADJ: number[][] = [
  [1, 9], [0, 2, 4], [1, 14], [4, 10], [1, 3, 5, 7], [4, 13], [7, 11], [4, 6, 8], [7, 12],
  [0, 10, 21], [3, 9, 11, 18], [6, 10, 15], [8, 13, 17], [5, 12, 14, 20], [2, 13, 23],
  [11, 16], [15, 17, 19], [12, 16], [10, 19], [16, 18, 20, 22], [13, 19], [9, 22], [19, 21, 23], [14, 22],
];
export const MILLS: number[][] = [
  [0, 1, 2], [3, 4, 5], [6, 7, 8], [9, 10, 11], [12, 13, 14], [15, 16, 17], [18, 19, 20], [21, 22, 23],
  [0, 9, 21], [3, 10, 18], [6, 11, 15], [1, 4, 7], [16, 19, 22], [8, 12, 17], [5, 13, 20], [2, 14, 23],
];
/** mills through each point */
export const MILLS_AT: number[][][] = Array.from({ length: POINTS }, (_, p) => MILLS.filter((m) => m.includes(p)));
/** grid coordinates (0..6) for drawing */
export const COORDS: [number, number][] = [
  [0, 0], [3, 0], [6, 0], [1, 1], [3, 1], [5, 1], [2, 2], [3, 2], [4, 2],
  [0, 3], [1, 3], [2, 3], [4, 3], [5, 3], [6, 3], [2, 4], [3, 4], [4, 4], [1, 5], [3, 5], [5, 5], [0, 6], [3, 6], [6, 6],
];

export interface MorOpts {
  /** a player with three men may fly to any empty point */
  flying: boolean;
  /** moves in a row without a mill (moving phase, both players counted) before a draw */
  noMillDraw: number;
}
export const DEFAULT_OPTS: MorOpts = { flying: true, noMillDraw: 50 };

export interface MorMove {
  /** -1 when placing a man from hand */
  from: number;
  to: number;
  /** opponent man removed after closing a mill, -1 if none */
  remove: number;
}

export type EndReason = 'pieces' | 'blocked' | 'repetition' | 'nomill' | null;

export interface MorState {
  v: 1;
  opts: MorOpts;
  /** 0 empty, 1 seat 0, 2 seat 1 */
  board: number[];
  /** men still to place */
  hand: [number, number];
  turn: 0 | 1;
  /** -1 playing, 0/1 winner, 2 draw */
  result: -1 | 0 | 1 | 2;
  reason: EndReason;
  ply: number;
  /** plies since the last mill, counted once both players have placed every man */
  sinceMill: number;
  /** position keys seen in the moving phase, for threefold repetition */
  seen: Record<string, number>;
  last: MorMove | null;
}

export const colourOf = (seat: number) => seat + 1;

export function init(opts: Partial<MorOpts> = {}): MorState {
  return {
    v: 1, opts: { ...DEFAULT_OPTS, ...opts }, board: new Array(POINTS).fill(0), hand: [9, 9], turn: 0,
    result: -1, reason: null, ply: 0, sinceMill: 0, seen: {}, last: null,
  };
}

export function inMill(board: ArrayLike<number>, p: number): boolean {
  const c = board[p];
  if (!c) return false;
  for (const m of MILLS_AT[p]) if (board[m[0]] === c && board[m[1]] === c && board[m[2]] === c) return true;
  return false;
}

/** Would `colour` standing on `to` (having left `from`) complete a mill? */
export function closesMill(board: ArrayLike<number>, from: number, to: number, colour: number): boolean {
  for (const m of MILLS_AT[to]) {
    let ok = true;
    for (const q of m) if (q !== to && (q === from || board[q] !== colour)) { ok = false; break; }
    if (ok) return true;
  }
  return false;
}

export function piecesOnBoard(board: ArrayLike<number>, colour: number): number {
  let n = 0;
  for (let i = 0; i < POINTS; i++) if (board[i] === colour) n++;
  return n;
}

/** Opponent men that may be taken: any not in a mill, or any at all if every one is in a mill. */
export function removable(board: ArrayLike<number>, oppColour: number): number[] {
  const all: number[] = [], free: number[] = [];
  for (let i = 0; i < POINTS; i++) if (board[i] === oppColour) {
    all.push(i);
    if (!inMill(board, i)) free.push(i);
  }
  return free.length ? free : all;
}

export type Phase = 'placing' | 'moving' | 'flying';
export function phaseOf(s: Pick<MorState, 'board' | 'hand' | 'opts'>, seat: number): Phase {
  if (s.hand[seat] > 0) return 'placing';
  if (s.opts.flying && piecesOnBoard(s.board, colourOf(seat)) === 3) return 'flying';
  return 'moving';
}

/** Destinations for the man on `from` (or placement points when from = -1), ignoring removal. */
export function targets(s: MorState, seat: number, from: number): number[] {
  const ph = phaseOf(s, seat);
  const out: number[] = [];
  if (ph === 'placing') {
    if (from !== -1) return [];
    for (let i = 0; i < POINTS; i++) if (!s.board[i]) out.push(i);
    return out;
  }
  if (from < 0 || s.board[from] !== colourOf(seat)) return [];
  if (ph === 'flying') {
    for (let i = 0; i < POINTS; i++) if (!s.board[i]) out.push(i);
    return out;
  }
  for (const q of ADJ[from]) if (!s.board[q]) out.push(q);
  return out;
}

export function legalMoves(s: MorState): MorMove[] {
  if (s.result !== -1) return [];
  const seat = s.turn;
  const me = colourOf(seat), opp = 3 - me;
  const out: MorMove[] = [];
  const add = (from: number, to: number) => {
    if (closesMill(s.board, from, to, me)) {
      const b = s.board.slice();
      if (from >= 0) b[from] = 0;
      b[to] = me;
      const rem = removable(b, opp);
      if (!rem.length) out.push({ from, to, remove: -1 });
      for (const r of rem) out.push({ from, to, remove: r });
    } else out.push({ from, to, remove: -1 });
  };
  if (s.hand[seat] > 0) {
    for (const to of targets(s, seat, -1)) add(-1, to);
  } else {
    for (let f = 0; f < POINTS; f++) if (s.board[f] === me) for (const to of targets(s, seat, f)) add(f, to);
  }
  return out;
}

const keyOf = (board: number[], turn: number, hand: [number, number]) => board.join('') + turn + hand.join(',');

export function isLegal(s: MorState, m: MorMove): boolean {
  if (!m || !Number.isInteger(m.from) || !Number.isInteger(m.to) || !Number.isInteger(m.remove)) return false;
  return legalMoves(s).some((x) => x.from === m.from && x.to === m.to && x.remove === m.remove);
}

export function apply(s: MorState, m: MorMove): MorState {
  if (!isLegal(s, m)) throw new Error('illegal move');
  const seat = s.turn;
  const me = colourOf(seat), opp = 3 - me;
  const board = s.board.slice();
  const hand: [number, number] = [s.hand[0], s.hand[1]];
  if (m.from === -1) hand[seat]--;
  else board[m.from] = 0;
  board[m.to] = me;
  if (m.remove >= 0) board[m.remove] = 0;
  const turn = (1 - seat) as 0 | 1;
  const placingDone = hand[0] === 0 && hand[1] === 0;
  const sinceMill = m.remove >= 0 || !placingDone ? 0 : s.sinceMill + 1;
  const next: MorState = { ...s, board, hand, turn, ply: s.ply + 1, sinceMill, last: m, seen: s.seen };
  // loss: fewer than three men left (in hand plus on board)
  if (piecesOnBoard(board, opp) + hand[turn] < 3) return { ...next, result: seat as 0 | 1, reason: 'pieces' };
  // loss: no legal move
  if (!legalMoves(next).length) return { ...next, result: seat as 0 | 1, reason: 'blocked' };
  if (placingDone) {
    const k = keyOf(board, turn, hand);
    const seen = m.remove >= 0 ? {} : { ...s.seen };
    seen[k] = (seen[k] ?? 0) + 1;
    next.seen = seen;
    if (seen[k] >= 3) return { ...next, result: 2, reason: 'repetition' };
    if (s.opts.noMillDraw > 0 && sinceMill >= s.opts.noMillDraw) return { ...next, result: 2, reason: 'nomill' };
  }
  return next;
}

export function toMove(s: MorState): number {
  return s.result === -1 ? s.turn : -1;
}

export function result(s: MorState): number[] {
  return s.result === 0 ? [1, 0] : s.result === 1 ? [0, 1] : s.result === 2 ? [0.5, 0.5] : [0, 0];
}

/** Build a test position from 24 chars ('.' empty, 'W' seat 0, 'B' seat 1). */
export function fromString(str: string, turn: 0 | 1 = 0, hand: [number, number] = [0, 0], opts: Partial<MorOpts> = {}): MorState {
  const clean = str.replace(/\s+/g, '');
  if (clean.length !== POINTS) throw new Error('need 24 points');
  const s = init(opts);
  s.board = [...clean].map((c) => (c === 'W' ? 1 : c === 'B' ? 2 : 0));
  s.hand = hand;
  s.turn = turn;
  return s;
}

export const morrisEngine: MatchEngine<MorState, MorMove, Partial<MorOpts>> = {
  id: 'morris',
  init: (o) => init(o),
  toMove,
  legalMoves,
  apply,
  isOver: (s) => s.result !== -1,
  result,
  viewFor: (s) => s,
};
