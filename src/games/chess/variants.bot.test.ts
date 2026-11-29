/**
 * Every club member plays every variant legally, spots variant wins, and the stronger levels beat the weaker.
 * The strength matches are a few games each (node-limited, deterministic); the full results are in RULES.md.
 */
import { describe, expect, it } from 'vitest';
import { mulberry32 } from '@/core/rng';
import { Position, newGame, variantStartFen, oddsFen, VARIANTS, type Variant } from './engine';
import { LEVELS, chooseMove, bestMove } from './bot';
import { playMatchGame } from './sim';

const PLAYED: Variant[] = VARIANTS.filter((v) => v !== 'standard');

/** random positions reached by random play from the variant's start (game not over) */
function randomPositions(v: Variant, n: number, seed: number): string[] {
  const rng = mulberry32(seed);
  const out: string[] = [];
  while (out.length < n) {
    const p = Position.fromFen(variantStartFen(v, Math.floor(rng() * 960)));
    const plies = 2 + Math.floor(rng() * 60);
    let ok = true;
    for (let i = 0; i < plies; i++) {
      const legal = p.legalMoves();
      if (!legal.length) { ok = false; break; }
      p.make(legal[Math.floor(rng() * legal.length)]);
    }
    if (ok && p.legalMoves().length) out.push(p.fen());
  }
  return out;
}

describe('bots play every variant legally', () => {
  for (const v of PLAYED) {
    it(v, () => {
      const fens = randomPositions(v, 24, 7 + v.length);
      for (const L of LEVELS) {
        const many = L.nodes <= 30_000; // the two strongest search for long: fewer positions
        for (const fen of many ? fens : fens.slice(0, 4)) {
          const p = Position.fromFen(fen);
          const legal = new Set(p.legalMoves().map((m) => p.uci(m)));
          const ch = chooseMove(newGame(fen), L.id, mulberry32(fen.length), { nodesOnly: true });
          expect(legal.has(ch.uci), `${L.id} played ${ch.uci} in ${fen}`).toBe(true);
        }
      }
    }, 240_000);
  }
  it('odds games (ordinary rules from an odds start)', () => {
    for (const o of ['pawn', 'knight', 'rook', 'queen'] as const) {
      for (const c of ['w', 'b'] as const) {
        const fen = oddsFen(o, c);
        const ch = chooseMove(newGame(fen), 'colonel', mulberry32(1), { nodesOnly: true });
        const p = Position.fromFen(fen);
        expect(p.legalMoves().map((m) => p.uci(m))).toContain(ch.uci);
      }
    }
  }, 60_000);
});

describe('bots see the variant wins', () => {
  const cases: [string, string, string[]][] = [
    ['king steps onto the hill', '8/8/8/8/5K2/8/8/k7 w - - 0 1 king-of-the-hill', ['f4e4', 'f4e5']],
    ['third check', '4k3/8/8/8/8/8/8/R3K3 w - - 0 1 three-check +2+0', ['a1a8']],
    ['blow up the king', '3rk3/8/8/8/8/8/8/3RK3 w - - 0 1 atomic', ['d1d8']],
    ['take the last horde pawn', '4k3/8/8/8/8/8/8/Pr6 b - - 0 1 horde', ['b1a1']],
  ];
  for (const [name, fen, wins] of cases) {
    it(name, () => {
      expect(wins).toContain(bestMove(fen, { depth: 2 }).uci);
      for (const id of ['curate', 'colonel', 'doctor']) expect(wins, id).toContain(chooseMove(newGame(fen), id, mulberry32(2), { nodesOnly: true }).uci);
    });
  }
  it('King of the Hill: walks toward the hill and stops the enemy king getting there', () => {
    // the black king is one step from d5; white must block or cover every hill square it can reach
    const fen = '8/8/2k5/8/8/8/8/3QK3 w - - 0 1 king-of-the-hill';
    const u = bestMove(fen, { depth: 4 }).uci;
    const p = Position.fromFen(fen);
    p.make(p.parseUci(u)!);
    // after White's move, Black has no move onto the hill
    for (const m of p.legalMoves()) { p.make(m); expect(p.variantWinner(), u).toBeNull(); p.unmake(); }
  });
  it('Atomic: does not leave a piece hanging next to its own king', () => {
    // a white knight beside the white king is attacked by the black queen: taking it would blow up the king
    const fen = 'k7/8/8/8/8/8/3N4/q3K3 w - - 0 1 atomic';
    const u = bestMove(fen, { depth: 3 }).uci;
    const p = Position.fromFen(fen);
    p.make(p.parseUci(u)!);
    for (const m of p.legalMoves()) { p.make(m); expect(p.variantWinner(), `after ${u}`).toBeNull(); p.unmake(); }
  });
});

describe('stronger beats weaker in every variant', () => {
  const pairs: [Variant, string, string, number][] = [
    ['chess960', 'colonel', 'maud', 6],
    ['king-of-the-hill', 'colonel', 'maud', 6],
    ['three-check', 'colonel', 'maud', 6],
    ['atomic', 'colonel', 'maud', 6],
    ['horde', 'colonel', 'maud', 6],
  ];
  for (const [v, a, b, games] of pairs) {
    it(`${v}: ${a} beats ${b}`, () => {
      let s = 0;
      for (let i = 0; i < games; i++) s += playMatchGame(a, b, i % 2 === 0, 300 + i, 240, variantStartFen(v, 100 + i * 97));
      console.log(`VARIANT ${v}: ${a} v ${b} ${s}/${games}`);
      expect(s / games).toBeGreaterThan(0.5);
    }, 600_000);
  }
});
