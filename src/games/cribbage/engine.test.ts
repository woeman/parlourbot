import { describe, expect, it } from 'vitest';
import { makeCard } from '@/cards/deck';
import type { Card, Rank, Suit } from '@/cards/types';
import { mulberry32 } from '@/core/rng';
import {
  apply, cribbageEngine, isLegal, legalMoves, newGame, nextHand, skunkLevel, toMove, trueShowScore, viewFor,
  type CribState,
} from './engine';
import { chooseDiscard, chooseMove, handEV, type CribLevel } from './bot';
import { TUTORIAL_DEAL } from './tutorialDeal';

const c = (id: string): Card => {
  const suit = id.slice(-1) as Suit;
  const r = id.slice(0, -1);
  const rank = (r === 'A' ? 1 : r === 'J' ? 11 : r === 'Q' ? 12 : r === 'K' ? 13 : Number(r)) as Rank;
  return makeCard(rank, suit);
};
const cs = (s: string) => s.split(' ').map(c);

/** A state in the play phase: dealer 1, you (0) lead. */
function playing(h0: string, h1: string, starter = 'KD', extra: Partial<CribState> = {}): CribState {
  const s = newGame(1, { dealer: 1 });
  return {
    ...s, phase: 'play', hands: [cs(h0), cs(h1)], kept: [cs(h0), cs(h1)], crib: cs('2S 3S 4S 6S'), starter: c(starter),
    discards: [cs('2S 3S'), cs('4S 6S')], turn: 0, ...extra,
  };
}
const play = (s: CribState, id: string) => apply(s, { t: 'play', card: id });

describe('dealing and discarding', () => {
  it('deals six each and leaves forty in the pack', () => {
    const s = newGame(5);
    expect(s.hands[0]).toHaveLength(6);
    expect(s.hands[1]).toHaveLength(6);
    expect(s.pack).toHaveLength(40);
    const ids = new Set([...s.hands[0], ...s.hands[1], ...s.pack].map((x) => x.id));
    expect(ids.size).toBe(52);
  });
  it('both players throw two; the crib belongs to the dealer and has four cards', () => {
    let s = newGame(5, { dealer: 1 });
    expect(toMove(s)).toBe(0);
    expect(legalMoves(s)).toHaveLength(15);
    s = apply(s, { t: 'discard', cards: [s.hands[0][0].id, s.hands[0][1].id] });
    expect(toMove(s)).toBe(1);
    s = apply(s, { t: 'discard', cards: [s.hands[1][0].id, s.hands[1][1].id] });
    expect(s.phase).toBe('cut');
    expect(s.crib).toHaveLength(4);
    expect(s.kept[0]).toHaveLength(4);
    expect(toMove(s)).toBe(0); // the non-dealer cuts
  });
  it('his heels: a Jack turned as the starter gives the dealer 2', () => {
    let s = newGame(5, { dealer: 1 });
    s = apply(s, { t: 'discard', cards: [s.hands[0][0].id, s.hands[0][1].id] });
    s = apply(s, { t: 'discard', cards: [s.hands[1][0].id, s.hands[1][1].id] });
    const at = s.pack.findIndex((x) => x.rank === 11);
    s = apply(s, { t: 'cut', at });
    expect(s.starter!.rank).toBe(11);
    expect(s.scores).toEqual([0, 2]);
    expect(s.events[0].items[0].kind).toBe('heels');
    expect(s.turn).toBe(0); // the non-dealer leads
  });
});

describe('the play', () => {
  it('fifteen pegs two, pairs and runs peg as they come', () => {
    let s = playing('7H 4D 9S 2C', '8D 4S 3C KH');
    s = play(s, '7H');
    s = play(s, '8D');
    expect(s.scores).toEqual([0, 2]);
    expect(s.count).toBe(15);
    s = play(s, '4D'); // 19
    s = play(s, '4S'); // pair, 23
    expect(s.scores).toEqual([0, 4]);
  });
  it('go: the other player keeps playing, then pegs one for last', () => {
    // count to 25 then you cannot play a 9 or 7; dealer plays 3 and 2 -> 30, last for 1
    let s = playing('KH 9S 9D 9C', 'QD 5S 3C 2D');
    s = play(s, 'KH'); // 10
    s = play(s, 'QD'); // 20
    s = play(s, '9S'); // 29
    // dealer can play 2 (31)
    expect(s.turn).toBe(1);
    s = play(s, '2D'); // 31 for 2
    expect(s.scores).toEqual([0, 2]);
    expect(s.count).toBe(0);
    expect(s.turn).toBe(0); // the opponent of the last player leads
  });
  it('a go point when neither can play under 31', () => {
    let s = playing('KH 9S 9D 8C', 'QD 5S 7C AD');
    s = play(s, 'KH'); // 10
    s = play(s, 'QD'); // 20
    s = play(s, '9S'); // 29: dealer has 5,7,A -> A makes 30
    s = play(s, 'AD'); // 30: you can't (9,8), dealer can't (5,7): last for 1 to dealer
    expect(s.scores).toEqual([0, 1]);
    expect(s.count).toBe(0);
    expect(s.turn).toBe(0);
    expect(s.events[s.events.length - 1].items[0].kind).toBe('go');
  });
  it('the player who said go is skipped while the other plays on and pegs', () => {
    let s = playing('KH KS 3D 3C', 'QD 9S 2C 2D');
    s = play(s, 'KH'); // 10
    s = play(s, 'QD'); // 20
    s = play(s, 'KS'); // 30
    // dealer has 9,2,2: cannot play (32). You have 3,3: cannot. Last for you.
    expect(s.scores).toEqual([1, 0]);
    expect(s.turn).toBe(1);
    s = play(s, '9S'); // 9
    s = play(s, '3D'); // 12
    s = play(s, '2C'); // 14
    s = play(s, '3C'); // 17
    s = play(s, '2D'); // 19, last card
    expect(s.scores).toEqual([1, 1]);
    expect(s.phase).toBe('show');
  });
  it('one for last card ends the play and starts the show', () => {
    let s = playing('AH', 'AD', 'KD');
    s = { ...s, kept: [cs('AH 2H 3H 4H'), cs('AD 2D 3D 4D')] };
    s = play(s, 'AH');
    s = play(s, 'AD'); // pair 2 + last 1
    expect(s.scores).toEqual([0, 3]);
    expect(s.phase).toBe('show');
    expect(toMove(s)).toBe(0); // the non-dealer counts first
  });
  it('cards that would pass 31 are not legal', () => {
    const s = playing('KH 5S', 'QD 9C', 'KD', { count: 27, seq: cs('KC 10C 7C') });
    expect(isLegal(s, { t: 'play', card: 'KH' })).toBe(false);
  });
});

describe('the show and muggins', () => {
  function atShow(muggins: boolean): CribState {
    let s = playing('5H', '9C', '5S');
    s = { ...s, muggins, kept: [cs('5H 5D JS 10C'), cs('9C 9D 2H 3H')], crib: cs('AC 2C 3C 4C') };
    s = play(s, '5H');
    s = play(s, '9C');
    return s;
  }
  it('counts non-dealer, dealer, then crib, with the starter in each', () => {
    let s = atShow(false);
    const before = s.scores.slice();
    expect(s.phase).toBe('show');
    // you: 5 5 J 10 + 5S: fifteens 5+10 x3, 5+J x3, 5+5+5 = 14, three of a kind 6, nobs (JS with 5S): 21
    expect(trueShowScore(s)).toBe(21);
    s = apply(s, { t: 'count', claim: 21 });
    expect(s.scores[0] - before[0]).toBe(21);
    expect(toMove(s)).toBe(1);
    s = apply(s, { t: 'count', claim: trueShowScore(s) });
    expect(s.showStep).toBe(2);
    // crib: A 2 3 4 clubs + 5S: run of 5, fifteen, no flush in the crib unless the starter matches
    expect(trueShowScore(s)).toBe(7);
    s = apply(s, { t: 'count', claim: 7 });
    expect(s.phase).toBe('handOver');
  });
  it('an overclaim is corrected; an undercount loses the rest', () => {
    let s = atShow(false);
    const t = trueShowScore(s);
    const a = apply(s, { t: 'count', claim: 29 });
    expect(a.scores[0] - s.scores[0]).toBe(t);
    const b = apply(s, { t: 'count', claim: t - 4 });
    expect(b.scores[0] - s.scores[0]).toBe(t - 4);
    expect(b.scores[1]).toBe(s.scores[1]);
    s = atShow(true);
    const m = apply(s, { t: 'count', claim: t - 4 });
    expect(m.scores[1] - s.scores[1]).toBe(4);
    expect(m.events[m.events.length - 1].muggins).toBe(true);
  });
  it('the game ends the moment someone reaches 121, even mid-show', () => {
    let s = atShow(false);
    s = { ...s, scores: [110, 50] };
    s = apply(s, { t: 'count', claim: 21 });
    expect(s.phase).toBe('gameOver');
    expect(s.winner).toBe(0);
    expect(s.scores[0]).toBe(121);
    expect(skunkLevel(s)).toBe(2);
    expect(skunkLevel({ ...s, scores: [121, 75] })).toBe(1);
    expect(skunkLevel({ ...s, scores: [121, 95] })).toBe(0);
  });
  it('the game ends mid-play too', () => {
    let s = playing('7H 4D', '8D 4S', 'KD', { scores: [10, 120] });
    s = play(s, '7H');
    s = play(s, '8D');
    expect(s.phase).toBe('gameOver');
    expect(s.winner).toBe(1);
  });
  it('the next hand passes the deal and keeps the scores', () => {
    let s = atShow(false);
    while (s.phase === 'show') s = apply(s, { t: 'count', claim: trueShowScore(s) });
    const n = nextHand(s);
    expect(n.dealer).toBe(0);
    expect(n.scores).toEqual(s.scores);
    expect(n.phase).toBe('discard');
    expect(n.history).toHaveLength(1);
  });
});

describe('hidden information', () => {
  it('a view hides the other hand, the crib and the pack', () => {
    let s = newGame(9, { dealer: 0 });
    s = apply(s, { t: 'discard', cards: [s.hands[0][0].id, s.hands[0][1].id] });
    s = apply(s, { t: 'discard', cards: [s.hands[1][0].id, s.hands[1][1].id] });
    const v = viewFor(s, 1);
    expect(v.hands[0].every((x) => x.id === '?')).toBe(true);
    expect(v.crib.every((x) => x.id === '?')).toBe(true);
    expect(v.pack.every((x) => x.id === '?')).toBe(true);
    expect(v.discards[1]!.every((x) => x.id !== '?')).toBe(true);
    expect(v.seed).toBe(0);
  });
});

describe('bots', () => {
  it('handEV of 5 5 5 J is huge and of 2 4 6 8 off-suit is small', () => {
    const seen = new Set(cs('5H 5D 5C JS KH QH').map((x) => x.id));
    expect(handEV(cs('5H 5D 5C JS'), seen)).toBeGreaterThan(15);
    expect(handEV(cs('2H 4D 6S 8C'), new Set(cs('2H 4D 6S 8C KH QH').map((x) => x.id)))).toBeLessThan(5);
  });
  it('the expert keeps the fives and keeps them out of the opponent\'s crib', () => {
    const h = cs('5H 5D 10S JC 2H 9D');
    const d = chooseDiscard(h, false, 'expert', mulberry32(1));
    expect(d.toss.some((x) => x.rank === 5)).toBe(false);
  });
  it('full games between bots finish legally; better bots win more', () => {
    const play1 = (a: CribLevel, b: CribLevel, seed: number) => {
      const rng = mulberry32(seed);
      let s = newGame(seed);
      let guard = 0;
      while (s.phase !== 'gameOver' && guard++ < 2000) {
        if (s.phase === 'handOver') { s = nextHand(s); continue; }
        const seat = toMove(s);
        const m = chooseMove(viewFor(s, seat), seat, seat === 0 ? a : b, rng);
        expect(isLegal(s, m)).toBe(true);
        s = apply(s, m);
      }
      expect(s.phase).toBe('gameOver');
      return s.winner;
    };
    let wins = 0;
    const N = 24;
    for (let i = 0; i < N; i++) wins += play1('regular', 'beginner', 100 + i) === 0 ? 1 : 0;
    expect(wins).toBeGreaterThanOrEqual(N * 0.6);
  }, 60000);
  it('the MatchEngine interface works', () => {
    const s = cribbageEngine.init({}, 3);
    expect(cribbageEngine.toMove(s)).toBe(0);
    expect(cribbageEngine.isOver(s)).toBe(false);
  });
  it('the tutorial deal is complete and distinct', () => {
    const ids = [...TUTORIAL_DEAL.hands.flat(), ...TUTORIAL_DEAL.pack].map((x) => x.id);
    expect(ids).toHaveLength(52);
    expect(new Set(ids).size).toBe(52);
  });
});
