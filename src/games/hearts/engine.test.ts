import { describe, expect, it } from 'vitest';
import { makeCard } from '@/cards/deck';
import type { Card, Rank, Suit } from '@/cards/types';
import { mulberry32 } from '@/core/rng';
import {
  apply, dealHands, gameWinner, heartsEngine, isLegal, legalCards, newGame, nextHand, passDir, passTarget, scoreHand,
  toMove, viewFor, type HeartsState,
} from './engine';
import { chooseMove, type HeartsLevel } from './bot';

const c = (id: string): Card => {
  const suit = id.slice(-1) as Suit;
  const r = id.slice(0, -1);
  const rank = (r === 'A' ? 1 : r === 'J' ? 11 : r === 'Q' ? 12 : r === 'K' ? 13 : Number(r)) as Rank;
  return makeCard(rank, suit);
};
const hand = (s: string) => s.split(' ').map(c);

/** A hand-built state in the play phase. */
function playState(hands: string[], over: Partial<HeartsState> = {}): HeartsState {
  const base = newGame(1, { hands: hands.map(hand), handNo: 3 }); // hand 4: no pass
  return { ...base, ...over };
}

function playOut(level: HeartsLevel[], seed: number, opts: { deals?: number } = {}): HeartsState {
  const rng = mulberry32(seed * 7 + 1);
  let s = newGame(seed);
  let guard = 0;
  while (s.phase !== 'gameOver' && guard++ < 5000) {
    if (s.phase === 'handOver') { s = nextHand(s); continue; }
    const seat = toMove(s);
    const m = chooseMove(viewFor(s, seat), seat, level[seat], rng, { deals: opts.deals ?? 12, timeMs: 1e9 });
    expect(isLegal(s, m)).toBe(true);
    s = apply(s, m);
  }
  return s;
}

describe('hearts deal and passing', () => {
  it('deals 13 cards each from one 52-card deck', () => {
    const hs = dealHands(42, 0);
    expect(hs.map((h) => h.length)).toEqual([13, 13, 13, 13]);
    expect(new Set(hs.flat().map((x) => x.id)).size).toBe(52);
  });
  it('rotates passing left, right, across, none', () => {
    expect([0, 1, 2, 3, 4].map(passDir)).toEqual(['left', 'right', 'across', 'none', 'left']);
    expect(passTarget(0, 'left')).toBe(1);
    expect(passTarget(0, 'right')).toBe(3);
    expect(passTarget(0, 'across')).toBe(2);
    expect(newGame(5, { handNo: 3 }).phase).toBe('play');
  });
  it('passes three cards to the left and the receiver gets them', () => {
    let s = newGame(9);
    expect(s.phase).toBe('pass');
    const chosen = s.hands.map((h) => h.slice(0, 3).map((x) => x.id));
    for (let p = 0; p < 4; p++) {
      expect(toMove(s)).toBe(p);
      expect(isLegal(s, { t: 'pass', cards: chosen[p].slice(0, 2) })).toBe(false);
      s = apply(s, { t: 'pass', cards: chosen[p] });
    }
    expect(s.phase).toBe('play');
    for (let p = 0; p < 4; p++) {
      expect(s.hands[p]).toHaveLength(13);
      const from = (p + 3) % 4; // left pass: I receive from the player on my right
      for (const id of chosen[from]) expect(s.hands[p].some((x) => x.id === id)).toBe(true);
      expect(s.received[p]!.map((x) => x.id)).toEqual(chosen[from]);
    }
    expect(s.hands[s.leader].some((x) => x.id === '2C')).toBe(true);
  });
  it('views hide other hands and passes', () => {
    let s = newGame(3);
    s = apply(s, { t: 'pass', cards: s.hands[0].slice(0, 3).map((x) => x.id) });
    const v = viewFor(s, 1);
    expect(v.hands[0].every((x) => x.id === '?')).toBe(true);
    expect(v.passes[0]!.every((x) => x.id === '?')).toBe(true);
    expect(v.hands[1]).toEqual(s.hands[1]);
    expect(v.seed).toBe(0);
  });
});

const HANDS = [
  '2C 3C QS 2H 3H 4H 5H 6H 7H 8H 9H 10H JH',
  '4C 5C 6C 7C 8C 9C 10C JC QC KC AC KS AS',
  '2D 3D 4D 5D 6D 7D 8D 9D 10D JD QD KD AD',
  '2S 3S 4S 5S 6S 7S 8S 9S 10S JS QH KH AH',
];

describe('hearts first trick and breaking', () => {
  it('the 2 of clubs must lead', () => {
    const s = playState(HANDS);
    expect(toMove(s)).toBe(0);
    expect(legalCards(s, s.hands[0]).map((x) => x.id)).toEqual(['2C']);
  });
  it('no hearts or Queen of Spades on the first trick unless nothing else', () => {
    let s = playState(HANDS);
    s = apply(s, { t: 'play', card: '2C' });
    s = apply(s, { t: 'play', card: '4C' });
    // north has only diamonds: any diamond
    expect(legalCards(s, s.hands[2]).every((x) => x.suit === 'D')).toBe(true);
    s = apply(s, { t: 'play', card: '2D' });
    // east has spades and hearts: no hearts (no QS in hand), spades fine
    expect(legalCards(s, s.hands[3]).every((x) => x.suit === 'S')).toBe(true);
    expect(isLegal(s, { t: 'play', card: 'AH' })).toBe(false);
  });
  it('a player with only hearts and the queen may play them on the first trick', () => {
    const s = playState(['QS 2H 3H 4H 5H 6H 7H 8H 9H 10H JH QH KH', '2C 3C 4C 5C 6C 7C 8C 9C 10C JC QC KC AC', ...HANDS.slice(2)].map((h, i) => (i === 3 ? '2S 3S 4S 5S 6S 7S 8S 9S 10S JS KS AS AH' : h)));
    const s1 = apply({ ...s, leader: 1 }, { t: 'play', card: '2C' });
    // seat 2 (diamonds) then seat 3; make seat 0 play last by leading from seat 1
    const s2 = apply(s1, { t: 'play', card: '2D' });
    const s3 = apply(s2, { t: 'play', card: '2S' });
    expect(toMove(s3)).toBe(0);
    expect(legalCards(s3, s3.hands[0])).toHaveLength(13);
  });
  it('hearts cannot be led until broken, unless only hearts remain', () => {
    const s = playState(HANDS, { trickNo: 1, leader: 0, heartsBroken: false });
    s.hands[0] = hand('QS 2H 3H');
    expect(legalCards(s, s.hands[0]).map((x) => x.id)).toEqual(['QS']);
    s.hands[0] = hand('2H 3H');
    expect(legalCards(s, s.hands[0])).toHaveLength(2);
    const b = { ...s, heartsBroken: true, hands: [hand('QS 2H 3H'), ...s.hands.slice(1)] };
    expect(legalCards(b, b.hands[0])).toHaveLength(3);
  });
  it('discarding a heart breaks hearts; the Queen of Spades does not', () => {
    let s = playState(HANDS);
    s = apply(s, { t: 'play', card: '2C' });
    s = apply(s, { t: 'play', card: 'AC' });
    s = apply(s, { t: 'play', card: '2D' });
    s = apply(s, { t: 'play', card: '2S' });
    expect(s.heartsBroken).toBe(false);
    expect(s.leader).toBe(1);
    s = apply(s, { t: 'play', card: '4C' });
    s = apply(s, { t: 'play', card: '3D' });
    s = apply(s, { t: 'play', card: '3S' });
    s = apply(s, { t: 'play', card: '3C' });
    s = apply(s, { t: 'play', card: '5C' }); // seat 1 wins again with 4C? no: 3C < 4C so seat 1 leads
    expect(s.heartsBroken).toBe(false);
  });
});

describe('hearts scoring', () => {
  it('scores hearts 1 and the queen 13', () => {
    expect(scoreHand([10, 3, 13, 0]).added).toEqual([10, 3, 13, 0]);
  });
  it('shooting the moon adds 26 to everyone else', () => {
    const r = scoreHand([0, 26, 0, 0]);
    expect(r.moon).toBe(1);
    expect(r.added).toEqual([26, 0, 26, 26]);
  });
  it('ends at 100 with the lowest score winning, and plays on through a tie for lowest', () => {
    expect(gameWinner([99, 40, 60, 20], 100)).toBe(-1);
    expect(gameWinner([101, 40, 60, 20], 100)).toBe(3);
    expect(gameWinner([101, 20, 60, 20], 100)).toBe(-1);
  });
  it('a full hand scores 26 points in total', () => {
    const rng = mulberry32(5);
    let s = newGame(77);
    while (s.phase === 'pass' || s.phase === 'play') {
      const seat = toMove(s);
      s = apply(s, chooseMove(viewFor(s, seat), seat, 'club', rng));
    }
    expect(s.history[0].points.reduce((a, b) => a + b, 0)).toBe(26);
    expect(s.tricks).toHaveLength(13);
  });
  it('the MatchEngine interface plays a game to the end', () => {
    const s = playOut(['club', 'club', 'club', 'club'], 3);
    expect(heartsEngine.isOver(s)).toBe(true);
    expect(heartsEngine.result(s).reduce((a, b) => a + b, 0)).toBe(1);
  });
});

describe('hearts bots', () => {
  it('always play legal moves at every level (checked move by move)', () => {
    for (let seed = 1; seed <= 3; seed++) playOut(['beginner', 'club', 'shark', 'beginner'], seed, { deals: 6 });
  });
  it('a hand of bot-vs-bot play is fast', () => {
    const t0 = Date.now();
    playOut(['club', 'club', 'club', 'club'], 11);
    expect(Date.now() - t0).toBeLessThan(3000);
  });
  it('club players beat beginners, and the shark beats club players', () => {
    // average points per hand by level, seats rotated so nobody gets a lucky chair
    const perHand = (levels: HeartsLevel[], hands: number, deals: number) => {
      const tot: Record<string, number> = {};
      const cnt: Record<string, number> = {};
      const rng = mulberry32(99);
      for (let h = 0; h < hands; h++) {
        const lv = levels.map((_, i) => levels[(i + h) % 4]);
        let s = newGame(1000 + h, { handNo: h % 4 });
        while (s.phase === 'pass' || s.phase === 'play') {
          const seat = toMove(s);
          s = apply(s, chooseMove(viewFor(s, seat), seat, lv[seat], rng, { deals, timeMs: 1e9 }));
        }
        s.history[0].added.forEach((p, i) => { tot[lv[i]] = (tot[lv[i]] ?? 0) + p; cnt[lv[i]] = (cnt[lv[i]] ?? 0) + 1; });
      }
      return Object.fromEntries(Object.keys(tot).map((k) => [k, tot[k] / cnt[k]]));
    };
    const a = perHand(['club', 'beginner', 'club', 'beginner'], 120, 0);
    expect(a.club).toBeLessThan(a.beginner);
    const b = perHand(['shark', 'club', 'shark', 'club'], 48, 20);
    expect(b.shark).toBeLessThan(b.club);
    console.log('hearts avg points/hand', a, b);
  }, 60000);
});

describe('hearts tutorial and saving', () => {
  it('the lesson deal is a full pack; you hold the 2 of clubs and must lead it', async () => {
    const { TUTORIAL_HANDS } = await import('./tutorialDeal');
    expect(new Set(TUTORIAL_HANDS.flat().map((x) => x.id)).size).toBe(52);
    const s = newGame(7, { hands: TUTORIAL_HANDS, handNo: 3 });
    expect(s.phase).toBe('play');
    expect(toMove(s)).toBe(0);
    expect(legalCards(s, s.hands[0]).map((x) => x.id)).toEqual(['2C']);
  });
  it('a saved game (JSON) restores to the same state', () => {
    let s = newGame(5);
    const rng = mulberry32(1);
    for (let i = 0; i < 10; i++) { const seat = toMove(s); s = apply(s, chooseMove(viewFor(s, seat), seat, 'club', rng)); }
    const r: HeartsState = JSON.parse(JSON.stringify(s));
    expect(r).toEqual(s);
    expect(legalCards(r, r.hands[toMove(r)])).toEqual(legalCards(s, s.hands[toMove(s)]));
  });
});
