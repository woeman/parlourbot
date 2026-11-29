import { describe, expect, it } from 'vitest';
import { makeCard, makeDeck } from '@/cards/deck';
import type { Card, Rank, Suit } from '@/cards/types';
import { mulberry32 } from '@/core/rng';
import { countAloud, pegItems, pegPoints, scoreShow } from './score';

const c = (id: string): Card => {
  const suit = id.slice(-1) as Suit;
  const r = id.slice(0, -1);
  const rank = (r === 'A' ? 1 : r === 'J' ? 11 : r === 'Q' ? 12 : r === 'K' ? 13 : Number(r)) as Rank;
  return makeCard(rank, suit);
};
const cs = (s: string) => s.split(' ').map(c);
const show = (hand: string, starter: string, crib = false) => scoreShow(cs(hand), c(starter), crib);

describe('the show: classic hands', () => {
  it('scores the 29 hand: three fives and the Jack of the starter suit, starter the fourth five', () => {
    const s = show('5H 5D 5C JS', '5S');
    expect(s.total).toBe(29);
    expect(s.items.filter((i) => i.kind === 'fifteen')).toHaveLength(8);
    expect(s.items.filter((i) => i.kind === 'pair')).toHaveLength(6);
    expect(s.items.some((i) => i.kind === 'nobs')).toBe(true);
  });
  it('the same cards with the Jack off-suit score 28', () => {
    expect(show('5H 5D 5C JH', '5S').total).toBe(28);
    expect(show('5H 5D 5S 5C', 'JH').total).toBe(28);
    expect(show('5H 5D 5S 5C', 'KH').total).toBe(28);
  });
  it('fifteens only', () => {
    expect(show('KH QS 2D 3C', 'AH').total).toBe(7); // K+2+3, Q+2+3, run A-2-3
  });
  it('fifteen two, fifteen four, and a pair is six', () => {
    const s = show('7H 8D 7S KC', '2D');
    // 7+8, 7+8 (two sevens), pair of sevens; 7+... no others
    expect(s.total).toBe(6);
    expect(countAloud(s)).toBe('Fifteen two, fifteen four, and a pair is six.');
  });
  it('runs: plain, double, triple, double-double', () => {
    expect(show('3H 4D 5S 9C', 'KD').total).toBe(5); // run of 3, 5+K
    expect(show('AH 2D 3S 4C', 'KD').total).toBe(8); // run of 4, A+4+K, 2+3+K
    expect(show('6H 7D 7S 8C', 'KD').total).toBe(12); // double run 6, pair 2, two 7+8 fifteens
  });
  it('double run of three is eight (plus fifteens)', () => {
    // 9 9 10 J, starter 2S: runs 9-10-J twice = 6, pair = 2: total 8, no fifteens (9+... 2? 9+2+... no; 10+... no)
    const s = show('9H 9D 10S JC', '2S');
    expect(s.items.filter((i) => i.kind === 'run')).toHaveLength(2);
    expect(s.total).toBe(8);
    expect(countAloud(s)).toBe('A pair is two, and a double run of three is eight.');
  });
  it('triple run of three is fifteen; double-double run is sixteen', () => {
    // 9 9 9 10 J with starter: no fifteens possible among 9,10,J? 9+... no. triple run = 9 + three of a kind 6 = 15
    expect(show('9H 9D 9S 10C', 'JD').total).toBe(15);
    // 9 9 10 10 J: four runs of three = 12, two pairs = 4: 16
    expect(show('9H 9D 10S 10C', 'JD').total).toBe(16);
  });
  it('double run of four is ten', () => {
    // 8 9 10 J J: runs of four x2 = 8, pair 2 -> 10, fifteens: none (8+... no 7) -> 10
    expect(show('8H 9D 10S JC', 'JD').total).toBe(10);
  });
  it('run of five', () => {
    // A 2 3 4 5: run 5, fifteen (1+2+3+4+5) = 2 -> 7
    expect(show('AH 2D 3S 4C', '5D').total).toBe(7);
  });
  it('flushes: four in hand scores 4, five with the starter 5', () => {
    expect(show('2H 4H 6H 8H', 'KS').total).toBe(4); // flush only: all even, no fifteens
    expect(scoreShow(cs('2H 4H 6H 8H'), c('KS')).items.find((i) => i.kind === 'flush')!.pts).toBe(4);
    expect(scoreShow(cs('2H 4H 6H 8H'), c('KH')).items.find((i) => i.kind === 'flush')!.pts).toBe(5);
  });
  it('three in hand plus the starter is no flush', () => {
    expect(scoreShow(cs('2H 4H 6H 8S'), c('KH')).items.some((i) => i.kind === 'flush')).toBe(false);
  });
  it('the crib only scores a five-card flush', () => {
    expect(scoreShow(cs('2H 4H 6H 8H'), c('KS'), true).items.some((i) => i.kind === 'flush')).toBe(false);
    expect(scoreShow(cs('2H 4H 6H 8H'), c('KH'), true).items.find((i) => i.kind === 'flush')!.pts).toBe(5);
  });
  it('his nobs: the Jack in hand of the starter suit, not the starter itself', () => {
    expect(scoreShow(cs('JH 2C 4S 9D'), c('KH')).items.some((i) => i.kind === 'nobs')).toBe(true);
    expect(scoreShow(cs('JH 2C 4S 9D'), c('KS')).items.some((i) => i.kind === 'nobs')).toBe(false);
    expect(scoreShow(cs('QH 2C 4S 9D'), c('JH')).items.some((i) => i.kind === 'nobs')).toBe(false);
  });
  it('a nothing hand ("nineteen")', () => {
    expect(show('2H 4D 6S 8C', 'KD').total).toBe(0);
  });
});

/** A fast independent scorer for the exhaustive check, written differently from scoreShow. */
function fastScore(r: number[], s: number[], starterIdx: number): number {
  // r: ranks 1..13, s: suits 0..3, five cards, starterIdx = which is the starter
  let pts = 0;
  const v = r.map((x) => (x > 10 ? 10 : x));
  // fifteens via subset sums
  for (let m = 1; m < 32; m++) {
    let t = 0;
    for (let i = 0; i < 5; i++) if (m & (1 << i)) t += v[i];
    if (t === 15) pts += 2;
  }
  for (let i = 0; i < 5; i++) for (let j = i + 1; j < 5; j++) if (r[i] === r[j]) pts += 2;
  const cnt = new Array(15).fill(0);
  for (const x of r) cnt[x]++;
  // runs: try lengths 5,4,3 over all windows
  let found = false;
  for (let len = 5; len >= 3 && !found; len--) {
    for (let lo = 1; lo + len - 1 <= 13; lo++) {
      let mult = 1;
      for (let k = lo; k < lo + len; k++) mult *= cnt[k];
      if (mult) { pts += mult * len; found = true; }
    }
  }
  const hand = [0, 1, 2, 3, 4].filter((i) => i !== starterIdx);
  if (hand.every((i) => s[i] === s[hand[0]])) pts += s[starterIdx] === s[hand[0]] ? 5 : 4;
  if (hand.some((i) => r[i] === 11 && s[i] === s[starterIdx])) pts += 1;
  return pts;
}

describe('the show: exhaustive', () => {
  const deck = makeDeck();
  const SU: Suit[] = ['S', 'H', 'D', 'C'];
  it('the fast checker agrees with scoreShow on 20,000 random hands', () => {
    const rng = mulberry32(99);
    for (let n = 0; n < 20000; n++) {
      const pick: Card[] = [];
      const pool = deck.slice();
      for (let k = 0; k < 5; k++) pick.push(pool.splice(Math.floor(rng() * pool.length), 1)[0]);
      const want = scoreShow(pick.slice(0, 4), pick[4]).total;
      expect(fastScore(pick.map((x) => x.rank), pick.map((x) => SU.indexOf(x.suit as Suit)), 4)).toBe(want);
    }
  });
  it('over all 12,994,800 hands: max 29, impossible scores 19, 25, 26, 27, and the known counts', () => {
    const dist = new Array(30).fill(0);
    const R = deck.map((x) => x.rank), S = deck.map((x) => SU.indexOf(x.suit as Suit));
    const r = [0, 0, 0, 0, 0], s = [0, 0, 0, 0, 0];
    for (let a = 0; a < 52; a++) for (let b = a + 1; b < 52; b++) for (let c2 = b + 1; c2 < 52; c2++) for (let d = c2 + 1; d < 52; d++) for (let e = d + 1; e < 52; e++) {
      const ix = [a, b, c2, d, e];
      for (let i = 0; i < 5; i++) { r[i] = R[ix[i]]; s[i] = S[ix[i]]; }
      for (let st = 0; st < 5; st++) dist[fastScore(r, s, st)]++;
    }
    expect(dist.reduce((x, y) => x + y, 0)).toBe(12994800);
    expect(dist[29]).toBe(4);
    expect(dist[28]).toBe(76);
    expect(dist[24]).toBe(3680);
    expect(dist[0]).toBe(1009008);
    for (const k of [19, 25, 26, 27]) expect(dist[k]).toBe(0);
  }, 120000);
});

describe('pegging', () => {
  const peg = (s: string) => pegPoints(cs(s));
  it('fifteen and thirty-one', () => {
    expect(peg('7H 8D')).toBe(2);
    expect(peg('KH QD AS')).toBe(0);
    expect(peg('KH QD AS 10C')).toBe(2); // 31
    expect(pegItems(cs('KH QD AS 10C'))[0].kind).toBe('thirtyone');
  });
  it('pairs, pair royal, double pair royal', () => {
    expect(peg('4H 4D')).toBe(2);
    expect(peg('4H 4D 4S')).toBe(6);
    expect(peg('4H 4D 4S 4C')).toBe(12);
    expect(peg('4H 5D 4S')).toBe(0); // not adjacent
  });
  it('a pair of fives makes fifteen... no, ten. A third five makes fifteen and three of a kind', () => {
    expect(peg('5H 5D')).toBe(2);
    expect(peg('5H 5D 5S')).toBe(6 + 2);
  });
  it('runs in any order, broken by a stranger', () => {
    expect(peg('4H 6D 5S')).toBe(3 + 2); // run of 3 and fifteen
    expect(peg('2H 4D 3S')).toBe(3);
    expect(peg('2H 4D 3S 5C')).toBe(4);
    expect(peg('2H 4D 3S 5C AD')).toBe(5 + 2); // run of 5, count 15
    expect(peg('2H 4D 4S 3C')).toBe(0); // 4 4 3 is no run; 2 4 4 3 has a duplicate
    expect(peg('3H 2D 3S 4C')).toBe(3); // 2 3 4 at the tail
    expect(peg('9H 10D JS QC')).toBe(4);
  });
  it('no run when a duplicate sits inside the tail', () => {
    expect(peg('5H 6D 6S 7C')).toBe(0);
  });
});
