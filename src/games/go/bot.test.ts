import { describe, expect, it } from 'vitest';
import { mulberry32 } from '@/core/rng';
import { apply, check, fromPosition, init, legalPlays, parsePoint, toMove, type GoMove, type GoState } from './engine';
import { chooseMove, type GoLevel } from './bot';
import { FastBoard } from './fast';
import { TUT } from './tutorial';

/** A uniformly random player that at least does not fill its own eyes. */
function randomMove(s: GoState, r: () => number): GoMove {
  if (s.phase === 'scoring') return { t: 'accept' };
  const fb = FastBoard.from(s.size, s.board, s.toPlay);
  const ok = legalPlays(s).filter((p) => !fb.isEyeish(fb.fi(p), s.toPlay));
  return ok.length ? { t: 'play', p: ok[Math.floor(r() * ok.length)] } : { t: 'pass' };
}

function match(black: GoLevel | 'random', white: GoLevel | 'random', seed: number, N = 9): GoState {
  let s = init({ size: N }, seed);
  const r = mulberry32(seed);
  for (let n = 0; n < N * N * 3 && s.phase !== 'over'; n++) {
    const seat = toMove(s);
    const who = seat === 0 ? black : white;
    const m = who === 'random' ? randomMove(s, r) : chooseMove(s, seat, who, r);
    expect(check(s, m)).toBeNull();
    s = apply(s, m);
  }
  return s;
}

function score(a: GoLevel | 'random', b: GoLevel | 'random', games: number) {
  let wa = 0;
  for (let g = 0; g < games; g++) {
    const aBlack = g % 2 === 0;
    const s = aBlack ? match(a, b, 100 + g) : match(b, a, 100 + g);
    expect(s.phase).toBe('over');
    if (s.result!.winner === (aBlack ? 0 : 1)) wa++;
  }
  return wa;
}

describe('Go bots', () => {
  it('capture a stone in atari', () => {
    const s = fromPosition(9, TUT.capture, 1);
    for (const lv of ['novice', 'club'] as GoLevel[]) {
      const m = chooseMove(s, 0, lv, mulberry32(4));
      expect(m).toEqual({ t: 'play', p: parsePoint(9, 'E6') });
    }
  });
  it('pass when the opponent passed on a settled board they are winning', () => {
    let s = fromPosition(9, TUT.score, 2);
    s = apply(s, { t: 'pass' }); // white passes, black (bot) to play and ahead
    s = { ...s, toPlay: 1 };
    expect(chooseMove(s, 0, 'club', mulberry32(6))).toEqual({ t: 'pass' });
  });
  it('refuse a dishonest dead-stone marking and ask to play on', () => {
    let s = fromPosition(9, TUT.score, 1);
    s = apply(apply(s, { t: 'pass' }), { t: 'pass' });
    // mark the whole black wall dead: Black (the bot, seat 0) should resume
    const wall = s.board.map((c, i) => (c === 1 ? i : -1)).filter((i) => i >= 0);
    const bad = { ...s, dead: [...s.dead, ...wall] };
    expect(chooseMove(bad, 0, 'pip', mulberry32(1))).toEqual({ t: 'resume' });
    expect(chooseMove(s, 0, 'pip', mulberry32(1))).toEqual({ t: 'accept' });
  });
  it('Pip beats a random player, and Miss Plover beats Pip', () => {
    expect(score('pip', 'random', 4)).toBeGreaterThanOrEqual(4);
    expect(score('novice', 'pip', 4)).toBeGreaterThanOrEqual(3);
  }, 120000);
});
