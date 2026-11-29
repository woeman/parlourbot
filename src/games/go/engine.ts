/**
 * Go rules engine (pure, JSON state). Chinese-style area scoring with komi, positional superko,
 * suicide illegal, two passes end play, then dead-stone marking and agreement.
 *
 * Seat 0 plays Black, seat 1 plays White. Points are engine indices i = y * N + x, y = 0 is the top row.
 */
import type { MatchEngine } from '@/core/match';
import { mulberry32 } from '@/core/rng';
import { FastBoard } from './fast';
import { ownership } from './mcts';

export type Colour = 1 | 2;
export const BLACK: Colour = 1;
export const WHITE: Colour = 2;

export interface GoOpts {
  size: number;
  komi: number;
}

export type GoMove =
  | { t: 'play'; p: number }
  | { t: 'pass' }
  | { t: 'resign'; seat: number }
  | { t: 'toggle'; p: number }
  | { t: 'accept' }
  | { t: 'resume' };

export interface MoveRec {
  c: Colour;
  /** -1 for a pass */
  p: number;
  caps: number;
}

export interface GoResult {
  /** winning seat, or -1 for a draw (jigo) */
  winner: number;
  black: number;
  white: number;
  margin: number;
  by: 'score' | 'resign';
}

export interface GoState {
  v: 1;
  size: number;
  komi: number;
  board: number[];
  toPlay: Colour;
  /** stones captured by black, by white (prisoners: shown for interest, area scoring ignores them) */
  caps: [number, number];
  passes: number;
  /** position hashes after every play, starting with the empty board (positional superko) */
  hist: string[];
  moves: MoveRec[];
  phase: 'play' | 'scoring' | 'over';
  /** points of stones marked dead during scoring */
  dead: number[];
  accepted: [boolean, boolean];
  result: GoResult | null;
  seed: number;
}

// ---------- geometry ----------
const NB_CACHE = new Map<number, number[][]>();
export function neighbours(N: number): number[][] {
  let t = NB_CACHE.get(N);
  if (!t) {
    t = [];
    for (let i = 0; i < N * N; i++) {
      const x = i % N;
      const y = Math.floor(i / N);
      const a: number[] = [];
      if (y > 0) a.push(i - N);
      if (x < N - 1) a.push(i + 1);
      if (y < N - 1) a.push(i + N);
      if (x > 0) a.push(i - 1);
      t.push(a);
    }
    NB_CACHE.set(N, t);
  }
  return t;
}

/** Column letters skip I, as is traditional. */
export const COLS = 'ABCDEFGHJKLMNOPQRST';
export function pointName(N: number, i: number): string {
  return `${COLS[i % N]}${N - Math.floor(i / N)}`;
}
export function parsePoint(N: number, name: string): number {
  const x = COLS.indexOf(name[0].toUpperCase());
  const y = N - parseInt(name.slice(1), 10);
  return y * N + x;
}

export function starPoints(N: number): number[] {
  const at = (x: number, y: number) => y * N + x;
  if (N === 9) return [at(2, 2), at(6, 2), at(4, 4), at(2, 6), at(6, 6)];
  if (N === 13) return [at(3, 3), at(9, 3), at(6, 6), at(3, 9), at(9, 9)];
  const m = (N - 1) / 2;
  return [at(m, m)];
}

// ---------- groups ----------
export function groupAt(board: ArrayLike<number>, N: number, i: number): { stones: number[]; libs: number[] } {
  const c = board[i];
  const nb = neighbours(N);
  const seen = new Uint8Array(N * N);
  const stones: number[] = [i];
  const libs: number[] = [];
  seen[i] = 1;
  for (let k = 0; k < stones.length; k++) {
    for (const q of nb[stones[k]]) {
      if (seen[q]) continue;
      if (board[q] === c) { seen[q] = 1; stones.push(q); }
      else if (board[q] === 0) { seen[q] = 1; libs.push(q); }
    }
  }
  return { stones, libs };
}

// ---------- hashing (Zobrist, 2 x 32 bits) ----------
const Z_CACHE = new Map<number, Uint32Array>();
function zobrist(N: number): Uint32Array {
  let z = Z_CACHE.get(N);
  if (!z) {
    const r = mulberry32(0x60 + N);
    z = new Uint32Array(N * N * 4);
    for (let k = 0; k < z.length; k++) z[k] = Math.floor(r() * 2 ** 32) >>> 0;
    Z_CACHE.set(N, z);
  }
  return z;
}
export function hashBoard(board: ArrayLike<number>, N: number): string {
  const z = zobrist(N);
  let a = 0;
  let b = 0;
  for (let i = 0; i < N * N; i++) {
    const c = board[i];
    if (!c) continue;
    const k = (i * 2 + c - 1) * 2;
    a ^= z[k];
    b ^= z[k + 1];
  }
  return (a >>> 0).toString(36) + '.' + (b >>> 0).toString(36);
}

// ---------- playing a stone ----------
export type PlayError = 'occupied' | 'suicide' | 'ko' | 'superko' | 'not-playing';
export interface PlayOk { board: number[]; captured: number[] }

export function tryPlay(s: GoState, p: number): PlayOk | { error: PlayError } {
  if (s.phase !== 'play') return { error: 'not-playing' };
  const N = s.size;
  if (p < 0 || p >= N * N || s.board[p]) return { error: 'occupied' };
  const c = s.toPlay;
  const o = 3 - c;
  const board = s.board.slice();
  board[p] = c;
  const captured: number[] = [];
  for (const q of neighbours(N)[p]) {
    if (board[q] !== o) continue;
    const g = groupAt(board, N, q);
    if (!g.libs.length) for (const st of g.stones) { board[st] = 0; captured.push(st); }
  }
  if (!captured.length && !groupAt(board, N, p).libs.length) return { error: 'suicide' };
  const h = hashBoard(board, N);
  const k = s.hist.lastIndexOf(h);
  if (k >= 0) return { error: k === s.hist.length - 2 ? 'ko' : 'superko' };
  return { board, captured };
}

export function errorText(e: PlayError): string {
  switch (e) {
    case 'occupied': return 'That point is taken. One stone per point.';
    case 'suicide': return 'Suicide is not allowed: that stone would have no liberties and capture nothing.';
    case 'ko': return 'Ko! You may not retake at once. Play elsewhere first, then you may retake.';
    case 'superko': return 'That would repeat an earlier position, which is not allowed (superko).';
    default: return 'Play has stopped. Mark the dead stones, then accept the score.';
  }
}

// ---------- scoring ----------
export interface AreaScore {
  black: number;
  white: number;
  /** owner of each point after removing dead stones: 1 black, 2 white, 0 neutral (dame / seki) */
  owner: number[];
  blackStones: number;
  whiteStones: number;
  blackTerritory: number;
  whiteTerritory: number;
}

export function scoreArea(board: ArrayLike<number>, N: number, dead: number[], komi: number): AreaScore {
  const b = Array.from(board);
  for (const d of dead) b[d] = 0;
  const owner = new Array(N * N).fill(0);
  const nb = neighbours(N);
  const seen = new Uint8Array(N * N);
  let bs = 0, ws = 0, bt = 0, wt = 0;
  for (let i = 0; i < N * N; i++) {
    if (b[i] === 1) { bs++; owner[i] = 1; continue; }
    if (b[i] === 2) { ws++; owner[i] = 2; continue; }
    if (seen[i]) continue;
    const region = [i];
    seen[i] = 1;
    let touch = 0;
    for (let k = 0; k < region.length; k++) {
      for (const q of nb[region[k]]) {
        if (b[q] === 0) { if (!seen[q]) { seen[q] = 1; region.push(q); } }
        else touch |= b[q];
      }
    }
    const who = touch === 1 ? 1 : touch === 2 ? 2 : 0;
    for (const r of region) owner[r] = who;
    if (who === 1) bt += region.length;
    else if (who === 2) wt += region.length;
  }
  return { black: bs + bt, white: ws + wt + komi, owner, blackStones: bs, whiteStones: ws, blackTerritory: bt, whiteTerritory: wt };
}

/** Guess which stones are dead with random playouts from the final position (both sides to move). */
export function estimateDead(board: ArrayLike<number>, N: number, seed: number, playouts = N <= 9 ? 400 : 260): number[] {
  const rng = mulberry32(seed);
  const own = new Array(N * N).fill(0);
  for (const first of [1, 2]) {
    const fb = FastBoard.from(N, board, first);
    const o = ownership(fb, playouts / 2, rng);
    for (let i = 0; i < N * N; i++) own[i] += o[i] / 2;
  }
  const dead: number[] = [];
  const seen = new Uint8Array(N * N);
  for (let i = 0; i < N * N; i++) {
    if (!board[i] || seen[i]) continue;
    const g = groupAt(board, N, i);
    g.stones.forEach((s) => (seen[s] = 1));
    const mean = g.stones.reduce((a, s) => a + own[s], 0) / g.stones.length;
    const sign = board[i] === 1 ? 1 : -1;
    if (mean * sign < -0.2) dead.push(...g.stones);
  }
  return dead.sort((a, z) => a - z);
}

// ---------- the engine ----------
export function init(opts: Partial<GoOpts> = {}, seed = 1): GoState {
  const size = opts.size ?? 9;
  const board = new Array(size * size).fill(0);
  return {
    v: 1, size, komi: opts.komi ?? 7, board, toPlay: BLACK, caps: [0, 0], passes: 0,
    hist: [hashBoard(board, size)], moves: [], phase: 'play', dead: [], accepted: [false, false], result: null, seed: seed >>> 0,
  };
}

/** Set up a position directly (tutorials, tests). History starts from it. */
export function fromPosition(N: number, rows: string[], toPlay: Colour = BLACK, komi = 7): GoState {
  const s = init({ size: N, komi }, 7);
  rows.forEach((row, y) => [...row.replace(/\s/g, '')].forEach((ch, x) => {
    s.board[y * N + x] = ch === 'X' ? 1 : ch === 'O' ? 2 : 0;
  }));
  s.toPlay = toPlay;
  s.hist = [hashBoard(s.board, N)];
  return s;
}

export function toMove(s: GoState): number {
  if (s.phase === 'play') return s.toPlay - 1;
  if (s.phase === 'scoring') return s.accepted[0] ? (s.accepted[1] ? -1 : 1) : 0;
  return -1;
}

export function check(s: GoState, m: GoMove): string | null {
  switch (m.t) {
    case 'play': {
      const r = tryPlay(s, m.p);
      return 'error' in r ? errorText(r.error) : null;
    }
    case 'pass': return s.phase === 'play' ? null : 'Play has already stopped.';
    case 'resign': return s.phase === 'over' ? 'The game is over.' : null;
    case 'toggle': return s.phase === 'scoring' && s.board[m.p] ? null : 'Tap a stone to mark it dead or alive.';
    case 'accept':
    case 'resume': return s.phase === 'scoring' ? null : 'Nothing to agree yet.';
  }
}

function finish(s: GoState): GoResult {
  const sc = scoreArea(s.board, s.size, s.dead, s.komi);
  const margin = sc.black - sc.white;
  return { winner: margin > 0 ? 0 : margin < 0 ? 1 : -1, black: sc.black, white: sc.white, margin: Math.abs(margin), by: 'score' };
}

export function apply(s: GoState, m: GoMove): GoState {
  const err = check(s, m);
  if (err) throw new Error(err);
  const n: GoState = { ...s, caps: [...s.caps] as [number, number], accepted: [...s.accepted] as [boolean, boolean] };
  switch (m.t) {
    case 'play': {
      const r = tryPlay(s, m.p) as PlayOk;
      n.board = r.board;
      n.caps[s.toPlay - 1] += r.captured.length;
      n.hist = [...s.hist, hashBoard(r.board, s.size)];
      n.moves = [...s.moves, { c: s.toPlay, p: m.p, caps: r.captured.length }];
      n.passes = 0;
      n.toPlay = (3 - s.toPlay) as Colour;
      return n;
    }
    case 'pass': {
      n.moves = [...s.moves, { c: s.toPlay, p: -1, caps: 0 }];
      n.passes = s.passes + 1;
      n.toPlay = (3 - s.toPlay) as Colour;
      if (n.passes >= 2) {
        n.phase = 'scoring';
        n.dead = estimateDead(n.board, n.size, (s.seed + n.moves.length * 7919) >>> 0);
        n.accepted = [false, false];
      }
      return n;
    }
    case 'resign': {
      n.phase = 'over';
      const sc = scoreArea(s.board, s.size, s.dead, s.komi);
      n.result = { winner: 1 - m.seat, black: sc.black, white: sc.white, margin: 0, by: 'resign' };
      return n;
    }
    case 'toggle': {
      const g = groupAt(s.board, s.size, m.p).stones;
      const isDead = s.dead.includes(m.p);
      n.dead = isDead ? s.dead.filter((d) => !g.includes(d)) : [...s.dead, ...g].sort((a, z) => a - z);
      n.accepted = [false, false];
      return n;
    }
    case 'accept': {
      const seat = toMove(s);
      n.accepted[seat] = true;
      if (n.accepted[0] && n.accepted[1]) {
        n.phase = 'over';
        n.result = finish(n);
      }
      return n;
    }
    case 'resume': {
      const lastPasser = s.moves[s.moves.length - 1]?.c ?? WHITE;
      n.phase = 'play';
      n.passes = 0;
      n.dead = [];
      n.accepted = [false, false];
      n.toPlay = (3 - lastPasser) as Colour;
      return n;
    }
  }
}

export function legalPlays(s: GoState): number[] {
  if (s.phase !== 'play') return [];
  const out: number[] = [];
  for (let i = 0; i < s.size * s.size; i++) if (!s.board[i] && !('error' in tryPlay(s, i))) out.push(i);
  return out;
}

export const engine: MatchEngine<GoState, GoMove, Partial<GoOpts>> = {
  id: 'go',
  init,
  toMove,
  legalMoves(s) {
    if (s.phase === 'play') return [...legalPlays(s).map((p) => ({ t: 'play', p }) as GoMove), { t: 'pass' }, { t: 'resign', seat: s.toPlay - 1 }];
    if (s.phase === 'scoring') {
      const tg: GoMove[] = [];
      for (let i = 0; i < s.board.length; i++) if (s.board[i]) tg.push({ t: 'toggle', p: i });
      return [...tg, { t: 'accept' }, { t: 'resume' }];
    }
    return [];
  },
  apply,
  isOver: (s) => s.phase === 'over',
  result(s) {
    if (!s.result) return [0, 0];
    if (s.result.winner < 0) return [0.5, 0.5];
    return s.result.winner === 0 ? [1, 0] : [0, 1];
  },
  viewFor: (s) => s,
};

/** Simple-ko point (engine index) the side to move may not play this turn, or -1. */
export function koPoint(s: GoState): number {
  const last = s.moves[s.moves.length - 1];
  if (!last || last.p < 0 || last.caps !== 1) return -1;
  for (const q of neighbours(s.size)[last.p]) {
    if (s.board[q] === 0) {
      const r = tryPlay(s, q);
      if ('error' in r && r.error === 'ko') return q;
    }
  }
  return -1;
}
