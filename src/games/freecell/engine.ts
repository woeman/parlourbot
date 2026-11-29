/**
 * FreeCell: pure rules. No DOM. Cards are the shared Card Table JSON cards.
 *
 * Layout: 4 free cells, 4 foundations (one per suit, fixed order S H D C), 8 cascades (columns).
 * Deals follow the classic Microsoft FreeCell numbering (see msDeal), so deal #1 here is deal #1 everywhere.
 */
import { makeCard } from '@/cards/deck';
import type { Card, Rank, Suit } from '@/cards/types';

export const FOUND_SUITS: Suit[] = ['S', 'H', 'D', 'C'];
export const MAX_DEAL = 1_000_000;
/** The eight impossible deals among Microsoft deals 1..1,000,000 (Solitaire Laboratory FAQ). 11982 is the famous one. */
export const IMPOSSIBLE_DEALS = [11982, 146692, 186216, 455889, 495505, 512118, 517776, 781948];

export interface FState {
  deal: number;
  cells: (Card | null)[];
  /** found[i] holds suit FOUND_SUITS[i], Ace first */
  found: Card[][];
  cols: Card[][];
  moves: number;
}

/** c = column, f = free cell, h = home (foundation) */
export type Loc = { k: 'c'; i: number } | { k: 'f'; i: number } | { k: 'h'; i: number };
export interface Move { from: Loc; to: Loc; n: number }

// ---------- Microsoft deal numbers ----------

/**
 * The Microsoft FreeCell shuffle (Rosetta Code "Deal cards for FreeCell"):
 *   seed = (seed * 214013 + 2531011) mod 2^31, random = seed >> 16.
 *   Deck AC AD AH AS 2C ... KS. Repeatedly take index random % length, swap it with the last card, remove it, deal it.
 *   Dealt cards go across 8 columns, row by row.
 */
export function msDealOrder(deal: number): Card[] {
  const MS_SUITS: Suit[] = ['C', 'D', 'H', 'S'];
  const deck: Card[] = [];
  for (let r = 1; r <= 13; r++) for (const s of MS_SUITS) deck.push(makeCard(r as Rank, s));
  let seed = deal >>> 0;
  const rand = () => {
    // 214013 * seed can exceed 2^53, so split the multiply to stay exact.
    seed = (((seed * 214013) % 2147483648) + 2531011) % 2147483648;
    return seed >> 16;
  };
  const out: Card[] = [];
  while (deck.length) {
    const j = rand() % deck.length;
    const last = deck.length - 1;
    [deck[j], deck[last]] = [deck[last], deck[j]];
    out.push(deck.pop()!);
  }
  return out;
}

export function dealGame(deal: number): FState {
  const order = msDealOrder(deal);
  return fromDealOrder(order, deal);
}

export function fromDealOrder(order: Card[], deal = 0): FState {
  const cols: Card[][] = Array.from({ length: 8 }, () => []);
  order.forEach((c, i) => cols[i % 8].push(c));
  return { deal, cells: [null, null, null, null], found: [[], [], [], []], cols, moves: 0 };
}

// ---------- rules ----------

export const isRedSuit = (s: Card['suit']) => s === 'H' || s === 'D';
export const foundIndex = (c: Card) => FOUND_SUITS.indexOf(c.suit as Suit);

/** may `c` go on top of `onto` in a cascade? (down by one, alternating colour; anything on an empty column) */
export function canStack(c: Card, onto: Card | undefined): boolean {
  if (!onto) return true;
  return onto.rank === c.rank + 1 && isRedSuit(onto.suit) !== isRedSuit(c.suit);
}
export function canFound(c: Card, s: FState): boolean {
  return s.found[foundIndex(c)].length === c.rank - 1;
}

export const freeCells = (s: FState) => s.cells.filter((c) => !c).length;
export const emptyCols = (s: FState) => s.cols.filter((c) => !c.length).length;

/**
 * Largest run that can be moved in one go (a "supermove"): (free cells + 1) * 2^(empty columns).
 * When the destination is itself an empty column it can't be used as storage, so it doesn't count.
 */
export function maxRun(s: FState, toEmpty: boolean): number {
  const e = emptyCols(s) - (toEmpty ? 1 : 0);
  return (freeCells(s) + 1) * 2 ** Math.max(0, e);
}

/** length of the ordered run (alternating colours, descending) at the bottom of a column */
export function runLength(col: Card[]): number {
  if (!col.length) return 0;
  let n = 1;
  for (let i = col.length - 1; i > 0; i--) {
    if (canStack(col[i], col[i - 1])) n++;
    else break;
  }
  return n;
}

export function cardsAt(s: FState, l: Loc, n = 1): Card[] {
  if (l.k === 'f') return s.cells[l.i] ? [s.cells[l.i]!] : [];
  if (l.k === 'h') return s.found[l.i].length ? [s.found[l.i][s.found[l.i].length - 1]] : [];
  return s.cols[l.i].slice(Math.max(0, s.cols[l.i].length - n));
}

export function isLegal(s: FState, m: Move): boolean {
  const { from, to, n } = m;
  if (from.k === 'h') return false; // cards never come back off the foundations
  if (from.k === to.k && from.i === to.i) return false;
  if (n < 1) return false;
  if (from.k === 'f') {
    if (n !== 1 || !s.cells[from.i]) return false;
  } else {
    const col = s.cols[from.i];
    if (n > col.length || n > runLength(col)) return false;
  }
  const moving = cardsAt(s, from, n);
  const head = moving[0];
  if (to.k === 'h') return n === 1 && foundIndex(head) === to.i && canFound(head, s);
  if (to.k === 'f') return n === 1 && !s.cells[to.i];
  const dest = s.cols[to.i];
  if (!canStack(head, dest[dest.length - 1])) return false;
  return n <= maxRun(s, dest.length === 0);
}

export function apply(s: FState, m: Move, countMove = true): FState {
  if (!isLegal(s, m)) throw new Error(`illegal move ${JSON.stringify(m)}`);
  const cells = s.cells.slice();
  const found = s.found.map((f) => f.slice());
  const cols = s.cols.map((c) => c.slice());
  let moving: Card[];
  if (m.from.k === 'f') { moving = [cells[m.from.i]!]; cells[m.from.i] = null; }
  else moving = cols[m.from.i].splice(cols[m.from.i].length - m.n, m.n);
  if (m.to.k === 'f') cells[m.to.i] = moving[0];
  else if (m.to.k === 'h') found[m.to.i].push(moving[0]);
  else cols[m.to.i].push(...moving);
  return { ...s, cells, found, cols, moves: s.moves + (countMove ? 1 : 0) };
}

export const isWon = (s: FState) => s.found.every((f) => f.length === 13);
export const cardsHome = (s: FState) => s.found.reduce((a, f) => a + f.length, 0);

/**
 * A card is safe to send home automatically when no card still in play could ever need to sit on it:
 * twos and aces always; otherwise both foundations of the other colour must already hold rank - 1.
 * (The usual conservative rule; Microsoft FreeCell is similar.)
 */
export function isSafeHome(c: Card, s: FState): boolean {
  if (!canFound(c, s)) return false;
  if (c.rank <= 2) return true;
  const red = isRedSuit(c.suit);
  return FOUND_SUITS.every((su, i) => isRedSuit(su) === red || s.found[i].length >= c.rank - 1);
}

/** next safe automatic move to a foundation, or null */
export function autoMove(s: FState): Move | null {
  for (let i = 0; i < 4; i++) {
    const c = s.cells[i];
    if (c && isSafeHome(c, s)) return { from: { k: 'f', i }, to: { k: 'h', i: foundIndex(c) }, n: 1 };
  }
  for (let i = 0; i < 8; i++) {
    const col = s.cols[i];
    const c = col[col.length - 1];
    if (c && isSafeHome(c, s)) return { from: { k: 'c', i }, to: { k: 'h', i: foundIndex(c) }, n: 1 };
  }
  return null;
}

/** apply all safe automatic moves (they don't count as moves) */
export function settle(s: FState): { state: FState; auto: Move[] } {
  const auto: Move[] = [];
  let m: Move | null;
  while ((m = autoMove(s))) { auto.push(m); s = apply(s, m, false); }
  return { state: s, auto };
}

/**
 * Where a tapped card (or run) should go. Prefers the foundation, then a column it fits on
 * (longest legal run onto a non-empty column), then an empty column, then a free cell.
 * Returns the move with the number of cards to move.
 */
export function tapTarget(s: FState, from: Loc, n: number): Move | null {
  if (from.k === 'h') return null;
  if (n === 1) {
    const c = cardsAt(s, from)[0];
    if (!c) return null;
    const home: Move = { from, to: { k: 'h', i: foundIndex(c) }, n: 1 };
    if (isLegal(s, home)) return home;
  }
  for (let i = 0; i < 8; i++) {
    const m: Move = { from, to: { k: 'c', i }, n };
    if (s.cols[i].length && isLegal(s, m)) return m;
  }
  // a run whose head doesn't fit anywhere: maybe a shorter tail fits on a column
  if (from.k === 'c') {
    for (let k = n - 1; k >= 1; k--) {
      for (let i = 0; i < 8; i++) {
        const m: Move = { from, to: { k: 'c', i }, n: k };
        if (s.cols[i].length && isLegal(s, m)) return m;
      }
    }
  }
  const emptyI = s.cols.findIndex((c) => !c.length);
  const fromWholeCol = from.k === 'c' && s.cols[from.i].length === n;
  if (emptyI >= 0 && !fromWholeCol) {
    // as many as the supermove allows
    const k = Math.min(n, maxRun(s, true));
    const m: Move = { from, to: { k: 'c', i: emptyI }, n: k };
    if (isLegal(s, m)) return m;
  }
  if (n === 1 || (from.k === 'c')) {
    const cell = s.cells.findIndex((c) => !c);
    if (cell >= 0) {
      const m: Move = { from, to: { k: 'f', i: cell }, n: 1 };
      if (from.k !== 'f' && isLegal(s, m)) return m;
    }
  }
  return null;
}

export function legalMoves(s: FState): Move[] {
  const out: Move[] = [];
  const froms: { l: Loc; max: number }[] = [];
  for (let i = 0; i < 4; i++) if (s.cells[i]) froms.push({ l: { k: 'f', i }, max: 1 });
  for (let i = 0; i < 8; i++) if (s.cols[i].length) froms.push({ l: { k: 'c', i }, max: runLength(s.cols[i]) });
  for (const { l, max } of froms) {
    for (let n = 1; n <= max; n++) {
      for (let i = 0; i < 4; i++) { const m: Move = { from: l, to: { k: 'h', i }, n }; if (isLegal(s, m)) out.push(m); }
      for (let i = 0; i < 4; i++) { const m: Move = { from: l, to: { k: 'f', i }, n }; if (isLegal(s, m)) { out.push(m); break; } }
      for (let i = 0; i < 8; i++) { const m: Move = { from: l, to: { k: 'c', i }, n }; if (isLegal(s, m)) out.push(m); }
    }
  }
  return out;
}

export function describeLoc(l: Loc): string {
  if (l.k === 'f') return 'a free cell';
  if (l.k === 'h') return 'its foundation';
  return `column ${l.i + 1}`;
}

/** best-times key */
export const DIFFICULTY = 'standard';

/** every column is one ordered run: the rest is a formality and can be played out automatically */
export function isFinishable(s: FState): boolean {
  return s.cols.every((c) => runLength(c) === c.length);
}
/** any card that can go home right now (used to play out a finishable game) */
export function anyHomeMove(s: FState): Move | null {
  for (let i = 0; i < 4; i++) {
    const c = s.cells[i];
    if (c && canFound(c, s)) return { from: { k: 'f', i }, to: { k: 'h', i: foundIndex(c) }, n: 1 };
  }
  for (let i = 0; i < 8; i++) {
    const c = s.cols[i][s.cols[i].length - 1];
    if (c && canFound(c, s)) return { from: { k: 'c', i }, to: { k: 'h', i: foundIndex(c) }, n: 1 };
  }
  return null;
}

/** a random playable deal number (never one of the impossible eight) */
export function randomDeal(rand: () => number): number {
  for (;;) {
    const d = 1 + Math.floor(rand() * MAX_DEAL);
    if (!IMPOSSIBLE_DEALS.includes(d)) return d;
  }
}

/** key of a position for caching hints */
export const posKey = (s: FState) => s.cells.map((c) => c?.id ?? '-').join(',') + '|' + s.cols.map((c) => c.map((x) => x.id).join(',')).join('/');
