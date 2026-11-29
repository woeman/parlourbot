import { describe, expect, it } from 'vitest';
import { apply, canPlay, fourRowEngine, fromSequence, legalMoves, newGame, toMove, COLS, ROWS, type FourState } from './engine';
import { Pos, Solver, alignment } from './solver';
import { chooseMove, suggest, LEVEL_IDS, type FourLevel } from './bot';
import { TUTORIAL_POSITIONS } from './tutorial';
import { mulberry32 } from '@/core/rng';

/** plain minimax on the array engine: +1 side to move wins, 0 draw, -1 loses */
function brute(s: FourState): number {
  if (s.result === 2) return 0;
  if (s.result !== -1) return -1;
  let best = -2;
  for (const m of legalMoves(s)) {
    const v = -brute(apply(s, m));
    if (v > best) best = v;
    if (best === 1) break;
  }
  return best;
}

function randomGame(rng: () => number, len: number): FourState {
  let s = newGame();
  while (s.moves.length < len && s.result === -1) {
    const ms = legalMoves(s);
    s = apply(s, ms[Math.floor(rng() * ms.length)]);
  }
  return s;
}

describe('four-row rules', () => {
  it('discs fall to the lowest empty cell and players alternate', () => {
    const s = fromSequence('44');
    expect(s.cells[3 * ROWS + 0]).toBe(1);
    expect(s.cells[3 * ROWS + 1]).toBe(2);
    expect(toMove(s)).toBe(0);
  });
  it('detects horizontal, vertical and both diagonal wins', () => {
    expect(fromSequence('1122334').result).toBe(0); // across the bottom
    expect(fromSequence('1213141').result).toBe(0); // up column 1
    // rising diagonal for the first player: (1,0) (2,1) (3,2) (4,3)
    expect(fromSequence('12234334454').result).toBe(0);
    // falling diagonal: (4,0) (3,1) (2,2) (1,3)
    expect(fromSequence('43321221151').result).toBe(0);
    // the second player can win too
    expect(fromSequence('71122334').result).toBe(1);
  });
  it('highlights the winning line', () => {
    const s = fromSequence('1122334');
    expect(s.line.sort((a, b) => a - b)).toEqual([0, 6, 12, 18]);
  });
  it('a full board with no four is a draw', () => {
    const s = fromSequence('621545244445326632577641362521571163173377');
    expect(s.moves.length).toBe(42);
    expect(s.result).toBe(2);
    expect(fourRowEngine.result(s)).toEqual([0.5, 0.5]);
  });
  it('refuses full columns and moves after the end', () => {
    const s = fromSequence('111111');
    expect(canPlay(s, 0)).toBe(false);
    expect(() => apply(s, { col: 0 })).toThrow();
    expect(legalMoves(fromSequence('1122334'))).toEqual([]);
  });
  it('round-trips JSON moves through the MatchEngine', () => {
    let s = fourRowEngine.init({}, 1);
    for (const c of [3, 3, 2, 4]) s = fourRowEngine.apply(JSON.parse(JSON.stringify(s)), JSON.parse(JSON.stringify({ col: c })));
    expect(s.moves).toEqual([3, 3, 2, 4]);
    expect(fourRowEngine.isOver(s)).toBe(false);
  });
  it('tutorial positions are what the lesson says', () => {
    const a = TUTORIAL_POSITIONS[0]();
    expect(toMove(a)).toBe(0);
    expect(apply(a, { col: 4 }).result).toBe(0);
    expect(apply(a, { col: 0 }).result).toBe(0);
    const b = TUTORIAL_POSITIONS[1]();
    expect(toMove(b)).toBe(0);
    // ochre threatens column 4 (index 3)
    expect(suggest(b).col).toBe(3);
  });
});

describe('four-row solver', () => {
  it('bitboard alignment agrees with the array engine', () => {
    const rng = mulberry32(3);
    for (let t = 0; t < 300; t++) {
      const s = randomGame(rng, 8 + Math.floor(rng() * 30));
      const P = Pos.fromState(s);
      // the player who just moved is the one stored as "not current"
      const won = alignment(P.cl ^ P.ml, P.ch ^ P.mh);
      expect(won).toBe(s.result === 0 || s.result === 1);
    }
  });
  it('matches brute-force minimax on late-game positions', () => {
    const rng = mulberry32(11);
    const sv = new Solver(16);
    let checked = 0;
    for (let t = 0; t < 5000 && checked < 25; t++) {
      const s = randomGame(rng, 30 + Math.floor(rng() * 6));
      if (s.result !== -1) continue;
      expect(Math.sign(sv.solve(Pos.fromState(s))) + 0).toBe(brute(s) + 0);
      checked++;
    }
    expect(checked).toBe(25);
  });
  it('knows an immediate win and a forced loss', () => {
    const sv = new Solver(16);
    expect(sv.solve(Pos.fromState(fromSequence('112233')))).toBeGreaterThan(0); // first player wins next move
    // second player to move facing two open threats (bottom row 2-3-4 with both ends open) loses
    expect(sv.solve(Pos.fromState(fromSequence('37475')))).toBeLessThan(0);
  });
  it('solves known endgames from mid-game in the budget', () => {
    const sv = new Solver(20);
    sv.budget = 5e7;
    const s = fromSequence('4444443232');
    const P = Pos.fromState(s);
    const score = sv.solve(P, true);
    expect([-1, 0, 1]).toContain(score);
  });
  // The full solve of the centre opening takes ~15 minutes in Node; run with FOUR_ROW_FULL=1.
  it.runIf(process.env.FOUR_ROW_FULL === '1')('first player wins with perfect play starting in the centre', () => {
    const sv = new Solver(25);
    // after 1. centre, the second player (to move) is lost
    expect(sv.solve(Pos.fromState(fromSequence('4')), true)).toBe(-1);
  }, 3_600_000);
});

describe('four-row bots', () => {
  function play(a: FourLevel, b: FourLevel, seed: number): FourState {
    const rng = mulberry32(seed);
    let s = newGame();
    while (s.result === -1) {
      const col = chooseMove(s, s.moves.length % 2 ? b : a, rng);
      expect(canPlay(s, col)).toBe(true);
      s = apply(s, { col });
    }
    return s;
  }
  it('every level only plays legal moves', () => {
    for (const lv of LEVEL_IDS.filter((l) => l !== 'oracle' && l !== 'vicar')) play(lv, 'pip', 7);
  });
  it('takes an immediate win and blocks an immediate loss (from Mr Crowe up)', () => {
    const rng = mulberry32(1);
    expect(chooseMove(fromSequence('112233'), 'crowe', rng)).toBe(3);
    // second player must block column 4 (index 3)
    expect(chooseMove(fromSequence('17273'), 'crowe', rng)).toBe(3);
  });
  it('the top level opens in the centre', () => {
    expect(chooseMove(newGame(), 'oracle', mulberry32(1))).toBe(3);
  });
  it('stronger levels beat weaker ones', () => {
    const ladder: [FourLevel, FourLevel][] = [['thimble', 'pip'], ['crowe', 'thimble']];
    for (const [hi, lo] of ladder) {
      let hiWins = 0;
      for (let g = 0; g < 20; g++) {
        const hiFirst = g % 2 === 0;
        const s = hiFirst ? play(hi, lo, g + 1) : play(lo, hi, g + 1);
        if ((hiFirst && s.result === 0) || (!hiFirst && s.result === 1)) hiWins++;
      }
      expect(hiWins).toBeGreaterThanOrEqual(14);
    }
  }, 60_000);
  it('the solver-backed top level wins as first player against Mr Crowe', () => {
    for (let g = 0; g < 2; g++) expect(play('oracle', 'crowe', 100 + g).result).toBe(0);
  }, 60_000);
  it('hints win, block, and explain', () => {
    expect(suggest(fromSequence('112233'))).toMatchObject({ col: 3, reason: 'win' });
    expect(suggest(fromSequence('17273'))).toMatchObject({ col: 3, reason: 'block' });
    expect(suggest(newGame())).toMatchObject({ col: 3, reason: 'centre' });
  });
});

void COLS;
