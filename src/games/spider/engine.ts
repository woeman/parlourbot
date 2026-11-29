/**
 * Spider solitaire rules engine (two decks, ten piles). Pure and JSON-serialisable.
 * Scoring as Microsoft Spider: start 500, -1 per move (deals count), -1 per undo, +100 per completed suit.
 */
import { makeDeck, shuffled } from '@/cards/deck';
import { mulberry32 } from '@/core/rng';
import type { Card, Suit } from '@/cards/types';

export type SuitCount = 1 | 2 | 4;
export interface Pile { down: Card[]; up: Card[] }
export interface SState {
  seed: number;
  suits: SuitCount;
  tab: Pile[];
  /** face-down stock, dealt ten at a time; top is the LAST element */
  stock: Card[];
  /** completed King-to-Ace runs (King first), in the order finished */
  done: Card[][];
  moves: number;
  undos: number;
  score: number;
}
export type Move = { t: 'move'; from: number; n: number; to: number } | { t: 'deal' };

export const SUIT_SETS: Record<SuitCount, Suit[]> = { 1: ['S'], 2: ['S', 'H'], 4: ['S', 'H', 'D', 'C'] };
export const START_SCORE = 500;
export const RUN_BONUS = 100;

export function deckFor(suits: SuitCount): Card[] {
  return makeDeck({ decks: 2, suits: SUIT_SETS[suits] });
}

export function dealGame(seed: number, suits: SuitCount): SState {
  return dealFromDeck(shuffled(deckFor(suits), mulberry32(seed)), seed, suits);
}

/** 54 cards round the ten piles (piles 1-4 get six, 5-10 get five), top cards face up; 50 to the stock. */
export function dealFromDeck(deck: Card[], seed: number, suits: SuitCount): SState {
  const piles: Card[][] = Array.from({ length: 10 }, () => []);
  for (let k = 0; k < 54; k++) piles[k % 10].push(deck[k]);
  const tab = piles.map((p) => ({ down: p.slice(0, -1), up: p.slice(-1) }));
  const stock = deck.slice(54).reverse();
  return { seed, suits, tab, stock, done: [], moves: 0, undos: 0, score: START_SCORE };
}

export function clone(s: SState): SState {
  return { ...s, tab: s.tab.map((p) => ({ down: p.down.slice(), up: p.up.slice() })), stock: s.stock.slice(), done: s.done.map((r) => r.slice()) };
}

const top = <T,>(a: T[]): T | undefined => a[a.length - 1];
export const scoreOf = (s: { done: unknown[]; moves: number; undos: number }) => START_SCORE + RUN_BONUS * s.done.length - s.moves - s.undos;

/** Length of the same-suit descending run at the top of a pile (0 if empty). */
export function runLength(p: Pile): number {
  const u = p.up;
  if (!u.length) return 0;
  let n = 1;
  for (let i = u.length - 1; i > 0; i--) {
    if (u[i - 1].suit === u[i].suit && u[i - 1].rank === u[i].rank + 1) n++;
    else break;
  }
  return n;
}

export function canPlace(card: Card, p: Pile): boolean {
  const t = top(p.up);
  if (!t) return p.down.length === 0; // empty pile takes anything
  return t.rank === card.rank + 1;
}

export const canDeal = (s: SState) => s.stock.length > 0 && s.tab.every((p) => p.up.length + p.down.length > 0);

export function isLegal(s: SState, m: Move): boolean {
  if (m.t === 'deal') return canDeal(s);
  if (m.from === m.to || m.from < 0 || m.to < 0 || m.from > 9 || m.to > 9) return false;
  const p = s.tab[m.from];
  if (m.n < 1 || m.n > runLength(p)) return false;
  return canPlace(p.up[p.up.length - m.n], s.tab[m.to]);
}

/** Remove a finished K..A same-suit run from the top of a pile, if there is one. */
function collect(s: SState, i: number): boolean {
  const p = s.tab[i];
  if (runLength(p) < 13) return false;
  const run = p.up.splice(p.up.length - 13, 13);
  if (run[0].rank !== 13) { p.up.push(...run); return false; }
  s.done.push(run);
  return true;
}
function flip(p: Pile) {
  if (!p.up.length && p.down.length) p.up.push(p.down.pop()!);
}

export interface ApplyResult { state: SState; completed: number[] }

export function applyMove(s0: SState, m: Move): ApplyResult {
  if (!isLegal(s0, m)) throw new Error('illegal move');
  const s = clone(s0);
  s.moves++;
  const completed: number[] = [];
  if (m.t === 'deal') {
    for (let i = 0; i < 10; i++) s.tab[i].up.push(s.stock.pop()!);
    for (let i = 0; i < 10; i++) if (collect(s, i)) { completed.push(i); flip(s.tab[i]); }
  } else {
    const cards = s.tab[m.from].up.splice(s.tab[m.from].up.length - m.n, m.n);
    s.tab[m.to].up.push(...cards);
    flip(s.tab[m.from]);
    if (collect(s, m.to)) { completed.push(m.to); flip(s.tab[m.to]); }
  }
  s.score = scoreOf(s);
  return { state: s, completed };
}
export const apply = (s: SState, m: Move) => applyMove(s, m).state;

/** Undo to `prev`, keeping the move count and charging one point for the undo. */
export function undoTo(prev: SState, cur: SState): SState {
  const s = { ...clone(prev), moves: cur.moves, undos: cur.undos + 1 };
  s.score = scoreOf(s);
  return s;
}

export const isWon = (s: SState) => s.done.length === 8;

export function legalMoves(s: SState): Move[] {
  const out: Move[] = [];
  for (let i = 0; i < 10; i++) {
    const L = runLength(s.tab[i]);
    for (let n = 1; n <= L; n++) for (let j = 0; j < 10; j++) {
      const m: Move = { t: 'move', from: i, n, to: j };
      if (isLegal(s, m)) out.push(m);
    }
  }
  if (canDeal(s)) out.push({ t: 'deal' });
  return out;
}

/** What a move achieves, for ordering taps and hints. Higher is better; <= 0 means pointless. */
export function moveValue(s: SState, m: Move & { t: 'move' }): number {
  const p = s.tab[m.from];
  const base = p.up[p.up.length - m.n];
  const below = p.up[p.up.length - m.n - 1];
  const target = s.tab[m.to];
  const tt = top(target.up);
  const sameSuitTarget = !!tt && tt.suit === base.suit;
  const reveals = m.n === p.up.length && p.down.length > 0;
  const empties = m.n === p.up.length && p.down.length === 0;
  // the run already sits on its natural next card: only worth it onto a same-suit card
  const sittingOnNext = !!below && below.rank === base.rank + 1;
  const sittingOnSameSuit = sittingOnNext && below!.suit === base.suit;
  if (sittingOnSameSuit) return -50;
  if (!tt && empties) return -50; // whole pile into another empty pile
  if (sittingOnNext && !sameSuitTarget) return -20;
  let v = 0;
  if (sameSuitTarget) {
    v += 30 + m.n;
    if (runLength(target) + m.n >= 13) v += 100; // completes King to Ace
  }
  if (reveals) v += 20 + p.down.length;
  if (empties && tt) v += 12;
  if (!tt) v -= 8; // spends an empty pile
  if (v === 0) v = 1; // legal and harmless: unblocks the card beneath
  return v;
}

/** Best pile for a tapped run (tap-to-move), or -1. */
export function autoTarget(s: SState, from: number, n: number): number {
  let best = -1, bestV = -Infinity;
  for (let j = 0; j < 10; j++) {
    const m = { t: 'move' as const, from, n, to: j };
    if (!isLegal(s, m)) continue;
    let v = moveValue(s, m);
    // a tap is an explicit request: allow lateral moves, but rank them below useful ones
    if (v <= 0) v = v - 100;
    if (!s.tab[j].up.length) v -= 1;
    if (v > bestV) { bestV = v; best = j; }
  }
  return best;
}

const RANK_WORD: Record<number, string> = { 1: 'Ace', 11: 'Jack', 12: 'Queen', 13: 'King' };
const SUIT_WORD: Record<Suit, string> = { S: 'spades', H: 'hearts', D: 'diamonds', C: 'clubs' };
export const nameOf = (c: Card) => `${RANK_WORD[c.rank] ?? c.rank} of ${SUIT_WORD[c.suit as Suit]}`;

export interface Hint { move: Move | null; text: string }

function sitsOnNext(s: SState, m: Move & { t: 'move' }): boolean {
  const p = s.tab[m.from];
  const below = p.up[p.up.length - m.n - 1];
  return !!below && below.rank === p.up[p.up.length - m.n].rank + 1;
}

/** Identifies a position (for spotting repeats). */
export const stateKey = (s: SState) => s.tab.map((p) => `${p.down.length}:${p.up.map((c) => c.id).join(',')}`).join('|') + '#' + s.stock.length;

/** A useful move, explained. Pass the keys of earlier positions so hints never walk in circles. */
export function findHint(s: SState, seen?: Set<string>): Hint {
  if (isWon(s)) return { move: null, text: 'All eight suits are home. The spider is satisfied. I am not, but I rarely am.' };
  const moves = (legalMoves(s).filter((m) => m.t === 'move') as (Move & { t: 'move' })[])
    .filter((m) => !seen || !seen.has(stateKey(apply(s, m))));
  // while the stock lasts, only strong moves (same-suit building, revealing a card) beat dealing a fresh row
  const minV = s.stock.length ? 20 : 1;
  const reveals = (m: Move & { t: 'move' }) => m.n === s.tab[m.from].up.length && s.tab[m.from].down.length > 0;
  // with an empty pile and cards still in the stock, the job is to fill the gap so you can deal:
  // only revealing a card or completing a suit comes first
  const mustFill = s.stock.length > 0 && s.tab.some((p) => !p.up.length && !p.down.length);
  const scored = moves.map((m) => ({ m, v: moveValue(s, m) }))
    .filter((x) => x.v >= minV && (!mustFill || x.v >= 100 || (reveals(x.m) && s.tab[x.m.to].up.length > 0)))
    // emptying a pile while the stock lasts only means filling it again before the next deal
    .filter((x) => !s.stock.length || x.v >= 100 || !(x.m.n === s.tab[x.m.from].up.length && !s.tab[x.m.from].down.length))
    .sort((a, b) => b.v - a.v);
  if (scored.length) {
    const { m } = scored[0];
    const p = s.tab[m.from];
    const base = p.up[p.up.length - m.n];
    const tt = top(s.tab[m.to].up);
    const what = m.n > 1 ? `the run from the ${nameOf(base)} down` : `the ${nameOf(base)}`;
    const where = tt ? `onto the ${nameOf(tt)}` : 'into the empty pile';
    const reveals = m.n === p.up.length && p.down.length > 0;
    const why = tt && tt.suit === base.suit
      ? 'Same suit, so they can travel together later.'
      : reveals ? 'It turns over a hidden card. Knowledge is grim, but useful.' : 'It frees the card underneath.';
    return { move: m, text: `Move ${what} ${where}. ${why}` };
  }
  if (canDeal(s)) return { move: { t: 'deal' }, text: `Nothing useful on the table. Tap the stock to deal a new row. ${s.stock.length / 10} left.` };
  if (s.stock.length) {
    // any move into an empty pile except emptying another whole pile; best value first, then the smallest move
    const fillers = moves
      .filter((m) => !s.tab[m.to].up.length && !(m.n === s.tab[m.from].up.length && !s.tab[m.from].down.length))
      .sort((a, b) => Number(sitsOnNext(s, a)) - Number(sitsOnNext(s, b)) || moveValue(s, b) - moveValue(s, a) || a.n - b.n);
    const f = fillers[0];
    if (f) {
      const p = s.tab[f.from];
      return { move: f, text: `You can only deal when every pile has a card. Move the ${nameOf(p.up[p.up.length - f.n])} into the empty pile, then deal.` };
    }
    return { move: null, text: 'Every pile needs a card before you can deal. Move something into the empty pile first.' };
  }
  const any = moves.find((m) => moveValue(s, m) > -50);
  if (any) return { move: any, text: 'Only shuffling moves remain. Try them, or undo a few. Hope is a renewable resource. Apparently.' };
  return { move: null, text: 'No moves left, I fear. Undo, or deal again. The spider wins this one.' };
}
