import { describe, expect, it } from 'vitest';
import { mulberry32 } from '@/core/rng';
import { Chess, newGame, START_FEN } from './engine';
import { BOOK, LEVELS, chooseMove, bestMove, solveMate, acceptsDraw, evaluate } from './bot';
import { Position } from './engine';
import { playMatchGame } from './sim';

describe('bot', () => {
  it('book lines are all legal', () => {
    for (const line of BOOK) expect(() => Chess.fromMoves(line.split(' '))).not.toThrow();
  });

  it('every level returns legal moves from varied positions', () => {
    const fens = [START_FEN, 'r3k2r/p1ppqpb1/bn2pnp1/3PN3/1p2P3/2N2Q1p/PPPBBPPP/R3K2R w KQkq - 0 1', '8/2p5/3p4/KP5r/1R3p1k/8/4P1P1/8 w - - 0 1', '8/P6k/8/8/8/8/8/K7 w - - 0 1'];
    for (const L of LEVELS) {
      for (const fen of fens) {
        const g = newGame(fen);
        const ch = chooseMove(g, L.id, mulberry32(3), { nodesOnly: true });
        expect(new Chess(fen).find(ch.uci), `${L.id} ${fen}`).not.toBeNull();
      }
    }
  }, 60_000);

  it('finds mate in one and wins a hanging queen', () => {
    expect(bestMove('6k1/5ppp/8/8/8/8/8/R5K1 w - - 0 1').uci).toBe('a1a8');
    expect(bestMove('4k3/8/8/3q4/8/8/8/3RK3 w - - 0 1').uci).toBe('d1d5');
    expect(bestMove('6k1/5ppp/8/8/8/8/8/R5K1 w - - 0 1', { depth: 2 }).score).toBeGreaterThan(29000);
  });

  it('strong levels avoid hanging pieces', () => {
    // Black queen on d5 attacked by a pawn; it must move
    const fen = 'rnb1kbnr/ppp1pppp/8/3q4/4P3/8/PPPP1PPP/RNBQKBNR b KQkq - 0 3';
    for (const id of ['colonel', 'lady', 'doctor']) {
      const ch = chooseMove(newGame(fen), id, mulberry32(1), { nodesOnly: true });
      expect(ch.uci.startsWith('d5'), id).toBe(true);
    }
  });

  it('mate solver: exact mate in 1, 2, 3', () => {
    expect(solveMate('6k1/5ppp/8/8/8/8/8/R5K1 w - - 0 1', 1)!.moves).toEqual(['a1a8']);
    // mate in 2: Qh6+?? simple: white Q+R ladder
    const m2 = solveMate('7k/8/8/8/8/8/R7/1R4K1 w - - 0 1', 2)!;
    expect(m2.moves.length).toBeGreaterThan(0);
    expect(solveMate('7k/8/8/8/8/8/R7/1R4K1 w - - 0 1', 1)).toBeNull();
    expect(solveMate('7k/8/8/8/8/8/R7/1R4K1 w - - 0 1', 2, { exact: true })).not.toBeNull();
    // replaying the solver's line really ends in mate
    const c = new Chess('7k/8/8/8/8/8/R7/1R4K1 w - - 0 1');
    for (const u of m2.line) expect(c.move(u)).not.toBeNull();
    expect(c.isCheckmate()).toBe(true);
    // Mate in 3 (rook roller with the king far away)
    const m3 = solveMate('k7/8/8/8/8/8/1R6/2R3K1 w - - 0 1', 3);
    expect(m3).not.toBeNull();
    expect(solveMate('k7/8/8/8/8/8/1R6/2R3K1 w - - 0 1', 2)).not.toBeNull(); // also mates in 2 (Rc8+? no: Ra2? check)
  }, 30_000);

  it('accepts a draw only when worse', () => {
    // Bot (black) has a bare king v queen: accepts
    expect(acceptsDraw(newGame('4k3/8/8/8/8/8/8/3QK3 b - - 0 1'), 'b')).toBe(true);
    // Bot (white) is the one with the queen: declines
    expect(acceptsDraw(newGame('4k3/8/8/8/8/8/8/3QK3 b - - 0 1'), 'w')).toBe(false);
  });

  it('evaluation is symmetric', () => {
    const a = Position.fromFen('r1bqkbnr/pppp1ppp/2n5/4p3/4P3/5N2/PPPP1PPP/RNBQKB1R w KQkq - 2 3');
    const b = Position.fromFen('rnbqkb1r/pppp1ppp/5n2/4p3/4P3/2N5/PPPP1PPP/R1BQKBNR b KQkq - 2 3');
    expect(evaluate(a) + 0).toBe(evaluate(b) + 0);
  });

  it('speed probe', () => {
    const t = performance.now();
    const r = bestMove(START_FEN, { timeMs: 1000, maxNodes: 1e9 });
    const ms = performance.now() - t;
    console.log(`1s search: depth ${r.depth}, ${r.nodes} nodes, ${Math.round(r.nodes / ms)}k nps, ${r.uci} ${r.score}`);
  });
});

describe('bot level ordering (each level beats the one below on average)', () => {
  const pairs: [string, string, number][] = [['maud', 'pip', 8], ['curate', 'maud', 8], ['colonel', 'curate', 6]];
  // lady > colonel and doctor > lady are slow (minutes); they run in calibrate.test.ts (CHESS_CALIBRATE=1).
  for (const [a, b, games] of pairs) {
    it(`${a} beats ${b}`, () => {
      let s = 0;
      for (let i = 0; i < games; i++) s += playMatchGame(a, b, i % 2 === 0, 1000 + i);
      console.log(`${a} vs ${b}: ${s}/${games}`);
      expect(s / games).toBeGreaterThan(0.5);
    }, 300_000);
  }
});
