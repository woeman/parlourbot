import { describe, expect, it } from 'vitest';
import {
  apply, boardFrom, checkersEngine, finish, fromPosition, legalMoves, legalRaw, mustCaptureSquares, newGame,
  FORTY_MOVE_PLIES, type CkState,
} from './engine';
import { chooseMove, suggest, acceptsDraw, evaluate, type CkLevel } from './bot';
import { TUTORIAL_POSITIONS } from './tutorial';
import { mulberry32 } from '@/core/rng';

const paths = (s: CkState) => legalRaw(s).map((m) => m.path.map((x) => x + 1).join('-')).sort();

describe('checkers rules', () => {
  it('starts with 12 men each and Dark moving first with 7 moves', () => {
    const s = newGame();
    expect(s.board.filter((v) => v === 1).length).toBe(12);
    expect(s.board.filter((v) => v === -1).length).toBe(12);
    expect(s.turn).toBe(0);
    expect(paths(s)).toEqual(['10-14', '10-15', '11-15', '11-16', '12-16', '9-13', '9-14']);
  });
  it('men move only diagonally forward; kings both ways', () => {
    expect(paths(fromPosition(boardFrom({ dm: [15], lm: [32] }), 0))).toEqual(['15-18', '15-19']);
    expect(paths(fromPosition(boardFrom({ dm: [1], lm: [18] }), 1))).toEqual(['18-14', '18-15']);
    expect(paths(fromPosition(boardFrom({ dk: [15], lm: [32] }), 0))).toEqual(['15-10', '15-11', '15-18', '15-19']);
  });
  it('captures are compulsory', () => {
    const s = fromPosition(boardFrom({ dm: [1, 3, 18], lm: [22, 27, 31] }), 0);
    expect(paths(s)).toEqual(['18-25']);
    expect(mustCaptureSquares(s)).toEqual([17]);
  });
  it('any capture may be chosen, not only the longest', () => {
    const s = fromPosition(boardFrom({ dm: [3, 10], lm: [8, 15, 23] }), 0);
    expect(paths(s)).toEqual(['10-19-26', '3-12']);
  });
  it('a multi-jump must be completed', () => {
    const s = fromPosition(boardFrom({ dm: [1, 2, 10], lm: [15, 23, 28, 32] }), 0);
    expect(paths(s)).toEqual(['10-19-26']);
    expect(() => apply(s, { path: [9, 18] })).toThrow();
    const n = apply(s, { path: [9, 18, 25] });
    expect(n.board[14]).toBe(0);
    expect(n.board[22]).toBe(0);
    expect(n.log[0]).toBe('10x19x26');
  });
  it('a man crowned by a jump stops there, even if a king could jump on', () => {
    const s = fromPosition(boardFrom({ dm: [22], lm: [26, 27] }), 0);
    expect(paths(s)).toEqual(['22-31']);
    const n = apply(s, { path: [21, 30] });
    expect(n.board[30]).toBe(2);
    expect(n.board[26]).toBe(-1); // 27 survives
    expect(n.turn).toBe(1);
  });
  it('crowns a man that reaches the far row by a simple move', () => {
    const n = apply(fromPosition(boardFrom({ dm: [26], lm: [12] }), 0), { path: [25, 29] });
    expect(n.board[29]).toBe(2);
  });
  it('a king may land back on its own starting square during a jump', () => {
    // king on 14 jumps a ring of four pieces and returns
    const s = fromPosition(boardFrom({ dk: [14], lm: [18, 19, 10, 11] }), 0);
    const loops = legalRaw(s).filter((m) => m.caps.length === 4);
    expect(loops.some((m) => m.path[m.path.length - 1] === 13)).toBe(true);
    const n = apply(s, { path: loops[0].path });
    expect(n.result).toBe(0);
  });
  it('wins by taking every piece', () => {
    const n = apply(fromPosition(boardFrom({ dm: [22], lm: [26] }), 0), { path: [21, 30] });
    expect(n.result).toBe(0);
    expect(n.reason).toBe('no-pieces');
  });
  it('wins by leaving the opponent no move', () => {
    const n = apply(fromPosition(boardFrom({ dm: [1], dk: [20], lm: [5] }), 0), { path: [19, 15] });
    expect(n.result).toBe(0);
    expect(n.reason).toBe('no-moves');
  });
  it('draws after 40 moves each without a capture or man move', () => {
    const s = { ...fromPosition(boardFrom({ dk: [1], lk: [32] }), 0), quiet: FORTY_MOVE_PLIES - 1 };
    const n = apply(s, { path: [0, 4] });
    expect(n.result).toBe(2);
    expect(n.reason).toBe('forty');
  });
  it('a man move resets the 40-move count', () => {
    const s = { ...fromPosition(boardFrom({ dk: [1], dm: [9], lk: [32] }), 0), quiet: 50 };
    expect(apply(s, { path: [8, 12] }).quiet).toBe(0);
  });
  it('draws on threefold repetition', () => {
    let s = fromPosition(boardFrom({ dk: [1], lk: [32] }), 0);
    const cycle = [[0, 4], [31, 27], [4, 0], [27, 31]];
    for (let i = 0; i < 8 && s.result === -1; i++) s = apply(s, { path: cycle[i % 4] });
    expect(s.result).toBe(2);
    expect(s.reason).toBe('repetition');
  });
  it('agreement and resignation', () => {
    expect(finish(newGame(), 'agreed').result).toBe(2);
    expect(finish(newGame(), 'resign', 0).result).toBe(1);
  });
  it('MatchEngine round-trips JSON', () => {
    let s = checkersEngine.init({}, 1);
    for (let i = 0; i < 6; i++) {
      const m = JSON.parse(JSON.stringify(checkersEngine.legalMoves(s)[0]));
      s = checkersEngine.apply(JSON.parse(JSON.stringify(s)), m);
    }
    expect(s.ply).toBe(6);
    expect(checkersEngine.toMove(s)).toBe(0);
  });
  it('tutorial positions offer exactly the lesson', () => {
    expect(paths(TUTORIAL_POSITIONS[0]())).toEqual(['18-25']);
    expect(paths(TUTORIAL_POSITIONS[1]())).toEqual(['10-19-26']);
    expect(legalRaw(TUTORIAL_POSITIONS[2]()).filter((m) => m.crown).length).toBe(2);
    // no recapture after the first lesson jump
    const after = apply(TUTORIAL_POSITIONS[0](), { path: [17, 24] });
    expect(legalRaw(after).every((m) => m.caps.length === 0)).toBe(true);
  });
});

describe('checkers bots', () => {
  function play(a: CkLevel, b: CkLevel, seed: number): CkState {
    const rng = mulberry32(seed);
    let s = newGame();
    while (s.result === -1 && s.ply < 240) {
      const m = chooseMove(s, s.turn ? b : a, rng);
      expect(legalMoves(s).some((x) => x.path.join() === m.path.join())).toBe(true);
      s = apply(s, { path: m.path });
    }
    return s;
  }
  it('evaluation is symmetric', () => {
    const b = newGame().board;
    expect(evaluate(b)).toBe(0);
    const mirrored = boardFrom({ dm: [9, 10], dk: [18], lm: [23, 24], lk: [15] });
    expect(evaluate(mirrored)).toBe(0);
  });
  it('the weakest level plays legal moves', () => {
    for (let g = 0; g < 3; g++) play('pip', 'pip', g + 1);
  });
  it('finds a legal move in a tactical position', () => {
    const s = fromPosition(boardFrom({ dm: [14, 19], lm: [23, 26, 27] }), 0);
    const m = chooseMove(s, 'crowe', mulberry32(1));
    expect(legalMoves(s).some((x) => x.path.join() === m.path.join())).toBe(true);
  });
  it('stronger levels beat weaker ones', () => {
    const ladder: [CkLevel, CkLevel, number][] = [['thimble', 'pip', 8], ['crowe', 'thimble', 4]];
    for (const [hi, lo, n] of ladder) {
      let wins = 0;
      for (let g = 0; g < n; g++) {
        const hiFirst = g % 2 === 0;
        const s = hiFirst ? play(hi, lo, g + 1) : play(lo, hi, g + 1);
        if ((hiFirst && s.result === 0) || (!hiFirst && s.result === 1)) wins++;
      }
      expect(wins).toBeGreaterThanOrEqual(Math.ceil(n * 0.75));
    }
  }, 120_000);
  it('hints explain compulsory jumps, multi-jumps and crowning', () => {
    expect(suggest(TUTORIAL_POSITIONS[0](), 100).why).toBe('must-capture');
    expect(suggest(fromPosition(boardFrom({ dm: [3, 10], lm: [8, 15, 23] }), 0), 200)).toMatchObject({ why: 'multi', path: [9, 18, 25] });
    expect(suggest(TUTORIAL_POSITIONS[2](), 200).why).toBe('crown');
  });
  it('accepts a draw only when not better', () => {
    const level: CkLevel = 'crowe';
    const even = { ...fromPosition(boardFrom({ dk: [1], lk: [32] }), 1), ply: 40 };
    expect(acceptsDraw(even, 1, level)).toBe(true);
    const winning = { ...fromPosition(boardFrom({ dk: [1, 2, 3], lk: [32] }), 0), ply: 40 };
    expect(acceptsDraw(winning, 0, level)).toBe(false);
    expect(acceptsDraw(newGame(), 1, level)).toBe(false);
  });
});
