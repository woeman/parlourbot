import { describe, it, expect } from 'vitest';
import {
  dealGame, fromDeck, apply, isLegal, isExposed, coverers, rowOf, drawIndex, wasteIndex, wasteCards, stockCount, cardAt,
  removals, legalMoves, isWon, isStuck, pyramidLeft, PYR, PASSES, SCORE, type PState, type Move,
} from './engine';
import { solve } from './solver';
import { explainMove, greedyMove } from './hints';
import { tutorialDeck } from './tutorialDeal';
import { makeCard, makeDeck } from '@/cards/deck';
import type { Card, Rank, Suit } from '@/cards/types';

const C = (r: number, s: Suit): Card => makeCard(r as Rank, s);
const replay = (s: PState, ms: Move[]) => ms.reduce((x, m) => apply(x, m), s);

describe('layout', () => {
  it('28 cards in rows of 1..7, 24 in the talon, all distinct', () => {
    const s = dealGame(42);
    expect(s.pyr.length).toBe(PYR);
    expect(s.talon.length).toBe(24);
    expect(new Set([...s.pyr, ...s.talon].map((c) => c!.id)).size).toBe(52);
    expect([0, 1, 2, 3, 5, 6, 27].map(rowOf)).toEqual([0, 1, 1, 2, 2, 3, 6]);
    expect(dealGame(42)).toEqual(dealGame(42));
  });
  it('each card is covered by the two below it', () => {
    expect(coverers(0)).toEqual([1, 2]);
    expect(coverers(4)).toEqual([7, 8]);
    expect(coverers(21)).toEqual([]);
    const s = dealGame(1);
    for (let i = 0; i < 21; i++) expect(isExposed(s, i)).toBe(false);
    for (let i = 21; i < 28; i++) expect(isExposed(s, i)).toBe(true);
  });
});

/** a deck whose pyramid and talon we choose (rest filled in) */
function rig(pyr: string[], talon: string[]): PState {
  const all = makeDeck();
  const byId = new Map(all.map((c) => [c.id, c]));
  const used = new Set([...pyr, ...talon]);
  const rest = all.filter((c) => !used.has(c.id));
  const p = pyr.map((id) => byId.get(id)!);
  while (p.length < PYR) p.unshift(rest.shift()!);
  const t = [...talon.map((id) => byId.get(id)!), ...rest];
  return fromDeck([...p, ...t]);
}

describe('rules', () => {
  it('pairs must total 13, both uncovered; kings go alone', () => {
    const s = rig(['KS', '8H', '5C', 'QD', '2S', 'AD', '6H'], []);
    expect(isLegal(s, { t: 'pair', a: { k: 'p', i: 21 } })).toBe(true);
    expect(isLegal(s, { t: 'pair', a: { k: 'p', i: 22 }, b: { k: 'p', i: 23 } })).toBe(true);
    expect(isLegal(s, { t: 'pair', a: { k: 'p', i: 22 }, b: { k: 'p', i: 25 } })).toBe(false);
    expect(isLegal(s, { t: 'pair', a: { k: 'p', i: 24 }, b: { k: 'p', i: 26 } })).toBe(true); // Q + A
    expect(isLegal(s, { t: 'pair', a: { k: 'p', i: 22 } })).toBe(false); // an 8 can't go alone
    expect(isLegal(s, { t: 'pair', a: { k: 'p', i: 22 }, b: { k: 'p', i: 22 } })).toBe(false);
    expect(isLegal(s, { t: 'pair', a: { k: 'p', i: 15 }, b: { k: 'p', i: 22 } })).toBe(false); // covered
    const n = apply(s, { t: 'pair', a: { k: 'p', i: 22 }, b: { k: 'p', i: 23 } });
    expect(n.score).toBe(2 * SCORE.pyramidCard);
    expect(isExposed(n, 16)).toBe(true); // both its coverers (22, 23) are gone
    expect(isExposed(n, 15)).toBe(false);
    expect(n.out.map((c) => c.id)).toEqual(['8H', '5C']);
  });
  it('draw card and top waste card are both available, and pair with each other', () => {
    let s = rig([], ['9S', '4D', '7C']);
    expect(drawIndex(s)).toBe(-1);
    s = apply(s, { t: 'draw' });
    expect(cardAt(s, { k: 'd' })!.id).toBe('9S');
    expect(cardAt(s, { k: 'w' })).toBeNull();
    s = apply(s, { t: 'draw' });
    expect(cardAt(s, { k: 'd' })!.id).toBe('4D');
    expect(cardAt(s, { k: 'w' })!.id).toBe('9S');
    expect(isLegal(s, { t: 'pair', a: { k: 'd' }, b: { k: 'w' } })).toBe(true);
    s = apply(s, { t: 'pair', a: { k: 'd' }, b: { k: 'w' } });
    expect(s.score).toBe(2 * SCORE.talonCard);
    expect(cardAt(s, { k: 'd' })).toBeNull();
    expect(cardAt(s, { k: 'w' })).toBeNull();
    s = apply(s, { t: 'draw' });
    expect(cardAt(s, { k: 'd' })!.id).toBe('7C');
    expect(stockCount(s)).toBe(21);
  });
  it('removing the draw card leaves the waste top playable; the card under it is not', () => {
    let s = rig(['6S', '2C', '3C', '4C', '5C', '8C', '9C'], ['JH', '2H', '7D']);
    s = apply(apply(apply(s, { t: 'draw' }), { t: 'draw' }), { t: 'draw' }); // draw 7D, waste JH 2H
    expect(wasteCards(s).map((c) => c.id)).toEqual(['JH', '2H']);
    s = apply(s, { t: 'pair', a: { k: 'd' }, b: { k: 'p', i: 21 } }); // 7D + 6S
    expect(cardAt(s, { k: 'd' })).toBeNull();
    expect(cardAt(s, { k: 'w' })!.id).toBe('2H');
    expect(wasteIndex(s)).toBe(1);
  });
  it('three passes through the stock, in the same order each time', () => {
    let s = rig([], []);
    const first = s.talon.map((c) => c.id);
    for (let pass = 1; pass <= PASSES; pass++) {
      expect(s.pass).toBe(pass);
      const seen: string[] = [];
      while (isLegal(s, { t: 'draw' })) { s = apply(s, { t: 'draw' }); seen.push(cardAt(s, { k: 'd' })!.id); }
      expect(seen).toEqual(first);
      if (pass < PASSES) { expect(isLegal(s, { t: 'recycle' })).toBe(true); s = apply(s, { t: 'recycle' }); }
    }
    expect(isLegal(s, { t: 'recycle' })).toBe(false);
  });
  it('clearing the pyramid wins with a bonus; a dead end is detected', () => {
    let s = rig([], []);
    expect(isWon(s)).toBe(false);
    s = { ...s, pyr: s.pyr.map(() => null) };
    s.pyr[0] = C(13, 'S');
    const w = apply(s, { t: 'pair', a: { k: 'p', i: 0 } });
    expect(isWon(w)).toBe(true);
    expect(w.score).toBe(SCORE.pyramidCard + SCORE.clearBonus + SCORE.spareRedeal * (PASSES - 1));
    expect(legalMoves(w)).toEqual([]);
    expect(isStuck(w)).toBe(false);
    // stuck: stock spent, last pass, nothing pairs
    const t = { ...rig(['QS', 'QH', 'QD', 'QC', 'JS', 'JH', 'JD'], []), p: 24, pass: PASSES };
    t.tgone = t.talon.map(() => true);
    expect(removals(t).length).toBe(0);
    expect(isStuck(t)).toBe(true);
  });
});

describe('solver', () => {
  it('finds solutions that replay to a cleared pyramid', () => {
    let solved = 0;
    for (let seed = 1; seed <= 40; seed++) {
      const s = dealGame(seed);
      const r = solve(s, { maxNodes: 60_000 });
      if (r.status === 'solved') {
        solved++;
        expect(isWon(replay(s, r.moves)), `seed ${seed}`).toBe(true);
      }
    }
    expect(solved).toBeGreaterThan(15);
  });
  it('proves a hopeless position impossible', () => {
    // a truly impossible one: a 6 at the apex whose only 7s are all gone
    const u = dealGame(7);
    const v: PState = { ...u, pyr: u.pyr.slice(), tgone: u.tgone.slice() };
    v.pyr[0] = C(6, 'S');
    const sevens = new Set(['7S', '7H', '7D', '7C']);
    // remove every 7 from play: talon sevens gone, pyramid sevens replaced by kings
    v.talon.forEach((c, i) => { if (sevens.has(c.id)) v.tgone[i] = true; });
    v.pyr = v.pyr.map((c, i) => (i > 0 && c && sevens.has(c.id) ? C(13, 'S') : c));
    expect(solve(v).status).toBe('impossible');
  });
  it('solves from the middle of a game, and hints explain', () => {
    const s0 = dealGame(3);
    const r = solve(s0, { maxNodes: 150_000 });
    if (r.status !== 'solved') return;
    let s = s0;
    for (const m of r.moves.slice(0, 6)) {
      const t = explainMove(s, m);
      expect(t).not.toMatch(/undefined|null|NaN/);
      s = apply(s, m);
    }
    const r2 = solve(s);
    expect(r2.status).toBe('solved');
    expect(isWon(replay(s, r2.moves))).toBe(true);
  });
  it('greedy fallback always returns a legal move while one exists', () => {
    let s = dealGame(11);
    for (let k = 0; k < 200; k++) {
      const m = greedyMove(s);
      if (!m) { expect(legalMoves(s)).toEqual([]); break; }
      expect(isLegal(s, m)).toBe(true);
      s = apply(s, m);
      if (isWon(s)) break;
    }
  });
  it('finding a solvable deal is quick (a few seeds at most)', () => {
    const t0 = performance.now();
    let tries = 0;
    for (let seed = 500; ; seed++) {
      tries++;
      if (solve(dealGame(seed), { maxNodes: 60_000 }).status === 'solved') break;
    }
    expect(tries).toBeLessThan(15);
    expect(performance.now() - t0).toBeLessThan(10_000);
  });
});

describe('tutorial deal', () => {
  it('has 52 distinct cards and plays the scripted lesson', () => {
    const d = tutorialDeck();
    expect(new Set(d.map((c) => c.id)).size).toBe(52);
    let s = fromDeck(d);
    expect(s.pyr.slice(21).map((c) => c!.id)).toEqual(['9C', 'KD', '8H', '5S', '3D', '6C', '2S']);
    s = apply(s, { t: 'pair', a: { k: 'p', i: 22 } });
    s = apply(s, { t: 'pair', a: { k: 'p', i: 23 }, b: { k: 'p', i: 24 } });
    s = apply(s, { t: 'draw' });
    expect(cardAt(s, { k: 'd' })!.id).toBe('4H');
    s = apply(s, { t: 'pair', a: { k: 'd' }, b: { k: 'p', i: 21 } });
    expect(pyramidLeft(s)).toBe(24);
  });
});
