import { describe, expect, it } from 'vitest';
import { makeCard } from '@/cards/deck';
import type { Card, Rank, Suit } from '@/cards/types';
import { mulberry32 } from '@/core/rng';
import {
  ALL_BIDS, apply, checkWinner, dealHand, effSuit, fiveHundredEngine, isLegal, legalBids, legalPlays, makeDeck500,
  newGame, nextHand, parseBid, power, scoreHand, toMove, trickWinner, viewFor, type FHState, type Play,
} from './engine';
import { chooseMove, estimateTricks, simLegalIds, type FHLevel } from './bot';

const c = (id: string): Card => {
  if (id === 'JK') return makeCard(0, 'X');
  const suit = id.slice(-1) as Suit;
  const r = id.slice(0, -1);
  const rank = (r === 'A' ? 1 : r === 'J' ? 11 : r === 'Q' ? 12 : r === 'K' ? 13 : Number(r)) as Rank;
  return makeCard(rank, suit);
};
const cards = (s: string) => s.split(' ').map(c);
const plays = (s: string, first = 0): Play[] => cards(s).map((card, i) => ({ seat: (first + i) % 4, card }));

/** A state in the play phase with the given contract and hands. */
function playing(bid: string, contractor: number, hands: string[], extra: Partial<FHState> = {}): FHState {
  const s = newGame(1);
  return {
    ...s, phase: 'play', contract: { seat: contractor, bid }, bids: [{ seat: contractor, bid }],
    hands: hands.map(cards), kitty: [], leader: contractor, turn: contractor, ...extra,
  };
}

describe('500 deck', () => {
  it('has 43 cards: 4s up in red suits, 5s up in black suits, one Joker', () => {
    const d = makeDeck500();
    expect(d).toHaveLength(43);
    expect(new Set(d.map((x) => x.id)).size).toBe(43);
    expect(d.filter((x) => x.suit === 'H')).toHaveLength(11);
    expect(d.filter((x) => x.suit === 'D')).toHaveLength(11);
    expect(d.filter((x) => x.suit === 'S')).toHaveLength(10);
    expect(d.filter((x) => x.suit === 'C')).toHaveLength(10);
    expect(d.filter((x) => x.rank === 0)).toHaveLength(1);
    expect(d.some((x) => x.id === '4H') && d.some((x) => x.id === '4D')).toBe(true);
    expect(d.some((x) => x.id === '4S') || d.some((x) => x.id === '4C')).toBe(false);
    expect(d.some((x) => [2, 3].includes(x.rank))).toBe(false);
  });
  it('deals 10 each and 3 to the kitty', () => {
    const { hands, kitty } = dealHand(5, 0);
    expect(hands.map((h) => h.length)).toEqual([10, 10, 10, 10]);
    expect(kitty).toHaveLength(3);
    expect(new Set([...hands.flat(), ...kitty].map((x) => x.id)).size).toBe(43);
  });
});

describe('500 ranking', () => {
  it('ranks Joker > right bower > left bower > A K Q 10 of trumps', () => {
    const order = ['JK', 'JH', 'JD', 'AH', 'KH', 'QH', '10H', '4H'].map((id) => power(c(id), 'H'));
    for (let i = 1; i < order.length; i++) expect(order[i - 1]).toBeGreaterThan(order[i]);
    expect(effSuit(c('JD'), 'H', null)).toBe('H');
    expect(effSuit(c('JK'), 'H', null)).toBe('H');
    expect(effSuit(c('JC'), 'S', null)).toBe('S');
    expect(effSuit(c('JS'), 'H', null)).toBe('S');
  });
  it('the left bower beats the ace of trumps in a trick', () => {
    expect(trickWinner(plays('AH JD KH QH'), 'H', null)).toBe(1);
    expect(trickWinner(plays('JD JH AH JK'), 'H', null)).toBe(3);
  });
  it('any trump beats the suit led; otherwise the highest card of the suit led', () => {
    expect(trickWinner(plays('AS KS 5H QS'), 'H', null)).toBe(2);
    expect(trickWinner(plays('10S AC KS QS'), 'H', null)).toBe(2);
    // the left bower is a trump, not a diamond
    expect(trickWinner(plays('AD JD KD QD'), 'H', null)).toBe(1);
  });
  it('no trumps: jacks are ordinary and an un-nominated Joker wins any trick', () => {
    expect(trickWinner(plays('JS AS KS QS'), 'NT', null)).toBe(1);
    expect(trickWinner(plays('AS JK KS QS'), 'NT', null)).toBe(1);
    // nominated as a heart, it is just the top heart
    expect(trickWinner(plays('AS JK KS QS'), 'NT', 'H')).toBe(0);
    expect(trickWinner(plays('AH JK KS QS'), 'NT', 'H')).toBe(1);
  });
});

describe('500 follow suit', () => {
  it('the left bower counts as a trump, not as its printed suit', () => {
    // hearts trumps, diamonds led: JD is a trump so it does not follow diamonds
    const s = playing('7H', 3, ['JD 5S 6S 7S 8S 9S 10S QS KS AS', '4C', '5C', 'AD 5C'], { leader: 3 });
    const s1 = apply(s, { t: 'play', card: 'AD' });
    expect(toMove(s1)).toBe(0);
    expect(legalPlays(s1).map((p) => p.card.id)).toHaveLength(10); // void in diamonds: anything
    // hearts led: JD must follow as a trump
    const t = playing('7H', 3, ['JD 5S', '4C', '5C', 'AH 6C'], { leader: 3 });
    const t1 = apply(t, { t: 'play', card: 'AH' });
    expect(legalPlays(t1).map((p) => p.card.id)).toEqual(['JD']);
  });
  it('the Joker is a trump in a suit contract and must follow trumps', () => {
    const s = playing('7S', 3, ['JK 4H', '5C', '6C', 'AS 7C'], { leader: 3 });
    const s1 = apply(s, { t: 'play', card: 'AS' });
    expect(legalPlays(s1).map((p) => p.card.id)).toEqual(['JK']);
  });
});

describe('500 Joker in no trumps', () => {
  it('may only be played when void in the suit led', () => {
    const s = playing('7NT', 3, ['JK 4H 5C', '5D 6D', '6C 7C', 'AH 8C 9C'], { leader: 3 });
    const s1 = apply(s, { t: 'play', card: 'AH' });
    expect(legalPlays(s1).map((p) => p.card.id)).toEqual(['4H']);
    const t = playing('7NT', 3, ['JK 5C', '5D 6D', '6C 7C', 'AH 8C 9C'], { leader: 3 });
    const t1 = apply(t, { t: 'play', card: 'AH' });
    expect(legalPlays(t1).map((p) => p.card.id).sort()).toEqual(['5C', 'JK']);
  });
  it('in misère it must be played when void in the suit led', () => {
    const s = playing('MIS', 1, ['JK 5C', '5D 6D', '6C 7C', 'AH 8C 9C'], { leader: 3 });
    const s1 = apply(s, { t: 'play', card: 'AH' });
    expect(legalPlays(s1).map((p) => p.card.id)).toEqual(['JK']);
  });
  it('when led, names a suit not yet led, which others must follow', () => {
    const s = playing('8NT', 0, ['JK 5C 6C', '5D 6D 7D', '6H 7H 8H', 'AH 8C 9C'], { suitsLed: ['C', 'D'] });
    const jk = legalPlays(s).find((p) => p.card.id === 'JK')!;
    expect(jk.names!.sort()).toEqual(['H', 'S']);
    expect(isLegal(s, { t: 'play', card: 'JK', name: 'C' })).toBe(false);
    const s1 = apply(s, { t: 'play', card: 'JK', name: 'H' });
    expect(legalPlays(s1).map((p) => p.card.id)).toEqual(['5D', '6D', '7D']); // west has no hearts
    const s2 = apply(s1, { t: 'play', card: '5D' });
    expect(legalPlays(s2).map((p) => p.card.id)).toEqual(['6H', '7H', '8H']);
  });
  it('cannot be led once all four suits have been led, except to the last trick', () => {
    const s = playing('8NT', 0, ['JK 5C', '5D 6D', '6H 7H', 'AH 8C'], { suitsLed: ['C', 'D', 'H', 'S'] });
    expect(legalPlays(s).map((p) => p.card.id)).toEqual(['5C']);
    const t = playing('8NT', 0, ['JK', '5D', '6H', 'AH'], { suitsLed: ['C', 'D', 'H', 'S'] });
    expect(legalPlays(t).map((p) => p.card.id)).toEqual(['JK']);
  });
  it('the contractor may nominate its suit after the kitty', () => {
    let s = newGame(2);
    s = { ...s, hands: [cards('JK 5C 6C 7C 8C 9C 10C JC QC KC'), ...s.hands.slice(1)] };
    s.hands[1] = s.hands[1].filter((x) => x.id !== 'JK'); s.hands[2] = s.hands[2].filter((x) => x.id !== 'JK'); s.hands[3] = s.hands[3].filter((x) => x.id !== 'JK');
    s = { ...s, turn: 0, phase: 'kitty', contract: { seat: 0, bid: '7NT' }, hands: [[...s.hands[0], ...cards('4H 5H 6H')], ...s.hands.slice(1)] };
    s = apply(s, { t: 'discard', cards: ['4H', '5H', '6H'] });
    expect(s.phase).toBe('nominate');
    s = apply(s, { t: 'nominate', suit: 'C' });
    expect(s.jokerSuit).toBe('C');
    expect(effSuit(c('JK'), 'NT', s.jokerSuit)).toBe('C');
  });
});

describe('500 bidding', () => {
  it('uses the Avondale schedule', () => {
    const v = (id: string) => parseBid(id).value;
    expect(v('6S')).toBe(40); expect(v('6C')).toBe(60); expect(v('6D')).toBe(80); expect(v('6H')).toBe(100); expect(v('6NT')).toBe(120);
    expect(v('7S')).toBe(140); expect(v('8H')).toBe(300); expect(v('9D')).toBe(380); expect(v('10H')).toBe(500); expect(v('10NT')).toBe(520);
    expect(v('MIS')).toBe(250); expect(v('OPEN')).toBe(500);
    expect(ALL_BIDS).toHaveLength(27);
  });
  it('ranks misère above any seven and below any eight; open misère between 10♦ and 10♥', () => {
    const o = (id: string) => parseBid(id).order;
    expect(o('MIS')).toBeGreaterThan(o('7NT'));
    expect(o('MIS')).toBeLessThan(o('8S'));
    expect(o('OPEN')).toBeGreaterThan(o('10D'));
    expect(o('OPEN')).toBeLessThan(o('10H'));
  });
  it('misère only after a seven; open misère any time', () => {
    let s = newGame(3, { dealer: 3 });
    expect(legalBids(s)).not.toContain('MIS');
    expect(legalBids(s)).toContain('OPEN');
    s = apply(s, { t: 'bid', bid: '6H' });
    expect(legalBids(s)).not.toContain('MIS');
    s = apply(s, { t: 'bid', bid: '7S' });
    expect(legalBids(s)).toContain('MIS');
    s = apply(s, { t: 'bid', bid: 'MIS' });
    expect(legalBids(s)).not.toContain('7NT');
    expect(legalBids(s)).toContain('8S');
  });
  it('a passed player cannot bid again; three passes after a bid make the contract', () => {
    let s = newGame(4, { dealer: 3 });
    s = apply(s, { t: 'bid', bid: 'PASS' }); // 0
    s = apply(s, { t: 'bid', bid: '6S' }); // 1
    s = apply(s, { t: 'bid', bid: 'PASS' }); // 2
    s = apply(s, { t: 'bid', bid: '7C' }); // 3
    expect(toMove(s)).toBe(1); // seat 0 passed and is skipped
    s = apply(s, { t: 'bid', bid: 'PASS' });
    expect(s.phase).toBe('kitty');
    expect(s.contract).toEqual({ seat: 3, bid: '7C' });
    expect(s.hands[3]).toHaveLength(13);
    s = apply(s, { t: 'discard', cards: s.hands[3].slice(0, 3).map((x) => x.id) });
    expect(s.hands[3]).toHaveLength(10);
    expect(s.phase).toBe('play');
    expect(toMove(s)).toBe(3);
  });
  it('if everyone passes the hand is thrown in and the next dealer deals', () => {
    let s = newGame(5, { dealer: 3 });
    for (let i = 0; i < 4; i++) s = apply(s, { t: 'bid', bid: 'PASS' });
    expect(s.phase).toBe('bid');
    expect(s.dealer).toBe(0);
    expect(s.handNo).toBe(1);
    expect(s.history[0].contract).toBeNull();
  });
});

describe('500 scoring', () => {
  it('scores the contract and 10 a trick to the opponents', () => {
    expect(scoreHand(parseBid('7H'), 0, [4, 1, 4, 1]).delta).toEqual([200, 20]);
    expect(scoreHand(parseBid('8S'), 1, [3, 3, 3, 1]).delta).toEqual([60, -240]);
  });
  it('a slam on a contract worth under 250 scores 250; above that it scores the bid', () => {
    const r = scoreHand(parseBid('7S'), 0, [6, 0, 4, 0]);
    expect(r.slam).toBe(true);
    expect(r.delta).toEqual([250, 0]);
    expect(scoreHand(parseBid('8D'), 0, [6, 0, 4, 0]).delta).toEqual([280, 0]);
    expect(scoreHand(parseBid('6S'), 0, [5, 0, 4, 1]).delta).toEqual([40, 10]);
  });
  it('misère scores 250 (open 500) for no tricks, the same lost otherwise; opponents score nothing', () => {
    expect(scoreHand(parseBid('MIS'), 2, [5, 3, 0, 2]).delta).toEqual([250, 0]);
    expect(scoreHand(parseBid('OPEN'), 1, [5, 1, 0, 4]).delta).toEqual([0, -500]);
  });
  it('only the contracting side wins by reaching 500; -500 loses', () => {
    expect(checkWinner([520, 100], 0, true)).toBe(0);
    expect(checkWinner([520, 100], 1, false)).toBe(-1); // reached 500 defending: play on
    expect(checkWinner([100, -510], 1, false)).toBe(0);
  });
  it('misère: the partner sits out and the hand stops when the contractor takes a trick', () => {
    let s = playing('MIS', 0, ['AS 4H', '5S 5H', '6S 6H', '7S 7H']);
    expect(toMove(s)).toBe(0);
    s = apply(s, { t: 'play', card: 'AS' });
    expect(toMove(s)).toBe(1);
    s = apply(s, { t: 'play', card: '5S' });
    expect(toMove(s)).toBe(3); // north sits out
    s = apply(s, { t: 'play', card: '7S' });
    expect(s.phase).toBe('handOver');
    expect(s.scores).toEqual([-250, 0]);
  });
  it('open misère shows the contractor hand after the first trick', () => {
    let s = playing('OPEN', 1, ['4S 4H', '5S 5H', '6S 6H', '7S 7H'], { leader: 1 });
    s = apply(s, { t: 'play', card: '5S' });
    expect(viewFor(s, 0).hands[1][0].id).toBe('?');
    expect(toMove(s)).toBe(2);
    s = apply(s, { t: 'play', card: '6S' });
    expect(toMove(s)).toBe(0); // east, the partner, sits out
    s = apply(s, { t: 'play', card: '4S' });
    expect(s.revealed).toBe(true);
    expect(viewFor(s, 0).hands[1].map((x) => x.id)).toEqual(['5H']);
  });
});

function playOut(levels: FHLevel[], seed: number, opts: { deals?: number; maxHands?: number } = {}): FHState {
  const rng = mulberry32(seed * 13 + 7);
  let s = newGame(seed);
  let hands = 0;
  while (s.phase !== 'gameOver' && hands < (opts.maxHands ?? 60)) {
    if (s.phase === 'handOver') { s = nextHand(s); hands++; continue; }
    const seat = toMove(s);
    const v = viewFor(s, seat);
    if (s.phase === 'play') expect(simLegalIds(v, seat)).toEqual(legalPlays(s).map((p) => p.card.id).sort());
    const m = chooseMove(v, seat, levels[seat], rng, { deals: opts.deals ?? 6, timeMs: 1e9 });
    expect(isLegal(s, m)).toBe(true);
    s = apply(s, m);
  }
  return s;
}

describe('500 bots', () => {
  it('views hide hands, kitty and discards', () => {
    let s = newGame(8, { dealer: 3 });
    const v = viewFor(s, 0);
    expect(v.hands[1].every((x) => x.id === '?')).toBe(true);
    expect(v.kitty.every((x) => x.id === '?')).toBe(true);
    expect(v.seed).toBe(0);
    s = { ...s, phase: 'kitty', turn: 1, contract: { seat: 1, bid: '6S' }, hands: s.hands.map((h, i) => (i === 1 ? [...h, ...s.kitty] : h)), kitty: [] };
    s = apply(s, { t: 'discard', cards: s.hands[1].slice(0, 3).map((x) => x.id) });
    expect(viewFor(s, 0).discards.every((x) => x.id === '?')).toBe(true);
    expect(viewFor(s, 1).discards.every((x) => x.id !== '?')).toBe(true);
  });
  it('estimates more tricks for bowers, Joker and length', () => {
    const strong = estimateTricks(cards('JK JH JD AH KH 10H AS KS AC 5D'), 'H').tricks;
    const weak = estimateTricks(cards('4H 6H 5S 7S 9S 5C 8C 4D 6D 9D'), 'H').tricks;
    expect(strong).toBeGreaterThan(8);
    expect(weak).toBeLessThan(5);
  });
  it('always make legal moves, and the simulator agrees with the engine on legal cards', () => {
    for (let seed = 1; seed <= 3; seed++) playOut(['novice', 'club', 'expert', 'master'], seed, { maxHands: 6 });
  });
  it('a full bot game is quick', () => {
    const t0 = Date.now();
    const s = playOut(['club', 'club', 'club', 'club'], 21);
    expect(fiveHundredEngine.isOver(s) || s.history.length >= 60).toBe(true);
    expect(Date.now() - t0).toBeLessThan(5000);
  });
  it('stronger partnerships score better', () => {
    // average points per hand for team 0 (levels a) against team 1 (levels b), swapping seats half the time
    const match = (a: FHLevel, b: FHLevel, hands: number, deals: number) => {
      const rng = mulberry32(4242);
      let diff = 0;
      for (let h = 0; h < hands; h++) {
        const swap = h % 2 === 1;
        const lv: FHLevel[] = swap ? [b, a, b, a] : [a, b, a, b];
        let s = newGame(7000 + (h >> 1), { dealer: (h >> 1) % 4 });
        let guard = 0;
        while (s.phase !== 'handOver' && s.phase !== 'gameOver' && guard++ < 400) {
          const seat = toMove(s);
          s = apply(s, chooseMove(viewFor(s, seat), seat, lv[seat], rng, { deals, timeMs: 1e9 }));
        }
        const last = s.history[s.history.length - 1];
        if (!last || !last.contract) continue;
        const d = last.delta[0] - last.delta[1];
        diff += swap ? -d : d;
      }
      return diff / hands;
    };
    const nc = match('club', 'novice', 160, 0);
    const ec = match('expert', 'club', 160, 0);
    const mc = match('master', 'club', 100, 40);
    console.log('500 avg hand margin: club-novice', nc.toFixed(1), 'expert-club', ec.toFixed(1), 'master-club', mc.toFixed(1));
    expect(nc).toBeGreaterThan(0);
    expect(ec).toBeGreaterThan(0);
    expect(mc).toBeGreaterThan(0);
  }, 120000);
});

describe('500 tutorial and saving', () => {
  it('the lesson deal is a full pack and the bots let you have 7 hearts', async () => {
    const { TUTORIAL_DEAL: T } = await import('./tutorialDeal');
    expect(new Set([...T.hands.flat(), ...T.kitty].map((x) => x.id)).size).toBe(43);
    let s = newGame(11, { dealer: T.dealer, deal: { hands: T.hands, kitty: T.kitty } });
    expect(toMove(s)).toBe(0);
    s = apply(s, { t: 'bid', bid: '7H' });
    const rng = mulberry32(777);
    while (s.phase === 'bid') { const seat = toMove(s); s = apply(s, chooseMove(viewFor(s, seat), seat, 'club', rng)); }
    expect(s.contract).toEqual({ seat: 0, bid: '7H' });
    expect(s.hands[0].some((x) => x.id === 'JK')).toBe(true);
  });
  it('a saved game (JSON) restores to the same state and the same legal moves', () => {
    const rng = mulberry32(3);
    let a = newGame(99);
    for (let i = 0; i < 20; i++) { const seat = toMove(a); a = apply(a, chooseMove(viewFor(a, seat), seat, 'club', rng)); }
    const b: FHState = JSON.parse(JSON.stringify(a));
    expect(b).toEqual(a);
    expect(legalPlays(b).map((p) => p.card.id)).toEqual(legalPlays(a).map((p) => p.card.id));
  });
});
