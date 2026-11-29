import { describe, it, expect } from 'vitest';
import {
  dealGame, dealFromDeck, apply, applyMove, isLegal, canDeal, runLength, legalMoves, autoTarget, findHint, isWon, undoTo, scoreOf, stateKey,
  type SState, type Move,
} from './engine';
import { TUTORIAL_DECK } from './tutorialDeal';
import { makeCard } from '@/cards/deck';
import type { Card, Rank, Suit } from '@/cards/types';

const C = (r: number, s: Suit, copy = 0): Card => makeCard(r as Rank, s, copy);
const mv = (from: number, n: number, to: number): Move => ({ t: 'move', from, n, to });
const blank = (): SState => ({ seed: 0, suits: 4, tab: Array.from({ length: 10 }, () => ({ down: [], up: [] })), stock: [], done: [], moves: 0, undos: 0, score: 500 });
const fill = (s: SState) => { s.tab.forEach((p, i) => { if (!p.up.length && !p.down.length) p.up.push(C(2 + (i % 3), 'D', i)); }); return s; };

describe('deal', () => {
  for (const suits of [1, 2, 4] as const) {
    it(`${suits}-suit: 104 cards, 54 dealt (6,6,6,6,5,...), 50 in stock`, () => {
      const s = dealGame(9, suits);
      expect(s.tab.map((p) => p.down.length + p.up.length)).toEqual([6, 6, 6, 6, 5, 5, 5, 5, 5, 5]);
      expect(s.tab.every((p) => p.up.length === 1)).toBe(true);
      expect(s.stock.length).toBe(50);
      const all = [...s.stock, ...s.tab.flatMap((p) => [...p.down, ...p.up])];
      expect(new Set(all.map((c) => c.id)).size).toBe(104);
      expect(new Set(all.map((c) => c.suit)).size).toBe(suits);
      expect(s.score).toBe(500);
    });
  }
  it('is seeded', () => {
    expect(dealGame(5, 2)).toEqual(dealGame(5, 2));
  });
});

describe('rules', () => {
  it('builds down regardless of suit, but only same-suit runs move together', () => {
    const s = fill(blank());
    s.tab[0].up = [C(9, 'S'), C(8, 'S'), C(7, 'H')];
    s.tab[1].up = [C(8, 'D')];
    s.tab[2].up = [C(10, 'C')];
    expect(runLength(s.tab[0])).toBe(1);
    expect(isLegal(s, mv(0, 1, 1))).toBe(true); // 7H on 8D: any suit
    expect(isLegal(s, mv(0, 2, 2))).toBe(false); // 8S-7H is not one suit
    s.tab[0].up = [C(9, 'S'), C(8, 'S'), C(7, 'S')];
    expect(runLength(s.tab[0])).toBe(3);
    expect(isLegal(s, mv(0, 3, 2))).toBe(true);
    expect(isLegal(s, mv(0, 2, 2))).toBe(false); // 8 can't go on 10
  });
  it('any card or run may fill an empty pile; the card beneath turns over', () => {
    const s = fill(blank());
    s.tab[3] = { down: [], up: [] };
    s.tab[0] = { down: [C(4, 'C')], up: [C(6, 'H'), C(5, 'H')] };
    expect(isLegal(s, mv(0, 2, 3))).toBe(true);
    const n = apply(s, mv(0, 2, 3));
    expect(n.tab[0].up.map((c) => c.id)).toEqual(['4C']);
    expect(n.tab[3].up.length).toBe(2);
  });
  it('deals ten from the stock only when no pile is empty', () => {
    const s = dealGame(3, 4);
    expect(canDeal(s)).toBe(true);
    const n = apply(s, { t: 'deal' });
    expect(n.stock.length).toBe(40);
    expect(n.tab.every((p, i) => p.up.length === 2 && p.up[1].id === s.stock[s.stock.length - 1 - i].id)).toBe(true);
    const e = { ...n, tab: n.tab.map((p, i) => (i === 4 ? { down: [], up: [] } : p)) };
    expect(canDeal(e)).toBe(false);
    expect(() => apply(e, { t: 'deal' })).toThrow();
  });
  it('a complete King-to-Ace run of one suit goes to the foundation (+100)', () => {
    const s = fill(blank());
    s.tab[0] = { down: [C(9, 'C')], up: Array.from({ length: 12 }, (_, i) => C(13 - i, 'H')) }; // K..2
    s.tab[1] = { down: [], up: [C(5, 'D', 5), C(1, 'H')] };
    const r = applyMove(s, mv(1, 1, 0));
    expect(r.completed).toEqual([0]);
    expect(r.state.done.map((run) => run[0].id)).toEqual(['KH']);
    expect(r.state.done[0].length).toBe(13);
    expect(r.state.tab[0].up.map((c) => c.id)).toEqual(['9C']);
    expect(r.state.score).toBe(500 + 100 - 1);
  });
  it('a dealt card can complete a run too', () => {
    const s = fill(blank());
    s.tab[0] = { down: [], up: Array.from({ length: 12 }, (_, i) => C(13 - i, 'S')) };
    s.stock = Array.from({ length: 10 }, (_, i) => (i === 9 ? C(1, 'S') : C(7, 'D', i)));
    const r = applyMove(s, { t: 'deal' });
    expect(r.completed).toEqual([0]);
    expect(r.state.tab[0].up.length).toBe(0);
  });
  it('scoring: 500, -1 per move, -1 per undo, +100 per run; winning total = 1300 - moves - undos', () => {
    let s = dealGame(1, 1);
    const prev = s;
    s = apply(s, { t: 'deal' });
    expect(s.score).toBe(499);
    const u = undoTo(prev, s);
    expect(u.stock.length).toBe(50);
    expect(u.score).toBe(498);
    expect(scoreOf({ done: Array(8).fill('S'), moves: 150, undos: 3 })).toBe(1300 - 153);
  });
  it('detects a win', () => {
    const s = blank();
    s.done = Array.from({ length: 8 }, () => []);
    expect(isWon(s)).toBe(true);
    s.done.pop();
    expect(isWon(s)).toBe(false);
  });
});

describe('helpers', () => {
  it('tap prefers a same-suit target over another suit, and avoids empty piles when it can', () => {
    const s = fill(blank());
    s.tab[0].up = [C(9, 'S')];
    s.tab[1].up = [C(10, 'H')];
    s.tab[2].up = [C(10, 'S')];
    s.tab[3] = { down: [], up: [] };
    expect(autoTarget(s, 0, 1)).toBe(2);
    s.tab[2].up = [C(4, 'C')];
    expect(autoTarget(s, 0, 1)).toBe(1);
    s.tab[1].up = [C(4, 'C', 1)];
    expect(autoTarget(s, 0, 1)).toBe(3);
  });
  it('hints are legal and never suggest pointless shuffles', () => {
    for (let seed = 1; seed < 25; seed++) for (const suits of [1, 2, 4] as const) {
      let s = dealGame(seed, suits);
      for (let k = 0; k < 30; k++) {
        const h = findHint(s);
        expect(h.text.length).toBeGreaterThan(10);
        if (!h.move) break;
        expect(isLegal(s, h.move)).toBe(true);
        s = apply(s, h.move);
        if (isWon(s)) break;
      }
    }
  });
  it('following hints never undoes the previous move, and uses the whole stock', () => {
    for (const seed of [2, 3, 4]) {
      let s = dealGame(seed, 1);
      let last: Move | null = null;
      const seen = new Set<string>([stateKey(s)]);
      for (let k = 0; k < 3000 && !isWon(s); k++) {
        const h = findHint(s, seen);
        if (!h.move) break;
        if (last && last.t === 'move' && h.move.t === 'move') expect(h.move.from === last.to && h.move.to === last.from && h.move.n === last.n).toBe(false);
        s = apply(s, h.move);
        seen.add(stateKey(s));
        last = h.move;
      }
      expect(isWon(s) || s.stock.length === 0).toBe(true);
    }
  });
  it('legal move list is consistent', () => {
    const s = dealGame(4, 2);
    for (const m of legalMoves(s)) expect(isLegal(s, m)).toBe(true);
  });
});

describe('tutorial deal', () => {
  it('scripted taps go where the lesson says', () => {
    let s = dealFromDeck(TUTORIAL_DECK, 0, 1);
    expect(s.tab.slice(0, 3).map((p) => p.up[0].rank)).toEqual([9, 10, 11]);
    expect(autoTarget(s, 0, 1)).toBe(1);
    s = apply(s, mv(0, 1, 1));
    expect(s.tab[0].up[0].rank).toBe(8);
    expect(autoTarget(s, 0, 1)).toBe(1);
    s = apply(s, mv(0, 1, 1));
    expect(runLength(s.tab[1])).toBe(3);
    expect(autoTarget(s, 1, 3)).toBe(2);
    s = apply(s, mv(1, 3, 2));
    expect(canDeal(s)).toBe(true);
  });
});
