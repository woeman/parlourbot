/**
 * Rummy / Gin bots. They only ever see viewFor(state, seat).
 *  beginner: keeps random cards, often misses a useful discard, sometimes forgets to lay off.
 *  regular:  deadwood-minimising, sensible discards (high, lonely cards first).
 *  sharp:    also tracks the discard pile and opponents' pickups to avoid feeding them, picks knock timing.
 */
import type { Bot } from '@/core/match';
import type { Card } from '@/cards/types';
import { makeDeck } from '@/cards/deck';
import { bestArrangement, bestWithLayoffs, canLayOff, cardValue, type LayoffPlan } from './melds';
import { aceHighFor, check, knownCards, knownHeld, KNOCK_LIMIT, legalMoves, type Move, type State } from './engine';

export type Level = 'beginner' | 'regular' | 'sharp';
export const BOT_RATINGS: Record<Level, number> = { beginner: 900, regular: 1300, sharp: 1650 };

const FULL_DECK = makeDeck();

export const REGULAR = { pot: 0.3 };
/** Tunables for the sharp bot (exported for tuning experiments). */
export const SHARP = { pot: 1, danger: 0.15, knockEarly: 8, knockMid: 14, midDw: 7, lateDw: 4, takeLow: false, hold: 3, urgentAt: 3, urgentPot: 0.3 };

/** Evaluate a hand: deadwood after the best arrangement (Rummy also counts layoffs onto the table). */
export function planHand(s: State, hand: Card[]): LayoffPlan {
  const ah = aceHighFor(s.opts);
  if (s.opts.mode === 'gin' || !s.melds.length) return { ...bestArrangement(hand, ah), layoffs: [] };
  return bestWithLayoffs(hand, s.melds, ah);
}

/** Cards nobody has seen this hand (could still be in the stock or an opponent's hand). */
function unseenCards(s: State, seat: number): Card[] {
  const known = knownCards(s);
  s.hands[seat].forEach((c) => known.add(c.id));
  return FULL_DECK.filter((c) => !known.has(c.id));
}

const rv = (c: Card, ah: boolean) => (ah && c.rank === 1 ? 14 : c.rank);

/**
 * Potential of the deadwood: how many ways it could still become melds. Pairs and suited near-connectors.
 * With `live` (sharp), count the unseen cards that would complete them instead of a flat count.
 */
function potential(dead: Card[], ah: boolean, live?: Set<string>): number {
  let p = 0;
  const liveCount = (rank: number, suit: string) => {
    if (!live) return 1;
    let k = 0;
    for (const id of live) {
      // id format "7H", "AH", "10S"...
      const r = id.startsWith('A') ? 1 : id.startsWith('J') ? 11 : id.startsWith('Q') ? 12 : id.startsWith('K') ? 13 : parseInt(id, 10);
      const su = id[id.length - 1];
      if ((suit === '*' ? true : su === suit) && r === rank) k++;
    }
    return k;
  };
  for (let i = 0; i < dead.length; i++)
    for (let j = i + 1; j < dead.length; j++) {
      const a = dead[i];
      const b = dead[j];
      if (a.rank === b.rank) {
        // a pair: needs a third of that rank
        p += live ? liveCount(a.rank, '*') * 0.5 : 1;
      } else if (a.suit === b.suit) {
        const d = Math.abs(rv(a, ah) - rv(b, ah));
        const d2 = Math.abs(a.rank - b.rank);
        const gap = Math.min(d, d2);
        if (gap === 1) {
          const lo = Math.min(a.rank, b.rank);
          p += live ? (liveCount(lo - 1, a.suit) + liveCount(lo + 2, a.suit)) * 0.5 : 0.9;
        } else if (gap === 2) p += live ? liveCount(Math.min(a.rank, b.rank) + 1, a.suit) * 0.5 : 0.5;
      }
    }
  return p;
}

/** How much discarding `c` might help an opponent (sharp only). */
function danger(s: State, seat: number, c: Card): number {
  const ah = aceHighFor(s.opts);
  let d = 0;
  const held = knownHeld(s);
  for (const [who, cards] of held) {
    if (who === seat) continue;
    for (const h of cards) {
      if (h.rank === c.rank) d += 3;
      else if (h.suit === c.suit) {
        const g = Math.min(Math.abs(rv(h, ah) - rv(c, ah)), Math.abs(h.rank - c.rank));
        if (g === 1) d += 2.5;
        else if (g === 2) d += 1.2;
      }
    }
  }
  // a card that fits a meld on the table is a free gift to the next player
  if (s.opts.mode === 'rummy' && s.melds.some((m) => canLayOff(c, m.cards, ah))) d += 4;
  // cards an opponent threw away or refused are likely safe neighbours
  for (const e of s.log) {
    if (e.seat === seat || !e.card) continue;
    if (e.t === 'discard' || e.t === 'pass') {
      if (e.card.rank === c.rank) d -= 1;
      else if (e.card.suit === c.suit && Math.abs(e.card.rank - c.rank) === 1) d -= 0.6;
    }
  }
  return d;
}

interface DiscardChoice {
  card: Card;
  /** deadwood after discarding */
  dw: number;
  key: number;
}

/** Rank the possible discards for this seat (hand is after drawing). */
export function rankDiscards(s: State, seat: number, level: Level): DiscardChoice[] {
  const hand = s.hands[seat];
  const ah = aceHighFor(s.opts);
  const live = level === 'sharp' ? new Set(unseenCards(s, seat).map((c) => c.id)) : undefined;
  const out: DiscardChoice[] = [];
  let potW = level === 'sharp' ? SHARP.pot : REGULAR.pot;
  if (level === 'sharp' && s.opts.mode === 'rummy') {
    // when an opponent is about to go out, shed points instead of nursing possibilities
    const oppMin = Math.min(...s.hands.map((h, i) => (i === seat ? 99 : h.length)));
    if (oppMin <= SHARP.urgentAt) potW *= SHARP.urgentPot;
  }
  for (const c of hand) {
    if (c.id === s.taken) continue;
    const rest = hand.filter((x) => x.id !== c.id);
    const p = planHand(s, rest);
    let key = p.value - potential(p.deadwood, ah, live) * potW;
    if (level === 'sharp') key += danger(s, seat, c) * dangerWeight(s) * SHARP.danger;
    out.push({ card: c, dw: p.value, key });
  }
  return out.sort((a, b) => a.key - b.key || cardValue(b.card) - cardValue(a.card));
}

/** Defence matters more as the hand goes on. */
function dangerWeight(s: State) {
  return Math.min(2.2, 0.6 + s.turns * 0.12);
}

/** Would taking the top discard be worth it? Returns the deadwood improvement it gives (0 = no use). */
export function discardGain(s: State, seat: number): { gain: number; usesCard: boolean } {
  const card = s.discard[s.discard.length - 1];
  if (!card) return { gain: 0, usesCard: false };
  const hand = s.hands[seat];
  const cur = planHand(s, hand);
  const withIt = [...hand, card];
  let best = Infinity;
  let uses = false;
  for (const d of hand) {
    const rest = withIt.filter((x) => x.id !== d.id);
    const p = planHand(s, rest);
    if (p.value < best) {
      best = p.value;
      uses = !p.deadwood.some((x) => x.id === card.id);
    }
  }
  return { gain: cur.value - best, usesCard: uses };
}

/** Gin knock decision for the sharp bot: knock early whenever allowed; later, only with little deadwood. */
export function sharpKnocks(s: State, dw: number): boolean {
  if (dw === 0) return true;
  if (s.turns < SHARP.knockEarly) return true;
  if (s.turns < SHARP.knockMid) return dw <= SHARP.midDw;
  return dw <= SHARP.lateDw;
}

export function chooseMove(s: State, seat: number, level: Level, rng: () => number): Move {
  const legal = legalMoves(s);
  if (s.phase === 'handEnd') return { t: 'next' };
  const ah = aceHighFor(s.opts);
  if (s.phase === 'offer' || s.phase === 'draw') {
    const canTake = legal.some((m) => m.t === 'draw' && m.from === 'discard');
    const g = canTake ? discardGain(s, seat) : { gain: 0, usesCard: false };
    let take = g.usesCard && g.gain > 0;
    const top = s.discard[s.discard.length - 1];
    if (level === 'sharp' && SHARP.takeLow && !take && g.gain >= 6 && top && cardValue(top) <= 3 && s.opts.mode === 'gin') take = true;
    if (level === 'beginner' && take && rng() < 0.6) take = false;
    if (take) return { t: 'draw', from: 'discard' };
    return s.phase === 'offer' ? { t: 'pass' } : { t: 'draw', from: 'stock' };
  }
  // play phase
  const hand = s.hands[seat];
  if (s.opts.mode === 'rummy') {
    const p = planHand(s, hand);
    const forgetLayoff = level === 'beginner' && rng() < 0.5;
    if (!forgetLayoff)
      for (const l of p.layoffs) {
        const m: Move = { t: 'layoff', id: l.card.id, meld: l.meld };
        if (!check(s, m)) return m;
      }
    // sharp may hold melds back (so nobody can lay off on them) while the hand is young and it cannot go out
    const holding = level === 'sharp' && SHARP.hold > 0 && p.deadwood.length > 1 && s.turns < SHARP.hold * s.opts.players;
    if (!holding) for (const meld of p.melds) {
      const m: Move = { t: 'meld', ids: meld.map((c) => c.id) };
      if (!check(s, m)) return m;
    }
  }
  const ranked = rankDiscards(s, seat, level);
  if (s.opts.mode === 'gin') {
    const knockable = ranked.filter((r) => r.dw <= KNOCK_LIMIT).sort((a, b) => a.dw - b.dw || a.key - b.key);
    if (knockable.length) {
      const k = knockable[0];
      const go = level === 'sharp' ? sharpKnocks(s, k.dw) : true;
      if (go) return { t: 'knock', id: k.card.id };
    }
  }
  if (level === 'beginner' && rng() < 0.5) {
    // keeps random cards: throws a random unmatched card instead of the best one
    const dead = planHand(s, hand).deadwood.filter((c) => c.id !== s.taken);
    const pool = dead.length ? dead : hand.filter((c) => c.id !== s.taken);
    return { t: 'discard', id: pool[Math.floor(rng() * pool.length)].id };
  }
  void ah;
  return { t: 'discard', id: ranked[0].card.id };
}

export const bot: Bot<State, Move> = {
  chooseMove: (s, seat, level, rng) => chooseMove(s, seat, level as Level, rng),
};
