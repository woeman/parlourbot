/**
 * Podrick's Problem: one checkmate puzzle a day, the same for every player.
 *
 * Positions come from the Academy's mate pools (academy/data/mates.ts: generated offline, every one proven an
 * exact mate in N with its complete list of winning first moves by bot.solveMate; data.test.ts re-proves them).
 * The day's seed (dailyPuzzleSeed('chess')) picks the pool entry and one of four symmetries: as is, colours
 * swapped (board turned round), files mirrored (a<->h, only without castling rights), or both. Mirroring
 * keeps a mate a mate, so 48 positions become 192 problems. problem.test.ts re-solves a long run of days.
 *
 * The length follows the house weekly rhythm (dailyDifficulty): mate in 1 on Monday and Tuesday, mate in 2
 * from Wednesday to Saturday, mate in 3 on Sunday.
 */
import { dailyDifficulty, dailyPuzzleSeed } from '@/core/daily';
import { mulberry32, todayKey } from '@/core/rng';
import { MATE_IN_1, MATE_IN_2, MATE_IN_3, type MateData } from './academy/data/mates';

export interface DailyProblem {
  date: string;
  n: 1 | 2 | 3;
  fen: string;
  /** every first move that mates in n (UCI) */
  solutions: string[];
  /** a main line against the best defence (UCI) */
  line: string[];
  /** where it came from, for tests: pool index and symmetry (bit 1 colours, bit 2 files) */
  source: { n: number; index: number; sym: number };
}

const POOLS: Record<1 | 2 | 3, MateData[]> = { 1: MATE_IN_1, 2: MATE_IN_2, 3: MATE_IN_3 };

const swapCase = (s: string) => [...s].map((c) => (c === c.toUpperCase() ? c.toLowerCase() : c.toUpperCase())).join('');

/** swap colours and turn the board round (rank r -> 9 - r), so Black's problem becomes White's and back */
export function colourFlipFen(fen: string): string {
  const [board, side, castle, ep, half = '0', full = '1'] = fen.split(' ');
  const rows = board.split('/').reverse().map(swapCase);
  const cs = castle === '-' ? '-' : [...swapCase(castle)].sort((a, b) => 'KQkq'.indexOf(a) - 'KQkq'.indexOf(b)).join('');
  return `${rows.join('/')} ${side === 'w' ? 'b' : 'w'} ${cs} ${ep === '-' ? '-' : ep[0] + (9 - +ep[1])} ${half} ${full}`;
}
const colourFlipUci = (u: string) => u[0] + (9 - +u[1]) + u[2] + (9 - +u[3]) + u.slice(4);

const FILES = 'abcdefgh';
const flipFile = (f: string) => FILES[7 - FILES.indexOf(f)];
/** mirror left to right (a <-> h). Only valid without castling rights. */
export function fileFlipFen(fen: string): string {
  const [board, side, castle, ep, half = '0', full = '1'] = fen.split(' ');
  const rows = board.split('/').map((r) => [...r].reverse().join(''));
  return `${rows.join('/')} ${side} ${castle} ${ep === '-' ? '-' : flipFile(ep[0]) + ep[1]} ${half} ${full}`;
}
const fileFlipUci = (u: string) => flipFile(u[0]) + u[1] + flipFile(u[2]) + u[3] + u.slice(4);

/** The problem for a date (default today, local time). Pure and deterministic. */
export function dailyProblem(date = todayKey()): DailyProblem {
  const n = +(dailyDifficulty(['1', '2', '3'], date) ?? '2') as 1 | 2 | 3;
  const pool = POOLS[n];
  const rng = mulberry32(dailyPuzzleSeed('chess', date));
  const index = Math.floor(rng() * pool.length);
  let sym = Math.floor(rng() * 4);
  const base = pool[index];
  if (base.fen.split(' ')[2] !== '-') sym &= 1; // files cannot be mirrored with castling rights
  let fen = base.fen, solutions = base.solutions.slice(), line = base.line.slice();
  if (sym & 1) { fen = colourFlipFen(fen); solutions = solutions.map(colourFlipUci); line = line.map(colourFlipUci); }
  if (sym & 2) { fen = fileFlipFen(fen); solutions = solutions.map(fileFlipUci); line = line.map(fileFlipUci); }
  return { date, n, fen, solutions, line, source: { n, index, sym } };
}
