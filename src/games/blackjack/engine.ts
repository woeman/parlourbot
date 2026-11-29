/**
 * Blackjack engine: a pure state machine with JSON actions.
 * Seat 0 is the player; the dealer is the "house" seat and plays automatically by fixed rules.
 * No DOM, no Preact. Every random choice (the shuffle) comes from a seed stored in the state,
 * so the same state + action always gives the same next state (good for saves and a future relay).
 */
import { makeDeck } from '@/cards/deck';
import type { Card } from '@/cards/types';
import { mulberry32, shuffle } from '@/core/rng';
import type { MatchEngine } from '@/core/match';

export interface BJRules {
  decks: number;
  /** H17: dealer hits soft 17. Default false (S17: dealer stands on all 17s). */
  dealerHitsSoft17: boolean;
  /** late surrender: give up half the bet after the dealer has checked for blackjack */
  surrender: boolean;
  /** maximum number of splits per round (3 splits = 4 hands) */
  maxSplits: number;
  /** fraction of the shoe dealt before the cut card */
  penetration: number;
  minBet: number;
  maxBet: number;
}
export const DEFAULT_RULES: BJRules = {
  decks: 6,
  dealerHitsSoft17: false,
  surrender: true,
  maxSplits: 3,
  penetration: 0.75,
  minBet: 5,
  maxBet: 500,
};

export type HandResult = 'win' | 'lose' | 'push' | 'blackjack' | 'surrender' | 'bust';

export interface BJHand {
  cards: Card[];
  bet: number;
  doubled: boolean;
  /** made by splitting (a 21 here is not a blackjack) */
  fromSplit: boolean;
  splitAces: boolean;
  done: boolean;
  surrendered: boolean;
  result?: HandResult;
  /** chips returned to the bankroll when settled (stake included) */
  returned?: number;
}

export type Phase = 'betting' | 'insurance' | 'player' | 'settled';

export interface BJState {
  v: 1;
  rules: BJRules;
  /** the shoe in dealing order; cards before `pos` have been dealt */
  shoe: Card[];
  pos: number;
  /** index of the cut card: when pos passes it, the shoe is reshuffled before the next round */
  cutAt: number;
  shoeNo: number;
  seed: number;
  bankroll: number;
  phase: Phase;
  hands: BJHand[];
  active: number;
  dealer: Card[];
  /** true while the dealer's second card is face down */
  holeHidden: boolean;
  insuranceBet: number;
  /** what insurance paid back (stake included), when settled */
  insuranceReturned: number;
  round: number;
  lastBet: number;
  /** cards placed on top of the shoe after the next shuffle (tutorial rigging) */
  rigged?: Card[];
  /** a short log of what happened in this round, for the UI and the hint text */
  log: string[];
  /** true if the shoe was just reshuffled at the start of this round */
  reshuffled: boolean;
}

export type BJAction =
  | { type: 'deal'; bet: number }
  | { type: 'insurance'; take: boolean }
  | { type: 'hit' }
  | { type: 'stand' }
  | { type: 'double' }
  | { type: 'split' }
  | { type: 'surrender' };

// ---------- card values ----------
export const cardValue = (c: Card) => (c.rank === 1 ? 11 : c.rank >= 10 ? 10 : c.rank);

export function handValue(cards: Card[]): { total: number; soft: boolean } {
  let total = 0;
  let aces = 0;
  for (const c of cards) {
    if (c.rank === 1) aces++;
    total += c.rank === 1 ? 1 : Math.min(10, c.rank);
  }
  // count one ace as 11 if it does not bust
  const soft = aces > 0 && total + 10 <= 21;
  return { total: soft ? total + 10 : total, soft };
}
export const isBlackjack = (h: { cards: Card[]; fromSplit?: boolean }) => h.cards.length === 2 && !h.fromSplit && handValue(h.cards).total === 21;

// ---------- shoe ----------
function freshShoe(rules: BJRules, seed: number, rigged?: Card[]): Card[] {
  const shoe = shuffle(makeDeck({ decks: rules.decks }), mulberry32(seed));
  if (!rigged?.length) return shoe;
  // move the rigged cards (matched by rank+suit) to the top, in order
  const rest = shoe.slice();
  const top: Card[] = [];
  for (const r of rigged) {
    const i = rest.findIndex((c) => c.rank === r.rank && c.suit === r.suit);
    if (i >= 0) top.push(rest.splice(i, 1)[0]);
  }
  return [...top, ...rest];
}
const nextSeed = (s: number) => (Math.imul(s ^ 0x9e3779b9, 0x85ebca6b) + 0x6b43a9b5) >>> 0;

export function newState(opts: { rules?: Partial<BJRules>; bankroll?: number; seed: number; rigged?: Card[] }): BJState {
  const rules = { ...DEFAULT_RULES, ...opts.rules };
  const shoe = freshShoe(rules, opts.seed, opts.rigged);
  return {
    v: 1, rules, shoe, pos: 0, cutAt: cutPosition(rules, opts.seed), shoeNo: 1, seed: nextSeed(opts.seed),
    bankroll: opts.bankroll ?? 1000, phase: 'betting', hands: [], active: 0, dealer: [], holeHidden: true,
    insuranceBet: 0, insuranceReturned: 0, round: 0, lastBet: rules.minBet * 5, log: [], reshuffled: false,
  };
}
/** The cut card sits roughly `penetration` of the way into the shoe, with a little wobble like a real dealer's. */
function cutPosition(rules: BJRules, seed: number): number {
  const n = rules.decks * 52;
  const wobble = ((seed % 21) - 10) / 312; // about ±3%
  return Math.round(n * Math.min(0.85, Math.max(0.6, rules.penetration + wobble)));
}

function draw(s: BJState): Card {
  if (s.pos >= s.shoe.length) {
    // never happens with a sensible cut card, but never crash: reshuffle a fresh shoe mid-round
    s.shoe = freshShoe(s.rules, s.seed);
    s.seed = nextSeed(s.seed);
    s.pos = 0;
  }
  return s.shoe[s.pos++];
}

const clone = (s: BJState): BJState => structuredClone(s);

// ---------- what may the player do? ----------
export function canDouble(s: BJState): boolean {
  if (s.phase !== 'player') return false;
  const h = s.hands[s.active];
  return h.cards.length === 2 && !h.splitAces && s.bankroll >= h.bet;
}
export function canSplit(s: BJState): boolean {
  if (s.phase !== 'player') return false;
  const h = s.hands[s.active];
  if (h.cards.length !== 2 || cardValue(h.cards[0]) !== cardValue(h.cards[1])) return false;
  if (h.splitAces) return false; // split aces may not be split again
  return s.hands.length <= s.rules.maxSplits && s.bankroll >= h.bet;
}
export function canSurrender(s: BJState): boolean {
  if (s.phase !== 'player' || !s.rules.surrender) return false;
  const h = s.hands[s.active];
  return s.hands.length === 1 && h.cards.length === 2 && !h.fromSplit;
}
export function legalActions(s: BJState): BJAction['type'][] {
  switch (s.phase) {
    case 'betting':
    case 'settled':
      return s.bankroll >= s.rules.minBet ? ['deal'] : [];
    case 'insurance':
      return ['insurance'];
    case 'player': {
      const out: BJAction['type'][] = ['hit', 'stand'];
      if (canDouble(s)) out.push('double');
      if (canSplit(s)) out.push('split');
      if (canSurrender(s)) out.push('surrender');
      return out;
    }
  }
}

export class IllegalAction extends Error {}

/** Apply one action. Returns a new state (the input is not changed). Throws IllegalAction on an illegal action. */
export function apply(prev: BJState, a: BJAction): BJState {
  const s = clone(prev);
  s.reshuffled = false;
  switch (a.type) {
    case 'deal':
      return deal(s, a.bet);
    case 'insurance':
      if (s.phase !== 'insurance') throw new IllegalAction('No insurance on offer');
      if (a.take) {
        const cost = s.hands[0].bet / 2;
        if (s.bankroll < cost) throw new IllegalAction('Not enough chips for insurance');
        s.bankroll -= cost;
        s.insuranceBet = cost;
        s.log.push(`Insurance taken for ${cost}.`);
      } else s.log.push('Insurance declined.');
      return peekAndContinue(s);
    case 'hit': {
      need(s, 'hit');
      const h = s.hands[s.active];
      h.cards.push(draw(s));
      const v = handValue(h.cards).total;
      if (v >= 21) h.done = true; // bust, or 21: nothing more to gain
      return advance(s);
    }
    case 'stand':
      need(s, 'stand');
      s.hands[s.active].done = true;
      return advance(s);
    case 'double': {
      need(s, 'double');
      const h = s.hands[s.active];
      s.bankroll -= h.bet;
      h.bet *= 2;
      h.doubled = true;
      h.cards.push(draw(s));
      h.done = true;
      return advance(s);
    }
    case 'split': {
      need(s, 'split');
      const h = s.hands[s.active];
      s.bankroll -= h.bet;
      const aces = h.cards[0].rank === 1;
      const second: BJHand = { cards: [h.cards[1]], bet: h.bet, doubled: false, fromSplit: true, splitAces: aces, done: false, surrendered: false };
      h.cards = [h.cards[0]];
      h.fromSplit = true;
      h.splitAces = aces;
      s.hands.splice(s.active + 1, 0, second);
      s.log.push(aces ? 'Aces split: one card each.' : 'Split.');
      // the first hand gets its second card now; the other waits its turn
      h.cards.push(draw(s));
      if (aces) {
        h.done = true;
      } else if (handValue(h.cards).total === 21) h.done = true;
      return advance(s);
    }
    case 'surrender': {
      need(s, 'surrender');
      const h = s.hands[s.active];
      h.surrendered = true;
      h.done = true;
      return advance(s);
    }
  }
}

function need(s: BJState, t: BJAction['type']) {
  if (!legalActions(s).includes(t)) throw new IllegalAction(`Cannot ${t} now`);
}

function deal(s: BJState, bet: number): BJState {
  if (s.phase !== 'betting' && s.phase !== 'settled') throw new IllegalAction('A round is in progress');
  if (!Number.isFinite(bet) || bet < s.rules.minBet || bet > s.rules.maxBet || bet > s.bankroll) throw new IllegalAction('Bad bet');
  if (s.pos >= s.cutAt) {
    s.shoe = freshShoe(s.rules, s.seed, s.rigged);
    s.rigged = undefined;
    s.cutAt = cutPosition(s.rules, s.seed);
    s.seed = nextSeed(s.seed);
    s.pos = 0;
    s.shoeNo++;
    s.reshuffled = true;
  }
  s.round++;
  s.lastBet = bet;
  s.bankroll -= bet;
  s.log = [];
  s.insuranceBet = 0;
  s.insuranceReturned = 0;
  s.holeHidden = true;
  const h: BJHand = { cards: [], bet, doubled: false, fromSplit: false, splitAces: false, done: false, surrendered: false };
  s.hands = [h];
  s.active = 0;
  s.dealer = [];
  // player, dealer up, player, dealer hole
  h.cards.push(draw(s));
  s.dealer.push(draw(s));
  h.cards.push(draw(s));
  s.dealer.push(draw(s));
  if (s.dealer[0].rank === 1) {
    s.phase = 'insurance';
    return s;
  }
  return peekAndContinue(s);
}

/** Dealer checks the hole card for blackjack when showing an ace or a ten-value card (US "peek" rule). */
function peekAndContinue(s: BJState): BJState {
  const up = cardValue(s.dealer[0]);
  const dealerBJ = (up === 11 || up === 10) && handValue(s.dealer).total === 21;
  if (dealerBJ) {
    s.log.push('Dealer has blackjack.');
    s.hands[0].done = true;
    return settle(s);
  }
  if (s.insuranceBet) s.log.push('Dealer has no blackjack. Insurance lost.');
  if (isBlackjack(s.hands[0])) {
    s.hands[0].done = true;
    return settle(s);
  }
  s.phase = 'player';
  return s;
}

/** Move to the next unfinished hand, or let the dealer play. */
function advance(s: BJState): BJState {
  while (s.active < s.hands.length && s.hands[s.active].done) {
    s.active++;
    const h = s.hands[s.active];
    if (h && h.cards.length === 1) {
      h.cards.push(draw(s));
      if (h.splitAces || handValue(h.cards).total === 21) h.done = true;
    }
  }
  if (s.active < s.hands.length) {
    s.phase = 'player';
    return s;
  }
  s.active = s.hands.length - 1;
  return dealerPlays(s);
}

export function dealerShouldHit(cards: Card[], rules: BJRules): boolean {
  const { total, soft } = handValue(cards);
  return total < 17 || (total === 17 && soft && rules.dealerHitsSoft17);
}

function dealerPlays(s: BJState): BJState {
  s.holeHidden = false;
  const live = s.hands.some((h) => !h.surrendered && handValue(h.cards).total <= 21);
  if (live) while (dealerShouldHit(s.dealer, s.rules)) s.dealer.push(draw(s));
  return settle(s);
}

function settle(s: BJState): BJState {
  s.holeHidden = false;
  const d = handValue(s.dealer).total;
  const dealerBJ = isBlackjack({ cards: s.dealer });
  if (s.insuranceBet) s.insuranceReturned = dealerBJ ? s.insuranceBet * 3 : 0;
  for (const h of s.hands) {
    const p = handValue(h.cards).total;
    const pBJ = isBlackjack(h);
    if (h.surrendered) {
      h.result = 'surrender';
      h.returned = h.bet / 2;
    } else if (pBJ && !dealerBJ) {
      h.result = 'blackjack';
      h.returned = h.bet + h.bet * 1.5;
    } else if (dealerBJ) {
      h.result = pBJ ? 'push' : 'lose';
      h.returned = pBJ ? h.bet : 0;
    } else if (p > 21) {
      h.result = 'bust';
      h.returned = 0;
    } else if (d > 21 || p > d) {
      h.result = 'win';
      h.returned = h.bet * 2;
    } else if (p === d) {
      h.result = 'push';
      h.returned = h.bet;
    } else {
      h.result = 'lose';
      h.returned = 0;
    }
    s.bankroll += h.returned;
  }
  s.bankroll += s.insuranceReturned;
  s.phase = 'settled';
  return s;
}

/** Net chips won this round (negative for a loss), including insurance. */
export function roundNet(s: BJState): number {
  if (s.phase !== 'settled') return 0;
  const staked = s.hands.reduce((a, h) => a + h.bet, 0) + s.insuranceBet;
  const back = s.hands.reduce((a, h) => a + (h.returned ?? 0), 0) + s.insuranceReturned;
  return back - staked;
}

export const shoeLeft = (s: BJState) => s.shoe.length - s.pos;
export const cutReached = (s: BJState) => s.pos >= s.cutAt;

/** What the player's seat may see: the hole card is hidden until the dealer turns it, and the shoe order is secret. */
export function viewFor(s: BJState): BJState {
  const v = clone(s);
  v.shoe = [];
  v.seed = 0;
  v.rigged = undefined;
  if (v.holeHidden && v.dealer.length > 1) v.dealer = [v.dealer[0], { rank: 0, suit: 'X', id: 'hole' }];
  return v;
}

/** The engine in the shared MatchEngine shape (seat 0 = player; the house acts inside apply()). */
export const blackjackEngine: MatchEngine<BJState, BJAction, { rules?: Partial<BJRules>; bankroll?: number }> = {
  id: 'blackjack',
  init: (opts, seed) => newState({ ...opts, seed }),
  toMove: (s) => (s.bankroll < s.rules.minBet && s.phase !== 'player' && s.phase !== 'insurance' ? -1 : 0),
  legalMoves: (s) =>
    legalActions(s).flatMap((t): BJAction[] =>
      t === 'deal' ? [{ type: 'deal', bet: Math.min(s.bankroll, s.lastBet) }] : t === 'insurance' ? [{ type: 'insurance', take: false }, { type: 'insurance', take: true }] : [{ type: t } as BJAction],
    ),
  apply,
  isOver: (s) => s.bankroll < s.rules.minBet && (s.phase === 'betting' || s.phase === 'settled'),
  result: (s) => [s.bankroll],
  viewFor: (s) => viewFor(s),
};
