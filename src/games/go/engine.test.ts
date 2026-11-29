import { describe, expect, it } from 'vitest';
import { mulberry32 } from '@/core/rng';
import {
  apply, check, engine, estimateDead, fromPosition, groupAt, hashBoard, init, koPoint, legalPlays, parsePoint, pointName, scoreArea, toMove, tryPlay, type GoState,
} from './engine';
import { FastBoard, PASS } from './fast';
import { TUT } from './tutorial';

const P = (n: string, N = 9) => parsePoint(N, n);
const play = (s: GoState, ...names: string[]) => names.reduce((g, n) => apply(g, n === 'pass' ? { t: 'pass' } : { t: 'play', p: P(n, g.size) }), s);

describe('coordinates', () => {
  it('skips the letter I and counts rows from the bottom', () => {
    expect(pointName(9, 0)).toBe('A9');
    expect(pointName(9, 80)).toBe('J1');
    expect(pointName(13, 12)).toBe('N13');
    for (let i = 0; i < 169; i++) expect(parsePoint(13, pointName(13, i))).toBe(i);
  });
});

describe('captures and liberties', () => {
  it('captures a stone by filling its last liberty', () => {
    const s = fromPosition(9, TUT.capture, 1);
    expect(groupAt(s.board, 9, P('E5')).libs).toEqual([P('E6')]);
    const n = play(s, 'E6');
    expect(n.board[P('E5')]).toBe(0);
    expect(n.caps).toEqual([1, 0]);
    expect(n.toPlay).toBe(2);
  });
  it('captures a group in the corner and a group of several stones', () => {
    let s = init({ size: 9 });
    s = play(s, 'B9', 'A9', 'B8', 'A8', 'pass', 'pass');
    expect(s.phase).toBe('scoring');
    s = apply(s, { t: 'resume' });
    s = play(s, 'A7');
    expect(s.board[P('A9')]).toBe(0);
    expect(s.board[P('A8')]).toBe(0);
    expect(s.caps[0]).toBe(2);
  });
  it('forbids suicide but allows a move that captures', () => {
    const s = fromPosition(9, ['.X.......', 'X........', '.........', '.........', '.........', '.........', '.........', '.........', '.........'], 2);
    expect(tryPlay(s, P('A9'))).toEqual({ error: 'suicide' });
    const t = fromPosition(9, ['.XO......', 'XO.......', 'O........', '.........', '.........', '.........', '.........', '.........', '.........'], 2);
    // white at A9 captures nothing? B9 black has libs? B9 neighbours A9, C9(O), B8(O) -> only A9: white A9 captures B9 and A8 stays in atari
    const r = tryPlay(t, P('A9'));
    expect('error' in r).toBe(false);
    if (!('error' in r)) expect(r.captured.sort()).toEqual([P('B9'), P('A8')].sort());
  });
  it('rejects occupied points', () => {
    const s = play(init({ size: 9 }), 'E5');
    expect(check(s, { t: 'play', p: P('E5') })).toMatch(/taken/);
  });
});

describe('ko and superko', () => {
  const koState = () => apply(fromPosition(9, TUT.ko, 2), { t: 'play', p: P('F5') });
  it('bans the immediate retake (ko) and allows it after a move elsewhere', () => {
    const s = koState();
    expect(s.board[P('E5')]).toBe(0);
    expect(tryPlay(s, P('E5'))).toEqual({ error: 'ko' });
    expect(koPoint(s)).toBe(P('E5'));
    const t = play(s, 'B2', 'H8');
    const r = tryPlay(t, P('E5'));
    expect('error' in r).toBe(false);
    const u = play(t, 'E5');
    expect(u.board[P('F5')]).toBe(0);
  });
  it('bans any move that repeats an earlier whole-board position (positional superko)', () => {
    const s = init({ size: 9 });
    const after = s.board.slice();
    after[P('C3')] = 1;
    // pretend that position occurred long ago
    const t: GoState = { ...s, hist: [hashBoard(after, 9), ...s.hist, 'x', 'y'] };
    expect(tryPlay(t, P('C3'))).toEqual({ error: 'superko' });
    expect(legalPlays(t)).not.toContain(P('C3'));
  });
});

describe('scoring', () => {
  it('counts stones plus surrounded points, with komi to White', () => {
    const s = fromPosition(9, TUT.score, 1);
    const dead = [P('B7')];
    const sc = scoreArea(s.board, 9, dead, 7);
    expect(sc.black).toBe(45);
    expect(sc.white).toBe(43);
    // unmarked, the white stone spoils Black's area (neutral)
    const raw = scoreArea(s.board, 9, [], 7);
    expect(raw.black).toBe(10);
    expect(raw.owner[P('A1')]).toBe(0);
  });
  it('estimates the dead stones from the final position', () => {
    const s = fromPosition(9, TUT.score, 1);
    expect(estimateDead(s.board, 9, 123)).toEqual([P('B7')]);
  });
  it('two passes start scoring, then both accept and the result is final', () => {
    let s = fromPosition(9, TUT.score, 1);
    s = play(s, 'pass', 'pass');
    expect(s.phase).toBe('scoring');
    expect(s.dead).toEqual([P('B7')]);
    expect(toMove(s)).toBe(0);
    s = apply(s, { t: 'toggle', p: P('B7') });
    expect(s.dead).toEqual([]);
    s = apply(s, { t: 'toggle', p: P('B7') });
    s = apply(s, { t: 'accept' });
    expect(toMove(s)).toBe(1);
    s = apply(s, { t: 'accept' });
    expect(s.phase).toBe('over');
    expect(s.result).toMatchObject({ winner: 0, black: 45, white: 43, margin: 2, by: 'score' });
    expect(engine.result(s)).toEqual([1, 0]);
  });
  it('resuming after a disagreement gives the move to the player who did not pass last', () => {
    let s = play(init({ size: 9 }), 'E5', 'pass', 'pass');
    expect(s.phase).toBe('scoring');
    s = apply(s, { t: 'resume' });
    expect(s.phase).toBe('play');
    expect(s.toPlay).toBe(2);
  });
  it('a draw is possible with an integer komi (jigo)', () => {
    // Black: columns A-D (36) + E9..E2 (8) = 44; White: F-J (36) + E1 (1) + 7 komi = 44
    const rows = ['....XO...', '....XO...', '....XO...', '....XO...', '....XO...', '....XO...', '....XO...', '....XO...', '...XOO...'];
    let s = fromPosition(9, rows, 1);
    s = play(s, 'pass', 'pass');
    s = apply({ ...s, dead: [] }, { t: 'accept' });
    s = apply(s, { t: 'accept' });
    expect(s.result!.winner).toBe(-1);
    expect(engine.result(s)).toEqual([0.5, 0.5]);
  });
  it('resignation ends the game for the other seat', () => {
    const s = apply(play(init({ size: 9 }), 'E5'), { t: 'resign', seat: 1 });
    expect(s.result).toMatchObject({ winner: 0, by: 'resign' });
  });
});

describe('fast playout board agrees with the rules engine', () => {
  it('random games on 9x9 and 13x13 give identical boards and legality', { timeout: 60000 }, () => {
    for (const N of [9, 13]) {
      for (let seed = 1; seed <= 6; seed++) {
        const r = mulberry32(seed);
        let s = init({ size: N });
        const fb = new FastBoard(N);
        for (let k = 0; k < 160; k++) {
          const legal = legalPlays(s);
          // every engine-legal move is fast-legal except superko-only bans
          for (let i = 0; i < N * N; i++) {
            if (s.board[i]) continue;
            const e = !('error' in tryPlay(s, i));
            const f = fb.isLegal(fb.fi(i), s.toPlay);
            if (e) expect(f).toBe(true);
            else if (f) expect((tryPlay(s, i) as { error: string }).error).toBe('superko');
          }
          if (!legal.length) break;
          const p = legal[Math.floor(r() * legal.length)];
          s = apply(s, { t: 'play', p });
          fb.play(fb.fi(p), fb.toPlay);
          for (let i = 0; i < N * N; i++) expect(fb.color[fb.fi(i)]).toBe(s.board[i]);
        }
      }
    }
  });
  it('a fast playout finishes with two passes', () => {
    const fb = new FastBoard(9);
    fb.playout(mulberry32(3), 400);
    expect(fb.passes).toBe(2);
    expect(fb.last).toBe(PASS);
  });
});

describe('MatchEngine contract', () => {
  it('lists legal moves and survives a JSON round trip', () => {
    const s = play(init({ size: 9 }, 5), 'E5', 'D4');
    const j = JSON.parse(JSON.stringify(s)) as GoState;
    expect(engine.legalMoves(j).length).toBe(81 - 2 + 2);
    expect(engine.toMove(j)).toBe(0);
    expect(engine.viewFor!(j, 1)).toEqual(j);
  });
});
