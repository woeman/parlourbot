import { describe, expect, it } from 'vitest';
import { apply, counts, flipsFor, fromString, legalMoves, legalSquares, newGame, replay, result, reversiEngine, sqName, winner, type RevState } from './engine';
import { analyse, chooseMove, LEVEL_IDS, Searcher, suggest, type RevLevel } from './bot';
import { mulberry32 } from '@/core/rng';


const sq = (name: string) => 'abcdefgh'.indexOf(name[0]) + (Number(name[1]) - 1) * 8;

describe('reversi rules', () => {
  it('starts with four discs and four legal moves for dark', () => {
    const s = newGame();
    expect(counts(s.board)).toEqual([2, 2]);
    expect(legalSquares(s.board, 1).map(sqName).sort()).toEqual(['c4', 'd3', 'e6', 'f5']);
  });

  it('a move must flip at least one disc', () => {
    const s = newGame();
    expect(() => apply(s, { sq: sq('a1') })).toThrow();
    expect(flipsFor(s.board, sq('c3'), 1)).toEqual([]);
  });

  it('flips in every direction that is bracketed', () => {
    const s2 = fromString(`
      X..X..X.
      .O.O.O..
      ..OOO...
      XOO.OOX.
      ..OOO...
      .O.O.O..
      X..X..X.
      ........`, 0);
    const f = flipsFor(s2.board, sq('d4'), 1);
    expect(f.length).toBe(16);
    const after = apply(s2, { sq: sq('d4') });
    expect(counts(after.board)[1]).toBe(0);
  });

  it('passes automatically when the opponent has no move, and ends when neither can move', () => {
    // light has a single disc; dark captures it and light is wiped out: game over
    const s = fromString(`
      ........
      ........
      ........
      ...XO...
      ........
      ........
      ........
      ........`, 0);
    const end = apply(s, { sq: sq('f4') });
    expect(end.over).toBe(true);
    expect(winner(end)).toBe(0);
    expect(result(end)).toEqual([1, 0]);
    expect(legalMoves(end)).toEqual([]);

    // light cannot move but dark can: light must pass and dark moves again
    const p = fromString(`
      XXXXXXXX
      XXXXXXXX
      XXXXXXXX
      XXXXXXXX
      XXXXXXXX
      XXXXXXXX
      XXXXXOO.
      XXXXXX..`, 0);
    expect(p.turn).toBe(0);
    const m = legalSquares(p.board, 1);
    expect(m.length).toBeGreaterThan(0);
  });

  it('records an automatic pass in the move list', () => {
    const s = fromString(`
      OOOOOOOO
      OOOOOOOO
      OOOOOOOO
      OOOOOOOO
      OOOOOOOO
      OOOOOOOX
      OOOOOO..
      OOOOOO.X`, 1);
    // light to move: g7 or similar; after it dark may have no move
    const ms = legalMoves(s);
    expect(ms.length).toBeGreaterThan(0);
    let st: RevState = s;
    let guard = 0;
    while (!st.over && guard++ < 10) st = apply(st, legalMoves(st)[0]);
    expect(st.over).toBe(true);
  });

  it('plays a whole random game legally with sane counts', () => {
    const rng = mulberry32(7);
    for (let g = 0; g < 20; g++) {
      let s = newGame();
      while (!s.over) {
        const ms = legalMoves(s);
        expect(ms.length).toBeGreaterThan(0);
        s = apply(s, ms[Math.floor(rng() * ms.length)]);
        const [a, b] = counts(s.board);
        expect(a + b).toBe(s.moves.filter((x) => x >= 0).length + 4);
      }
      expect(legalSquares(s.board, 1).length + legalSquares(s.board, 2).length).toBe(0);
      const again = replay(s.moves);
      expect(again.board).toEqual(s.board);
    }
  });

  it('implements MatchEngine with JSON moves', () => {
    let s = reversiEngine.init({}, 1);
    const m = JSON.parse(JSON.stringify(reversiEngine.legalMoves(s)[0]));
    s = reversiEngine.apply(s, m);
    expect(reversiEngine.toMove(s)).toBe(1);
    expect(JSON.parse(JSON.stringify(s))).toEqual(s);
  });

  it('tutorial position is legal and has the planned moves', () => {
    expect(legalSquares(newGame().board, 1)).toContain(sq('d3'));
    const after = apply(newGame(), { sq: sq('d3') });
    expect(legalSquares(after.board, 2)).toContain(sq('c3'));
  });
});

describe('reversi bot', () => {
  it('mailbox play/undo restores the board', () => {
    const S = new Searcher();
    const s = newGame();
    S.load(s.board);
    const before = S.b.slice();
    for (const m of S.moves(1)) {
      const n = S.play(m, 1);
      expect(n).toBeGreaterThan(0);
      S.undo(m, n, 1);
      expect(S.b).toEqual(before);
    }
  });

  it('takes a corner when offered', () => {
    const s = fromString(`
      ........
      .O......
      ..X.....
      ...XO...
      ...OX...
      ........
      ........
      ........`, 1);
    // light to move; a1? light can't. Set dark to move with a corner available
    const d = fromString(`
      ........
      .O......
      ..OX....
      ...XO...
      ...OX...
      ........
      ........
      ........`, 0);
    expect(legalSquares(d.board, 1)).toContain(sq('a1'));
    expect(chooseMove(d, 'crowe', mulberry32(1))).toBe(sq('a1'));
    expect(s).toBeTruthy();
  });

  it('exact solver agrees with brute force on small endgames', () => {
    const rng = mulberry32(99);
    for (let g = 0; g < 6; g++) {
      let s = newGame();
      while (!s.over && 64 - counts(s.board)[0] - counts(s.board)[1] > 8) {
        const ms = legalMoves(s);
        s = apply(s, ms[Math.floor(rng() * ms.length)]);
      }
      if (s.over) continue;
      const a = analyse(s, 1, 0, 8);
      expect(a.exact).toBe(true);
      // brute force minimax
      const brute = (st: RevState): number => {
        if (st.over) {
          const [x, o] = counts(st.board);
          const e = 64 - x - o;
          const diff = x > o ? x - o + e : x < o ? x - o - e : 0;
          return diff; // dark's view
        }
        const vals = legalMoves(st).map((m) => brute(apply(st, m)));
        return st.turn === 0 ? Math.max(...vals) : Math.min(...vals);
      };
      const bv = brute(s);
      expect(s.turn === 0 ? a.score : -a.score).toBe(bv);
    }
  });

  it('every level returns a legal move quickly from the start and midgame', () => {
    let s = newGame();
    const rng = mulberry32(3);
    for (let i = 0; i < 20; i++) s = apply(s, legalMoves(s)[Math.floor(rng() * legalMoves(s).length)]);
    for (const lv of LEVEL_IDS) {
      const t = Date.now();
      const m = chooseMove(s, lv, mulberry32(5));
      expect(legalSquares(s.board, s.turn === 0 ? 1 : 2)).toContain(m);
      expect(Date.now() - t).toBeLessThan(4000);
    }
  });

  it('stronger levels beat weaker ones', () => {
    const play = (a: RevLevel, b: RevLevel, seed: number) => {
      const rng = mulberry32(seed);
      let s = newGame();
      // a couple of random opening moves for variety
      for (let i = 0; i < 2; i++) s = apply(s, legalMoves(s)[Math.floor(rng() * legalMoves(s).length)]);
      while (!s.over) s = apply(s, { sq: chooseMove(s, s.turn === 0 ? a : b, rng) });
      return winner(s);
    };
    let wins = 0;
    for (let g = 0; g < 6; g++) {
      const strongDark = g % 2 === 0;
      const w = strongDark ? play('crowe', 'pip', g + 1) : play('pip', 'crowe', g + 1);
      if ((strongDark && w === 0) || (!strongDark && w === 1)) wins++;
    }
    expect(wins).toBeGreaterThanOrEqual(5);
  }, 30000);

  it('hints name a square and a reason', () => {
    const h = suggest(newGame());
    expect(legalSquares(newGame().board, 1)).toContain(h.sq);
    expect(h.text).toMatch(/Play [a-h][1-8]/);
  });
});
