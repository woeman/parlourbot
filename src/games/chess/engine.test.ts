import { describe, expect, it } from 'vitest';
import {
  Chess, Position, START_FEN, newGame, playMove, takeBack, endGame, chessMatch, fromPgn, gamePgn, validateFen, turnOf,
} from './engine';

// Reference counts: https://www.chessprogramming.org/Perft_Results
const PERFT: [string, string, number[]][] = [
  ['initial', START_FEN, [20, 400, 8902, 197281]],
  ['kiwipete', 'r3k2r/p1ppqpb1/bn2pnp1/3PN3/1p2P3/2N2Q1p/PPPBBPPP/R3K2R w KQkq - 0 1', [48, 2039, 97862]],
  ['position 3', '8/2p5/3p4/KP5r/1R3p1k/8/4P1P1/8 w - - 0 1', [14, 191, 2812, 43238, 674624]],
  ['position 4', 'r3k2r/Pppp1ppp/1b3nbN/nP6/BBP1P3/q4N2/Pp1P2PP/R2Q1RK1 w kq - 0 1', [6, 264, 9467, 422333]],
  ['position 4 mirrored', 'r2q1rk1/pP1p2pp/Q4n2/bbp1p3/Np6/1B3NBn/pPPP1PPP/R3K2R b KQ - 0 1', [6, 264, 9467]],
  ['position 5', 'rnbq1k1r/pp1Pbppp/2p5/8/2B5/8/PPP1NnPP/RNBQK2R w KQ - 1 8', [44, 1486, 62379]],
  ['position 6', 'r4rk1/1pp1qppp/p1np1n2/2b1p1B1/2B1P1b1/P1NP1N2/1PP1QPPP/R4RK1 w - - 0 10', [46, 2079, 89890]],
];

describe('perft', () => {
  for (const [name, fen, counts] of PERFT) {
    it(`${name} to depth ${counts.length}`, () => {
      const p = Position.fromFen(fen);
      counts.forEach((n, i) => expect(p.perft(i + 1), `${name} depth ${i + 1}`).toBe(n));
      expect(p.fen()).toBe(fen); // make/unmake restores everything
    }, 60_000);
  }
  it('incremental hash matches a fresh hash after make/unmake', () => {
    const p = Position.fromFen(PERFT[1][1]);
    for (const m of p.legalMoves()) {
      p.make(m);
      const { lo, hi } = p;
      p.rehash();
      expect([p.lo, p.hi]).toEqual([lo, hi]);
      p.unmake();
    }
  });
});

describe('FEN', () => {
  it('round-trips', () => {
    for (const [, fen] of PERFT) expect(new Chess(fen).fen()).toBe(fen);
  });
  it('rejects nonsense', () => {
    expect(validateFen('8/8/8/8/8/8/8/8 w - - 0 1')).toMatch(/king/);
    expect(validateFen('rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP w KQkq - 0 1')).toMatch(/8 ranks/);
    expect(validateFen('4k3/8/8/8/8/8/8/4K2R x - - 0 1')).toBeTruthy();
    expect(validateFen('4k3/8/8/8/8/8/8/4R1K1 w - - 0 1')).toMatch(/not to move is in check/);
    expect(validateFen(START_FEN)).toBeNull();
  });
  it('drops impossible castling rights', () => {
    expect(new Chess('4k3/8/8/8/8/8/8/4K3 w KQkq - 0 1').fen()).toBe('4k3/8/8/8/8/8/8/4K3 w - - 0 1');
  });
});

describe('special moves', () => {
  it('castles both ways and moves the rook', () => {
    const c = new Chess('r3k2r/8/8/8/8/8/8/R3K2R w KQkq - 0 1');
    expect(c.move('O-O')!.castle).toBe('K');
    expect(c.get('f1')).toEqual({ type: 'r', color: 'w' });
    expect(c.move('O-O-O')!.san).toBe('O-O-O');
    expect(c.get('d8')).toEqual({ type: 'r', color: 'b' });
    expect(c.fen()).toBe('2kr3r/8/8/8/8/8/8/R4RK1 w - - 2 2');
  });
  it('cannot castle out of, through or into check', () => {
    expect(new Chess('4k3/8/8/8/8/8/8/R3K2R w KQ - 0 1').moves().filter((m) => m.castle).length).toBe(2);
    expect(new Chess('4k3/4r3/8/8/8/8/8/R3K2R w KQ - 0 1').moves().filter((m) => m.castle).length).toBe(0); // in check
    expect(new Chess('4k3/5r2/8/8/8/8/8/R3K2R w KQ - 0 1').moves().map((m) => m.san)).not.toContain('O-O'); // through f1
    expect(new Chess('4k3/6r1/8/8/8/8/8/R3K2R w KQ - 0 1').moves().map((m) => m.san)).not.toContain('O-O'); // into g1
    // b1 attacked does not stop queen-side castling
    expect(new Chess('4k3/1r6/8/8/8/8/8/R3K2R w KQ - 0 1').moves().map((m) => m.san)).toContain('O-O-O');
  });
  it('loses castling rights when king or rook moves or the rook is captured', () => {
    const c = new Chess('r3k2r/8/8/8/8/8/8/R3K2R w KQkq - 0 1');
    c.move('Rxa8+');
    expect(c.fen().split(' ')[2]).toBe('Kk');
    c.move('Kd7'); // black king moves
    expect(c.fen().split(' ')[2]).toBe('K');
  });
  it('en passant only immediately after the double push', () => {
    const c = Chess.fromMoves(['e4', 'a6', 'e5', 'd5']);
    const ep = c.moves().find((m) => m.enPassant)!;
    expect(ep.san).toBe('exd6');
    expect(c.fen().split(' ')[3]).toBe('d6');
    c.move('exd6');
    expect(c.get('d5')).toBeNull();
    const c2 = Chess.fromMoves(['e4', 'a6', 'e5', 'd5', 'Nf3', 'h6']);
    expect(c2.moves().some((m) => m.enPassant)).toBe(false);
  });
  it('en passant that exposes the king is illegal', () => {
    // white Ka5, pawn b5, black pawn c5 just pushed, black rook h5: bxc6 would open the rank
    const c = new Chess('4k3/8/8/KPp4r/8/8/8/8 w - c6 0 2');
    expect(c.moves().some((m) => m.enPassant)).toBe(false);
  });
  it('promotes to any piece', () => {
    const c = new Chess('8/P6k/8/8/8/8/8/K7 w - - 0 1');
    expect(c.moves({ square: 'a7' }).map((m) => m.san).sort()).toEqual(['a8=B', 'a8=N', 'a8=Q', 'a8=R']);
    expect(c.move({ from: 'a7', to: 'a8', promotion: 'n' })!.promotion).toBe('n');
    expect(c.get('a8')).toEqual({ type: 'n', color: 'w' });
  });
  it('promotion defaults to a queen from a {from,to} object', () => {
    const c = new Chess('8/P6k/8/8/8/8/8/K7 w - - 0 1');
    expect(c.move({ from: 'a7', to: 'a8' })!.san).toBe('a8=Q');
  });
});

describe('game end', () => {
  it("fool's mate", () => {
    const c = Chess.fromMoves(['f3', 'e5', 'g4', 'Qh4#']);
    expect(c.isCheckmate()).toBe(true);
    expect(c.result()).toBe('0-1');
    expect(c.history()[3].mate).toBe(true);
    expect(c.move('a3')).toBeNull();
  });
  it('stalemate', () => {
    const c = new Chess('7k/5Q2/6K1/8/8/8/8/8 b - - 0 1');
    expect(c.isStalemate()).toBe(true);
    expect(c.drawReason()).toBe('stalemate');
  });
  it('insufficient material', () => {
    expect(new Chess('8/8/8/4k3/8/8/8/4K3 w - - 0 1').drawReason()).toBe('insufficient');
    expect(new Chess('8/8/8/4k3/8/8/8/4KB2 w - - 0 1').drawReason()).toBe('insufficient');
    expect(new Chess('8/8/8/4k3/8/8/8/4KN2 w - - 0 1').drawReason()).toBe('insufficient');
    expect(new Chess('8/8/8/4k3/2b5/8/8/4KB2 w - - 0 1').drawReason()).toBe('insufficient'); // same colour bishops
    expect(new Chess('8/8/3b4/4k3/8/8/8/4KB2 w - - 0 1').drawReason()).toBeNull(); // opposite colours
    expect(new Chess('8/8/8/4k3/8/8/8/3NKN2 w - - 0 1').drawReason()).toBeNull();
    expect(new Chess('8/8/8/4k3/8/8/4P3/4K3 w - - 0 1').drawReason()).toBeNull();
  });
  it('threefold repetition (counting the start) and not before', () => {
    const c = new Chess();
    for (const m of ['Nf3', 'Nf6', 'Ng1', 'Ng8', 'Nf3', 'Nf6', 'Ng1']) { c.move(m); expect(c.isDraw()).toBe(false); }
    c.move('Ng8');
    expect(c.drawReason()).toBe('threefold');
  });
  it('fifty-move rule', () => {
    const c = new Chess('4k3/8/8/8/8/8/8/R3K3 w - - 99 80');
    expect(c.isDraw()).toBe(false);
    c.move('Ra2');
    expect(c.drawReason()).toBe('fifty');
  });
  it('checkmate on the 100th half-move is still checkmate', () => {
    const c = new Chess('7k/8/6K1/8/8/8/8/R7 w - - 99 80');
    c.move('Ra8#');
    expect(c.isCheckmate()).toBe(true);
    expect(c.drawReason()).toBeNull();
  });
});

describe('notation', () => {
  it('disambiguates SAN by file, rank or both', () => {
    const c = new Chess('4k3/8/8/8/8/8/4K3/R6R w - - 0 1');
    expect(c.moves().map((m) => m.san)).toContain('Rad1');
    expect(c.moves().map((m) => m.san)).toContain('Rhd1');
    const c2 = new Chess('4k3/8/8/R7/8/8/8/R3K3 w - - 0 1');
    expect(c2.moves().map((m) => m.san)).toContain('R1a3');
    const c3 = new Chess('k7/8/8/8/8/2Q1Q3/8/2Q4K w - - 0 1');
    expect(c3.moves().map((m) => m.san)).toContain('Qc3d2');
  });
  it('round-trips SAN and UCI for every legal move in tricky positions', () => {
    for (const [, fen] of PERFT) {
      const c = new Chess(fen);
      for (const m of c.moves()) {
        expect(c.find(m.san)?.uci, m.san).toBe(m.uci);
        expect(c.find(m.uci)?.san, m.uci).toBe(m.san);
      }
    }
  });
  it('parses lenient SAN', () => {
    const c = new Chess();
    expect(c.find('Ng1-f3')?.san).toBe('Nf3');
    expect(c.find('e2-e4')?.san).toBe('e4');
    const p = new Chess('8/P6k/8/8/8/8/8/K7 w - - 0 1');
    expect(p.find('a8Q')?.san).toBe('a8=Q');
    expect(p.find('a8=N+')?.san).toBe('a8=N');
    expect(new Chess('r3k2r/8/8/8/8/8/8/R3K2R w KQkq - 0 1').find('0-0-0')?.uci).toBe('e1c1');
    expect(new Chess('r3k2r/8/8/8/8/8/8/R3K2R w KQkq - 0 1').find('e1h1')?.san).toBe('O-O');
    expect(c.find('Nf4')).toBeNull();
    expect(c.find('zz')).toBeNull();
  });
  it('PGN export and re-import', () => {
    const c = Chess.fromMoves(['e4', 'e5', 'Nf3', 'Nc6', 'Bb5', 'a6', 'Ba4', 'Nf6', 'O-O', 'Be7']);
    c.headers = { White: 'Grandma', Black: 'Podrick' };
    const pgn = c.pgn();
    expect(pgn).toContain('[White "Grandma"]');
    expect(pgn).toContain('1. e4 e5 2. Nf3 Nc6 3. Bb5 a6 4. Ba4 Nf6 5. O-O Be7 *');
    const back = fromPgn(pgn + '\n');
    expect(back.fen()).toBe(c.fen());
    const withJunk = fromPgn('[Event "x"]\n1. e4 {best by test} e5 (1... c5 2. Nf3) 2. Nf3! $1 Nc6?! 1-0');
    expect(withJunk.history().map((m) => m.san)).toEqual(['e4', 'e5', 'Nf3', 'Nc6']);
  });
  it('PGN from a set-up position starting with black', () => {
    const g = playMove(newGame('4k3/8/8/8/8/8/4P3/4K3 b - - 0 30'), 'Kd7')!;
    const pgn = gamePgn(g);
    expect(pgn).toContain('[SetUp "1"]');
    expect(pgn).toContain('30... Kd7 *');
  });
});

describe('ChessGame record + MatchEngine', () => {
  it('plays, settles and takes back', () => {
    let g = newGame();
    for (const m of ['f3', 'e5', 'g4']) g = playMove(g, m)!;
    expect(turnOf(g)).toBe('b');
    expect(playMove(g, 'Qh5')).toBeNull();
    g = playMove(g, { from: 'd8', to: 'h4' })!;
    expect(g.result).toBe('0-1');
    expect(g.termination).toBe('checkmate');
    expect(g.sans).toEqual(['f3', 'e5', 'g4', 'Qh4#']);
    expect(playMove(g, 'a3')).toBeNull();
    const back = takeBack(g, 2);
    expect(back.result).toBeUndefined();
    expect(back.moves).toEqual(['f2f3', 'e7e5']);
    expect(JSON.parse(JSON.stringify(back))).toEqual(back);
  });
  it('resign, timeout and agreement', () => {
    const g = newGame();
    expect(endGame(g, 'resign', 'w').result).toBe('0-1');
    expect(endGame(g, 'agreement').result).toBe('1/2-1/2');
    expect(endGame(g, 'timeout', 'b').result).toBe('1-0');
    // white flags, but black has a lone king: draw (FIDE 6.9)
    expect(endGame(newGame('4k3/8/8/8/8/8/4P3/4K3 w - - 0 1'), 'timeout', 'w').result).toBe('1/2-1/2');
  });
  it('MatchEngine interface', () => {
    let s = chessMatch.init({}, 1);
    expect(chessMatch.toMove(s)).toBe(0);
    expect(chessMatch.legalMoves(s)).toHaveLength(20);
    s = chessMatch.apply(s, { uci: 'e2e4' });
    expect(chessMatch.toMove(s)).toBe(1);
    s = chessMatch.apply(s, { resign: 'b' });
    expect(chessMatch.isOver(s)).toBe(true);
    expect(chessMatch.result(s)).toEqual([1, 0]);
    expect(chessMatch.toMove(s)).toBe(-1);
  });
});
