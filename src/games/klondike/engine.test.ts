import { describe, it, expect } from 'vitest';
import {
  dealGame, dealFromDeck, apply, isLegal, legalMoves, autoTarget, greedyFinish, findHint, isWon, canStack, canFound,
  timeBonus, timedScore, SCORE, type KState, type Move, type Loc,
} from './engine';
import { solveSeed, solveState, findWinnableSeed, decodeCard, type SolverStep } from './solver';
import { TUTORIAL_DECK } from './tutorialDeal';
import { makeCard } from '@/cards/deck';
import type { Card, Rank, Suit } from '@/cards/types';

const C = (r: number, s: Suit): Card => makeCard(r as Rank, s);
const mv = (from: Loc, to: Loc, n = 1): Move => ({ t: 'move', from, to, n });
const empty = (): KState => ({ seed: 0, draw: 1, stock: [], waste: [], found: [[], [], [], []], tab: Array.from({ length: 7 }, () => ({ down: [], up: [] })), score: 0, moves: 0, recycles: 0 });

describe('deal', () => {
  it('deals 28 to the tableau (1..7, top face up) and 24 to the stock', () => {
    const s = dealGame(42, 1);
    expect(s.tab.map((p) => p.down.length + p.up.length)).toEqual([1, 2, 3, 4, 5, 6, 7]);
    expect(s.tab.every((p) => p.up.length === 1)).toBe(true);
    expect(s.stock.length).toBe(24);
    const ids = [...s.stock, ...s.tab.flatMap((p) => [...p.down, ...p.up])].map((c) => c.id);
    expect(new Set(ids).size).toBe(52);
  });
  it('is deterministic for a seed', () => {
    expect(dealGame(7, 3)).toEqual(dealGame(7, 3));
    expect(dealGame(7, 1).tab).not.toEqual(dealGame(8, 1).tab);
  });
});

describe('rules', () => {
  it('stacks down in alternating colours; only kings on empty piles', () => {
    expect(canStack(C(6, 'H'), C(7, 'S'))).toBe(true);
    expect(canStack(C(6, 'H'), C(7, 'D'))).toBe(false);
    expect(canStack(C(6, 'H'), C(8, 'S'))).toBe(false);
    expect(canStack(C(13, 'H'), undefined)).toBe(true);
    expect(canStack(C(12, 'H'), undefined)).toBe(false);
  });
  it('foundations build up by suit from the ace', () => {
    expect(canFound(C(1, 'S'), [])).toBe(true);
    expect(canFound(C(2, 'S'), [])).toBe(false);
    expect(canFound(C(2, 'S'), [C(1, 'S')])).toBe(true);
    expect(canFound(C(2, 'H'), [C(1, 'S')])).toBe(false);
  });
  it('moves runs and turns the next card over (+5), scores per Windows standard', () => {
    const s = empty();
    s.tab[0] = { down: [C(2, 'C')], up: [C(9, 'H'), C(8, 'S')] };
    s.tab[1] = { down: [], up: [C(10, 'C')] };
    const m = mv({ k: 't', i: 0 }, { k: 't', i: 1 }, 2);
    expect(isLegal(s, m)).toBe(true);
    const n = apply(s, m);
    expect(n.tab[1].up.map((c) => c.id)).toEqual(['10C', '9H', '8S']);
    expect(n.tab[0].up.map((c) => c.id)).toEqual(['2C']);
    expect(n.score).toBe(SCORE.turnOver);
    expect(n.moves).toBe(1);
    expect(() => apply(s, mv({ k: 't', i: 0 }, { k: 't', i: 1 }, 1))).toThrow();
  });
  it('waste to tableau +5, to foundation +10, foundation back to tableau -15', () => {
    let s = empty();
    s.waste = [C(1, 'H')];
    s.tab[0].up = [C(3, 'S')];
    s = apply(s, mv({ k: 'w' }, { k: 'f', i: 0 }));
    expect(s.score).toBe(10);
    s.waste = [C(2, 'H')];
    s = apply(s, mv({ k: 'w' }, { k: 't', i: 0 }));
    expect(s.score).toBe(15);
    s = apply(s, mv({ k: 't', i: 0 }, { k: 'f', i: 0 }));
    expect(s.score).toBe(25);
    s = apply(s, mv({ k: 'f', i: 0 }, { k: 't', i: 0 }));
    expect(s.score).toBe(10);
  });
  it('draw-1 and draw-3 turning, recycling and its penalties (never below zero)', () => {
    let s = dealGame(3, 3);
    s.score = 150;
    const top3 = s.stock.slice(-3).reverse().map((c) => c.id);
    s = apply(s, { t: 'draw' });
    expect(s.waste.map((c) => c.id)).toEqual(top3);
    while (s.stock.length) s = apply(s, { t: 'draw' });
    const wasteTop = s.waste[s.waste.length - 1].id;
    s = apply(s, { t: 'draw' }); // recycle 1: free in draw-3
    expect(s.stock.length).toBe(24);
    expect(s.stock[0].id).toBe(wasteTop); // order preserved: first card dealt comes back on top
    expect(s.score).toBe(150);
    for (let pass = 0; pass < 2; pass++) { while (s.stock.length) s = apply(s, { t: 'draw' }); s = apply(s, { t: 'draw' }); }
    expect(s.recycles).toBe(3);
    expect(s.score).toBe(130);
    let d1 = dealGame(3, 1);
    d1.score = 40;
    while (d1.stock.length) d1 = apply(d1, { t: 'draw' });
    d1 = apply(d1, { t: 'draw' });
    expect(d1.score).toBe(0);
  });
  it('time scoring', () => {
    expect(timeBonus(20_000)).toBe(0);
    expect(timeBonus(140_000)).toBe(5000);
    const s = empty();
    s.score = 100;
    expect(timedScore(s, 95_000)).toBe(82);
  });
  it('detects a win', () => {
    const s = empty();
    const suits: Suit[] = ['S', 'H', 'D', 'C'];
    s.found = suits.map((su) => Array.from({ length: 13 }, (_, i) => C(i + 1, su)));
    expect(isWon(s)).toBe(true);
    s.found[2].pop();
    expect(isWon(s)).toBe(false);
  });
});

describe('helpers', () => {
  it('tap-to-move prefers the foundation, then a matching pile, then an empty pile for kings', () => {
    const s = empty();
    s.found[0] = [C(1, 'S')];
    s.tab[0].up = [C(2, 'S')];
    s.tab[1].up = [C(7, 'H')];
    s.tab[2].up = [C(6, 'C')];
    s.tab[3] = { down: [C(4, 'D')], up: [C(13, 'D')] };
    expect(autoTarget(s, { k: 't', i: 0 }, 1)).toEqual({ k: 'f', i: 0 });
    expect(autoTarget(s, { k: 't', i: 2 }, 1)).toEqual({ k: 't', i: 1 });
    expect(autoTarget(s, { k: 't', i: 3 }, 1)).toEqual({ k: 't', i: 4 });
    expect(autoTarget(s, { k: 't', i: 1 }, 1)).toBeNull();
    s.tab[3].down = [];
    expect(autoTarget(s, { k: 't', i: 3 }, 1)).toBeNull(); // king already alone: moving it is pointless
  });
  it('legal moves never include illegal ones', () => {
    const s = dealGame(11, 1);
    for (const m of legalMoves(s)) expect(isLegal(s, m)).toBe(true);
  });
  it('hints suggest legal moves and explain them', () => {
    for (let seed = 1; seed < 30; seed++) {
      const s = dealGame(seed, 1);
      const h = findHint(s);
      expect(h.text.length).toBeGreaterThan(10);
      if (h.move) expect(isLegal(s, h.move)).toBe(true);
    }
  });
  it('greedy finish completes a game once everything is face up', () => {
    const s = empty();
    const suits: Suit[] = ['S', 'H', 'D', 'C'];
    s.found = suits.map((su) => Array.from({ length: 10 }, (_, i) => C(i + 1, su)));
    s.tab[0].up = [C(13, 'S'), C(12, 'H'), C(11, 'S')];
    s.tab[1].up = [C(13, 'H'), C(12, 'S'), C(11, 'H')];
    s.stock = [C(13, 'D'), C(11, 'C')];
    s.waste = [C(12, 'D'), C(13, 'C'), C(11, 'D'), C(12, 'C')];
    const moves = greedyFinish(s)!;
    expect(moves).not.toBeNull();
    let t = s;
    for (const m of moves) t = apply(t, m);
    expect(isWon(t)).toBe(true);
  });
});

/** Replay a solver path with the real rules (drawing through the stock as needed). */
function replay(s0: KState, path: SolverStep[]): KState {
  let s = s0;
  const bring = (c: number) => {
    const { suit, rank } = decodeCard(c);
    for (let k = 0; k < 80; k++) {
      const t = s.waste[s.waste.length - 1];
      if (t && t.suit === suit && t.rank === rank) return;
      s = apply(s, { t: 'draw' });
    }
    throw new Error('card not reachable');
  };
  for (const st of path) {
    if (st.k === 'done') { for (const m of greedyFinish(s)!) s = apply(s, m); continue; }
    if (st.k === 'pf') { const c = s.tab[st.i].up[s.tab[st.i].up.length - 1]; s = apply(s, mv({ k: 't', i: st.i }, { k: 'f', i: foundIx(s, c) })); }
    if (st.k === 'tf') { bring(st.c); const c = s.waste[s.waste.length - 1]; s = apply(s, mv({ k: 'w' }, { k: 'f', i: foundIx(s, c) })); }
    if (st.k === 'pp') s = apply(s, mv({ k: 't', i: st.i }, { k: 't', i: st.j }, st.n));
    if (st.k === 'tp') { bring(st.c); s = apply(s, mv({ k: 'w' }, { k: 't', i: st.j })); }
    if (st.k === 'fp') { const su = 'SHDC'[st.s]; s = apply(s, mv({ k: 'f', i: s.found.findIndex((f) => f[0]?.suit === su) }, { k: 't', i: st.j })); }
  }
  return s;
}
function foundIx(s: KState, c: Card) {
  const i = s.found.findIndex((f) => f.length && f[0].suit === c.suit);
  return i >= 0 ? i : s.found.findIndex((f) => !f.length);
}

describe('solver (draw one)', () => {
  it('solutions found for several seeds replay to a real win', () => {
    let checked = 0;
    for (let seed = 1; seed <= 40 && checked < 12; seed++) {
      const r = solveSeed(seed, 30000);
      if (!r.solved) continue;
      checked++;
      const end = replay(dealGame(seed, 1), r.path!);
      expect(isWon(end)).toBe(true);
    }
    expect(checked).toBe(12);
  });
  it('finds winnable deals quickly and reproducibly', () => {
    const times: number[] = [];
    for (const start of [1, 1000, 123456, 99999999, 31337, 2024, 77, 4242]) {
      const t0 = performance.now();
      const a = findWinnableSeed(start, { maxNodes: 30000 });
      times.push(performance.now() - t0);
      expect(a.solved).toBe(true);
      expect(findWinnableSeed(start, { maxNodes: 30000 }).seed).toBe(a.seed);
      expect(solveSeed(a.seed, 30000).solved).toBe(true);
    }
    const avg = times.reduce((x, y) => x + y, 0) / times.length;
    // desktop budget; phones are ~3-5x slower and the game runs this in a worker
    expect(avg).toBeLessThan(400);
  });
  it('proves a hopeless position unsolvable', () => {
    // two kings of the same colour buried under each other's needed cards with no moves at all
    const s = empty();
    s.tab[0] = { down: [C(1, 'S')], up: [C(5, 'H')] };
    s.tab[1] = { down: [C(1, 'H')], up: [C(5, 'D')] };
    s.found = [[], [], [], []];
    // only these 4 cards remain in play: fake a nearly-finished game by filling foundations elsewhere is not
    // possible without the aces, so this position has no legal progress
    const r = solveState(s, 5000);
    expect(r.solved).toBe(false);
    expect(r.exhausted).toBe(true);
  });
  it('tutorial deal is winnable in draw one', () => {
    const s = dealFromDeck(TUTORIAL_DECK, 0, 1);
    expect(solveState(s, 200000).solved).toBe(true);
  });
});

describe('tutorial deal', () => {
  it('the scripted taps go where the lesson says', () => {
    let s = dealFromDeck(TUTORIAL_DECK, 0, 1);
    const tapTop = (i: number) => { const n = 1; const to = autoTarget(s, { k: 't', i }, n)!; s = apply(s, { t: 'move', from: { k: 't', i }, to, n }); return to; };
    expect(s.tab[0].up[0].id).toBe('AH');
    expect(tapTop(0).k).toBe('f');
    expect(s.tab[5].up[0].id).toBe('7S');
    expect(tapTop(5)).toEqual({ k: 't', i: 3 });
    expect(s.tab[5].up[0].id).toBe('2H');
    expect(tapTop(5).k).toBe('f');
    s = apply(s, { t: 'draw' });
    expect(s.waste[0].id).toBe('KC');
    expect(autoTarget(s, { k: 'w' }, 1)).toEqual({ k: 't', i: 0 });
  });
});
