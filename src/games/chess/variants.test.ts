import { describe, expect, it } from 'vitest';
import { mulberry32 } from '@/core/rng';
import {
  Chess, Position, START_FEN, chess960Fen, variantStartFen, oddsFen, newGame, playMove, gamePgn, fromPgn, endGame,
  VARIANTS, variantOfFen, HORDE_FEN,
} from './engine';

// Chess960: https://www.chessprogramming.org/Chess960_Perft_Results (positions 1, 3-20; position 2 is
// printed with a 7-square eighth rank on the wiki, so it is left out).
const PERFT_960: [number, string, number[]][] = [
  [1, 'bqnb1rkr/pp3ppp/3ppn2/2p5/5P2/P2P4/NPP1P1PP/BQ1BNRKR w HFhf - 2 9', [21, 528, 12189, 326672]],
  [3, 'b1q1rrkb/pppppppp/3nn3/8/P7/1PPP4/4PPPP/BQNNRKRB w GE - 1 9', [20, 479, 10471, 273318]],
  [4, 'qbbnnrkr/2pp2pp/p7/1p2pp2/8/P3PP2/1PPP1KPP/QBBNNR1R w hf - 0 9', [22, 593, 13440, 382958]],
  [5, '1nbbnrkr/p1p1ppp1/3p4/1p3P1p/3Pq2P/8/PPP1P1P1/QNBBNRKR w HFhf - 0 9', [28, 1120, 31058]],
  [6, 'qnbnr1kr/ppp1b1pp/4p3/3p1p2/8/2NPP3/PPP1BPPP/QNB1R1KR w HEhe - 1 9', [29, 899, 26578]],
  [7, 'q1bnrkr1/ppppp2p/2n2p2/4b1p1/2NP4/8/PPP1PPPP/QNB1RRKB w ge - 1 9', [30, 860, 24566]],
  [8, 'qbn1brkr/ppp1p1p1/2n4p/3p1p2/P7/6PP/QPPPPP2/1BNNBRKR w HFhf - 0 9', [25, 635, 17054]],
  [9, 'qnnbbrkr/1p2ppp1/2pp3p/p7/1P5P/2NP4/P1P1PPP1/Q1NBBRKR w HFhf - 0 9', [24, 572, 15243]],
  [10, 'qn1rbbkr/ppp2p1p/1n1pp1p1/8/3P4/P6P/1PP1PPPK/QNNRBB1R w hd - 2 9', [28, 811, 23175]],
  [11, 'qnr1bkrb/pppp2pp/3np3/5p2/8/P2P2P1/NPP1PP1P/QN1RBKRB w GDg - 3 9', [33, 823, 26895]],
  [12, 'qb1nrkbr/1pppp1p1/1n3p2/p1B4p/8/3P1P1P/PPP1P1P1/QBNNRK1R w HEhe - 0 9', [31, 855, 25620]],
  [13, 'qnnbrk1r/1p1ppbpp/2p5/p4p2/2NP3P/8/PPP1PPP1/Q1NBRKBR w HEhe - 0 9', [26, 790, 21238]],
  [14, '1qnrkbbr/1pppppp1/p1n4p/8/P7/1P1N1P2/2PPP1PP/QN1RKBBR w HDhd - 0 9', [37, 883, 32187, 815535]],
  [15, 'qn1rkrbb/pp1p1ppp/2p1p3/3n4/4P2P/2NP4/PPP2PP1/Q1NRKRBB w FDfd - 1 9', [24, 585, 14769, 356950]],
  [16, 'bb1qnrkr/pp1p1pp1/1np1p3/4N2p/8/1P4P1/P1PPPP1P/BBNQ1RKR w HFhf - 0 9', [29, 864, 25747]],
  [17, 'bnqbnr1r/p1p1ppkp/3p4/1p4p1/P7/3NP2P/1PPP1PP1/BNQB1RKR w HF - 0 9', [26, 889, 24353]],
  [18, 'bnqnrbkr/1pp2pp1/p7/3pP2p/4P1P1/8/PPPP3P/BNQNRBKR w HEhe d6 0 9', [31, 984, 28677]],
  [19, 'b1qnrrkb/ppp1pp1p/n2p1Pp1/8/8/P7/1PPPP1PP/BNQNRKRB w GE - 0 9', [20, 484, 10532]],
  [20, 'n1bqnrkr/pp1ppp1p/2p5/6p1/2P2b2/PN6/1PNPPPPP/1BBQ1RKR w HFhf - 2 9', [23, 732, 17746]],
  [21, 'n1bb1rkr/qpnppppp/2p5/p7/P1P5/5P2/1P1PPRPP/NQBBN1KR w Hhf - 1 9', [27, 697, 18724]],
  [27, 'nqn2krb/p1prpppp/1pbp4/7P/5P2/8/PPPPPKP1/NQNRB1RB w g - 3 9', [21, 461, 10608]],
  [28, 'nb1n1kbr/ppp1rppp/3pq3/P3p3/8/4P3/1PPPRPPP/NBQN1KBR w Hh - 1 9', [19, 566, 11786]],
];

// Variants: the perft suites of shakmaty, the move generator behind Lichess
// (https://docs.rs/crate/shakmaty/latest/source/tests/ : atomic.perft, horde.perft, 3check.perft).
// Three-check FENs there give the checks still to give ("1+1"), which we read as well.
const PERFT_VARIANT: [string, string, number[]][] = [
  ['atomic start', START_FEN + ' atomic', [20, 400, 8902, 197326]],
  ['atomic programfox-1', 'rn2kb1r/1pp1p2p/p2q1pp1/3P4/2P3b1/4PN2/PP3PPP/R2QKB1R b KQkq - 0 1 atomic', [40, 1238, 45237]],
  ['atomic programfox-2', 'rn1qkb1r/p5pp/2p5/3p4/N3P3/5P2/PPP4P/R1BQK3 w Qkq - 0 1 atomic', [28, 833, 23353, 714499]],
  ['atomic960 castle-1', '8/8/8/8/8/8/2k5/rR4KR w KQ - 0 1 atomic', [18, 180, 4364, 61401]],
  ['atomic960 castle-2', 'r3k1rR/5K2/8/8/8/8/8/8 b kq - 0 1 atomic', [25, 282, 6753, 98729]],
  ['atomic960 castle-3', 'Rr2k1rR/3K4/3p4/8/8/8/7P/8 w kq - 0 1 atomic', [21, 465, 10631, 241478]],
  ['horde start', 'rnbqkbnr/pppppppp/8/1PP2PP1/PPPPPPPP/PPPPPPPP/PPPPPPPP/PPPPPPPP w kq - 0 1 horde', [8, 128, 1274, 23310]],
  ['horde open flank', '4k3/pp4q1/3P2p1/8/P3PP2/PPP2r2/PPP5/PPPP4 b - - 0 1 horde', [30, 241, 6633, 56539]],
  ['horde en passant', 'k7/5p2/4p2P/3p2P1/2p2P2/1p2P2P/p2P2P1/2P2P2 w - - 0 1 horde', [13, 172, 2205, 33781]],
  ['3check kiwipete', 'r3k2r/p1ppqpb1/bn2pnp1/3PN3/1p2P3/2N2Q1p/PPPBBPPP/R3K2R w KQkq - 1+1 0 1', [48, 2039, 97848]],
  ['3check castling', 'r3k2r/8/8/8/8/8/8/R3K2R w KQkq - 1+1 0 1', [26, 562, 13410]],
];

describe('variant perft (published reference counts)', () => {
  for (const [n, fen, counts] of PERFT_960) {
    it(`Chess960 #${n}`, () => {
      const p = Position.fromFen(fen + ' chess960');
      counts.forEach((c, i) => expect(p.perft(i + 1), `#${n} depth ${i + 1}`).toBe(c));
      expect(p.fen()).toBe(fen + ' chess960'); // Shredder-FEN round trip, make/unmake restores everything
    }, 60_000);
  }
  for (const [name, fen, counts] of PERFT_VARIANT) {
    it(name, () => {
      const p = Position.fromFen(fen);
      const before = p.fen();
      counts.forEach((c, i) => expect(p.perft(i + 1), `${name} depth ${i + 1}`).toBe(c));
      expect(p.fen()).toBe(before);
    }, 60_000);
  }
});

describe('Chess960 start positions', () => {
  it('numbers all 960 distinct, legal starts; 518 is the ordinary one', () => {
    const seen = new Set<string>();
    for (let n = 0; n < 960; n++) {
      const fen = chess960Fen(n);
      const row = fen.split('/')[7].split(' ')[0];
      const b = [...row].map((c, i) => (c === 'B' ? i : -1)).filter((i) => i >= 0);
      expect((b[0] + b[1]) % 2, `bishops on opposite colours in ${n}`).toBe(1);
      const k = row.indexOf('K');
      expect(row.indexOf('R') < k && row.lastIndexOf('R') > k, `king between rooks in ${n}`).toBe(true);
      expect(fen.split('/')[0]).toBe(row.toLowerCase());
      seen.add(row);
      expect(new Chess(fen).moves().length).toBeGreaterThan(17);
    }
    expect(seen.size).toBe(960);
    expect(chess960Fen(518)).toBe('rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w HAha - 0 1 chess960');
    expect(chess960Fen(0).split(' ')[0].split('/')[7]).toBe('BBQNNRKR'); // the first in the table
  });
  it('perft from the ordinary start is the same as ordinary chess', () => {
    expect(Position.fromFen(chess960Fen(518)).perft(4)).toBe(197281);
  });
  it('castles king-takes-rook, with the king and rook landing on g/f or c/d', () => {
    // king b1, rooks a1 and h1
    const c = new Chess('r3k2r/8/8/8/8/8/8/RK5R w HAha - 0 1 chess960');
    const ooo = c.moves().find((m) => m.san === 'O-O-O')!;
    expect(ooo.uci).toBe('b1a1');
    expect(ooo.castle).toBe('Q');
    expect(ooo.captured).toBeUndefined();
    c.move('O-O-O');
    expect(c.get('c1')).toEqual({ type: 'k', color: 'w' });
    expect(c.get('d1')).toEqual({ type: 'r', color: 'w' });
    expect(c.get('a1')).toBeNull();
    expect(c.fen().split(' ')[2]).toBe('ha');
    c.undo();
    c.move('O-O');
    expect(c.get('g1')).toEqual({ type: 'k', color: 'w' });
    expect(c.get('f1')).toEqual({ type: 'r', color: 'w' });
    // the king may already stand on its castling square: only the rook moves
    const g = new Chess('4k3/8/8/8/8/8/8/5RKR w H - 0 1 chess960');
    expect(g.moves().map((m) => m.san)).not.toContain('O-O'); // f1 rook in the way
    const g2 = new Chess('4k3/8/8/8/8/8/8/6KR w H - 0 1 chess960');
    g2.move('O-O');
    expect(g2.fen().split(' ')[0]).toBe('4k3/8/8/8/8/8/8/5RK1');
    // e1g1 is accepted for the same castle
    const g3 = new Chess('r3k2r/8/8/8/8/8/8/RK5R w HAha - 0 1 chess960');
    expect(g3.find('b1g1')?.san).toBe('O-O');
  });
  it('a rook on the far side of the castling rook may check the landing king (castling then illegal)', () => {
    // white K e1, castling rook b1, black rook a1 behind it: after O-O-O the king on c1 would be in check
    const c = new Chess('4k3/8/8/8/8/8/8/rR2K3 w B - 0 1 chess960');
    expect(c.moves().map((m) => m.san)).not.toContain('O-O-O');
  });
});

describe('King of the Hill', () => {
  it('a king on d4, e4, d5 or e5 wins at once', () => {
    const c = new Chess('8/8/8/8/8/4K3/8/k7 w - - 0 1 king-of-the-hill');
    expect(c.isInsufficientMaterial()).toBe(false); // bare kings can still climb
    c.move('Ke4');
    expect(c.variantWinner()).toBe('w');
    expect(c.isGameOver()).toBe(true);
    expect(c.result()).toBe('1-0');
    expect(c.moves()).toEqual([]);
    let g = newGame('8/8/8/8/8/4K3/8/k7 w - - 0 1 king-of-the-hill');
    g = playMove(g, 'Kd4')!;
    expect([g.result, g.termination]).toEqual(['1-0', 'hill']);
  });
  it('the king may not climb into check', () => {
    const c = new Chess('8/8/8/8/r7/4K3/8/k7 w - - 0 1 king-of-the-hill');
    expect(c.moves().map((m) => m.to)).not.toContain('e4');
  });
});

describe('Three-check', () => {
  it('the third check wins, and is counted in the FEN and repetition key', () => {
    let g = newGame('4k3/8/8/8/8/8/8/R3K3 w - - 0 1 three-check +2+0');
    g = playMove(g, 'Ra8+')!;
    expect([g.result, g.termination]).toEqual(['1-0', 'checks']);
    const c = new Chess(variantStartFen('three-check'));
    for (const m of ['e4', 'e5', 'Bc4', 'Nc6']) c.move(m);
    expect(c.move('Bxf7+')).not.toBeNull();
    expect(c.fen().endsWith('three-check +1+0')).toBe(true);
    expect(c.variantWinner()).toBeNull();
  });
  it('bare kings are drawn, but a single knight can still check', () => {
    expect(new Chess('4k3/8/8/8/8/8/8/4K3 w - - 0 1 three-check +0+0').drawReason()).toBe('insufficient');
    expect(new Chess('4k3/8/8/8/8/8/8/4KN2 w - - 0 1 three-check +0+0').drawReason()).toBeNull();
  });
});

describe('Atomic', () => {
  it('a capture blows up the capturer and every non-pawn piece around, but not pawns', () => {
    // white knight takes on d5: the c6 knight, e6 bishop and the capturer go, the pawns stay
    const c = new Chess('4k3/8/2n1b3/2Pp1P2/8/4N3/8/4K3 w - - 0 1 atomic');
    c.move('Nxd5');
    expect(c.get('d5')).toBeNull();
    expect(c.get('c6')).toBeNull();
    expect(c.get('e6')).toBeNull();
    expect(c.get('c5')).toEqual({ type: 'p', color: 'w' });
    expect(c.get('f5')).toEqual({ type: 'p', color: 'w' });
    c.undo();
    expect(c.fen()).toBe('4k3/8/2n1b3/2Pp1P2/8/4N3/8/4K3 w - - 0 1 atomic');
  });
  it('blowing up the enemy king wins, even out of check; blowing up your own is illegal', () => {
    // Black king e8 beside a d8 rook; white rook takes d8, the explosion reaches e8
    const c = new Chess('3rk3/8/8/8/8/8/8/3RK3 w - - 0 1 atomic');
    const m = c.find('Rxd8')!;
    expect(m.san).toBe('Rxd8#');
    c.move('Rxd8');
    expect(c.variantWinner()).toBe('w');
    expect(c.result()).toBe('1-0');
    // the white king stands next to d2: taking there would explode it, so Qxd2 is not legal for White... and
    // for Black, Rxd2 would blow up White's king: legal and winning
    const d = new Chess('4k3/3r4/8/8/8/8/3N4/4K3 b - - 0 1 atomic');
    expect(d.find('Rxd2')!.san).toBe('Rxd2#');
    const e = new Chess('4k3/8/8/8/8/8/3p4/3QK3 w - - 0 1 atomic');
    expect(e.find('Qxd2')).toBeNull(); // the queen's explosion would reach e1
  });
  it('kings never capture, may touch, and touching kings give no check', () => {
    const c = new Chess('8/8/8/8/8/8/3kq3/4K3 w - - 0 1 atomic');
    expect(c.moves().some((m) => m.captured)).toBe(false); // Kxe2 is not a move in atomic
    expect(c.inCheck()).toBe(false); // the e2 queen touches both kings
    const touch = new Chess('8/8/8/8/8/8/3k4/4K3 w - - 0 1 atomic'); // kings touching is legal
    expect(touch.inCheck()).toBe(false);
    expect(touch.moves().length).toBeGreaterThan(0);
  });
  it('en passant explodes on the landing square', () => {
    const c = new Chess('4k3/8/8/3pP3/8/8/8/4K3 w - d6 0 2 atomic');
    c.move('exd6');
    expect(c.get('d5')).toBeNull();
    expect(c.get('d6')).toBeNull();
  });
});

describe('Horde', () => {
  it('first-rank pawns may double-step; black wins by taking every white piece', () => {
    const c = new Chess(HORDE_FEN);
    expect(c.moves().length).toBe(8);
    const d = new Chess('4k3/8/8/8/8/8/8/P7 w - - 0 1 horde');
    expect(d.moves().map((m) => m.san).sort()).toEqual(['a2', 'a3']);
    let g = newGame('4k3/8/8/8/8/8/1r6/P7 w - - 0 1 horde');
    g = playMove(g, 'a2')!;
    g = playMove(g, 'Rxa2')!;
    expect([g.result, g.termination]).toEqual(['0-1', 'wipeout']);
  });
  it('white wins by checkmate; a stuck horde is stalemate', () => {
    const c = new Chess('k7/8/PQ6/8/8/8/8/8 w - - 0 1 horde');
    expect(c.move('Qb7#')).not.toBeNull();
    expect(c.isCheckmate()).toBe(true);
    expect(c.result()).toBe('1-0');
    expect(new Chess('k7/8/8/8/8/8/p7/P7 w - - 0 1 horde').isStalemate()).toBe(true);
  });
});

describe('odds games', () => {
  it('remove the right piece from the giver', () => {
    const count = (fen: string, ch: string) => [...fen.split(' ')[0]].filter((c) => c === ch).length;
    expect(count(oddsFen('knight', 'w'), 'N')).toBe(1);
    expect(count(oddsFen('knight', 'b'), 'n')).toBe(1);
    expect(count(oddsFen('rook', 'w'), 'R')).toBe(1);
    expect(oddsFen('rook', 'w').split(' ')[2]).toBe('Kkq');
    expect(count(oddsFen('queen', 'b'), 'q')).toBe(0);
    expect(count(oddsFen('pawn', 'b'), 'p')).toBe(7);
    for (const o of ['pawn', 'knight', 'rook', 'queen'] as const) for (const c of ['w', 'b'] as const) expect(new Chess(oddsFen(o, c)).moves().length).toBeGreaterThan(15);
  });
});

describe('variants: notation and records', () => {
  it('FEN carries the variant; standard FENs are unchanged', () => {
    for (const v of VARIANTS) {
      const fen = variantStartFen(v, 100);
      expect(variantOfFen(fen)).toBe(v);
      expect(new Chess(fen).variant()).toBe(v);
      expect(new Chess(fen).fen()).toBe(fen);
    }
    expect(new Chess().fen()).toBe(START_FEN);
  });
  it('PGN carries a Variant tag and reads back', () => {
    let g = newGame(variantStartFen('atomic'));
    for (const m of ['e4', 'd5', 'exd5']) g = playMove(g, m)!;
    const pgn = gamePgn(g);
    expect(pgn).toContain('[Variant "Atomic"]');
    expect(fromPgn(pgn).fen()).toBe(g.fen);
    const g960 = newGame(chess960Fen(7));
    const p960 = gamePgn(g960);
    expect(p960).toContain('[Variant "Chess960"]');
    expect(p960).toContain('[FEN "');
    expect(fromPgn(p960).variant()).toBe('chess960');
  });
  it('flag fall: a variant side with any piece can still win', () => {
    const g = newGame('4k3/8/8/8/8/8/8/4K2P w - - 0 1 king-of-the-hill'.replace('K2P', 'K3'));
    expect(endGame(g, 'timeout', 'b').result).toBe('1-0'); // bare king, but it can climb the hill
  });
});

describe('variants: random play keeps the position consistent', () => {
  for (const v of VARIANTS) {
    it(v, () => {
      const rng = mulberry32(42);
      for (let game = 0; game < 12; game++) {
        const p = Position.fromFen(variantStartFen(v, Math.floor(rng() * 960)));
        const fens: string[] = [];
        for (let ply = 0; ply < 160; ply++) {
          const legal = p.legalMoves();
          if (!legal.length) break;
          fens.push(p.fen());
          p.make(legal[Math.floor(rng() * legal.length)]);
          // incremental hash = fresh hash
          const { lo, hi } = p;
          p.rehash();
          expect([p.lo, p.hi]).toEqual([lo, hi]);
          // the FEN reloads to the same position and the same moves
          {
            const q = Position.fromFen(p.fen());
            expect(q.fen()).toBe(p.fen());
            expect(q.legalMoves().length).toBe(p.legalMoves().length);
          }
        }
        for (let i = fens.length - 1; i >= 0; i--) { p.unmake(); expect(p.fen()).toBe(fens[i]); }
      }
    }, 60_000);
  }
});

