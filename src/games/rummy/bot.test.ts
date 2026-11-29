import { describe, expect, it } from 'vitest';
import { mulberry32 } from '@/core/rng';
import { apply, init, legalMoves, viewFor, type State } from './engine';
import { chooseMove, type Level } from './bot';
import { hintFor } from './hints';
import { simHands } from './sim';
import { stackDeck } from './stack';
import { TUTORIAL_DECK } from './tutorial';

const LEVELS: Level[] = ['beginner', 'regular', 'sharp'];
const sum = (a: number[]) => a.reduce((x, y) => x + y, 0);

describe('bots always play legal moves', () => {
  // simHands throws on any illegal bot move
  for (const lv of LEVELS) {
    it(`${lv}: rummy 2, 3, 4 players, aces high, rummy bonus, collect`, () => {
      simHands({ mode: 'rummy' }, [lv, lv], 30, 1);
      simHands({ mode: 'rummy', aceHigh: true }, [lv, 'regular', 'sharp'], 25, 2);
      simHands({ mode: 'rummy', rummyBonus: true, scoring: 'collect' }, [lv, 'beginner', 'regular', 'sharp'], 25, 3);
    }, 30000);
    it(`${lv}: gin`, () => {
      const r = simHands({ mode: 'gin' }, [lv, 'sharp'], 40, 4);
      expect(r.handsPlayed).toBe(40);
    }, 30000);
  }
  it('every bot move is in legalMoves', () => {
    const rng = mulberry32(5);
    let s = init({ mode: 'rummy', players: 3 }, 77);
    for (let k = 0; k < 400 && !s.final; k++) {
      if (s.phase === 'handEnd') { s = apply(s, { t: 'next' }); continue; }
      const m = chooseMove(viewFor(s, s.turn), s.turn, LEVELS[k % 3], rng);
      const norm = (x: unknown) => JSON.stringify(x, (key, v) => (key === 'ids' ? [...v].sort() : v));
      expect(legalMoves(s).map(norm)).toContain(norm(m));
      s = apply(s, m);
    }
  });
});

describe('bots do not peek', () => {
  it('the move depends only on what the seat can see', () => {
    for (let seed = 1; seed < 40; seed++) {
      let s = init({ mode: seed % 2 ? 'gin' : 'rummy' }, seed);
      const rng = mulberry32(seed);
      for (let k = 0; k < 7; k++) s = apply(s, chooseMove(viewFor(s, s.turn), s.turn, 'regular', rng));
      if (s.phase === 'handEnd') continue;
      const seat = s.turn;
      // shuffle the hidden cards between the opponent's hand and the stock
      const other = 1 - seat;
      const t: State = JSON.parse(JSON.stringify(s));
      const pool = [...t.hands[other], ...t.stock].reverse();
      t.hands[other] = pool.slice(0, s.hands[other].length);
      t.stock = pool.slice(s.hands[other].length);
      for (const lv of LEVELS) {
        expect(chooseMove(viewFor(t, seat), seat, lv, mulberry32(9))).toEqual(chooseMove(viewFor(s, seat), seat, lv, mulberry32(9)));
      }
    }
  });
});

describe('bot strength', () => {
  it('gin: regular and sharp beat the beginner; sharp outscores regular', () => {
    const vs = (a: Level, b: Level, n: number) => {
      const x = simHands({ mode: 'gin' }, [a, b], n, 11);
      const y = simHands({ mode: 'gin' }, [b, a], n, 12);
      return { hands: [x.handsWon[0] + y.handsWon[1], x.handsWon[1] + y.handsWon[0]], pts: [x.points[0] + y.points[1], x.points[1] + y.points[0]] };
    };
    const rb = vs('regular', 'beginner', 120);
    expect(rb.hands[0]).toBeGreaterThan(rb.hands[1] * 1.5);
    const sb = vs('sharp', 'beginner', 120);
    expect(sb.pts[0]).toBeGreaterThan(sb.pts[1] * 2);
    const sr = vs('sharp', 'regular', 400);
    expect(sr.pts[0]).toBeGreaterThan(sr.pts[1]);
  }, 60000);
  it('rummy: fewer penalty points for stronger bots', () => {
    const vs = (a: Level, b: Level, n: number) => {
      const x = simHands({ mode: 'rummy' }, [a, b], n, 21);
      const y = simHands({ mode: 'rummy' }, [b, a], n, 22);
      return { hands: [x.handsWon[0] + y.handsWon[1], x.handsWon[1] + y.handsWon[0]], pen: [x.points[0] + y.points[1], x.points[1] + y.points[0]] };
    };
    const rb = vs('regular', 'beginner', 120);
    expect(rb.hands[0]).toBeGreaterThan(rb.hands[1] * 1.5);
    expect(rb.pen[0]).toBeLessThan(rb.pen[1]);
    const sr = vs('sharp', 'regular', 300);
    expect(sr.pen[0]).toBeLessThan(sr.pen[1]);
    expect(sum(sr.hands)).toBeGreaterThan(500);
  }, 60000);
  it('is fast: 100 gin hands between sharp bots in under 4 seconds', () => {
    const t0 = performance.now();
    simHands({ mode: 'gin' }, ['sharp', 'sharp'], 100, 3);
    expect(performance.now() - t0).toBeLessThan(4000);
  }, 20000);
});

describe('hints', () => {
  it('suggests taking a useful upcard, melding, then a sensible discard', () => {
    let s = init({ mode: 'rummy' }, 1, TUTORIAL_DECK, 1);
    const h1 = hintFor(viewFor(s, 0), 0)!;
    expect(h1.pile).toBe('discard');
    expect(h1.text).toMatch(/7♥/);
    s = apply(s, { t: 'draw', from: 'discard' });
    const h2 = hintFor(viewFor(s, 0), 0)!;
    expect(h2.text).toMatch(/Put down/);
    s = apply(s, { t: 'meld', ids: h2.cards });
    s = apply(s, { t: 'meld', ids: hintFor(viewFor(s, 0), 0)!.cards });
    const h4 = hintFor(viewFor(s, 0), 0)!;
    expect(h4.text).toMatch(/Discard the (K♣|J♠)/);
  });
  it('gin: suggests knocking when allowed early, and gin when possible', () => {
    const d = stackDeck(['2S 3S 4S 7H 7D 7C JC QC KC AD', '5H 6H 8C 9C 10H AH AC 2D 2C 4D'], 'KD', ['10C', '3D']);
    let s = init({ mode: 'gin' }, 3, d, 1);
    s = apply(apply(apply(s, { t: 'pass' }), { t: 'pass' }), { t: 'draw', from: 'stock' });
    const h = hintFor(viewFor(s, 0), 0)!;
    expect(h.text).toMatch(/^Gin!/);
    expect(h.cards).toEqual(['AD']);
  });
  it('a hint never throws over a whole simulated game', () => {
    const rng = mulberry32(8);
    let s = init({ mode: 'rummy', players: 4, aceHigh: true }, 5);
    for (let k = 0; k < 600 && !s.final; k++) {
      if (s.phase === 'handEnd') { s = apply(s, { t: 'next' }); continue; }
      if (s.turn === 0) expect(hintFor(viewFor(s, 0), 0)).not.toBeNull();
      s = apply(s, chooseMove(viewFor(s, s.turn), s.turn, 'regular', rng));
    }
  }, 20000);
});
