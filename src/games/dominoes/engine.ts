/**
 * Dominoes (double-six): the Block game, the Draw game and All Fives. Pure logic, no DOM.
 * State is plain JSON; the shuffle comes from `state.seed` (a mulberry32 state).
 */
import type { MatchEngine } from '@/core/match';

export type Mode = 'block' | 'draw' | 'fives';
/** [low, high]; [-1, -1] is a hidden tile in a redacted view */
export type Tile = [number, number];
export type Arm = 'L' | 'R' | 'U' | 'D';
export const ARMS: Arm[] = ['L', 'R', 'U', 'D'];

export interface Placed {
  t: Tile;
  /** [inner, outer] along an arm; [left, right] for the centre tile */
  o: [number, number];
  seat: number;
  /** order played this hand */
  n: number;
}
export interface Board {
  center: Placed | null;
  /** All Fives: the centre is the spinner and may be played on all four sides */
  spinner: boolean;
  L: Placed[];
  R: Placed[];
  U: Placed[];
  D: Placed[];
}

export interface HandResult {
  /** -1 when a blocked hand ends in a tie for lowest */
  winner: number;
  how: 'domino' | 'blocked';
  pips: number[];
  points: number;
  /** All Fives: points scored during play this hand, per seat */
  fives: number[];
  hands: Tile[][];
}

export type Action =
  | { seat: number; t: 'play'; tile: Tile; arm: Arm; pts: number }
  | { seat: number; t: 'draw' }
  | { seat: number; t: 'pass' };

export interface DomState {
  v: 1;
  mode: Mode;
  n: number;
  target: number;
  seed: number;
  hands: Tile[][];
  bone: Tile[];
  board: Board;
  turn: number;
  leader: number;
  handNo: number;
  scores: number[];
  /** points scored during play this hand (All Fives) */
  handPts: number[];
  phase: 'play' | 'handOver' | 'gameOver';
  /** the tile that must be set first (first hand only: the highest double) */
  opening: Tile | null;
  /** consecutive passes; n in a row means the game is blocked */
  passes: number;
  /** numbers each seat is known to lack (they passed on them since they last drew) */
  lacks: number[][];
  playedCount: number;
  log: Action[];
  history: HandResult[];
}

export type DomMove = { t: 'play'; tile: Tile; arm: Arm } | { t: 'draw' } | { t: 'pass' };

export interface DomOpts {
  mode: Mode;
  players: number;
  target?: number;
  /** tutorial: fixed first deal */
  hands?: Tile[][];
}

// ---------- tiles ----------
export const tileId = (t: Tile) => `${t[0]}-${t[1]}`;
export const sameTile = (a: Tile, b: Tile) => a[0] === b[0] && a[1] === b[1];
export const isDouble = (t: Tile) => t[0] === t[1];
export const pips = (t: Tile) => t[0] + t[1];
export const handPips = (h: Tile[]) => h.reduce((a, t) => a + pips(t), 0);
export const norm = (a: number, b: number): Tile => (a <= b ? [a, b] : [b, a]);
export const has = (t: Tile, v: number) => t[0] === v || t[1] === v;
export const other = (t: Tile, v: number) => (t[0] === v ? t[1] : t[0]);

export function fullSet(): Tile[] {
  const s: Tile[] = [];
  for (let a = 0; a <= 6; a++) for (let b = a; b <= 6; b++) s.push([a, b]);
  return s;
}

export function dealSize(mode: Mode, n: number): number {
  if (mode === 'draw') return n === 4 ? 6 : 7;
  return n === 2 ? 7 : 5;
}

export function defaultTarget(mode: Mode, n: number, short = false): number {
  if (mode === 'fives') return short ? 100 : n === 2 ? 250 : 200;
  return short ? 50 : n === 2 ? 100 : 61;
}

export const round5 = (x: number) => 5 * Math.round(x / 5);

function nextRand(seed: number): [number, number] {
  const a = (seed + 0x6d2b79f5) >>> 0;
  let t = a;
  t = Math.imul(t ^ (t >>> 15), t | 1);
  t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
  return [((t ^ (t >>> 14)) >>> 0) / 4294967296, a];
}

const emptyBoard = (): Board => ({ center: null, spinner: false, L: [], R: [], U: [], D: [] });

// ---------- the line of play ----------
export interface End { arm: Arm; value: number }

export function openEnds(b: Board): End[] {
  const c = b.center;
  if (!c) return [];
  const val = (arm: Arm): number => {
    const a = b[arm];
    if (a.length) return a[a.length - 1].o[1];
    if (b.spinner) return c.o[0];
    return arm === 'L' ? c.o[0] : c.o[1];
  };
  const arms: Arm[] = b.spinner && b.L.length && b.R.length ? ARMS : ['L', 'R'];
  return arms.map((arm) => ({ arm, value: val(arm) }));
}

/** All Fives: the total of the open ends (a double at an end counts both halves). */
export function endsCount(b: Board): number {
  const c = b.center;
  if (!c) return 0;
  const tip = (a: Placed[]) => {
    const p = a[a.length - 1];
    return isDouble(p.t) ? 2 * p.o[1] : p.o[1];
  };
  if (!b.spinner) {
    const l = b.L.length ? tip(b.L) : isDouble(c.t) ? 2 * c.o[0] : c.o[0];
    const r = b.R.length ? tip(b.R) : isDouble(c.t) ? 2 * c.o[1] : c.o[1];
    return b.L.length || b.R.length || !isDouble(c.t) ? l + r : pips(c.t);
  }
  const v = 2 * c.o[0];
  if (!b.L.length && !b.R.length) return v;
  if (!b.L.length) return v + tip(b.R);
  if (!b.R.length) return v + tip(b.L);
  return tip(b.L) + tip(b.R) + (b.U.length ? tip(b.U) : 0) + (b.D.length ? tip(b.D) : 0);
}

const flip = (p: Placed): Placed => ({ ...p, o: [p.o[1], p.o[0]] });

/** Place a tile (assumed legal). In All Fives the first double becomes the spinner and the line is re-rooted on it. */
export function placeTile(b: Board, mode: Mode, tile: Tile, arm: Arm, seat: number, n: number): Board {
  if (!b.center) {
    const center: Placed = { t: tile, o: [tile[0], tile[1]], seat, n };
    return { ...emptyBoard(), center, spinner: mode === 'fives' && isDouble(tile) };
  }
  const end = openEnds(b).find((e) => e.arm === arm);
  if (!end || !has(tile, end.value)) throw new Error('tile does not fit there');
  const placed: Placed = { t: tile, o: [end.value, other(tile, end.value)], seat, n };
  const nb: Board = { ...b, [arm]: [...b[arm], placed] };
  if (mode === 'fives' && !b.spinner && isDouble(tile) && (arm === 'L' || arm === 'R')) {
    // re-root: the new double is the spinner; everything else becomes one arm leading away from it
    const c = b.center;
    const spinner: Placed = { ...placed, o: [placed.o[0], placed.o[0]] };
    if (arm === 'R') {
      const L = [...b.R.slice().reverse().map(flip), { ...c, o: [c.o[1], c.o[0]] as [number, number] }, ...b.L];
      return { center: spinner, spinner: true, L, R: [], U: [], D: [] };
    }
    const R = [...b.L.slice().reverse().map(flip), { ...c, o: [c.o[0], c.o[1]] as [number, number] }, ...b.R];
    return { center: spinner, spinner: true, L: [], R, U: [], D: [] };
  }
  return nb;
}

export function boardTiles(b: Board): Placed[] {
  const out: Placed[] = [];
  if (b.center) out.push(b.center);
  for (const a of ARMS) out.push(...b[a]);
  return out;
}

// ---------- game setup ----------
function highestOpener(hands: Tile[][]): { seat: number; tile: Tile } {
  for (let d = 6; d >= 0; d--) {
    for (let s = 0; s < hands.length; s++) {
      const t = hands[s].find((x) => x[0] === d && x[1] === d);
      if (t) return { seat: s, tile: t };
    }
  }
  // nobody holds a double: the heaviest tile sets
  let best = { seat: 0, tile: hands[0][0] };
  for (let s = 0; s < hands.length; s++) for (const t of hands[s]) {
    if (pips(t) > pips(best.tile) || (pips(t) === pips(best.tile) && t[1] > best.tile[1])) best = { seat: s, tile: t };
  }
  return best;
}

function deal(s: DomState, fixed?: Tile[][]): DomState {
  let seed = s.seed;
  const tiles = fullSet();
  for (let i = tiles.length - 1; i > 0; i--) {
    const [r, ns] = nextRand(seed);
    seed = ns;
    const j = Math.floor(r * (i + 1));
    [tiles[i], tiles[j]] = [tiles[j], tiles[i]];
  }
  let hands: Tile[][];
  let bone: Tile[];
  if (fixed) {
    hands = fixed.map((h) => h.map((t) => norm(t[0], t[1])));
    bone = tiles.filter((t) => !hands.some((h) => h.some((x) => sameTile(x, t))));
  } else {
    const k = dealSize(s.mode, s.n);
    hands = Array.from({ length: s.n }, (_, i) => tiles.slice(i * k, (i + 1) * k));
    bone = tiles.slice(s.n * k);
  }
  return {
    ...s, seed, hands, bone, board: emptyBoard(), handPts: Array(s.n).fill(0), passes: 0,
    lacks: Array.from({ length: s.n }, () => []), playedCount: 0, log: [], phase: 'play',
  };
}

export function newGame(opts: DomOpts, seed: number): DomState {
  const n = Math.max(2, Math.min(4, opts.players));
  const base: DomState = {
    v: 1, mode: opts.mode, n, target: opts.target ?? defaultTarget(opts.mode, n), seed: seed >>> 0,
    hands: [], bone: [], board: emptyBoard(), turn: 0, leader: 0, handNo: 0, scores: Array(n).fill(0),
    handPts: Array(n).fill(0), phase: 'play', opening: null, passes: 0, lacks: [], playedCount: 0, log: [], history: [],
  };
  const s = deal(base, opts.hands);
  const o = highestOpener(s.hands);
  return { ...s, leader: o.seat, turn: o.seat, opening: o.tile };
}

export function nextHand(s: DomState): DomState {
  if (s.phase !== 'handOver') return s;
  const last = s.history[s.history.length - 1];
  const leader = s.mode === 'fives' && last && last.winner >= 0 ? last.winner : (s.leader + 1) % s.n;
  const d = deal({ ...s, handNo: s.handNo + 1 });
  return { ...d, leader, turn: leader, opening: null };
}

// ---------- moves ----------
export function canDraw(s: DomState): boolean {
  if (s.mode === 'block') return false;
  return s.mode === 'draw' ? s.bone.length > 2 : s.bone.length > 0;
}

export function playsFor(s: DomState, hand: Tile[]): { tile: Tile; arm: Arm }[] {
  if (!s.board.center) {
    if (s.opening) return hand.some((t) => sameTile(t, s.opening!)) ? [{ tile: s.opening, arm: 'L' }] : [];
    return hand.map((tile) => ({ tile, arm: 'L' as Arm }));
  }
  const ends = openEnds(s.board);
  const out: { tile: Tile; arm: Arm }[] = [];
  for (const tile of hand) for (const e of ends) if (has(tile, e.value)) out.push({ tile, arm: e.arm });
  return out;
}

export function toMove(s: DomState): number {
  return s.phase === 'play' ? s.turn : -1;
}

export function legalMoves(s: DomState): DomMove[] {
  if (s.phase !== 'play') return [];
  const plays = playsFor(s, s.hands[s.turn]).map((p) => ({ t: 'play' as const, ...p }));
  if (plays.length) return plays;
  return [canDraw(s) ? { t: 'draw' } : { t: 'pass' }];
}

export function isLegal(s: DomState, m: DomMove): boolean {
  return legalMoves(s).some((x) => x.t === m.t && (x.t !== 'play' || (m.t === 'play' && sameTile(x.tile, m.tile) && x.arm === m.arm)));
}

function endHand(s: DomState, how: 'domino' | 'blocked', seat: number): DomState {
  const p = s.hands.map(handPips);
  let winner = seat;
  let raw = 0;
  if (how === 'domino') raw = p.reduce((a, x, i) => (i === seat ? a : a + x), 0);
  else {
    const lo = Math.min(...p);
    const lows = p.map((x, i) => (x === lo ? i : -1)).filter((i) => i >= 0);
    winner = lows.length === 1 ? lows[0] : -1;
    if (winner >= 0) raw = p.reduce((a, x, i) => (i === winner ? a : a + x), 0) - lo;
  }
  const points = winner < 0 ? 0 : s.mode === 'fives' ? round5(raw) : raw;
  const scores = s.scores.slice();
  if (winner >= 0) scores[winner] += points;
  const res: HandResult = { winner, how, pips: p, points, fives: s.handPts.slice(), hands: s.hands.map((h) => h.slice()) };
  const top = Math.max(...scores);
  const over = top >= s.target && scores.filter((x) => x === top).length === 1;
  return { ...s, scores, history: [...s.history, res], phase: over ? 'gameOver' : 'handOver' };
}

export function apply(s: DomState, m: DomMove): DomState {
  if (!isLegal(s, m)) throw new Error('illegal move');
  const seat = s.turn;
  if (m.t === 'draw') {
    const bone = s.bone.slice();
    const t = bone.pop()!;
    const hands = s.hands.map((h, i) => (i === seat ? [...h, t] : h));
    const lacks = s.lacks.map((l, i) => (i === seat ? [] : l));
    return { ...s, bone, hands, lacks, log: [...s.log, { seat, t: 'draw' }] };
  }
  if (m.t === 'pass') {
    const vals = openEnds(s.board).map((e) => e.value);
    const lacks = s.lacks.map((l, i) => (i === seat ? [...new Set([...l, ...vals])].sort() : l));
    const n: DomState = { ...s, lacks, passes: s.passes + 1, turn: (seat + 1) % s.n, log: [...s.log, { seat, t: 'pass' }] };
    return n.passes >= s.n ? endHand(n, 'blocked', -1) : n;
  }
  const board = placeTile(s.board, s.mode, m.tile, m.arm, seat, s.playedCount);
  const hands = s.hands.map((h, i) => (i === seat ? h.filter((t) => !sameTile(t, m.tile)) : h));
  let pts = 0;
  const scores = s.scores.slice();
  const handPts = s.handPts.slice();
  if (s.mode === 'fives') {
    const c = endsCount(board);
    if (c > 0 && c % 5 === 0) pts = c;
    scores[seat] += pts;
    handPts[seat] += pts;
  }
  const n: DomState = {
    ...s, board, hands, scores, handPts, passes: 0, opening: null, playedCount: s.playedCount + 1,
    turn: (seat + 1) % s.n, log: [...s.log, { seat, t: 'play', tile: m.tile, arm: m.arm, pts }],
  };
  return hands[seat].length === 0 ? endHand(n, 'domino', seat) : n;
}

export function gameWinner(s: DomState): number {
  const top = Math.max(...s.scores);
  return s.scores.indexOf(top);
}

export function result(s: DomState): number[] {
  if (s.phase !== 'gameOver') return s.scores.map(() => 0);
  const w = gameWinner(s);
  return s.scores.map((_, i) => (i === w ? 1 : 0));
}

const HIDDEN: Tile = [-1, -1];
export function viewFor(s: DomState, seat: number): DomState {
  return {
    ...s,
    seed: 0,
    hands: s.hands.map((h, i) => (i === seat || s.phase !== 'play' ? h : h.map(() => HIDDEN))),
    bone: s.bone.map(() => HIDDEN),
  };
}

export const dominoesEngine: MatchEngine<DomState, DomMove, DomOpts> = {
  id: 'dominoes',
  init: newGame,
  toMove,
  legalMoves,
  apply,
  isOver: (s) => s.phase === 'gameOver',
  result,
  viewFor,
};
