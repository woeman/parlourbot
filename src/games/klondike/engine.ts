/**
 * Klondike (Solitaire) rules engine. Pure, deterministic, JSON-serialisable state.
 * Standard Windows scoring (see RULES.md), unlimited redeals in both draw modes.
 */
import { makeDeck, shuffled } from '@/cards/deck';
import { mulberry32 } from '@/core/rng';
import { isRed, type Card, type Suit } from '@/cards/types';

export type DrawMode = 1 | 3;
export interface Pile { down: Card[]; up: Card[] }
export interface KState {
  seed: number;
  draw: DrawMode;
  /** face-down stock; the top card is the LAST element */
  stock: Card[];
  /** face-up waste; the top card is the LAST element */
  waste: Card[];
  /** four foundations, each built A..K in one suit (any ace may start any empty foundation) */
  found: Card[][];
  tab: Pile[];
  score: number;
  moves: number;
  /** how many times the waste has been turned back into stock */
  recycles: number;
}

export type Loc = { k: 'w' } | { k: 'f'; i: number } | { k: 't'; i: number };
export type Move =
  | { t: 'draw' }
  | { t: 'move'; from: Loc; to: Loc; /** number of cards (tableau runs) */ n: number };

export const SCORE = { toFoundation: 10, wasteToTableau: 5, turnOver: 5, foundationToTableau: -15, recycle1: -100, recycle3: -20 };

export function dealGame(seed: number, draw: DrawMode): KState {
  const deck = shuffled(makeDeck(), mulberry32(seed));
  return dealFromDeck(deck, seed, draw);
}

/** Deal a given ordered deck: row by row into seven piles (pile i gets i+1 cards), rest to stock. */
export function dealFromDeck(deck: Card[], seed: number, draw: DrawMode): KState {
  const tab: Pile[] = Array.from({ length: 7 }, () => ({ down: [], up: [] }));
  let k = 0;
  for (let r = 0; r < 7; r++) for (let i = r; i < 7; i++) {
    if (i === r) tab[i].up.push(deck[k++]);
    else tab[i].down.push(deck[k++]);
  }
  const stock = deck.slice(k).reverse(); // first remaining card is the top of the stock
  return { seed, draw, stock, waste: [], found: [[], [], [], []], tab, score: 0, moves: 0, recycles: 0 };
}

export function clone(s: KState): KState {
  return {
    ...s,
    stock: s.stock.slice(),
    waste: s.waste.slice(),
    found: s.found.map((f) => f.slice()),
    tab: s.tab.map((p) => ({ down: p.down.slice(), up: p.up.slice() })),
  };
}

const top = <T,>(a: T[]): T | undefined => a[a.length - 1];

export function canStack(card: Card, onto: Card | undefined): boolean {
  if (!onto) return card.rank === 13;
  return onto.rank === card.rank + 1 && isRed(onto) !== isRed(card);
}

export function canFound(card: Card, f: Card[]): boolean {
  const t = top(f);
  if (!t) return card.rank === 1;
  return t.suit === card.suit && t.rank + 1 === card.rank;
}

/** Index of the foundation a card can go to, or -1. Prefers the foundation already holding its suit. */
export function foundationFor(s: KState, card: Card): number {
  for (let i = 0; i < 4; i++) if (s.found[i].length && canFound(card, s.found[i])) return i;
  if (card.rank === 1) return s.found.findIndex((f) => f.length === 0);
  return -1;
}

/** The cards that would be picked up from `from` (n cards). */
export function cardsAt(s: KState, from: Loc, n: number): Card[] {
  if (from.k === 'w') return n === 1 && s.waste.length ? [top(s.waste)!] : [];
  if (from.k === 'f') return n === 1 && s.found[from.i].length ? [top(s.found[from.i])!] : [];
  const up = s.tab[from.i].up;
  return n >= 1 && n <= up.length ? up.slice(up.length - n) : [];
}

export function isLegal(s: KState, m: Move): boolean {
  if (m.t === 'draw') return s.stock.length > 0 || s.waste.length > 0;
  const { from, to, n } = m;
  if (from.k === to.k && (from as { i?: number }).i === (to as { i?: number }).i) return false;
  const cards = cardsAt(s, from, n);
  if (!cards.length) return false;
  if (to.k === 'w') return false;
  if (to.k === 'f') return n === 1 && canFound(cards[0], s.found[to.i]);
  return canStack(cards[0], top(s.tab[to.i].up) ?? top(s.tab[to.i].down));
}

/** Apply a legal move (throws if illegal). Returns a new state. */
export function apply(s0: KState, m: Move): KState {
  if (!isLegal(s0, m)) throw new Error('illegal move');
  const s = clone(s0);
  s.moves++;
  if (m.t === 'draw') {
    if (s.stock.length) {
      const k = Math.min(s.draw, s.stock.length);
      for (let i = 0; i < k; i++) s.waste.push(s.stock.pop()!);
    } else {
      s.stock = s.waste.reverse();
      s.waste = [];
      s.recycles++;
      if (s.draw === 1) s.score += SCORE.recycle1;
      else if (s.recycles >= 3) s.score += SCORE.recycle3;
    }
    s.score = Math.max(0, s.score);
    return s;
  }
  const { from, to, n } = m;
  let cards: Card[];
  if (from.k === 'w') cards = [s.waste.pop()!];
  else if (from.k === 'f') cards = [s.found[from.i].pop()!];
  else cards = s.tab[from.i].up.splice(s.tab[from.i].up.length - n, n);
  if (to.k === 'f') {
    s.found[to.i].push(cards[0]);
    if (from.k !== 'f') s.score += SCORE.toFoundation;
  } else if (to.k === 't') {
    s.tab[to.i].up.push(...cards);
    if (from.k === 'w') s.score += SCORE.wasteToTableau;
    if (from.k === 'f') s.score += SCORE.foundationToTableau;
  }
  if (from.k === 't') {
    const p = s.tab[from.i];
    if (!p.up.length && p.down.length) {
      p.up.push(p.down.pop()!);
      s.score += SCORE.turnOver;
    }
  }
  s.score = Math.max(0, s.score);
  return s;
}

export const isWon = (s: KState) => s.found.every((f) => f.length === 13);
export const allFaceUp = (s: KState) => s.tab.every((p) => p.down.length === 0);
export const cardsLeft = (s: KState) => 52 - s.found.reduce((a, f) => a + f.length, 0);

/** Score with the timed-game rules: -2 per 10 seconds, floor 0. */
export function timedScore(s: KState, ms: number): number {
  return Math.max(0, s.score - 2 * Math.floor(ms / 10000));
}
/** Windows time bonus on a win: 700,000 / seconds, only for games over 30 seconds. */
export function timeBonus(ms: number): number {
  const sec = Math.round(ms / 1000);
  return sec > 30 ? Math.round(700000 / sec) : 0;
}

/** Every legal card move (not draws). */
export function legalMoves(s: KState): Move[] {
  const out: Move[] = [];
  const sources: { from: Loc; n: number }[] = [];
  if (s.waste.length) sources.push({ from: { k: 'w' }, n: 1 });
  for (let i = 0; i < 4; i++) if (s.found[i].length) sources.push({ from: { k: 'f', i }, n: 1 });
  s.tab.forEach((p, i) => { for (let n = 1; n <= p.up.length; n++) sources.push({ from: { k: 't', i }, n }); });
  for (const { from, n } of sources) {
    for (let i = 0; i < 4; i++) { const m: Move = { t: 'move', from, to: { k: 'f', i }, n }; if (isLegal(s, m)) out.push(m); }
    for (let i = 0; i < 7; i++) { const m: Move = { t: 'move', from, to: { k: 't', i }, n }; if (isLegal(s, m)) out.push(m); }
  }
  return out;
}

/**
 * Best destination for a tapped card (tap-to-move). Foundation first (for a single card), then a tableau
 * pile with a matching card, then an empty pile (kings only, and only if it achieves something).
 */
export function autoTarget(s: KState, from: Loc, n: number, opts: { foundationOnly?: boolean } = {}): Loc | null {
  const cards = cardsAt(s, from, n);
  if (!cards.length) return null;
  if (n === 1 && from.k !== 'f') {
    const f = foundationFor(s, cards[0]);
    if (f >= 0) return { k: 'f', i: f };
  }
  if (opts.foundationOnly) return null;
  const order = [0, 1, 2, 3, 4, 5, 6].filter((i) => !(from.k === 't' && from.i === i));
  // start looking from the pile to the right of the source, so repeated taps cycle sensibly
  if (from.k === 't') order.sort((a, b) => ((a - from.i + 7) % 7) - ((b - from.i + 7) % 7));
  for (const i of order) {
    const p = s.tab[i];
    if (p.up.length && canStack(cards[0], top(p.up))) return { k: 't', i };
  }
  if (cards[0].rank === 13) {
    const pointless = from.k === 't' && s.tab[from.i].down.length === 0 && s.tab[from.i].up.length === n;
    if (!pointless) for (const i of order) if (!s.tab[i].up.length && !s.tab[i].down.length) return { k: 't', i };
  }
  return null;
}

/** Greedy finish: foundation moves and draws only. Returns the moves if it reaches a win, else null. */
export function greedyFinish(s0: KState, cap = 600): Move[] | null {
  let s = s0;
  const moves: Move[] = [];
  let idleDraws = 0;
  while (!isWon(s) && moves.length < cap) {
    let m: Move | null = null;
    const srcs: Loc[] = [{ k: 'w' }, ...s.tab.map((_, i) => ({ k: 't', i }) as Loc)];
    // play the lowest card first so it looks tidy
    let best = 99;
    for (const from of srcs) {
      const c = cardsAt(s, from, 1)[0];
      if (!c) continue;
      const f = foundationFor(s, c);
      if (f >= 0 && c.rank < best) { best = c.rank; m = { t: 'move', from, to: { k: 'f', i: f }, n: 1 }; }
    }
    if (!m) {
      if (!s.stock.length && !s.waste.length) return null;
      if (++idleDraws > s.stock.length + s.waste.length + 2) return null;
      m = { t: 'draw' };
    } else idleDraws = 0;
    s = apply(s, m);
    moves.push(m);
  }
  return isWon(s) ? moves : null;
}

// ---------------------------------------------------------------------------------------------------------
// Hints: a useful move, explained in plain English

export interface Hint { move: Move | null; text: string; cards?: string[] }

const RANK_WORD: Record<number, string> = { 1: 'Ace', 11: 'Jack', 12: 'Queen', 13: 'King' };
const SUIT_WORD: Record<Suit, string> = { S: 'spades', H: 'hearts', D: 'diamonds', C: 'clubs' };
export const nameOf = (c: Card) => `${RANK_WORD[c.rank] ?? c.rank} of ${SUIT_WORD[c.suit as Suit]}`;
const the = (c: Card) => `the ${nameOf(c)}`;

function isUseless(s: KState, m: Move & { t: 'move' }): boolean {
  if (m.from.k !== 't' || m.to.k !== 't') return false;
  const p = s.tab[m.from.i];
  const whole = m.n === p.up.length;
  // shuffling a whole run between piles when nothing is underneath, or splitting a run sideways, achieves nothing
  if (whole && p.down.length === 0 && !s.tab[m.to.i].up.length) return true;
  if (!whole) {
    const exposed = p.up[p.up.length - m.n - 1];
    return foundationFor(s, exposed) < 0 && !(s.waste.length && canStack(top(s.waste)!, exposed));
  }
  return false;
}

export function findHint(s: KState): Hint {
  if (isWon(s)) return { move: null, text: 'Every card is home. There is nothing left to do. Story of my life.' };
  const moves = legalMoves(s).filter((m) => m.t === 'move') as (Move & { t: 'move' })[];
  const fromName = (m: Move & { t: 'move' }) => the(cardsAt(s, m.from, m.n)[0]);
  // 1. reveal a face-down card (most face-down first)
  const reveal = moves
    .filter((m) => m.from.k === 't' && m.n === s.tab[m.from.i].up.length && s.tab[m.from.i].down.length > 0)
    .sort((a, b) => (b.to.k === 'f' ? 1 : 0) - (a.to.k === 'f' ? 1 : 0) || s.tab[(b.from as { i: number }).i].down.length - s.tab[(a.from as { i: number }).i].down.length);
  if (reveal.length) {
    const m = reveal[0];
    return { move: m, text: `Move ${fromName(m)} ${m.to.k === 'f' ? 'up to its foundation' : `onto ${the(top(s.tab[(m.to as { i: number }).i].up)!)}`}. It turns over a hidden card, and hidden cards are where hope lives.` };
  }
  // 2. tableau or waste card to foundation
  const toF = moves.filter((m) => m.to.k === 'f' && m.from.k !== 'f');
  if (toF.length) {
    const m = toF[0];
    const c = cardsAt(s, m.from, 1)[0];
    return { move: m, text: c.rank === 1 ? `Put ${the(c)} up on a foundation. Aces always go home first.` : `${cap(the(c))} can go up on its foundation, on top of the ${nameOf(top(s.found[(m.to as { i: number }).i])!)}.` };
  }
  // 3. waste card onto the tableau
  const fromW = moves.find((m) => m.from.k === 'w' && m.to.k === 't');
  if (fromW) {
    const c = top(s.waste)!;
    const onto = top(s.tab[(fromW.to as { i: number }).i].up);
    return { move: fromW, text: onto ? `Move ${the(c)} from the waste onto ${the(onto)}. Down one, other colour.` : `Put ${the(c)} in the empty space. Only kings may go there, being kings.` };
  }
  // 4. king to an empty pile that frees something
  const kingMove = moves.find((m) => m.to.k === 't' && !s.tab[m.to.i].up.length && !isUseless(s, m));
  if (kingMove) return { move: kingMove, text: `Move ${fromName(kingMove)} into the empty space. It frees the cards beneath.` };
  // 5. partial move that frees a card for the foundation or for the waste card
  const other = moves.find((m) => m.to.k === 't' && m.from.k === 't' && !isUseless(s, m));
  if (other) return { move: other, text: `Move ${fromName(other)} across. It frees the card underneath for something better.` };
  // 6. draw
  if (s.stock.length) return { move: { t: 'draw' }, text: `Nothing useful on the table. Tap the stock to turn over ${s.draw === 1 ? 'a card' : 'three cards'}.` };
  if (s.waste.length) return { move: { t: 'draw' }, text: 'The stock is empty. Tap it to turn the waste back over and go round again.' };
  return { move: null, text: 'No useful moves left, I fear. Undo a few moves, or deal again. We have all been here.' };
}
const cap = (t: string) => t[0].toUpperCase() + t.slice(1);

export const locKey = (l: Loc) => (l.k === 'w' ? 'w' : `${l.k}${l.i}`);
