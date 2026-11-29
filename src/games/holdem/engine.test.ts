import { describe, expect, it } from 'vitest';
import { makeCard } from '@/cards/deck';
import type { Card, Rank, Suit } from '@/cards/types';
import { mulberry32 } from '@/core/rng';
import {
  apply, BLIND_LEVELS, buildPots, holdemEngine, init, isLegal, legalMoves, limits, places, potTotal, viewFor,
  type PInit, type PMove, type PState,
} from './engine';
import { BOTS, decide } from './bot';
import { headsUp, simulateCash } from './sim';

const RK: Record<string, Rank> = { A: 1, T: 10, J: 11, Q: 12, K: 13 };
const card = (s: string): Card => makeCard((RK[s[0]] ?? Number(s[0])) as Rank, s[1] as Suit);

/**
 * Build a rigged deck: holes[i] are seat i's two cards, then the five board cards.
 * Cards go out one at a time starting with the small blind (heads-up: the button), then burn-flop-burn-turn-burn-river.
 */
function deckFor(n: number, button: number, holes: string[], board: string): Card[] {
  const sb = n === 2 ? button : (button + 1) % n;
  const order: Card[] = [];
  const hs = holes.map((h) => h.split(' ').map(card));
  for (let r = 0; r < 2; r++) for (let k = 0; k < n; k++) order.push(hs[(sb + k) % n][r]);
  const b = board.split(' ').map(card);
  const burn = () => card('2C'); // a placeholder burn; duplicates are fine for a rigged test deck
  order.push(burn(), b[0], b[1], b[2], burn(), b[3], burn(), b[4]);
  return order;
}
function table(n: number, opts: Partial<PInit> = {}, seed = 1): PState {
  return init({ seats: Array.from({ length: n }, (_, i) => ({ name: `P${i}`, kind: i === 0 ? 'human' : 'bot', level: 'ashgrove' })), mode: 'cash', cashBlinds: [5, 10], ...opts }, seed);
}
const play = (s: PState, ...ms: PMove[]) => ms.reduce((x, m) => apply(x, m), s);
const chips = (s: PState) => s.seats.reduce((a, p) => a + p.stack + p.total, 0);

describe('button and blinds', () => {
  it('three or more players: small blind left of the button, big blind next, first to act left of the big blind', () => {
    const s = table(4, { button: 0 });
    expect(s.button).toBe(0);
    expect(s.sb).toBe(1);
    expect(s.bb).toBe(2);
    expect(s.seats[1].bet).toBe(5);
    expect(s.seats[2].bet).toBe(10);
    expect(s.toAct).toBe(3);
  });
  it('heads-up: the button posts the small blind and acts first before the flop, last after it', () => {
    let s = table(2, { button: 0 });
    expect(s.sb).toBe(0);
    expect(s.bb).toBe(1);
    expect(s.toAct).toBe(0);
    s = play(s, { type: 'call' }, { type: 'check' });
    expect(s.street).toBe('flop');
    expect(s.toAct).toBe(1); // big blind acts first after the flop
    s = play(s, { type: 'check' });
    expect(s.toAct).toBe(0);
  });
  it('the button moves one seat left each hand and the blinds follow', () => {
    let s = table(3, { button: 0 });
    const buttons: number[] = [];
    for (let h = 0; h < 6; h++) {
      buttons.push(s.button);
      expect(s.sb).toBe((s.button + 1) % 3);
      expect(s.bb).toBe((s.button + 2) % 3);
      // everyone folds to the big blind
      while (!s.result) s = apply(s, legalMoves(s).find((m) => m.type === 'fold') ?? { type: 'check' });
      s = apply(s, { type: 'next' });
    }
    expect(buttons).toEqual([0, 1, 2, 0, 1, 2]);
  });
  it('the big blind gets the option when everyone limps', () => {
    let s = table(3, { button: 0 });
    s = play(s, { type: 'call' }, { type: 'call' }); // button calls, small blind completes
    expect(s.street).toBe('preflop');
    expect(s.toAct).toBe(2);
    expect(legalMoves(s).map((m) => m.type)).toEqual(['check', 'raise', 'raise']);
    s = play(s, { type: 'check' });
    expect(s.street).toBe('flop');
    expect(s.toAct).toBe(1); // first player left of the button
  });
  it('tournament blinds rise every N hands', () => {
    let s = init({ seats: [{ name: 'a', kind: 'bot' }, { name: 'b', kind: 'bot' }, { name: 'c', kind: 'bot' }], mode: 'tourney', handsPerLevel: 3 }, 9);
    const seen: number[] = [];
    for (let h = 0; h < 7; h++) {
      seen.push(s.blinds[1]);
      while (!s.result) s = apply(s, legalMoves(s).find((m) => m.type === 'fold') ?? { type: 'check' });
      s = apply(s, { type: 'next' });
    }
    expect(seen).toEqual([20, 20, 20, 30, 30, 30, 40]);
    expect(BLIND_LEVELS[0]).toEqual([10, 20]);
  });
  it('a player short of the big blind posts all in; the others still owe the full big blind', () => {
    const s = table(3, { button: 0, stacks: [1000, 1000, 6] });
    expect(s.seats[2].bet).toBe(6);
    expect(s.seats[2].allIn).toBe(true);
    expect(limits(s).toCall).toBe(10);
  });
});

describe('minimum raises', () => {
  it('the first raise must be at least a big blind more; a re-raise at least the previous raise', () => {
    let s = table(4, { button: 0, cashBlinds: [5, 10] });
    expect(limits(s).minTo).toBe(20);
    expect(isLegal(s, { type: 'raise', to: 19 })).toBe(false);
    s = apply(s, { type: 'raise', to: 50 }); // raise by 40
    expect(limits(s).minTo).toBe(90);
    expect(isLegal(s, { type: 'raise', to: 89 })).toBe(false);
    expect(isLegal(s, { type: 'raise', to: 90 })).toBe(true);
    s = apply(s, { type: 'raise', to: 150 }); // by 100
    expect(limits(s).minTo).toBe(250);
  });
  it('after the flop the smallest bet is the big blind', () => {
    let s = table(2, { button: 0 });
    s = play(s, { type: 'call' }, { type: 'check' });
    expect(limits(s).isBet).toBe(true);
    expect(limits(s).minTo).toBe(10);
    expect(isLegal(s, { type: 'bet', to: 9 })).toBe(false);
    expect(isLegal(s, { type: 'raise', to: 20 })).toBe(false);
  });
  it('a short all-in raise does not reopen the betting for a player who already acted', () => {
    // seat 3 bets... preflop: UTG (3) raises to 100, button (0) all in for 130 (short), SB folds, BB folds: UTG may only call or fold
    let s = table(4, { button: 0, stacks: [130, 1000, 1000, 1000] });
    s = play(s, { type: 'raise', to: 100 }, { type: 'raise', to: 130 });
    expect(s.seats[0].allIn).toBe(true);
    s = play(s, { type: 'fold' }, { type: 'fold' });
    expect(s.toAct).toBe(3);
    const L = limits(s);
    expect(L.canRaise).toBe(false);
    expect(legalMoves(s).map((m) => m.type)).toEqual(['fold', 'call']);
  });
  it('but a player who has not acted yet may re-raise the short all-in, by at least the last full raise', () => {
    let s = table(4, { button: 0, stacks: [130, 1000, 1000, 1000] });
    s = play(s, { type: 'raise', to: 100 }, { type: 'raise', to: 130 });
    expect(s.toAct).toBe(1);
    expect(limits(s).canRaise).toBe(true);
    expect(limits(s).minTo).toBe(130 + 90);
  });
  it('several short all-ins that add up to a full raise do reopen the betting', () => {
    // UTG bets 100 (raise of 90). Two short all-ins: 150, then 200 (+50 each) = 100 more in total >= 90
    let s = table(5, { button: 0, stacks: [1000, 1000, 1000, 1000, 150] });
    // seat 3 is UTG
    s = play(s, { type: 'raise', to: 100 }); // seat 3
    s = play(s, { type: 'raise', to: 150 }); // seat 4 all in (short)
    s = play(s, { type: 'call' }); // button 0 calls 150
    s = play(s, { type: 'fold' }, { type: 'fold' }); // blinds fold
    expect(s.toAct).toBe(3);
    expect(limits(s).canRaise).toBe(false); // 50 more than it acted at: not a full raise
    const s2 = table(6, { button: 0, stacks: [1000, 1000, 1000, 1000, 150, 200] });
    let t = play(s2, { type: 'raise', to: 100 }); // seat 3
    t = play(t, { type: 'raise', to: 150 }, { type: 'raise', to: 200 }); // seats 4 and 5 short all-ins
    t = play(t, { type: 'call' }, { type: 'fold' }, { type: 'fold' }); // 0 calls, blinds fold
    expect(t.toAct).toBe(3);
    expect(limits(t).canRaise).toBe(true);
  });
});

describe('pots', () => {
  it('builds main and side pots from contributions', () => {
    // A all in 100, B all in 300, C and D put in 500 each
    const pots = buildPots([100, 300, 500, 500], [false, false, false, false]);
    expect(pots).toEqual([
      { amount: 400, eligible: [0, 1, 2, 3] },
      { amount: 600, eligible: [1, 2, 3] },
      { amount: 400, eligible: [2, 3] },
    ]);
  });
  it('folded chips stay in the pot but folded players cannot win it', () => {
    const pots = buildPots([200, 50, 200], [false, true, false]);
    expect(pots).toEqual([{ amount: 450, eligible: [0, 2] }]);
    const p2 = buildPots([100, 400, 1000], [false, true, false]);
    expect(p2.reduce((a, p) => a + p.amount, 0)).toBe(1500);
    expect(p2[0]).toEqual({ amount: 300, eligible: [0, 2] });
    expect(p2[1].eligible).toEqual([2]);
  });
  it('a short all-in wins only the main pot; the side pot goes to the best of the rest', () => {
    // seat 0 (short, 100) has aces; seat 1 has kings; seat 2 has queens. Board blank.
    const deck = deckFor(3, 0, ['AS AH', 'KS KH', 'QS QH'], '2C 7D 9H 3S 4D');
    let s = table(3, { button: 0, stacks: [100, 1000, 1000], rigged: [deck] });
    // seat 0 (button) acts first: all in 100. SB calls, BB raises to 400, SB calls
    s = play(s, { type: 'raise', to: 100 }, { type: 'raise', to: 400 }, { type: 'call' });
    // flop: SB and BB check it down
    while (!s.result) s = apply(s, { type: 'check' });
    const r = s.result!;
    expect(r.pots.length).toBe(2);
    expect(r.pots[0]).toMatchObject({ amount: 300, winners: [0] });
    expect(r.pots[1]).toMatchObject({ amount: 600, winners: [1] });
    expect(s.seats.map((p) => p.stack)).toEqual([300, 1200, 600]);
    expect(chips(s)).toBe(2100);
  });
  it('split pots share evenly between players with equal hands, listed from the button\'s left', () => {
    // seats 0 and 1 both play the board's broadway straight; seat 2 folds on the river
    const deck = deckFor(3, 0, ['2D 3H', '2H 3C', '4C 4D'], 'TS JS QD KC AH');
    let s = table(3, { button: 0, rigged: [deck], cashBlinds: [5, 10] });
    s = play(s, { type: 'call' }, { type: 'call' }, { type: 'check' }); // preflop: 30 in
    s = play(s, { type: 'check' }, { type: 'bet', to: 10 }, { type: 'call' }, { type: 'call' }); // flop: 60
    s = play(s, { type: 'check' }, { type: 'check' }, { type: 'check' }); // turn
    s = play(s, { type: 'bet', to: 15 }, { type: 'fold' }, { type: 'call' }); // river: 90 in all
    const r = s.result!;
    expect(r.wentToShowdown).toBe(true);
    const pot = r.pots[0];
    expect(pot.amount).toBe(90);
    expect(pot.winners).toEqual([1, 0]);
    expect(pot.shares).toEqual([45, 45]);
    expect(chips(s)).toBe(3000);
  });
  it('odd chip: an odd pot split two ways gives the extra chip to the seat nearest the button\'s left', () => {
    const deck = deckFor(3, 0, ['2D 3H', '2H 3C', '4C 4D'], 'TS JS QD KC AH');
    let s = table(3, { button: 0, rigged: [deck], cashBlinds: [5, 10] });
    // button calls 10, SB folds (5 dead), BB checks. Pot 25.
    s = play(s, { type: 'call' }, { type: 'fold' }, { type: 'check' });
    while (!s.result) s = apply(s, { type: 'check' });
    // seat 0 and seat 2: seat 2 has 4-4 but board straight plays for all; seat 0 also. 25 split: 13 to seat 2 (left of button), 12 to seat 0
    const pot = s.result!.pots[0];
    expect(pot.amount).toBe(25);
    expect(pot.winners).toEqual([2, 0]);
    expect(pot.shares).toEqual([13, 12]);
  });
  it('an uncalled bet is returned', () => {
    let s = table(2, { button: 0, stacks: [1000, 300] });
    s = play(s, { type: 'raise', to: 1000 }, { type: 'call' }); // BB calls all in for 300
    while (!s.result) s = apply(s, { type: 'check' });
    const r = s.result!;
    expect(r.pots.some((p) => p.returned && p.amount === 700 && p.winners[0] === 0)).toBe(true);
    expect(chips(s)).toBe(1300);
  });
});

describe('showdown', () => {
  it('the last aggressor on the river shows first', () => {
    const deck = deckFor(3, 0, ['AS AH', 'KS KH', 'QS QH'], '2C 7D 9H 3S 4D');
    let s = table(3, { button: 0, rigged: [deck] });
    s = play(s, { type: 'call' }, { type: 'call' }, { type: 'check' });
    s = play(s, { type: 'check' }, { type: 'check' }, { type: 'check' }); // flop
    s = play(s, { type: 'check' }, { type: 'check' }, { type: 'check' }); // turn
    s = play(s, { type: 'check' }, { type: 'bet', to: 20 }, { type: 'call' }, { type: 'call' }); // river: seat 2 bets
    const shows = s.result!.log.filter((e) => e.text.startsWith('shows')).map((e) => e.seat);
    expect(shows).toEqual([2, 0, 1]);
  });
  it('with no river bet, the first player left of the button shows first', () => {
    const deck = deckFor(3, 0, ['AS AH', 'KS KH', 'QS QH'], '2C 7D 9H 3S 4D');
    let s = table(3, { button: 0, rigged: [deck] });
    s = play(s, { type: 'call' }, { type: 'call' }, { type: 'check' });
    while (!s.result) s = apply(s, { type: 'check' });
    const shows = s.result!.log.filter((e) => e.text.startsWith('shows')).map((e) => e.seat);
    expect(shows).toEqual([1, 2, 0]);
  });
  it('all-in players have their cards turned up and the board is run out', () => {
    let s = table(2, { button: 0 });
    s = play(s, { type: 'raise', to: 1000 }, { type: 'call' });
    expect(s.result).not.toBeNull();
    expect(s.board.length).toBe(5);
    expect(s.result!.shown.every((h) => h && h.length === 2)).toBe(true);
  });
});

describe('tournament', () => {
  it('busted players are out, the last one standing wins, places are assigned', () => {
    let s = init({ seats: [0, 1, 2].map((i) => ({ name: `p${i}`, kind: 'bot' as const, level: 'pemberton' })), mode: 'tourney', startStack: 200 }, 4);
    const rng = mulberry32(5);
    let guard = 0;
    while (!s.over && guard++ < 20000) {
      if (s.result) { s = apply(s, { type: 'next' }); continue; }
      s = apply(s, decide(viewFor(s, s.toAct), s.toAct, 'pemberton', rng));
      expect(chips(s)).toBe(600);
    }
    expect(s.over).toBe(true);
    const pl = places(s);
    expect([...pl].sort()).toEqual([1, 2, 3]);
    expect(s.seats[pl.indexOf(1)].stack).toBe(600);
    expect(holdemEngine.result(s)).toEqual(pl.map((p) => (p === 1 ? 1 : 0)));
  });
});

describe('hidden information', () => {
  it('viewFor hides other hands, the deck and the seed', () => {
    const s = table(4, { button: 0 });
    const v = viewFor(s, 2);
    expect(v.deck).toEqual([]);
    expect(v.seed).toBe(0);
    expect(v.seats[2].hole?.length).toBe(2);
    for (const i of [0, 1, 3]) expect(v.seats[i].hole).toBeNull();
  });
  it('bots decide the same whatever the hidden cards are', () => {
    const rngSeed = 77;
    for (const bot of BOTS) {
      for (let k = 0; k < 40; k++) {
        let s = table(4, { button: k % 4 }, 100 + k);
        // advance a few random legal moves
        const r = mulberry32(k);
        for (let j = 0; j < (k % 5) && !s.result; j++) {
          const ms = legalMoves(s);
          s = apply(s, ms[Math.floor(r() * ms.length)]);
        }
        if (s.result) continue;
        const seat = s.toAct;
        // swap every other player's hole cards and the deck for different ones
        const other: PState = { ...s, seats: s.seats.map((p, i) => (i === seat ? p : { ...p, hole: [card('2C'), card('7D')] })), deck: s.deck.slice().reverse() };
        const a = decide(viewFor(s, seat), seat, bot.id, mulberry32(rngSeed));
        const b = decide(viewFor(other, seat), seat, bot.id, mulberry32(rngSeed));
        expect(viewFor(other, seat)).toEqual(viewFor(s, seat));
        expect(b).toEqual(a);
      }
    }
  });
});

describe('bots', () => {
  it('always make legal moves (checked inside the simulation), at every level and table size', () => {
    for (const n of [2, 3, 6]) {
      const levels = Array.from({ length: n }, (_, i) => BOTS[i % 4].id);
      const r = simulateCash(levels, 300, n * 17);
      expect(r.illegal).toBe(0);
      expect(r.net.reduce((a, b) => a + b, 0)).toBe(0);
    }
  });
  it('a 2000-hand bot-vs-bot simulation runs fast', () => {
    const r = simulateCash(['countess', 'ashgrove', 'wimble', 'pemberton', 'ashgrove', 'countess'], 2000, 3);
    expect(r.hands).toBe(2000);
    expect(r.ms).toBeLessThan(15000);
  });
  it('stronger bots beat weaker ones on average (heads-up, 2000 hands, seats swapped halfway)', () => {
    const ladder = BOTS.map((b) => b.id);
    const results: string[] = [];
    for (let i = 1; i < ladder.length; i++) {
      let total = 0;
      for (const seed of [1013, 2026]) total += headsUp(ladder[i], ladder[i - 1], 2000, seed).aBbPer100 / 2;
      results.push(`${ladder[i]} vs ${ladder[i - 1]}: ${total.toFixed(1)} bb/100`);
      expect(total).toBeGreaterThan(0);
    }
    // the top bot crushes the bottom one
    expect(headsUp('countess', 'pemberton', 2000, 5).aBbPer100).toBeGreaterThan(100);
    console.log(results.join('\n'));
  }, 120000);
});

describe('save and restore', () => {
  it('states survive JSON and keep playing identically', () => {
    let s = table(3, { button: 1 }, 55);
    const rng = mulberry32(1);
    for (let k = 0; k < 40; k++) {
      if (s.result) s = apply(s, { type: 'next' });
      else s = apply(s, decide(viewFor(s, s.toAct), s.toAct, 'ashgrove', rng));
    }
    const restored: PState = JSON.parse(JSON.stringify(s));
    expect(restored).toEqual(s);
    const m = s.result ? ({ type: 'next' } as PMove) : legalMoves(s)[0];
    expect(apply(restored, m)).toEqual(apply(s, m));
    expect(potTotal(restored)).toBe(potTotal(s));
  });
  it('cash game: a busted human can rebuy', () => {
    let s = table(2, { button: 0, stacks: [100, 1000] });
    const deck = deckFor(2, 0, ['7C 2D', 'AS AH'], 'KC QD 9H 3S 4D');
    s = init({ seats: [{ name: 'me', kind: 'human' }, { name: 'bot', kind: 'bot', level: 'pemberton' }], mode: 'cash', stacks: [100, 1000], rigged: [deck], button: 0 }, 3);
    s = play(s, { type: 'raise', to: 100 }, { type: 'call' });
    expect(s.seats[0].stack).toBe(0);
    expect(isLegal(s, { type: 'rebuy', seat: 0 })).toBe(true);
    s = apply(s, { type: 'rebuy', seat: 0 });
    expect(s.seats[0].stack).toBe(1000);
    s = apply(s, { type: 'next' });
    expect(s.result).toBeNull();
  });
});

import { adviceText, handText } from './advice';
describe('learner help', () => {
  it('names the hand in plain English', () => {
    expect(handText([card('8S'), card('8D')], [])).toMatch(/^You have a pair of eights/);
    expect(handText([card('8S'), card('8D')], [card('8C'), card('KH'), card('2D')])).toBe('You have three eights.');
    expect(handText([card('AH'), card('5H')], [card('KH'), card('9H'), card('2C')])).toBe('You have ace high, plus a flush draw.');
  });
  it('gives equity and pot odds from the player\'s own view', () => {
    let s = table(2, { button: 0 });
    s = apply(s, { type: 'raise', to: 40 });
    const t = adviceText(viewFor(s, 1), 1);
    expect(t).toMatch(/you win about \d+% of the time/);
    expect(t).toMatch(/It costs 30 to win 50, so you need to win 38% of the time/);
  });
});
