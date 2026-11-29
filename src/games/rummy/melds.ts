/**
 * Meld logic shared by Rummy and Gin Rummy: card values, meld validity, layoffs and an exact
 * deadwood-minimising meld finder. Pure functions, no DOM.
 */
import type { Card } from '@/cards/types';

/** Penalty / deadwood value: court cards 10, Ace 1, others pip value. */
export const cardValue = (c: Card) => (c.rank >= 10 ? 10 : c.rank);
export const handValue = (cards: Card[]) => cards.reduce((s, c) => s + cardValue(c), 0);

export type MeldKind = 'set' | 'run';

/** Three or four cards of one rank (one deck, so suits are automatically different). */
export function isSet(cards: Card[]): boolean {
  if (cards.length < 3 || cards.length > 4) return false;
  const r = cards[0].rank;
  if (r === 0 || !cards.every((c) => c.rank === r)) return false;
  return new Set(cards.map((c) => c.suit)).size === cards.length;
}

/**
 * If the cards form a run (3+ consecutive cards of one suit), return them in order, low to high.
 * Ace is low (A-2-3). With aceHigh, Ace may instead be high (Q-K-A), but never both at once (no K-A-2).
 */
export function runOrder(cards: Card[], aceHigh = false): Card[] | null {
  if (cards.length < 3) return null;
  const s = cards[0].suit;
  if (s === 'X' || !cards.every((c) => c.suit === s && c.rank > 0)) return null;
  const tryWith = (high: boolean) => {
    const v = (c: Card) => (high && c.rank === 1 ? 14 : c.rank);
    const sorted = cards.slice().sort((a, b) => v(a) - v(b));
    for (let i = 1; i < sorted.length; i++) if (v(sorted[i]) !== v(sorted[i - 1]) + 1) return null;
    return sorted;
  };
  return tryWith(false) ?? (aceHigh ? tryWith(true) : null);
}

export function meldKind(cards: Card[], aceHigh = false): MeldKind | null {
  if (isSet(cards)) return 'set';
  if (runOrder(cards, aceHigh)) return 'run';
  return null;
}

/** Put a meld's cards in table order (runs low to high, sets by suit). */
export function orderMeld(cards: Card[], aceHigh = false): Card[] {
  const run = runOrder(cards, aceHigh);
  if (run) return run;
  const so = ['S', 'H', 'C', 'D'];
  return cards.slice().sort((a, b) => so.indexOf(a.suit) - so.indexOf(b.suit));
}

/** Can `card` be added to this meld, keeping its kind? */
export function canLayOff(card: Card, meld: Card[], aceHigh = false): boolean {
  const kind = meldKind(meld, aceHigh);
  if (!kind) return false;
  return meldKind([...meld, card], aceHigh) === kind;
}

// ---------------------------------------------------------------------------
// Meld finder
// ---------------------------------------------------------------------------

/** Every valid meld (as a bitmask over `cards`) that can be formed from the hand: all set subsets and all run windows. */
export function candidateMeldMasks(cards: Card[], aceHigh = false): number[] {
  const out: number[] = [];
  // sets
  const byRank = new Map<number, number[]>();
  cards.forEach((c, i) => {
    if (c.rank === 0) return;
    const a = byRank.get(c.rank) ?? [];
    a.push(i);
    byRank.set(c.rank, a);
  });
  for (const idx of byRank.values()) {
    if (idx.length < 3) continue;
    const n = idx.length;
    for (let sub = 1; sub < 1 << n; sub++) {
      let bits = 0;
      let mask = 0;
      for (let k = 0; k < n; k++) if (sub & (1 << k)) { bits++; mask |= 1 << idx[k]; }
      if (bits >= 3 && bits <= 4) out.push(mask);
    }
  }
  // runs, per suit: map value (1..13, plus 14 for a high ace) -> card index
  for (const s of ['S', 'H', 'D', 'C']) {
    const at: number[] = new Array(15).fill(-1);
    cards.forEach((c, i) => {
      if (c.suit !== s) return;
      at[c.rank] = i;
      if (aceHigh && c.rank === 1) at[14] = i;
    });
    const top = aceHigh ? 14 : 13;
    for (let lo = 1; lo <= top - 2; lo++) {
      if (at[lo] < 0) continue;
      let mask = 1 << at[lo];
      for (let hi = lo + 1; hi <= top && at[hi] >= 0; hi++) {
        if (mask & (1 << at[hi])) break; // the same ace twice (A..K..A) is impossible
        mask |= 1 << at[hi];
        if (hi - lo >= 2) out.push(mask);
      }
    }
  }
  return out;
}

export interface Arrangement {
  melds: Card[][];
  deadwood: Card[];
  /** total value of the deadwood */
  value: number;
}

/**
 * Exact optimal arrangement: partitions the hand into non-overlapping melds and deadwood so that the
 * deadwood value is as small as possible (ties: fewer deadwood cards). Handles cards that could belong to
 * a set or a run by exhaustive search with memoisation over the bitmask of remaining cards.
 * Hands up to 30 cards are supported; Rummy hands are at most 11.
 */
export function bestArrangement(hand: Card[], aceHigh = false): Arrangement {
  const n = hand.length;
  if (n > 30) throw new Error('hand too large');
  const masks = candidateMeldMasks(hand, aceHigh);
  // each meld is listed under its lowest card index; when we process the lowest remaining card i,
  // a meld containing i whose lowest index is < i cannot be available (that lower card is already decided)
  const containing: number[][] = Array.from({ length: n }, () => []);
  for (const m of masks) containing[31 - Math.clz32(m & -m)].push(m);
  const vals = hand.map(cardValue);
  const memo = new Map<number, number>();
  const choice = new Map<number, number>(); // mask -> meld chosen (0 = card is deadwood)
  const SCALE = 64;
  const solve = (mask: number): number => {
    if (mask === 0) return 0;
    const hit = memo.get(mask);
    if (hit !== undefined) return hit;
    const i = 31 - Math.clz32(mask & -mask);
    let best = vals[i] * SCALE + 1 + solve(mask & ~(1 << i));
    let pick = 0;
    for (const m of containing[i]) {
      if ((m & mask) !== m) continue;
      const v = solve(mask & ~m);
      if (v < best) { best = v; pick = m; }
    }
    memo.set(mask, best);
    choice.set(mask, pick);
    return best;
  };
  const full = n === 0 ? 0 : n === 31 ? -1 >>> 0 : (1 << n) - 1;
  solve(full);
  const melds: Card[][] = [];
  const deadwood: Card[] = [];
  let mask = full;
  while (mask) {
    const i = 31 - Math.clz32(mask & -mask);
    const m = choice.get(mask) ?? 0;
    if (m) {
      const cs: Card[] = [];
      for (let k = 0; k < n; k++) if (m & (1 << k)) cs.push(hand[k]);
      melds.push(orderMeld(cs, aceHigh));
      mask &= ~m;
    } else {
      deadwood.push(hand[i]);
      mask &= ~(1 << i);
    }
  }
  return { melds, deadwood, value: handValue(deadwood) };
}

/** Deadwood value only (fast path for bots). */
export const deadwoodValue = (hand: Card[], aceHigh = false) => bestArrangement(hand, aceHigh).value;

export interface TableMeldLike {
  id: number;
  cards: Card[];
}

export interface LayoffPlan extends Arrangement {
  /** cards to lay off, in order, and the table meld each goes on */
  layoffs: { card: Card; meld: number }[];
}

/**
 * Best arrangement when cards may also be laid off on melds already on the table (Rummy, or the Gin
 * defender after a knock). Exhaustive over layoff choices (including chains, e.g. 5 then 4 onto 6-7-8),
 * memoised by the remaining hand and the table melds' current shape.
 */
export function bestWithLayoffs(hand: Card[], table: TableMeldLike[], aceHigh = false): LayoffPlan {
  const memo = new Map<string, LayoffPlan>();
  const go = (h: Card[], t: TableMeldLike[]): LayoffPlan => {
    const key = h.map((c) => c.id).sort().join(',') + '|' + t.map((m) => `${m.id}:${m.cards.length}:${m.cards[0].id}:${m.cards[m.cards.length - 1].id}`).join(';');
    const hit = memo.get(key);
    if (hit) return hit;
    const base = bestArrangement(h, aceHigh);
    let best: LayoffPlan = { ...base, layoffs: [] };
    if (base.value > 0 || base.deadwood.length > 0) {
      for (let i = 0; i < h.length; i++) {
        const c = h[i];
        for (let j = 0; j < t.length; j++) {
          if (!canLayOff(c, t[j].cards, aceHigh)) continue;
          const nt = t.slice();
          nt[j] = { id: t[j].id, cards: orderMeld([...t[j].cards, c], aceHigh) };
          const sub = go(h.filter((_, k) => k !== i), nt);
          if (sub.value < best.value || (sub.value === best.value && sub.deadwood.length < best.deadwood.length)) {
            best = { ...sub, layoffs: [{ card: c, meld: t[j].id }, ...sub.layoffs] };
          }
        }
      }
    }
    memo.set(key, best);
    return best;
  };
  return go(hand, table);
}
