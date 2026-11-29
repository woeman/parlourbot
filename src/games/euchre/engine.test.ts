import { describe, expect, it } from 'vitest';
import { makeCard } from '@/cards/deck';
import type { Card, Rank, Suit } from '@/cards/types';
import { mulberry32 } from '@/core/rng';
import {
  apply, effSuit, euchreEngine, isLegal, legalCards, legalMoves, makeEuchreDeck, newGame, nextHand, power, scoreHand,
  toMove, trickWinner, viewFor, type EuchreMove, type EuchreState, type Play,
} from './engine';
import { chooseMove, dealerDiscard, engineLegalIds, estimate, simLegalIds, type EuchreLevel } from './bot';
import { TUTORIAL_DEAL } from './tutorialDeal';

const c = (id: string): Card => {
  const suit = id.slice(-1) as Suit;
  const r = id.slice(0, -1);
  const rank = (r === 'A' ? 1 : r === 'J' ? 11 : r === 'Q' ? 12 : r === 'K' ? 13 : Number(r)) as Rank;
  return makeCard(rank, suit);
};
const cs = (s: string) => s.split(' ').map(c);
const plays = (s: string, first = 0): Play[] => cs(s).map((card, i) => ({ seat: (first + i) % 4, card }));

function playing(trump: Suit, maker: number, hands: string[], extra: Partial<EuchreState> = {}): EuchreState {
  const s = newGame(1, { dealer: 3 });
  return { ...s, phase: 'play', trump, maker, hands: hands.map(cs), leader: 0, turn: 0, ...extra };
}

describe('the deck and ranking', () => {
  it('has 24 cards, nine to ace', () => {
    const d = makeEuchreDeck();
    expect(d).toHaveLength(24);
    expect(new Set(d.map((x) => x.rank))).toEqual(new Set([1, 9, 10, 11, 12, 13]));
  });
  it('right bower, left bower, then A K Q 10 9 of trumps', () => {
    const order = cs('JH JD AH KH QH 10H 9H').map((x) => power(x, 'H'));
    expect([...order].sort((a, b) => b - a)).toEqual(order);
  });
  it('the left bower belongs to trumps, and its own suit has no jack', () => {
    expect(effSuit(c('JD'), 'H')).toBe('H');
    expect(effSuit(c('JD'), 'S')).toBe('D');
    expect(effSuit(c('JC'), 'S')).toBe('S');
  });
  it('trick winner: highest trump, else highest of the suit led', () => {
    expect(trickWinner(plays('AS KS 9S QS'), 'H')).toBe(0);
    expect(trickWinner(plays('AS 9H KS QS'), 'H')).toBe(1);
    expect(trickWinner(plays('AS JD AH QS'), 'H')).toBe(1); // left bower beats the ace
    expect(trickWinner(plays('AD JD KD QD'), 'H')).toBe(1); // led diamonds, but JD is a heart: it trumps
    expect(trickWinner(plays('9C AD KD QD'), 'S')).toBe(0);
  });
});

describe('bidding', () => {
  it('first round: pass round the table, then the second round starts left of the dealer', () => {
    let s = newGame(3, { dealer: 3 });
    expect(toMove(s)).toBe(0);
    for (let i = 0; i < 4; i++) s = apply(s, { t: 'pass' });
    expect(s.phase).toBe('bid2');
    expect(toMove(s)).toBe(0);
    expect(isLegal(s, { t: 'name', suit: s.upcard.suit as Suit })).toBe(false); // the turned-down suit can't be named
  });
  it('ordering up gives the dealer the card; the dealer discards one', () => {
    let s = newGame(3, { dealer: 3 });
    const up = s.upcard;
    s = apply(s, { t: 'order' });
    expect(s.phase).toBe('discard');
    expect(toMove(s)).toBe(3);
    expect(s.hands[3]).toHaveLength(6);
    expect(s.hands[3].some((x) => x.id === up.id)).toBe(true);
    s = apply(s, { t: 'discard', card: s.hands[3][0].id });
    expect(s.hands[3]).toHaveLength(5);
    expect(s.phase).toBe('play');
    expect(s.trump).toBe(up.suit);
    expect(s.maker).toBe(0);
    expect(toMove(s)).toBe(0); // left of the dealer leads
  });
  it('all pass twice: thrown in, the deal moves on, nobody scores', () => {
    let s = newGame(3, { dealer: 3 });
    for (let i = 0; i < 8; i++) s = apply(s, { t: 'pass' });
    expect(s.phase).toBe('handOver');
    expect(s.scores).toEqual([0, 0]);
    const n = nextHand(s);
    expect(n.dealer).toBe(0);
    expect(n.phase).toBe('bid1');
  });
  it('stick the dealer: the dealer may not pass in the second round', () => {
    let s = newGame(3, { dealer: 3, stick: true });
    for (let i = 0; i < 7; i++) s = apply(s, { t: 'pass' });
    expect(toMove(s)).toBe(3);
    expect(isLegal(s, { t: 'pass' })).toBe(false);
    expect(legalMoves(s).every((m) => m.t === 'name')).toBe(true);
  });
  it('going alone: partner sits out, three play, the lead is left of the dealer (skipping the sleeper)', () => {
    let s = newGame(3, { dealer: 3 });
    s = apply(s, { t: 'pass' }); // seat 0
    s = apply(s, { t: 'order', alone: true }); // seat 1, partner 3 = the dealer, sits out
    expect(s.out).toBe(3);
    expect(s.phase).toBe('play'); // the dealer sits out, so the card is not taken up
    expect(s.upTaken).toBe(false);
    expect(toMove(s)).toBe(0);
    s = apply(s, { t: 'play', card: s.hands[0][0].id });
    expect(toMove(s)).toBe(1);
  });
  it('a lone hand whose partner would lead: the next seat leads', () => {
    let s = newGame(3, { dealer: 3 });
    s = apply(s, { t: 'pass' }); s = apply(s, { t: 'pass' });
    s = apply(s, { t: 'order', alone: true }); // seat 2 alone: seat 0 sits out
    expect(s.out).toBe(0);
    s = apply(s, { t: 'discard', card: s.hands[3][0].id });
    expect(toMove(s)).toBe(1);
  });
});

describe('play', () => {
  it('must follow the effective suit; the left bower follows trumps, not its own suit', () => {
    const s = playing('H', 0, ['9H QS JD AC 10C', 'AS', 'KS', 'QS'], { trick: plays('KD', 1).map((p) => ({ ...p, seat: 3 })), leader: 3, turn: 0 });
    // diamonds led: JD is a heart now, so you have no diamond: anything goes
    expect(legalCards(s, s.hands[0]).map((x) => x.id).sort()).toEqual(['10C', '9H', 'AC', 'JD', 'QS'].sort());
    const s2 = { ...s, trick: [{ seat: 3, card: c('AH') }] };
    expect(legalCards(s2, s2.hands[0]).map((x) => x.id).sort()).toEqual(['9H', 'JD']);
  });
  it('the simulator agrees with the engine on legal cards', () => {
    const rng = mulberry32(5);
    for (let g = 0; g < 40; g++) {
      let s = newGame(g, { dealer: g % 4 });
      let guard = 0;
      while (s.phase !== 'handOver' && s.phase !== 'gameOver' && guard++ < 100) {
        const seat = toMove(s);
        if (s.phase === 'play') expect(simLegalIds(viewFor(s, seat), seat)).toEqual(engineLegalIds(s, seat));
        s = apply(s, chooseMove(viewFor(s, seat), seat, 'club', rng));
      }
    }
  });
});

describe('scoring', () => {
  it('makers 3 or 4: 1; march: 2; alone march: 4; euchred: 2 to the defenders', () => {
    expect(scoreHand(0, 3, false).points).toEqual([1, 0]);
    expect(scoreHand(0, 4, true).points).toEqual([1, 0]);
    expect(scoreHand(1, 5, false).points).toEqual([0, 2]);
    expect(scoreHand(1, 5, true).points).toEqual([0, 4]);
    expect(scoreHand(0, 2, false).points).toEqual([0, 2]);
    expect(scoreHand(0, 0, true).points).toEqual([0, 2]);
    expect(scoreHand(0, 2, false).euchred).toBe(true);
  });
  it('a full hand scores and the game ends at 10', () => {
    let s = playing('S', 0, ['JS JC AS KS QS', '9H 10H QH KH AH', '9D 10D QD KD AD', '9C 10C QC KC AC'], { scores: [8, 3] });
    let guard = 0;
    while (s.phase === 'play' && guard++ < 30) s = apply(s, { t: 'play', card: legalCards(s, s.hands[toMove(s)])[0].id });
    expect(s.history[s.history.length - 1].tricks[0]).toBe(5);
    expect(s.scores).toEqual([10, 3]);
    expect(s.phase).toBe('gameOver');
    expect(s.winner).toBe(0);
    expect(euchreEngine.result(s)).toEqual([1, 0, 1, 0]);
  });
});

describe('hidden information', () => {
  it('views hide the other hands, the kitty and the buried card', () => {
    let s = newGame(8, { dealer: 3 });
    s = apply(s, { t: 'order' });
    s = apply(s, { t: 'discard', card: s.hands[3][0].id });
    const v = viewFor(s, 0);
    expect(v.hands[1].every((x) => x.id === '?')).toBe(true);
    expect(v.kitty.every((x) => x.id === '?')).toBe(true);
    expect(v.buried!.id).toBe('?');
    expect(viewFor(s, 3).buried!.id).not.toBe('?');
  });
});

describe('bots', () => {
  it('rates a hand with both bowers and the ace of trumps very highly', () => {
    const e = estimate(cs('JH JD AH 9C AS'), 'H');
    expect(e.tricks).toBeGreaterThan(4);
    expect(estimate(cs('9H 10S QC KD 9D'), 'H').tricks).toBeLessThan(2.5);
  });
  it('the dealer discards a lonely off-suit card, never a trump', () => {
    const d = dealerDiscard(cs('JH AH KH 9C AS QH'), 'H');
    expect(d.id).toBe('9C');
  });
  function playGame(levels: EuchreLevel[], seed: number): number {
    const rng = mulberry32(seed);
    let s = newGame(seed, { stick: seed % 2 === 0 });
    let guard = 0;
    while (s.phase !== 'gameOver' && guard++ < 3000) {
      if (s.phase === 'handOver') { s = nextHand(s); continue; }
      const seat = toMove(s);
      const m: EuchreMove = chooseMove(viewFor(s, seat), seat, levels[seat], rng, { deals: 24 });
      expect(isLegal(s, m)).toBe(true);
      s = apply(s, m);
    }
    expect(s.phase).toBe('gameOver');
    return s.winner;
  }
  it('full games finish legally at every level, and club beats novice', () => {
    let wins = 0;
    const N = 30;
    for (let i = 0; i < N; i++) wins += playGame(['club', 'novice', 'club', 'novice'], 200 + i) === 0 ? 1 : 0;
    expect(wins).toBeGreaterThanOrEqual(N * 0.6);
    playGame(['master', 'expert', 'master', 'expert'], 7);
  }, 120000);
  it('the tutorial deal is a full, distinct deck', () => {
    const ids = [...TUTORIAL_DEAL.hands.flat(), TUTORIAL_DEAL.upcard, ...TUTORIAL_DEAL.kitty].map((x) => x.id);
    expect(ids).toHaveLength(24);
    expect(new Set(ids).size).toBe(24);
  });
});
