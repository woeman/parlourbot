import { describe, expect, it } from 'vitest';
import { makeCard } from '@/cards/deck';
import type { Card, Rank, Suit } from '@/cards/types';
import {
  apply, blackjackEngine, canDouble, canSplit, canSurrender, dealerShouldHit, DEFAULT_RULES, handValue, IllegalAction,
  legalActions, newState, roundNet, viewFor, type BJAction, type BJState,
} from './engine';
import { bestMove, chartCode, type Move } from './strategy';

const R: Record<string, Rank> = { A: 1, J: 11, Q: 12, K: 13, T: 10 };
/** "AS" "TH" "9C" ... */
const c = (s: string): Card => makeCard((R[s[0]] ?? Number(s[0])) as Rank, s[1] as Suit);
const cs = (s: string) => s.split(' ').map(c);

/** Rig the shoe: cards come out in the order given (player, dealer up, player, hole, then draws). */
function rig(order: string, rules = {}, bankroll = 1000): BJState {
  return newState({ seed: 7, rigged: cs(order), rules, bankroll });
}
const ids = (h: Card[]) => h.map((x) => x.id.split('#')[0]);
const run = (s: BJState, ...as: BJAction[]) => as.reduce(apply, s);

describe('hand values', () => {
  it('counts aces as 11 when they fit', () => {
    expect(handValue(cs('AS 6H'))).toEqual({ total: 17, soft: true });
    expect(handValue(cs('AS 6H TC'))).toEqual({ total: 17, soft: false });
    expect(handValue(cs('AS AH 9C'))).toEqual({ total: 21, soft: true });
    expect(handValue(cs('KS QH'))).toEqual({ total: 20, soft: false });
    expect(handValue(cs('KS QH 5D'))).toEqual({ total: 25, soft: false });
  });
});

describe('shoe', () => {
  it('has 312 cards and a cut card near 75%', () => {
    const s = newState({ seed: 1 });
    expect(s.shoe.length).toBe(312);
    expect(s.cutAt).toBeGreaterThan(200);
    expect(s.cutAt).toBeLessThan(260);
    const ids = new Set(s.shoe.map((x) => x.id));
    expect(ids.size).toBe(312);
  });
  it('reshuffles before the round after the cut card comes out', () => {
    let s = newState({ seed: 3 });
    let shuffles = 0;
    for (let i = 0; i < 200; i++) {
      s = apply(s, { type: 'deal', bet: 5 });
      if (s.reshuffled) {
        shuffles++;
        expect(s.pos).toBeLessThan(20);
      }
      while (s.phase === 'insurance' || s.phase === 'player') s = apply(s, s.phase === 'insurance' ? { type: 'insurance', take: false } : { type: 'stand' });
      if (s.bankroll < 5) s.bankroll = 1000;
      expect(s.pos).toBeLessThanOrEqual(s.shoe.length);
    }
    expect(shuffles).toBeGreaterThan(2);
    expect(s.shoeNo).toBe(shuffles + 1);
  });
});

describe('dealer rules', () => {
  it('stands on soft 17 by default and hits it with H17', () => {
    expect(dealerShouldHit(cs('AS 6H'), DEFAULT_RULES)).toBe(false);
    expect(dealerShouldHit(cs('AS 6H'), { ...DEFAULT_RULES, dealerHitsSoft17: true })).toBe(true);
    expect(dealerShouldHit(cs('TS 6H AC'), { ...DEFAULT_RULES, dealerHitsSoft17: true })).toBe(false); // hard 17
    expect(dealerShouldHit(cs('TS 6H'), DEFAULT_RULES)).toBe(true);
    expect(dealerShouldHit(cs('AS 7H'), { ...DEFAULT_RULES, dealerHitsSoft17: true })).toBe(false);
  });
  it('dealer draws to soft 17 then stops (S17)', () => {
    // player T 8 (18), dealer 6 up, hole A -> soft 17, stands. Player wins.
    let s = rig('TS 6H 8C AD 5S');
    s = apply(s, { type: 'deal', bet: 10 });
    s = apply(s, { type: 'stand' });
    expect(s.dealer.length).toBe(2);
    expect(s.hands[0].result).toBe('win');
    expect(s.bankroll).toBe(1010);
  });
  it('dealer hits soft 17 with H17', () => {
    let s = rig('TS 6H 8C AD 5S', { dealerHitsSoft17: true });
    s = run(s, { type: 'deal', bet: 10 }, { type: 'stand' });
    expect(ids(s.dealer).slice(0, 3)).toEqual(['6H', 'AD', '5S']); // 6+A+5 = hard 12, keeps drawing
    expect(handValue(s.dealer).total).toBeGreaterThanOrEqual(17);
  });
  it('dealer does not draw when every player hand is bust', () => {
    let s = rig('TS 5H 6C TD KS');
    s = run(s, { type: 'deal', bet: 10 }, { type: 'hit' });
    expect(s.hands[0].result).toBe('bust');
    expect(s.dealer.length).toBe(2);
    expect(s.bankroll).toBe(990);
  });
});

describe('payouts', () => {
  it('blackjack pays 3 to 2', () => {
    let s = rig('AS 9H KC 7D');
    s = apply(s, { type: 'deal', bet: 10 });
    expect(s.phase).toBe('settled');
    expect(s.hands[0].result).toBe('blackjack');
    expect(s.bankroll).toBe(1015);
    expect(roundNet(s)).toBe(15);
  });
  it('blackjack against dealer blackjack pushes', () => {
    let s = rig('AS AH KC KD');
    s = run(s, { type: 'deal', bet: 10 }, { type: 'insurance', take: false });
    expect(s.hands[0].result).toBe('push');
    expect(s.bankroll).toBe(1000);
  });
  it('dealer blackjack with a ten up is found by the peek, before the player acts', () => {
    let s = rig('9S KH 9C AD');
    s = apply(s, { type: 'deal', bet: 20 });
    expect(s.phase).toBe('settled');
    expect(s.hands[0].result).toBe('lose');
    expect(s.bankroll).toBe(980);
  });
  it('insurance pays 2 to 1 when the dealer has blackjack', () => {
    let s = rig('9S AH 9C KD');
    s = apply(s, { type: 'deal', bet: 20 });
    expect(s.phase).toBe('insurance');
    s = apply(s, { type: 'insurance', take: true });
    expect(s.phase).toBe('settled');
    // lost 20 on the hand, insurance 10 returned 30: net 0
    expect(roundNet(s)).toBe(0);
    expect(s.bankroll).toBe(1000);
  });
  it('insurance is lost when the dealer has no blackjack, and play continues', () => {
    let s = rig('9S AH 9C 5D');
    s = run(s, { type: 'deal', bet: 20 }, { type: 'insurance', take: true });
    expect(s.phase).toBe('player');
    expect(s.bankroll).toBe(1000 - 20 - 10);
  });
  it('push returns the stake', () => {
    let s = rig('TS 9H 8C 9D');
    s = run(s, { type: 'deal', bet: 10 }, { type: 'stand' });
    expect(s.hands[0].result).toBe('push');
    expect(s.bankroll).toBe(1000);
  });
  it('late surrender returns half', () => {
    let s = rig('TS TH 6C 9D');
    s = apply(s, { type: 'deal', bet: 10 });
    expect(canSurrender(s)).toBe(true);
    s = apply(s, { type: 'surrender' });
    expect(s.hands[0].result).toBe('surrender');
    expect(s.bankroll).toBe(995);
  });
  it('surrender is not offered when the rule is off', () => {
    let s = rig('TS TH 6C 9D', { surrender: false });
    s = apply(s, { type: 'deal', bet: 10 });
    expect(legalActions(s)).not.toContain('surrender');
    expect(() => apply(s, { type: 'surrender' })).toThrow(IllegalAction);
  });
});

describe('doubles and splits', () => {
  it('double on any two cards takes exactly one card and doubles the stake', () => {
    let s = rig('5S 6H 4C TD TS 7C');
    s = apply(s, { type: 'deal', bet: 10 });
    expect(canDouble(s)).toBe(true);
    s = apply(s, { type: 'double' });
    expect(s.hands[0].cards.length).toBe(3);
    expect(s.hands[0].bet).toBe(20);
    // player 5+4+T = 19; dealer 6+T = 16 draws 7 -> 23 bust
    expect(s.hands[0].result).toBe('win');
    expect(s.bankroll).toBe(1020);
  });
  it('cannot double after hitting', () => {
    let s = rig('2S 6H 3C TD 2D');
    s = run(s, { type: 'deal', bet: 10 }, { type: 'hit' });
    expect(canDouble(s)).toBe(false);
  });
  it('split makes two hands, and double after split is allowed', () => {
    // 8 8 vs 6. hand 1 gets 3 (11) and doubles: gets T (21). hand 2 gets 9 (17) stands. dealer 6+T draws 9 -> 25.
    let s = rig('8S 6H 8C TD 3S TC 9H 9D');
    s = apply(s, { type: 'deal', bet: 10 });
    expect(canSplit(s)).toBe(true);
    s = apply(s, { type: 'split' });
    expect(s.hands.length).toBe(2);
    expect(ids(s.hands[0].cards)).toEqual(['8S', '3S']);
    expect(s.hands[1].cards.length).toBe(1);
    expect(canDouble(s)).toBe(true);
    s = apply(s, { type: 'double' });
    expect(s.active).toBe(1);
    expect(ids(s.hands[1].cards)).toEqual(['8C', '9H']);
    s = apply(s, { type: 'stand' });
    expect(s.phase).toBe('settled');
    expect(s.hands.map((h) => h.result)).toEqual(['win', 'win']);
    expect(s.bankroll).toBe(1000 + 20 + 10);
  });
  it('allows up to 3 splits (4 hands) and no more', () => {
    let s = rig('8S 6H 8C TD 8D 8H 8S 2C 2D 2H 2S');
    s = run(s, { type: 'deal', bet: 10 }, { type: 'split' });
    expect(s.hands[0].cards.map((x) => x.rank)).toEqual([8, 8]);
    s = apply(s, { type: 'split' });
    expect(s.hands.length).toBe(3);
    s = apply(s, { type: 'split' });
    expect(s.hands.length).toBe(4);
    // first hand now 8 + 8 again, but no splits left
    expect(s.hands[0].cards.map((x) => x.rank)).toEqual([8, 8]);
    expect(canSplit(s)).toBe(false);
    expect(s.bankroll).toBe(960);
  });
  it('split aces get one card each and a 21 there is not a blackjack', () => {
    let s = rig('AS 6H AC TD KS 5D TC');
    s = apply(s, { type: 'deal', bet: 10 });
    s = apply(s, { type: 'split' });
    expect(s.hands.every((h) => h.cards.length === 2 && h.done)).toBe(true);
    expect(s.phase).toBe('settled');
    expect(s.hands[0].result).toBe('win'); // 21 pays 1:1 only
    expect(s.hands[0].returned).toBe(20);
    expect(handValue(s.hands[1].cards).total).toBe(16);
  });
  it('split aces cannot be re-split or doubled', () => {
    let s = rig('AS 6H AC TD AD 5D TC');
    s = run(s, { type: 'deal', bet: 10 }, { type: 'split' });
    expect(s.phase).toBe('settled');
    expect(s.hands.length).toBe(2);
  });
  it('rejects bets over the bankroll or table limits', () => {
    const s = newState({ seed: 1, bankroll: 50 });
    expect(() => apply(s, { type: 'deal', bet: 60 })).toThrow(IllegalAction);
    expect(() => apply(s, { type: 'deal', bet: 2 })).toThrow(IllegalAction);
    expect(() => apply(newState({ seed: 1 }), { type: 'deal', bet: 5000 })).toThrow(IllegalAction);
  });
});

describe('engine shape', () => {
  it('is pure: apply does not change its input, and states survive JSON', () => {
    const s = rig('TS 6H 8C AD 5S');
    const before = JSON.stringify(s);
    const s2 = apply(s, { type: 'deal', bet: 10 });
    expect(JSON.stringify(s)).toBe(before);
    const round = JSON.parse(JSON.stringify(s2));
    expect(apply(round, { type: 'stand' })).toEqual(apply(s2, { type: 'stand' }));
  });
  it('viewFor hides the hole card and the shoe', () => {
    const s = apply(rig('TS 6H 8C AD 5S'), { type: 'deal', bet: 10 });
    const v = viewFor(s);
    expect(v.shoe).toEqual([]);
    expect(v.dealer[1].id).toBe('hole');
    expect(ids(v.dealer)[0]).toBe('6H');
    expect(blackjackEngine.legalMoves(s).map((m) => m.type)).toContain('hit');
  });
  it('random play never breaks the chip count', () => {
    let s = newState({ seed: 11, bankroll: 100000 });
    let rnd = 1;
    const r = () => ((rnd = (rnd * 16807) % 2147483647) / 2147483647);
    let total = s.bankroll;
    for (let i = 0; i < 3000; i++) {
      s = apply(s, { type: 'deal', bet: 5 + Math.floor(r() * 20) * 5 });
      while (s.phase !== 'settled') {
        const moves = blackjackEngine.legalMoves(s);
        s = apply(s, moves[Math.floor(r() * moves.length)]);
      }
      total += roundNet(s);
      expect(s.bankroll).toBe(total);
    }
  });
});

// ---------- basic strategy ----------
const UP = ['2', '3', '4', '5', '6', '7', '8', '9', 'T', 'A'];
function chart(hand: string, rules = { dealerHitsSoft17: false }, opts = { canDouble: true, canSplit: true, canSurrender: true }): string {
  return UP.map((u) => bestMove({ cards: cs(hand), dealerUp: c(u + 'S'), ...opts }, rules)).join('');
}

describe('basic strategy (4-8 decks, S17, DAS, late surrender)', () => {
  it('hard totals match the published chart', () => {
    expect(chart('5H 3C')).toBe('HHHHHHHHHH'); // 8
    expect(chart('5H 4C')).toBe('HDDDDHHHHH'); // 9
    expect(chart('6H 4C')).toBe('DDDDDDDDHH'); // 10
    expect(chart('6H 5C')).toBe('DDDDDDDDDH'); // 11
    expect(chart('TH 2C')).toBe('HHSSSHHHHH'); // 12
    expect(chart('TH 3C')).toBe('SSSSSHHHHH'); // 13
    expect(chart('TH 4C')).toBe('SSSSSHHHHH'); // 14
    expect(chart('TH 5C')).toBe('SSSSSHHHRH'); // 15
    expect(chart('TH 6C')).toBe('SSSSSHHRRR'); // 16
    expect(chart('TH 7C')).toBe('SSSSSSSSSS'); // 17
  });
  it('soft totals match the published chart', () => {
    expect(chart('AH 2C')).toBe('HHHDDHHHHH');
    expect(chart('AH 3C')).toBe('HHHDDHHHHH');
    expect(chart('AH 4C')).toBe('HHDDDHHHHH');
    expect(chart('AH 5C')).toBe('HHDDDHHHHH');
    expect(chart('AH 6C')).toBe('HDDDDHHHHH');
    expect(chart('AH 7C')).toBe('SDDDDSSHHH');
    expect(chart('AH 8C')).toBe('SSSSSSSSSS');
    expect(chart('AH 9C')).toBe('SSSSSSSSSS');
  });
  it('pairs match the published chart (double after split)', () => {
    expect(chart('2H 2C')).toBe('PPPPPPHHHH');
    expect(chart('3H 3C')).toBe('PPPPPPHHHH');
    expect(chart('4H 4C')).toBe('HHHPPHHHHH');
    expect(chart('5H 5C')).toBe('DDDDDDDDHH');
    expect(chart('6H 6C')).toBe('PPPPPHHHHH');
    expect(chart('7H 7C')).toBe('PPPPPPHHHH');
    expect(chart('8H 8C')).toBe('PPPPPPPPPP');
    expect(chart('9H 9C')).toBe('PPPPPSPPSS');
    expect(chart('TH KC')).toBe('SSSSSSSSSS');
    expect(chart('AH AC')).toBe('PPPPPPPPPP');
  });
  it('applies the H17 changes', () => {
    const h17 = { dealerHitsSoft17: true };
    expect(chart('6H 5C', h17)).toBe('DDDDDDDDDD');
    expect(chart('TH 5C', h17)).toBe('SSSSSHHHRR');
    expect(chart('TH 7C', h17)).toBe('SSSSSSSSSR');
    expect(chart('AH 7C', h17)).toBe('DDDDDSSHHH');
    expect(chart('AH 8C', h17)).toBe('SSSSDSSSSS');
    expect(chart('8H 8C', h17)).toBe('PPPPPPPPPR');
  });
  it('falls back correctly when a move is not allowed', () => {
    const noExtras = { canDouble: false, canSplit: false, canSurrender: false };
    expect(chart('6H 5C', undefined, noExtras)).toBe('HHHHHHHHHH');
    expect(chart('AH 7C', undefined, noExtras)).toBe('SSSSSSSHHH'); // Ds -> stand
    expect(chart('TH 6C', undefined, noExtras)).toBe('SSSSSHHHHH'); // Rh -> hit
    expect(chart('8H 8C', undefined, noExtras)).toBe('SSSSSHHHHH'); // as hard 16
    expect(chart('AH AC', undefined, noExtras)).toBe('HHHHHHHHHH'); // soft 12
    expect(chart('5H 4C 2D', undefined, noExtras)).toBe('HHHHHHHHHH'); // three-card 11
  });
  it('reads multi-card hands by total', () => {
    expect(chartCode(cs('5H 4C 3D'), c('5S'), { dealerHitsSoft17: false }, false).total).toBe(12);
    const m: Move = bestMove({ cards: cs('AH 2C 4D'), dealerUp: c('5S'), canDouble: false, canSplit: false, canSurrender: false }, { dealerHitsSoft17: false });
    expect(m).toBe('H'); // soft 17 vs 5, can't double
  });
});
