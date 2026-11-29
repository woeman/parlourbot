/** Bot-vs-bot games for tests and rating calibration (no DOM). */
import { mulberry32 } from '@/core/rng';
import { Chess, newGame, playMove, type ChessGame } from './engine';
import { chooseMove } from './bot';

/** Play one game between levels a and b; returns a's score (1 / 0.5 / 0). Two random opening plies add variety. */
export function playMatchGame(a: string, b: string, aWhite: boolean, seed: number, maxPlies = 300, startFen?: string): number {
  const rng = mulberry32(seed);
  let g: ChessGame = newGame(startFen);
  for (let i = 0; i < 2; i++) {
    const c = new Chess(g.fen).moves();
    if (!c.length || g.result) break;
    g = playMove(g, c[Math.floor(rng() * c.length)].uci)!;
  }
  while (!g.result && g.moves.length < maxPlies) {
    const whiteToMove = g.fen.split(' ')[1] === 'w';
    const ch = chooseMove(g, whiteToMove === aWhite ? a : b, rng, { nodesOnly: true });
    const n = playMove(g, ch.uci);
    if (!n) throw new Error(`illegal bot move ${ch.uci} in ${g.fen}`);
    g = n;
  }
  if (!g.result || g.result === '1/2-1/2') return 0.5; // very long games adjudicated drawn
  return (g.result === '1-0') === aWhite ? 1 : 0;
}

/** Elo difference implied by a score fraction (clamped so 100% is finite). */
export function eloDiff(score: number, games: number): number {
  const p = Math.min(1 - 0.5 / games, Math.max(0.5 / games, score));
  return -400 * Math.log10(1 / p - 1);
}
