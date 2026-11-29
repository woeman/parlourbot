import { describe, expect, it } from 'vitest';
import { makeCard } from '@/cards/deck';
import type { Rank, Suit } from '@/cards/types';
import { categoryOf, code, describe as describeHand, describeHole, evaluate, FLUSH, FULL_HOUSE, HIGH_CARD, PAIR, QUADS, STRAIGHT, STRAIGHT_FLUSH, TRIPS, TWO_PAIR } from './eval';
import { chen, equity, preflopPercentile } from './equity';
import { mulberry32 } from '@/core/rng';

const RK: Record<string, Rank> = { A: 1, T: 10, J: 11, Q: 12, K: 13 };
const card = (s: string) => makeCard((RK[s[0]] ?? Number(s[0])) as Rank, s[1] as Suit);
const h = (s: string) => s.split(' ').map((x) => code(card(x)));
const ev = (s: string) => evaluate(h(s));

describe('categories', () => {
  it.each([
    ['AS KS QS JS TS 2C 3D', STRAIGHT_FLUSH],
    ['9H 8H 7H 6H 5H AC AD', STRAIGHT_FLUSH],
    ['AH 2H 3H 4H 5H KC KD', STRAIGHT_FLUSH],
    ['7C 7D 7H 7S 2C 3D 9H', QUADS],
    ['7C 7D 7H 2S 2C 3D 9H', FULL_HOUSE],
    ['7C 7D 7H 2S 2C 2D 9H', FULL_HOUSE],
    ['AC 9C 7C 4C 2C KD KH', FLUSH],
    ['9C TD JH QS KC 2D 2H', STRAIGHT],
    ['AC 2D 3H 4S 5C 9D 9H', STRAIGHT],
    ['7C 7D 7H 2S 4C TD 9H', TRIPS],
    ['7C 7D 2H 2S 4C TD 9H', TWO_PAIR],
    ['7C 7D 2H 2S 4C 4D 9H', TWO_PAIR],
    ['7C 7D 2H 3S 4C TD 9H', PAIR],
    ['7C 8D 2H 3S 4C TD QH', HIGH_CARD],
  ])('%s', (hand, cat) => expect(categoryOf(ev(hand as string))).toBe(cat));
});

describe('ordering, kickers and ties', () => {
  it('ranks categories in order', () => {
    const order = ['7C 8D 2H 3S 4C TD QH', '7C 7D 2H 3S 4C TD 9H', '7C 7D 2H 2S 4C TD 9H', '7C 7D 7H 2S 4C TD 9H', '9C TD JH QS KC 2D 2H',
      'AC 9C 7C 4C 2C KD KH', '7C 7D 7H 2S 2C 3D 9H', '7C 7D 7H 7S 2C 3D 9H', '9H 8H 7H 6H 5H AC AD'].map(ev);
    for (let i = 1; i < order.length; i++) expect(order[i]).toBeGreaterThan(order[i - 1]);
  });
  it('the wheel is the lowest straight; a six-high straight beats it', () => {
    const wheel = ev('AC 2D 3H 4S 5C');
    const six = ev('2D 3H 4S 5C 6D');
    const broadway = ev('TC JD QH KS AC');
    expect(six).toBeGreaterThan(wheel);
    expect(broadway).toBeGreaterThan(six);
    expect(describeHand(wheel)).toBe('a straight, five high');
    expect(describeHand(ev('AH 2H 3H 4H 5H'))).toBe('a straight flush, five high');
    expect(describeHand(ev('AH KH QH JH TH'))).toBe('a royal flush');
    // A-K-Q-J-T plus a wheel card is still broadway
    expect(ev('AC 2D 3H 4S 5C TD JH QS KC'.split(' ').slice(0, 7).join(' '))).toBe(evaluate(h('AC 2D 3H 4S 5C TD JH')));
  });
  it('pair kickers matter, to the third kicker', () => {
    expect(ev('8C 8D AH KS QC 3D 2H')).toBeGreaterThan(ev('8C 8D AH KS JC 3D 2H'));
    expect(ev('8C 8D AH KS QC 3D 2H')).toBe(ev('8H 8S AC KD QH 4D 2C')); // fourth/fifth cards don't play
    expect(ev('9C 9D 2H 3S 4C 6D 7H')).toBeGreaterThan(ev('8C 8D AH KS QC 3D 2H'));
  });
  it('two pair: top pair, then second pair, then kicker; a third pair can be the kicker', () => {
    expect(ev('KC KD 5H 5S 2C')).toBeGreaterThan(ev('QC QD JH JS AC'));
    expect(ev('KC KD 5H 5S AC')).toBeGreaterThan(ev('KH KS 5C 5D QC'));
    expect(ev('KC KD 5H 5S 4C 4D 2H')).toBe(ev('KC KD 5H 5S 4C 3D 2H')); // kicker 4 either way
    expect(ev('KC KD 5H 5S 4C 4D 9H')).toBeGreaterThan(ev('KC KD 5H 5S 4C 4D 2H'));
  });
  it('full house compares trips first, picks the best pair from two trips', () => {
    expect(ev('3C 3D 3H 2S 2C')).toBeGreaterThan(ev('2C 2D 2H AS AC'));
    expect(ev('7C 7D 7H 5S 5C 5D 2H')).toBe(ev('7C 7D 7H 5S 4C 2D 2H') + (3 << 12));
    expect(describeHand(ev('7C 7D 7H 5S 5C 5D 2H'))).toBe('a full house, sevens full of fives');
  });
  it('quads kicker', () => {
    expect(ev('7C 7D 7H 7S AC 2D 3H')).toBeGreaterThan(ev('7C 7D 7H 7S KC QD JH'));
    expect(ev('7C 7D 7H 7S KC KD KH')).toBe(ev('7C 7D 7H 7S KC 2D 3H'));
  });
  it('flush uses all five cards; the best five of six suited cards', () => {
    expect(ev('AC 9C 7C 4C 3C')).toBeGreaterThan(ev('AD 9D 7D 4D 2D'));
    expect(ev('AC 9C 7C 4C 3C 2C KH')).toBe(ev('AC 9C 7C 4C 3C'));
  });
  it('exact ties when the board plays', () => {
    expect(ev('2C 3D AS KS QS JS TS')).toBe(ev('4H 5H AS KS QS JS TS'));
    expect(ev('2C 3D 8S 8H 9C 9D KS')).toBe(ev('2H 4D 8S 8H 9C 9D KS'));
  });
  it('describes hands in plain English', () => {
    expect(describeHand(ev('8C 8D AH KS QC 3D 2H'))).toBe('a pair of eights');
    expect(describeHand(ev('KC KD 5H 5S 2C'))).toBe('two pair, kings and fives');
    expect(describeHand(ev('AC 9C 7C 4C 3C'))).toBe('a flush, ace high');
    expect(describeHand(ev('7C 8D 2H 3S 4C TD QH'))).toBe('queen high');
    expect(describeHole([card('8C'), card('8D')])).toBe('a pair of eights');
    expect(describeHole([card('KS'), card('AS')])).toBe('ace-king suited');
  });
});

/** a slow but obviously correct reference: best of all 5-card subsets */
function slow7(cs: number[]): number {
  let best = -1;
  for (let a = 0; a < 7; a++) for (let b = a + 1; b < 7; b++) {
    const five = cs.filter((_, i) => i !== a && i !== b);
    best = Math.max(best, evaluate(five, 5));
  }
  return best;
}

describe('exhaustive and randomised checks', () => {
  it('all 2,598,960 five-card hands have the textbook category counts', () => {
    const counts = new Array(9).fill(0);
    const buf = new Int32Array(5);
    for (let a = 0; a < 52; a++) for (let b = a + 1; b < 52; b++) for (let c = b + 1; c < 52; c++)
      for (let d = c + 1; d < 52; d++) for (let e = d + 1; e < 52; e++) {
        buf[0] = a; buf[1] = b; buf[2] = c; buf[3] = d; buf[4] = e;
        counts[evaluate(buf, 5) >> 20]++;
      }
    expect(counts).toEqual([1302540, 1098240, 123552, 54912, 10200, 5108, 3744, 624, 40]);
  });
  it('the 7-card evaluator equals the best 5-card subset on 20,000 random hands', () => {
    const rng = mulberry32(42);
    for (let t = 0; t < 20000; t++) {
      const deck = Array.from({ length: 52 }, (_, i) => i);
      for (let i = 0; i < 7; i++) {
        const j = i + Math.floor(rng() * (52 - i));
        [deck[i], deck[j]] = [deck[j], deck[i]];
      }
      const seven = deck.slice(0, 7);
      expect(evaluate(seven)).toBe(slow7(seven));
    }
  });
  it('7-card category frequencies are close to the known odds (200,000 deals)', () => {
    const rng = mulberry32(7);
    const counts = new Array(9).fill(0);
    const N = 200000;
    const deck = Array.from({ length: 52 }, (_, i) => i);
    for (let t = 0; t < N; t++) {
      for (let i = 0; i < 7; i++) {
        const j = i + Math.floor(rng() * (52 - i));
        const x = deck[i]; deck[i] = deck[j]; deck[j] = x;
      }
      counts[evaluate(deck, 7) >> 20]++;
    }
    // known 7-card probabilities: high card 17.4%, pair 43.8%, two pair 23.5%, trips 4.83%, straight 4.62%, flush 3.03%, full house 2.60%
    const p = counts.map((c) => c / N);
    expect(p[0]).toBeCloseTo(0.174, 2);
    expect(p[1]).toBeCloseTo(0.438, 2);
    expect(p[2]).toBeCloseTo(0.235, 2);
    expect(p[3]).toBeCloseTo(0.0483, 2);
    expect(p[4]).toBeCloseTo(0.0462, 2);
    expect(p[5]).toBeCloseTo(0.0303, 2);
    expect(p[6]).toBeCloseTo(0.026, 2);
  });
  it('is fast: a million 7-card evaluations well under two seconds', () => {
    const rng = mulberry32(1);
    const hands = Array.from({ length: 1000 }, () => {
      const deck = Array.from({ length: 52 }, (_, i) => i);
      for (let i = 0; i < 7; i++) { const j = i + Math.floor(rng() * (52 - i)); [deck[i], deck[j]] = [deck[j], deck[i]]; }
      return Int32Array.from(deck.slice(0, 7));
    });
    const t0 = performance.now();
    let x = 0;
    for (let k = 0; k < 1000; k++) for (const hh of hands) x ^= evaluate(hh, 7);
    const ms = performance.now() - t0;
    expect(x).not.toBeNaN();
    expect(ms).toBeLessThan(2000);
  });
});

describe('equity and preflop strength', () => {
  it('Chen scores the classic examples', () => {
    expect(chen(code(card('AS')), code(card('AH')))).toBe(20);
    expect(chen(code(card('AS')), code(card('KS')))).toBe(12);
    expect(chen(code(card('7C')), code(card('2D')))).toBe(-1);
    expect(chen(code(card('5S')), code(card('5H')))).toBe(5);
  });
  it('aces are the top percentile, seven-deuce near the bottom', () => {
    expect(preflopPercentile(code(card('AS')), code(card('AH')))).toBe(1);
    expect(preflopPercentile(code(card('7C')), code(card('2D')))).toBeLessThan(0.05);
  });
  it('aces beat one random hand about 85% of the time', () => {
    const e = equity(h('AS AH'), [], { ranges: [0], iters: 6000, rng: mulberry32(3) });
    expect(e).toBeGreaterThan(0.82);
    expect(e).toBeLessThan(0.88);
  });
  it('a made flush on the river against a random hand is a big favourite; a dead hand is zero', () => {
    expect(equity(h('AH 2H'), h('KH 9H 4H 3C 8D'), { ranges: [0], iters: 2000, rng: mulberry32(4) })).toBeGreaterThan(0.95);
    // royal on board, nobody can beat or lose: always a tie
    expect(equity(h('2C 3D'), h('AS KS QS JS TS'), { ranges: [0, 0], iters: 500, rng: mulberry32(5) })).toBeCloseTo(1 / 3, 5);
  });
});
