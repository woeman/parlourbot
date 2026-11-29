/**
 * Verification helpers shared by the Academy tests and the offline position generators.
 * Not used by the UI at runtime.
 */
import { Position, Chess } from '../engine';
import { Searcher, MATE } from '../bot';

const S = new Searcher();

/** every root move with an exact full-window score (side to move's view, centipawns), best first */
export function rootScores(fen: string, depth: number): { uci: string; score: number }[] {
  const pos = Position.fromFen(fen);
  S.clear();
  const r = S.search(pos, { maxDepth: depth, allRoot: true });
  return (r.rootScores ?? []).map((x) => ({ uci: pos.uci(x.move), score: x.score })).sort((a, b) => b.score - a.score);
}

/** engine score of a position at a fixed depth (side to move's view) */
export function scoreAt(fen: string, depth: number): number {
  const pos = Position.fromFen(fen);
  if (!pos.hasLegalMove()) return pos.inCheck() ? -MATE : 0;
  S.clear();
  return S.search(pos, { maxDepth: depth }).score;
}

export const isMateScore = (s: number) => Math.abs(s) > MATE - 200;

/** material in pawns from White's view (P1 N3 B3 R5 Q9) */
export function material(fen: string): number {
  const v: Record<string, number> = { p: 1, n: 3, b: 3, r: 5, q: 9, k: 0 };
  let m = 0;
  for (const ch of fen.split(' ')[0]) {
    const l = ch.toLowerCase();
    if (!(l in v)) continue;
    m += ch === l ? -v[l] : v[l];
  }
  return m;
}

/** play a UCI line from a FEN; throws on an illegal move; returns the final FEN */
export function playLine(fen: string, line: string[]): string {
  const c = new Chess(fen);
  for (const u of line) if (!c.move(u)) throw new Error(`illegal ${u} in ${fen}`);
  return c.fen();
}

/** swap colours and flip the board vertically (keeps the position's meaning, Black becomes White) */
export function mirrorFen(fen: string): string {
  const [board, side, castle, ep, half = '0', full = '1'] = fen.split(' ');
  const rows = board.split('/').reverse().map((r) => [...r].map((c) => (c === c.toUpperCase() ? c.toLowerCase() : c.toUpperCase())).join(''));
  const cs = castle === '-' ? '-' : [...castle].map((c) => (c === c.toUpperCase() ? c.toLowerCase() : c.toUpperCase())).sort((a, b) => 'KQkq'.indexOf(a) - 'KQkq'.indexOf(b)).join('');
  const e = ep === '-' ? '-' : ep[0] + (9 - +ep[1]);
  return `${rows.join('/')} ${side === 'w' ? 'b' : 'w'} ${cs} ${e} ${half} ${full}`;
}

/** mirror a UCI move to match mirrorFen */
export function mirrorUci(u: string): string {
  return u[0] + (9 - +u[1]) + u[2] + (9 - +u[3]) + u.slice(4);
}
