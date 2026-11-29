/**
 * Crossings: pure rules. No DOM, no Preact, no dictionary (word checks are injected; see makeEngine).
 *
 * Board: 225 cells, row-major from the top left. '' = empty, 'A'..'Z' a lettered tile,
 * 'a'..'z' a blank tile standing for that letter. Racks hold 'A'..'Z' and '?' for a blank.
 * Squares are named like a spreadsheet: column letter A..O, then row 1..15 (the centre is H8).
 */
import type { MatchEngine } from '@/core/match';

export const N = 15;
export const CENTER = 7 * N + 7;
export const RACK = 7;
export const BINGO = 50;
export const MAX_SCORELESS = 6;
export const BLANK = '?';

/** standard English letter values; the blank scores nothing */
export const VALUES: Record<string, number> = {
  A: 1, B: 3, C: 3, D: 2, E: 1, F: 4, G: 2, H: 4, I: 1, J: 8, K: 5, L: 1, M: 3,
  N: 1, O: 1, P: 3, Q: 10, R: 1, S: 1, T: 1, U: 1, V: 4, W: 4, X: 8, Y: 4, Z: 10, '?': 0,
};
/** standard English distribution: 100 tiles including two blanks */
export const DIST: Record<string, number> = {
  A: 9, B: 2, C: 2, D: 4, E: 12, F: 2, G: 3, H: 2, I: 9, J: 1, K: 1, L: 4, M: 2,
  N: 6, O: 8, P: 2, Q: 1, R: 6, S: 4, T: 6, U: 4, V: 2, W: 2, X: 1, Y: 2, Z: 1, '?': 2,
};

export type Premium = '' | 'DL' | 'TL' | 'DW' | 'TW';
/** one quarter of the standard board (rows 0..7, cols 0..7); mirrored to the rest */
const QUARTER = [
  'T..d...T',
  '.D...t..',
  '..D...d.',
  'd..D...d',
  '....D...',
  '.t...t..',
  '..d...d.',
  'T..d...D',
];
export const PREMIUM: Premium[] = Array.from({ length: N * N }, (_, i) => {
  const r = Math.floor(i / N), c = i % N;
  const ch = QUARTER[r > 7 ? 14 - r : r][c > 7 ? 14 - c : c];
  return ch === 'T' ? 'TW' : ch === 'D' ? 'DW' : ch === 't' ? 'TL' : ch === 'd' ? 'DL' : '';
});
export const LETTER_MULT = PREMIUM.map((p) => (p === 'DL' ? 2 : p === 'TL' ? 3 : 1));
export const WORD_MULT = PREMIUM.map((p) => (p === 'DW' ? 2 : p === 'TW' ? 3 : 1));

export const sqName = (sq: number) => `${String.fromCharCode(65 + (sq % N))}${Math.floor(sq / N) + 1}`;
export function parseSq(name: string): number {
  const c = name.toUpperCase().charCodeAt(0) - 65;
  const r = parseInt(name.slice(1), 10) - 1;
  return r * N + c;
}
export const isBlankTile = (t: string) => t >= 'a' && t <= 'z';
export const tileValue = (t: string) => (isBlankTile(t) ? 0 : VALUES[t] ?? 0);
export const rackValue = (rack: string[]) => rack.reduce((a, t) => a + (VALUES[t] ?? 0), 0);

export interface Placement {
  sq: number;
  /** the letter shown, A..Z */
  letter: string;
  /** true when a blank tile stands for `letter` */
  blank?: boolean;
}
export type CrMove = { kind: 'place'; tiles: Placement[] } | { kind: 'exchange'; tiles: string[] } | { kind: 'pass' };

export interface FormedWord {
  word: string;
  score: number;
  squares: number[];
  /** the word along the line of play (as opposed to a cross word) */
  main: boolean;
}
export interface PlayAnalysis {
  ok: boolean;
  error?: string;
  words: FormedWord[];
  score: number;
  bingo: boolean;
  dir?: 'across' | 'down';
}

/** Geometry and scoring of a placement, without any dictionary check. */
export function analysePlay(board: string[], tiles: Placement[]): PlayAnalysis {
  const fail = (error: string): PlayAnalysis => ({ ok: false, error, words: [], score: 0, bingo: false });
  if (!tiles.length) return fail('Place at least one tile on the board.');
  if (tiles.length > RACK) return fail('A play uses at most seven tiles.');
  const at = new Map<number, Placement>();
  for (const t of tiles) {
    if (t.sq < 0 || t.sq >= N * N) return fail('That tile is off the board.');
    if (board[t.sq]) return fail('A tile is already on that square.');
    if (at.has(t.sq)) return fail('Two tiles cannot share a square.');
    if (!/^[A-Z]$/.test(t.letter)) return fail('Choose a letter for the blank tile.');
    at.set(t.sq, t);
  }
  const cell = (sq: number) => (at.has(sq) ? (at.get(sq)!.blank ? at.get(sq)!.letter.toLowerCase() : at.get(sq)!.letter) : board[sq]);
  const rows = new Set(tiles.map((t) => Math.floor(t.sq / N)));
  const cols = new Set(tiles.map((t) => t.sq % N));
  let dir: 'across' | 'down';
  if (rows.size === 1 && (cols.size > 1 || tiles.length === 1)) dir = 'across';
  else if (cols.size === 1) dir = 'down';
  else return fail('All your tiles must go in one straight line, across or down.');
  const step = dir === 'across' ? 1 : N;
  const sqs = tiles.map((t) => t.sq).sort((a, b) => a - b);
  for (let s = sqs[0]; s <= sqs[sqs.length - 1]; s += step) {
    if (!cell(s)) return fail('Your tiles must join up into one word, with no gaps.');
  }
  const empty = board.every((x) => !x);
  if (empty) {
    if (!at.has(CENTER)) return fail('The first word must cover the centre star.');
    if (tiles.length < 2) return fail('The first word needs at least two letters.');
  }

  const wordAt = (start: number, st: number, main: boolean): FormedWord | null => {
    const sameLine = (a: number, b: number) => (st === 1 ? Math.floor(a / N) === Math.floor(b / N) : true);
    let s = start;
    while (s - st >= 0 && sameLine(s - st, s) && cell(s - st)) s -= st;
    let word = '', sum = 0, mult = 1;
    const squares: number[] = [];
    for (let p = s; p < N * N && sameLine(p, s) && cell(p); p += st) {
      const t = cell(p);
      word += t.toUpperCase();
      squares.push(p);
      const v = tileValue(t);
      if (at.has(p)) { sum += v * LETTER_MULT[p]; mult *= WORD_MULT[p]; } else sum += v;
    }
    if (word.length < 2) return null;
    return { word, score: sum * mult, squares, main };
  };
  const words: FormedWord[] = [];
  const mainW = wordAt(sqs[0], step, true);
  if (mainW) words.push(mainW);
  const cross = step === 1 ? N : 1;
  for (const sq of sqs) {
    const w = wordAt(sq, cross, false);
    if (w) words.push(w);
  }
  if (!words.length) return fail('A single tile must make a word with the tiles beside it.');
  // single tile: the "main" word is whichever exists; report direction from it
  if (tiles.length === 1 && !mainW) { dir = 'down'; words[0].main = true; }
  if (!empty) {
    const touches = words.some((w) => w.squares.some((s) => !at.has(s)));
    if (!touches) return fail('Your word must join on to the tiles already on the board.');
  }
  const bingo = tiles.length === RACK;
  const score = words.reduce((a, w) => a + w.score, 0) + (bingo ? BINGO : 0);
  return { ok: true, words, score, bingo, dir };
}

// ---------- state ----------

export interface PlayRecord {
  seat: number;
  kind: 'place' | 'exchange' | 'pass';
  score: number;
  words?: string[];
  squares?: number[];
  bingo?: boolean;
  count?: number;
}
export interface CrState {
  v: 1;
  board: string[];
  /** shuffled; draws come off the end. Redacted to '#' in a seat's view. */
  bag: string[];
  racks: string[][];
  scores: number[];
  turn: number;
  scoreless: number;
  over: boolean;
  /** seeded generator state for re-mixing exchanged tiles */
  rs: number;
  log: PlayRecord[];
  /** squares of the most recent placement */
  last: number[];
  /** end-of-game rack adjustments per seat, and who went out (-1 nobody) */
  final?: { adj: number[]; out: number };
}

function rngStep(s: number): [number, number] {
  const a = (s + 0x6d2b79f5) | 0;
  let t = Math.imul(a ^ (a >>> 15), a | 1);
  t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
  return [((t ^ (t >>> 14)) >>> 0) / 4294967296, a];
}
function shuffleWith(arr: string[], rs: number): number {
  for (let i = arr.length - 1; i > 0; i--) {
    const [r, n] = rngStep(rs);
    rs = n;
    const j = Math.floor(r * (i + 1));
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  return rs;
}

export function fullBag(): string[] {
  const out: string[] = [];
  for (const [l, n] of Object.entries(DIST)) for (let i = 0; i < n; i++) out.push(l);
  return out;
}

export interface CrOpts { players: number; /** fixed draw order (tutorial); otherwise shuffled from the seed */ bag?: string[]; racks?: string[][]; board?: string[] }

export function newGame(opts: CrOpts, seed: number): CrState {
  const n = Math.max(2, Math.min(4, opts.players));
  let bag: string[];
  let rs = seed | 0;
  if (opts.bag) bag = opts.bag.slice();
  else { bag = fullBag(); rs = shuffleWith(bag, rs); }
  const racks: string[][] = opts.racks ? opts.racks.map((r) => r.slice()) : Array.from({ length: n }, () => []);
  for (const r of racks) while (r.length < RACK && bag.length) r.push(bag.pop()!);
  return {
    v: 1, board: opts.board ? opts.board.slice() : Array(N * N).fill(''), bag, racks, scores: Array(n).fill(0),
    turn: 0, scoreless: 0, over: false, rs, log: [], last: [],
  };
}

/** Remove tiles from a rack copy; returns null if the rack lacks them. */
export function takeFromRack(rack: string[], tiles: string[]): string[] | null {
  const r = rack.slice();
  for (const t of tiles) {
    const i = r.indexOf(t);
    if (i < 0) return null;
    r.splice(i, 1);
  }
  return r;
}
export const rackLettersOf = (tiles: Placement[]) => tiles.map((t) => (t.blank ? BLANK : t.letter));

/** Checks everything except the dictionary. Returns an error sentence, or null. */
export function moveError(s: CrState, m: CrMove): string | null {
  if (s.over) return 'The game is over.';
  const rack = s.racks[s.turn];
  if (m.kind === 'pass') return null;
  if (m.kind === 'exchange') {
    if (!m.tiles.length) return 'Choose at least one tile to exchange.';
    if (s.bag.length < RACK) return 'You may only exchange while seven or more tiles remain in the bag.';
    return takeFromRack(rack, m.tiles) ? null : 'Those tiles are not on your rack.';
  }
  if (!takeFromRack(rack, rackLettersOf(m.tiles))) return 'Those tiles are not on your rack.';
  const a = analysePlay(s.board, m.tiles);
  return a.ok ? null : a.error!;
}

/** Apply a move (no dictionary check: validate first with checkWords). Throws on an illegal move. */
export function apply(s: CrState, m: CrMove): CrState {
  const err = moveError(s, m);
  if (err) throw new Error(err);
  const n = s.racks.length;
  const next: CrState = { ...s, board: s.board.slice(), bag: s.bag.slice(), racks: s.racks.map((r) => r.slice()), scores: s.scores.slice(), log: s.log.slice() };
  const seat = s.turn;
  if (m.kind === 'pass') {
    next.scoreless++;
    next.log.push({ seat, kind: 'pass', score: 0 });
  } else if (m.kind === 'exchange') {
    const rack = takeFromRack(next.racks[seat], m.tiles)!;
    for (let i = 0; i < m.tiles.length; i++) rack.push(next.bag.pop()!);
    next.bag.push(...m.tiles);
    next.rs = shuffleWith(next.bag, next.rs);
    next.racks[seat] = rack;
    next.scoreless++;
    next.log.push({ seat, kind: 'exchange', score: 0, count: m.tiles.length });
  } else {
    const a = analysePlay(s.board, m.tiles);
    for (const t of m.tiles) next.board[t.sq] = t.blank ? t.letter.toLowerCase() : t.letter;
    const rack = takeFromRack(next.racks[seat], rackLettersOf(m.tiles))!;
    while (rack.length < RACK && next.bag.length) rack.push(next.bag.pop()!);
    next.racks[seat] = rack;
    next.scores[seat] += a.score;
    next.scoreless = a.score > 0 ? 0 : next.scoreless + 1;
    next.last = m.tiles.map((t) => t.sq);
    next.log.push({ seat, kind: 'place', score: a.score, words: a.words.map((w) => w.word), squares: next.last, bingo: a.bingo });
    if (!rack.length && !next.bag.length) return finish(next, seat);
  }
  if (next.scoreless >= MAX_SCORELESS) return finish(next, -1);
  next.turn = (seat + 1) % n;
  return next;
}

/** Standard end-of-game adjustments. `out` is the seat that played out, or -1. */
function finish(s: CrState, out: number): CrState {
  const adj = s.racks.map((r) => -rackValue(r));
  if (out >= 0) adj[out] = s.racks.reduce((a, r, i) => (i === out ? a : a + rackValue(r)), 0);
  return { ...s, over: true, scores: s.scores.map((x, i) => x + adj[i]), final: { adj, out } };
}

/** Seats with the top score (more than one = a shared win). */
export function winners(s: CrState): number[] {
  const top = Math.max(...s.scores);
  return s.scores.map((x, i) => (x === top ? i : -1)).filter((i) => i >= 0);
}

export function viewFor(s: CrState, seat: number): CrState {
  return { ...s, bag: s.bag.map(() => '#'), racks: s.racks.map((r, i) => (i === seat ? r.slice() : r.map(() => '#'))), rs: 0 };
}

/** Tiles this seat cannot see (bag plus other racks), from the public board and its own rack. */
export function unseenFor(s: CrState, seat: number): string[] {
  const left: Record<string, number> = { ...DIST };
  for (const t of s.board) if (t) left[isBlankTile(t) ? BLANK : t]--;
  for (const t of s.racks[seat]) left[t]--;
  const out: string[] = [];
  for (const [l, k] of Object.entries(left)) for (let i = 0; i < k; i++) out.push(l);
  return out;
}

export interface WordChecker { has(word: string): boolean }
/** Words in a placement that are not in the dictionary (empty = all good). */
export function badWords(a: PlayAnalysis, lex: WordChecker): string[] {
  return a.words.filter((w) => !lex.has(w.word)).map((w) => w.word);
}

/** MatchEngine for Crossings; legal moves need the move generator (see movegen.ts). */
export function makeEngine(gen: (s: CrState) => CrMove[]): MatchEngine<CrState, CrMove, CrOpts> {
  return {
    id: 'crossings',
    init: newGame,
    toMove: (s) => (s.over ? -1 : s.turn),
    legalMoves: gen,
    apply,
    isOver: (s) => s.over,
    result: (s) => { const w = winners(s); return s.scores.map((_, i) => (w.includes(i) ? (w.length > 1 ? 0.5 : 1) : 0)); },
    viewFor,
  };
}
