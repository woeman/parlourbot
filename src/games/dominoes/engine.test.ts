import { describe, expect, it } from 'vitest';
import {
  apply, endsCount, fullSet, isLegal, legalMoves, newGame, nextHand, openEnds, placeTile, viewFor, handPips, boardTiles,
  dealSize, defaultTarget, round5, canDraw,
  type Board, type DomState, type Tile, type Mode,
} from './engine';
import { chooseMove, scoreMoves, type DomLevel } from './bot';
import { layoutBoard } from './layout';
import { mulberry32 } from '@/core/rng';

const empty = (): Board => ({ center: null, spinner: false, L: [], R: [], U: [], D: [] });
const build = (mode: Mode, plays: [Tile, 'L' | 'R' | 'U' | 'D'][]) =>
  plays.reduce((b, [t, a], i) => placeTile(b, mode, t, a, 0, i), empty());

describe('the set and the deal', () => {
  it('has 28 distinct tiles and 168 pips', () => {
    const s = fullSet();
    expect(s.length).toBe(28);
    expect(new Set(s.map((t) => t.join())).size).toBe(28);
    expect(handPips(s)).toBe(168);
  });
  it('deals per pagat: 7 for two, 5 for three or four (block, fives); draw game 7/7/6', () => {
    expect(dealSize('block', 2)).toBe(7);
    expect(dealSize('block', 4)).toBe(5);
    expect(dealSize('fives', 3)).toBe(5);
    expect(dealSize('draw', 3)).toBe(7);
    expect(dealSize('draw', 4)).toBe(6);
    const g = newGame({ mode: 'draw', players: 4 }, 3);
    expect(g.hands.every((h) => h.length === 6)).toBe(true);
    expect(g.bone.length).toBe(4);
  });
  it('the holder of the highest double sets it first', () => {
    for (let seed = 1; seed < 40; seed++) {
      const g = newGame({ mode: 'block', players: 3 }, seed);
      const doubles = g.hands.flatMap((h, s) => h.filter((t) => t[0] === t[1]).map((t) => ({ s, d: t[0] })));
      if (!doubles.length) continue;
      const top = doubles.reduce((a, b) => (b.d > a.d ? b : a));
      expect(g.turn).toBe(top.s);
      const moves = legalMoves(g);
      expect(moves.length).toBe(1);
      expect(moves[0]).toEqual({ t: 'play', tile: [top.d, top.d], arm: 'L' });
    }
  });
  it('targets', () => {
    expect(defaultTarget('block', 2)).toBe(100);
    expect(defaultTarget('draw', 3)).toBe(61);
    expect(defaultTarget('fives', 2)).toBe(250);
    expect(defaultTarget('fives', 4)).toBe(200);
  });
});

describe('legality on the line', () => {
  it('a tile must match an open end', () => {
    const b = build('block', [[[6, 6], 'L'], [[3, 6], 'L']]);
    expect(openEnds(b)).toEqual([{ arm: 'L', value: 3 }, { arm: 'R', value: 6 }]);
    const s: DomState = { ...newGame({ mode: 'block', players: 2 }, 1), board: b, opening: null, hands: [[[1, 3], [2, 4]], [[0, 0]]], turn: 0 };
    expect(isLegal(s, { t: 'play', tile: [1, 3], arm: 'L' })).toBe(true);
    expect(isLegal(s, { t: 'play', tile: [1, 3], arm: 'R' })).toBe(false);
    expect(isLegal(s, { t: 'play', tile: [2, 4], arm: 'L' })).toBe(false);
    expect(() => apply(s, { t: 'play', tile: [2, 4], arm: 'R' })).toThrow();
  });
  it('doubles are never spinners in the block game', () => {
    const b = build('block', [[[5, 5], 'L'], [[5, 2], 'L'], [[5, 1], 'R']]);
    expect(b.spinner).toBe(false);
    expect(openEnds(b).map((e) => e.arm)).toEqual(['L', 'R']);
  });
  it('block game: no drawing, so a stuck player passes', () => {
    const g = newGame({ mode: 'block', players: 2 }, 5);
    expect(canDraw(g)).toBe(false);
  });
  it('draw game: draw until playable, leaving the last two', () => {
    let s: DomState = { ...newGame({ mode: 'draw', players: 2 }, 8), opening: null };
    s = { ...s, board: build('draw', [[[6, 6], 'L']]), hands: [[[0, 1]], [[2, 3]]], bone: [[1, 2], [0, 2], [4, 6], [3, 4], [1, 1]], turn: 0 };
    expect(legalMoves(s)).toEqual([{ t: 'draw' }]);
    s = apply(s, { t: 'draw' }); // [1,1]
    s = apply(s, { t: 'draw' }); // [3,4]
    expect(legalMoves(s)).toEqual([{ t: 'draw' }]);
    s = apply(s, { t: 'draw' }); // [4,6] fits
    expect(legalMoves(s).some((m) => m.t === 'play')).toBe(true);
    expect(s.bone.length).toBe(2);
    // with two left, a stuck player must pass
    const t: DomState = { ...s, hands: [[[0, 1]], s.hands[1]] };
    expect(legalMoves(t)).toEqual([{ t: 'pass' }]);
  });
});

describe('All Fives and the spinner', () => {
  it('the first double is the spinner: four ways once both sides are played', () => {
    let b = build('fives', [[[5, 5], 'L']]);
    expect(b.spinner).toBe(true);
    expect(endsCount(b)).toBe(10);
    b = placeTile(b, 'fives', [5, 0], 'R', 0, 1);
    expect(openEnds(b).length).toBe(2);
    expect(endsCount(b)).toBe(10); // spinner still counts both halves, plus 0
    b = placeTile(b, 'fives', [5, 2], 'L', 0, 2);
    expect(openEnds(b).map((e) => e.arm)).toEqual(['L', 'R', 'U', 'D']);
    expect(endsCount(b)).toBe(2); // 2 + 0, empty up/down count nothing
    b = placeTile(b, 'fives', [5, 3], 'U', 0, 3);
    expect(endsCount(b)).toBe(5);
    b = placeTile(b, 'fives', [5, 6], 'D', 0, 4);
    expect(endsCount(b)).toBe(2 + 0 + 3 + 6);
  });
  it('a double played later becomes the spinner and the line is re-rooted', () => {
    let b = build('fives', [[[2, 4], 'L']]);
    expect(b.spinner).toBe(false);
    expect(endsCount(b)).toBe(6);
    b = placeTile(b, 'fives', [4, 4], 'R', 0, 1);
    expect(b.spinner).toBe(true);
    expect(b.center!.t).toEqual([4, 4]);
    expect(b.L.map((p) => p.o)).toEqual([[4, 2]]);
    expect(endsCount(b)).toBe(2 + 8);
    b = placeTile(b, 'fives', [4, 1], 'R', 0, 2);
    expect(openEnds(b).length).toBe(4);
    expect(endsCount(b)).toBe(3);
    // only the first double spins
    b = placeTile(b, 'fives', [1, 1], 'R', 0, 3);
    expect(b.center!.t).toEqual([4, 4]);
    expect(endsCount(b)).toBe(2 + 2);
  });
  it('a double at an end counts both halves', () => {
    const b = build('fives', [[[3, 6], 'L'], [[6, 6], 'R']]);
    expect(endsCount(b)).toBe(3 + 12);
  });
  it('scores the ends when they make a multiple of five', () => {
    let s: DomState = { ...newGame({ mode: 'fives', players: 2 }, 2), opening: null, board: empty(), hands: [[[5, 5], [1, 2]], [[0, 5], [3, 3]]], turn: 0 };
    s = apply(s, { t: 'play', tile: [5, 5], arm: 'L' });
    expect(s.scores[0]).toBe(10);
    s = apply(s, { t: 'play', tile: [0, 5], arm: 'R' });
    expect(s.scores[1]).toBe(10);
  });
  it('rounds hand points to the nearest five', () => {
    expect(round5(3)).toBe(5);
    expect(round5(2)).toBe(0);
    expect(round5(17)).toBe(15);
    expect(round5(18)).toBe(20);
  });
});

describe('ending a hand', () => {
  it('domino: the winner scores the pips left in the other hands', () => {
    let s: DomState = { ...newGame({ mode: 'block', players: 3 }, 1), opening: null, board: build('block', [[[6, 6], 'L']]), hands: [[[1, 6]], [[2, 3], [4, 4]], [[0, 5]]], turn: 0 };
    s = apply(s, { t: 'play', tile: [1, 6], arm: 'L' });
    expect(s.phase === 'handOver' || s.phase === 'gameOver').toBe(true);
    const h = s.history[0];
    expect(h.how).toBe('domino');
    expect(h.winner).toBe(0);
    expect(h.points).toBe(5 + 8 + 5);
    expect(s.scores[0]).toBe(18);
  });
  it('blocked: lowest pips wins the others minus their own', () => {
    let s: DomState = { ...newGame({ mode: 'block', players: 2 }, 1), opening: null, board: build('block', [[[6, 6], 'L']]), hands: [[[0, 1], [2, 2]], [[3, 4], [5, 5]]], turn: 0 };
    s = apply(s, { t: 'pass' });
    expect(s.phase).toBe('play');
    s = apply(s, { t: 'pass' });
    const h = s.history[0];
    expect(h.how).toBe('blocked');
    expect(h.winner).toBe(0);
    expect(h.points).toBe(17 - 5);
  });
  it('blocked with a tie for lowest: nobody scores', () => {
    let s: DomState = { ...newGame({ mode: 'block', players: 2 }, 1), opening: null, board: build('block', [[[6, 6], 'L']]), hands: [[[0, 4]], [[1, 3]]], turn: 0 };
    s = apply(apply(s, { t: 'pass' }), { t: 'pass' });
    expect(s.history[0].winner).toBe(-1);
    expect(s.scores).toEqual([0, 0]);
  });
  it('blocked All Fives hand rounds to five', () => {
    let s: DomState = { ...newGame({ mode: 'fives', players: 2 }, 1), bone: [], opening: null, board: build('fives', [[[6, 6], 'L']]), hands: [[[0, 1]], [[3, 4], [2, 5]]], turn: 0 };
    s = apply(apply(s, { t: 'pass' }), { t: 'pass' });
    expect(s.history[0].points).toBe(round5(14 - 1));
  });
  it('passes since the last play are remembered as missing numbers', () => {
    let s: DomState = { ...newGame({ mode: 'block', players: 3 }, 1), opening: null, board: build('block', [[[6, 6], 'L'], [[6, 2], 'L']]), hands: [[[0, 1]], [[2, 3]], [[4, 4]]], turn: 0 };
    s = apply(s, { t: 'pass' });
    expect(s.lacks[0]).toEqual([2, 6]);
  });
  it('next hand: deals again and moves the lead on', () => {
    let s: DomState = { ...newGame({ mode: 'block', players: 2 }, 1), opening: null, board: build('block', [[[6, 6], 'L']]), hands: [[[1, 6]], [[2, 3]]], turn: 0, leader: 0 };
    s = apply(s, { t: 'play', tile: [1, 6], arm: 'L' });
    const n = nextHand(s);
    expect(n.handNo).toBe(1);
    expect(n.leader).toBe(1);
    expect(n.opening).toBeNull();
    expect(n.hands[0].length).toBe(7);
    expect(legalMoves(n).length).toBe(7);
  });
  it('the game ends at the target score', () => {
    let s: DomState = { ...newGame({ mode: 'block', players: 2, target: 10 }, 1), opening: null, board: build('block', [[[6, 6], 'L']]), hands: [[[1, 6]], [[5, 6]]], turn: 0 };
    s = apply(s, { t: 'play', tile: [1, 6], arm: 'L' });
    expect(s.phase).toBe('gameOver');
  });
});

describe('hidden information', () => {
  it('viewFor hides other hands and the boneyard', () => {
    const g = newGame({ mode: 'draw', players: 3 }, 9);
    const v = viewFor(g, 1);
    expect(v.hands[1]).toEqual(g.hands[1]);
    expect(v.hands[0].every((t) => t[0] === -1)).toBe(true);
    expect(v.bone.every((t) => t[0] === -1)).toBe(true);
    expect(v.hands[0].length).toBe(g.hands[0].length);
  });
  it('state survives JSON (save/restore)', () => {
    const g = newGame({ mode: 'fives', players: 4 }, 12);
    const r = JSON.parse(JSON.stringify(g));
    expect(legalMoves(r)).toEqual(legalMoves(g));
  });
});

function playGame(mode: Mode, levels: DomLevel[], seed: number, target?: number): DomState {
  let s = newGame({ mode, players: levels.length, target }, seed);
  const rng = mulberry32(seed);
  let guard = 0;
  while (s.phase !== 'gameOver' && guard++ < 5000) {
    if (s.phase === 'handOver') { s = nextHand(s); continue; }
    const seat = s.turn;
    const m = chooseMove(viewFor(s, seat), seat, levels[seat], rng);
    expect(isLegal(s, m)).toBe(true);
    s = apply(s, m);
    // tiles are conserved
    expect(s.hands.flat().length + s.bone.length + boardTiles(s.board).length).toBe(28);
  }
  expect(s.phase).toBe('gameOver');
  return s;
}

describe('bots', () => {
  it('every level always plays legal moves, in every mode and table size', () => {
    for (const mode of ['block', 'draw', 'fives'] as Mode[]) {
      for (const n of [2, 3, 4]) {
        const levels = (['beginner', 'regular', 'expert', 'expert'] as DomLevel[]).slice(0, n);
        playGame(mode, levels, n * 7 + mode.length, mode === 'fives' ? 100 : 50);
      }
    }
  });
  it('hint scoring explains its choice', () => {
    const g = newGame({ mode: 'fives', players: 2 }, 4);
    const s = scoreMoves(viewFor(g, g.turn), g.turn);
    expect(s[0].reason).toBe('set');
  });
  it('expert beats beginner in simulations', () => {
    for (const mode of ['block', 'fives'] as Mode[]) {
      let wins = 0;
      const N = 40;
      for (let i = 0; i < N; i++) {
        const swap = i % 2 === 1;
        const levels: DomLevel[] = swap ? ['beginner', 'expert'] : ['expert', 'beginner'];
        const s = playGame(mode, levels, 900 + i, mode === 'fives' ? 100 : 50);
        const w = s.scores.indexOf(Math.max(...s.scores));
        if (levels[w] === 'expert') wins++;
      }
      // eslint-disable-next-line no-console
      console.log(`Dominoes ${mode}: expert won ${wins}/${N} against beginner`);
      expect(wins / N).toBeGreaterThan(0.6);
    }
  }, 60000);
  it('expert beats regular more often than not', () => {
    let wins = 0;
    const N = 40;
    for (let i = 0; i < N; i++) {
      const levels: DomLevel[] = i % 2 ? ['regular', 'expert'] : ['expert', 'regular'];
      const s = playGame('fives', levels, 1300 + i, 100);
      if (levels[s.scores.indexOf(Math.max(...s.scores))] === 'expert') wins++;
    }
    // eslint-disable-next-line no-console
    console.log(`Dominoes fives: expert won ${wins}/${N} against regular`);
    expect(wins / N).toBeGreaterThan(0.5);
  }, 60000);
});

function randomLongBoard(mode: Mode, seed: number): Board {
  const rng = mulberry32(seed);
  let pool = fullSet();
  let b = empty();
  for (let k = 0; k < 28; k++) {
    const opts: { t: Tile; arm: 'L' | 'R' | 'U' | 'D' }[] = [];
    if (!b.center) opts.push({ t: pool[Math.floor(rng() * pool.length)], arm: 'L' });
    else for (const t of pool) for (const e of openEnds(b)) if (t[0] === e.value || t[1] === e.value) opts.push({ t, arm: e.arm });
    if (!opts.length) break;
    const o = opts[Math.floor(rng() * opts.length)];
    b = placeTile(b, mode, o.t, o.arm, 0, k);
    pool = pool.filter((x) => x !== o.t);
  }
  return b;
}

describe('layout', () => {
  it('random long lines never overlap or leave the board (all widths)', () => {
    for (const mode of ['block', 'fives'] as Mode[]) for (let seed = 1; seed <= 40; seed++) {
      const b = randomLongBoard(mode, seed);
      for (let W = 11; W <= 24; W++) {
        const l = layoutBoard(b, W);
        expect(l.tiles.length).toBe(boardTiles(b).length);
        const rects = l.tiles.map((t) => (t.vertical ? { x0: t.x - 0.5, x1: t.x + 0.5, y0: t.y - 1, y1: t.y + 1 } : { x0: t.x - 1, x1: t.x + 1, y0: t.y - 0.5, y1: t.y + 0.5 }));
        for (const r of rects) {
          expect(r.x0).toBeGreaterThanOrEqual(-W / 2 - 1e-6);
          expect(r.x1).toBeLessThanOrEqual(W / 2 + 1e-6);
        }
        for (let i = 0; i < rects.length; i++) for (let j = i + 1; j < rects.length; j++) {
          const a = rects[i], c = rects[j];
          const ov = Math.min(a.x1, c.x1) - Math.max(a.x0, c.x0) > 0.05 && Math.min(a.y1, c.y1) - Math.max(a.y0, c.y0) > 0.05;
          expect(ov, `overlap W=${W} ${mode} seed ${seed}`).toBe(false);
        }
      }
    }
  });
  it('a long line stays inside the board width without overlaps', () => {
    for (const mode of ['block', 'fives'] as Mode[]) {
      for (let seed = 1; seed <= 12; seed++) {
        const s = playGame(mode, ['expert', 'expert', 'expert', 'expert'], seed, 1);
        const b = s.history.length ? lastBoardOf(mode, seed) : s.board;
        for (const W of [13, 24]) {
          const l = layoutBoard(b, W);
          const rects = l.tiles.map((t) => (t.vertical ? { x0: t.x - 0.5, x1: t.x + 0.5, y0: t.y - 1, y1: t.y + 1 } : { x0: t.x - 1, x1: t.x + 1, y0: t.y - 0.5, y1: t.y + 0.5 }));
          for (const r of rects) {
            expect(r.x0).toBeGreaterThanOrEqual(-W / 2 - 1e-6);
            expect(r.x1).toBeLessThanOrEqual(W / 2 + 1e-6);
          }
          for (let i = 0; i < rects.length; i++) for (let j = i + 1; j < rects.length; j++) {
            const a = rects[i], c = rects[j];
            const ov = Math.min(a.x1, c.x1) - Math.max(a.x0, c.x0) > 0.05 && Math.min(a.y1, c.y1) - Math.max(a.y0, c.y0) > 0.05;
            expect(ov, `overlap W=${W} ${mode} seed ${seed}: ${JSON.stringify(l.tiles[i])} ${JSON.stringify(l.tiles[j])}`).toBe(false);
          }
        }
      }
    }
  });
});

/** replay one hand with 4 experts and return the board just before it ended */
function lastBoardOf(mode: Mode, seed: number): Board {
  let s = newGame({ mode, players: 4, target: 1 }, seed);
  const rng = mulberry32(seed);
  let board = s.board;
  while (s.phase === 'play') {
    board = s.board;
    const m = chooseMove(viewFor(s, s.turn), s.turn, 'expert', rng);
    s = apply(s, m);
    if (s.phase === 'play') board = s.board;
  }
  return board;
}
