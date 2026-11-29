import { describe, it, expect } from 'vitest';
import { makeDeck, deal, sortHand, shuffled } from './deck';
import { mulberry32 } from '@/core/rng';

describe('deck', () => {
  it('standard deck has 52 unique cards', () => {
    const d = makeDeck();
    expect(d.length).toBe(52);
    expect(new Set(d.map((c) => c.id)).size).toBe(52);
  });
  it('jokers and multiple decks', () => {
    expect(makeDeck({ jokers: 1 }).length).toBe(53);
    const two = makeDeck({ decks: 2 });
    expect(two.length).toBe(104);
    expect(new Set(two.map((c) => c.id)).size).toBe(104);
  });
  it('spider one-suit: 104 spades', () => {
    const d = makeDeck({ decks: 2, suits: ['S'] });
    expect(d.length).toBe(104);
    expect(d.every((c) => c.suit === 'S')).toBe(true);
    expect(new Set(d.map((c) => c.id)).size).toBe(104);
  });
  it('spider two-suit: 52 spades, 52 hearts', () => {
    const d = makeDeck({ decks: 2, suits: ['S', 'H'] });
    expect(d.filter((c) => c.suit === 'S').length).toBe(52);
    expect(d.filter((c) => c.suit === 'H').length).toBe(52);
  });
  it('deals round the table and shuffles deterministically', () => {
    const d = shuffled(makeDeck(), mulberry32(7));
    expect(shuffled(makeDeck(), mulberry32(7))).toEqual(d);
    const { hands, rest } = deal(d, 4, 13);
    expect(hands.map((h) => h.length)).toEqual([13, 13, 13, 13]);
    expect(rest.length).toBe(0);
    expect(hands[1][0]).toEqual(d[1]);
  });
  it('sorts hands', () => {
    const s = sortHand(makeDeck().slice(0, 13).reverse(), { aceHigh: true });
    expect(s[s.length - 1].rank).toBe(1);
  });
});
