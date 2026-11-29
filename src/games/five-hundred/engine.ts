/**
 * Australian 500 (four players, two partnerships): pure rules engine.
 * Seats clockwise: 0 = you (south), 1 = west, 2 = north (your partner), 3 = east.
 * Team 0 = seats 0 and 2; team 1 = seats 1 and 3. State and moves are plain JSON.
 */
import type { MatchEngine } from '@/core/match';
import { makeCard, shuffled } from '@/cards/deck';
import { hashString, mulberry32 } from '@/core/rng';
import type { Card, Rank, Suit } from '@/cards/types';

export type Trump = Suit | 'NT';
export const TARGET = 500;
export const BID_TRUMPS: Trump[] = ['S', 'C', 'D', 'H', 'NT'];
export const TRUMP_NAMES: Record<Trump, string> = { S: 'Spades', C: 'Clubs', D: 'Diamonds', H: 'Hearts', NT: 'No Trumps' };
export const HIDDEN_ID = '?';
export const isHidden = (c: Card) => c.id === HIDDEN_ID;
const hiddenCard = (): Card => ({ rank: 0, suit: 'X', id: HIDDEN_ID });
export const JOKER_ID = 'JK';
export const isJoker = (c: Card) => c.rank === 0 && c.id === JOKER_ID;
export const teamOf = (seat: number) => seat % 2;
export const partnerOf = (seat: number) => (seat + 2) % 4;

// ---------- the 43-card deck ----------
/** 4s to Aces in hearts and diamonds, 5s to Aces in spades and clubs, plus one Joker. */
export function makeDeck500(): Card[] {
  const out: Card[] = [];
  for (const s of ['S', 'H', 'D', 'C'] as Suit[]) {
    const low = s === 'H' || s === 'D' ? 4 : 5;
    for (const r of [1, ...Array.from({ length: 13 - low + 1 }, (_, i) => low + i)] as Rank[]) out.push(makeCard(r, s));
  }
  out.push(makeCard(0, 'X'));
  return out;
}

// ---------- bids (Avondale schedule) ----------
export interface Bid {
  id: string;
  tricks: number; // 6..10; misère bids count as 10 tricks to lose
  trump: Trump; // misère is played at no trumps
  misere: boolean;
  open: boolean;
  value: number;
  /** precedence: higher beats lower */
  order: number;
}
export function parseBid(id: string): Bid {
  if (id === 'MIS') return { id, tricks: 0, trump: 'NT', misere: true, open: false, value: 250, order: 9.5 };
  if (id === 'OPEN') return { id, tricks: 0, trump: 'NT', misere: true, open: true, value: 500, order: 22.5 };
  const tricks = parseInt(id, 10);
  const trump = id.slice(String(tricks).length) as Trump;
  const i = BID_TRUMPS.indexOf(trump);
  if (!(tricks >= 6 && tricks <= 10) || i < 0) throw new Error(`bad bid ${id}`);
  return { id, tricks, trump, misere: false, open: false, value: 40 + 20 * i + 100 * (tricks - 6), order: (tricks - 6) * 5 + i };
}
export const ALL_BIDS: Bid[] = [
  ...[6, 7, 8, 9, 10].flatMap((t) => BID_TRUMPS.map((s) => parseBid(`${t}${s}`))),
  parseBid('MIS'),
  parseBid('OPEN'),
].sort((a, b) => a.order - b.order);
export function bidLabel(id: string, long = false): string {
  if (id === 'PASS') return 'Pass';
  if (id === 'MIS') return 'Misère';
  if (id === 'OPEN') return 'Open misère';
  const b = parseBid(id);
  if (long) return `${b.tricks} ${TRUMP_NAMES[b.trump].toLowerCase()}`;
  return `${b.tricks}${b.trump === 'NT' ? 'NT' : { S: '♠', C: '♣', D: '♦', H: '♥' }[b.trump]}`;
}

// ---------- state ----------
export interface Play {
  seat: number;
  card: Card;
  /** the suit named when an un-nominated Joker is led in no trumps / misère */
  named?: Suit;
}
export interface TrickRecord {
  plays: Play[];
  winner: number;
  ledSuit: Suit | null;
}
export interface HandSummary {
  handNo: number;
  contract: { seat: number; bid: string } | null;
  teamTricks: [number, number];
  delta: [number, number];
  made: boolean;
  slam: boolean;
}
export type Phase = 'bid' | 'kitty' | 'nominate' | 'play' | 'handOver' | 'gameOver';
export interface FHState {
  v: 1;
  seed: number;
  handNo: number;
  dealer: number;
  phase: Phase;
  hands: Card[][];
  kitty: Card[];
  /** the contractor's three discards (only the contractor may see them) */
  discards: Card[];
  bids: { seat: number; bid: string }[];
  passed: boolean[];
  /** whose turn in the auction / kitty / nomination */
  turn: number;
  contract: { seat: number; bid: string } | null;
  jokerSuit: Suit | null;
  trick: Play[];
  leader: number;
  trickNo: number;
  tricks: TrickRecord[];
  won: number[];
  suitsLed: Suit[];
  /** open misère: the contractor's hand is face up after the first trick */
  revealed: boolean;
  scores: [number, number];
  history: HandSummary[];
  /** winning team, or -1 */
  winner: number;
  /** public knowledge: voids[seat][suit] by effective suit */
  voids: Record<Suit, boolean>[];
  /** hands thrown in because everybody passed, since the last played hand */
  redeals: number;
}

export type FHMove =
  | { t: 'bid'; bid: string } // a bid id or 'PASS'
  | { t: 'discard'; cards: string[] }
  | { t: 'nominate'; suit: Suit | null }
  | { t: 'play'; card: string; name?: Suit };

const noVoids = (): Record<Suit, boolean> => ({ S: false, H: false, D: false, C: false });
export const SAME_COLOUR: Record<Suit, Suit> = { S: 'C', C: 'S', H: 'D', D: 'H' };

export function contractBid(s: FHState): Bid | null {
  return s.contract ? parseBid(s.contract.bid) : null;
}
export function trumpOf(s: FHState): Trump | null {
  return s.contract ? parseBid(s.contract.bid).trump : null;
}

// ---------- card ranking ----------
/** The suit a card belongs to in play: bowers and the Joker are trumps; an un-nominated Joker in no trumps has no suit ('X'). */
export function effSuit(c: Card, trump: Trump, jokerSuit: Suit | null): Suit | 'X' {
  if (c.rank === 0) return trump !== 'NT' ? trump : jokerSuit ?? 'X';
  if (trump !== 'NT' && c.rank === 11 && c.suit === SAME_COLOUR[trump]) return trump;
  return c.suit as Suit;
}
/** Strength within the card's own effective suit. Joker 18, right bower 17, left bower 16, then A 14 … */
export function power(c: Card, trump: Trump): number {
  if (c.rank === 0) return 18;
  if (trump !== 'NT' && c.rank === 11) {
    if (c.suit === trump) return 17;
    if (c.suit === SAME_COLOUR[trump]) return 16;
  }
  return c.rank === 1 ? 14 : c.rank;
}

export function ledSuitOf(trick: Play[], trump: Trump, jokerSuit: Suit | null): Suit | null {
  if (!trick.length) return null;
  const p = trick[0];
  const es = effSuit(p.card, trump, jokerSuit);
  return es === 'X' ? p.named ?? null : es;
}

export function trickWinner(trick: Play[], trump: Trump, jokerSuit: Suit | null): number {
  // an un-nominated Joker (no trumps) wins any trick it is played to
  const free = trick.find((p) => effSuit(p.card, trump, jokerSuit) === 'X');
  if (free) return free.seat;
  const led = ledSuitOf(trick, trump, jokerSuit);
  let best: Play | null = null;
  let bestKey = -1;
  for (const p of trick) {
    const es = effSuit(p.card, trump, jokerSuit);
    const key = trump !== 'NT' && es === trump ? 100 + power(p.card, trump) : es === led ? power(p.card, trump) : -1;
    if (key > bestKey) { bestKey = key; best = p; }
  }
  return best!.seat;
}

// ---------- seats ----------
/** The seat sitting out (the misère contractor's partner), or -1. */
export function sittingOut(s: FHState): number {
  const b = contractBid(s);
  return b?.misere && s.contract ? partnerOf(s.contract.seat) : -1;
}
export function activeCount(s: FHState): number {
  return sittingOut(s) >= 0 ? 3 : 4;
}
function nextActive(s: FHState, seat: number): number {
  let n = (seat + 1) % 4;
  if (n === sittingOut(s)) n = (n + 1) % 4;
  return n;
}

// ---------- dealing ----------
export function dealHand(seed: number, handNo: number): { hands: Card[][]; kitty: Card[] } {
  const rng = mulberry32(hashString(`500:${seed}:${handNo}`));
  const d = shuffled(makeDeck500(), rng);
  return { hands: [d.slice(0, 10), d.slice(10, 20), d.slice(20, 30), d.slice(30, 40)], kitty: d.slice(40) };
}

function beginHand(prev: Pick<FHState, 'seed' | 'scores' | 'history' | 'redeals'>, handNo: number, dealer: number, deal?: { hands: Card[][]; kitty: Card[] }): FHState {
  const { hands, kitty } = deal ?? dealHand(prev.seed, handNo);
  return {
    v: 1, seed: prev.seed, handNo, dealer, phase: 'bid',
    hands, kitty, discards: [],
    bids: [], passed: [false, false, false, false], turn: (dealer + 1) % 4,
    contract: null, jokerSuit: null,
    trick: [], leader: 0, trickNo: 0, tricks: [], won: [0, 0, 0, 0], suitsLed: [], revealed: false,
    scores: [prev.scores[0], prev.scores[1]], history: prev.history.slice(), winner: -1,
    voids: [noVoids(), noVoids(), noVoids(), noVoids()],
    redeals: prev.redeals,
  };
}

export function newGame(seed: number, opts: { dealer?: number; deal?: { hands: Card[][]; kitty: Card[] } } = {}): FHState {
  return beginHand({ seed, scores: [0, 0], history: [], redeals: 0 }, 0, opts.dealer ?? 3, opts.deal);
}

export function nextHand(s: FHState): FHState {
  if (s.phase !== 'handOver') return s;
  return beginHand({ ...s, redeals: 0 }, s.handNo + 1, (s.dealer + 1) % 4);
}

// ---------- whose move ----------
export function toMove(s: FHState): number {
  if (s.phase === 'bid' || s.phase === 'kitty' || s.phase === 'nominate') return s.turn;
  if (s.phase === 'play') {
    let seat = s.leader;
    for (let i = 0; i < s.trick.length; i++) seat = nextActive(s, seat);
    return seat;
  }
  return -1;
}

export function highBid(s: FHState): Bid | null {
  return s.bids.length ? parseBid(s.bids[s.bids.length - 1].bid) : null;
}

/** Bids the seat to move may make now (always includes 'PASS'). */
export function legalBids(s: FHState): string[] {
  if (s.phase !== 'bid') return [];
  const hi = highBid(s);
  const out = ['PASS'];
  for (const b of ALL_BIDS) {
    if (hi && b.order <= hi.order) continue;
    // misère may only be bid once someone has bid seven (and so never over a six, nor as an opening bid)
    if (b.id === 'MIS' && !(hi && !hi.misere && hi.tricks === 7)) continue;
    out.push(b.id);
  }
  return out;
}

/** Cards (with any naming choices) the seat to move may play. */
export function legalPlays(s: FHState): { card: Card; names?: Suit[] }[] {
  if (s.phase !== 'play') return [];
  const seat = toMove(s);
  const hand = s.hands[seat];
  const trump = trumpOf(s)!;
  const misere = !!contractBid(s)?.misere;
  const es = (c: Card) => effSuit(c, trump, s.jokerSuit);
  if (s.trick.length === 0) {
    const out: { card: Card; names?: Suit[] }[] = [];
    for (const c of hand) {
      if (es(c) !== 'X') { out.push({ card: c }); continue; }
      // an un-nominated Joker may be led only naming a suit not yet led, or to the last trick
      if (hand.length === 1) { out.push({ card: c, names: ['S', 'C', 'D', 'H'] }); continue; }
      const names = (['S', 'C', 'D', 'H'] as Suit[]).filter((x) => !s.suitsLed.includes(x));
      if (names.length) out.push({ card: c, names });
    }
    return out;
  }
  const led = ledSuitOf(s.trick, trump, s.jokerSuit);
  const follow = hand.filter((c) => es(c) === led);
  if (follow.length) return follow.map((card) => ({ card }));
  // void in the suit led: anything, but in misère an un-nominated Joker must be played
  if (misere) {
    const jk = hand.filter((c) => es(c) === 'X');
    if (jk.length) return jk.map((card) => ({ card }));
  }
  return hand.map((card) => ({ card }));
}

export function legalMoves(s: FHState): FHMove[] {
  const seat = toMove(s);
  if (seat < 0) return [];
  if (s.phase === 'bid') return legalBids(s).map((bid) => ({ t: 'bid', bid }));
  if (s.phase === 'nominate') return [null, 'S', 'C', 'D', 'H'].map((suit) => ({ t: 'nominate', suit: suit as Suit | null }));
  if (s.phase === 'kitty') {
    const h = s.hands[seat];
    const out: FHMove[] = [];
    for (let a = 0; a < h.length; a++) for (let b = a + 1; b < h.length; b++) for (let c = b + 1; c < h.length; c++) out.push({ t: 'discard', cards: [h[a].id, h[b].id, h[c].id] });
    return out;
  }
  return legalPlays(s).flatMap((p) => (p.names ? p.names.map((name) => ({ t: 'play' as const, card: p.card.id, name })) : [{ t: 'play' as const, card: p.card.id }]));
}

export function isLegal(s: FHState, m: FHMove): boolean {
  const seat = toMove(s);
  if (seat < 0) return false;
  switch (m.t) {
    case 'bid': return s.phase === 'bid' && legalBids(s).includes(m.bid);
    case 'discard': {
      if (s.phase !== 'kitty' || m.cards.length !== 3 || new Set(m.cards).size !== 3) return false;
      return m.cards.every((id) => s.hands[seat].some((c) => c.id === id));
    }
    case 'nominate': return s.phase === 'nominate' && (m.suit === null || ['S', 'C', 'D', 'H'].includes(m.suit));
    case 'play': {
      const p = legalPlays(s).find((x) => x.card.id === m.card);
      if (!p) return false;
      return p.names ? !!m.name && p.names.includes(m.name) : m.name === undefined;
    }
  }
}

const clone = (s: FHState): FHState => JSON.parse(JSON.stringify(s));

export function apply(state: FHState, m: FHMove): FHState {
  if (!isLegal(state, m)) throw new Error(`Illegal 500 move ${JSON.stringify(m)}`);
  const s = clone(state);
  const seat = toMove(s);
  if (m.t === 'bid') {
    if (m.bid === 'PASS') s.passed[seat] = true;
    else s.bids.push({ seat, bid: m.bid });
    const left = [0, 1, 2, 3].filter((p) => !s.passed[p]);
    if (left.length === 0) {
      // everybody passed: throw the hand in and deal again
      const n = beginHand({ ...s, redeals: s.redeals + 1 }, s.handNo + 1, (s.dealer + 1) % 4);
      n.history.push({ handNo: s.handNo, contract: null, teamTricks: [0, 0], delta: [0, 0], made: false, slam: false });
      return n;
    }
    const hi = s.bids[s.bids.length - 1];
    if (hi && left.length === 1 && left[0] === hi.seat) {
      s.contract = { seat: hi.seat, bid: hi.bid };
      s.phase = 'kitty';
      s.turn = hi.seat;
      s.hands[hi.seat].push(...s.kitty);
      s.kitty = [];
      return s;
    }
    let n = (seat + 1) % 4;
    while (s.passed[n]) n = (n + 1) % 4;
    s.turn = n;
    return s;
  }
  if (m.t === 'discard') {
    const h = s.hands[seat];
    s.discards = m.cards.map((id) => h.find((c) => c.id === id)!);
    s.hands[seat] = h.filter((c) => !m.cards.includes(c.id));
    const b = contractBid(s)!;
    s.leader = seat;
    s.phase = b.trump === 'NT' && s.hands[seat].some(isJoker) ? 'nominate' : 'play';
    return s;
  }
  if (m.t === 'nominate') {
    s.jokerSuit = m.suit;
    s.phase = 'play';
    return s;
  }
  // play
  const trump = trumpOf(s)!;
  const hand = s.hands[seat];
  const card = hand.splice(hand.findIndex((c) => c.id === m.card), 1)[0];
  const led = ledSuitOf(s.trick, trump, s.jokerSuit);
  const es = effSuit(card, trump, s.jokerSuit);
  if (led && es !== led) s.voids[seat][led] = true;
  s.trick.push(m.name ? { seat, card, named: m.name } : { seat, card });
  if (s.trick.length === 1) {
    const l = ledSuitOf(s.trick, trump, s.jokerSuit);
    if (l && !s.suitsLed.includes(l)) s.suitsLed.push(l);
  }
  if (s.trick.length === activeCount(s)) {
    const winner = trickWinner(s.trick, trump, s.jokerSuit);
    s.tricks.push({ plays: s.trick, winner, ledSuit: ledSuitOf(s.trick, trump, s.jokerSuit) });
    s.won[winner]++;
    s.trick = [];
    s.leader = winner;
    s.trickNo++;
    const b = contractBid(s)!;
    if (b.open && s.trickNo === 1) s.revealed = true;
    if ((b.misere && winner === s.contract!.seat) || s.trickNo === 10) finishHand(s);
  }
  return s;
}

/** Score the hand under the Avondale schedule; opponents of a suit/NT contract get 10 a trick. */
export function scoreHand(bid: Bid, contractor: number, won: number[]): Omit<HandSummary, 'handNo' | 'contract'> {
  const team = teamOf(contractor);
  const teamTricks: [number, number] = [won[0] + won[2], won[1] + won[3]];
  const delta: [number, number] = [0, 0];
  if (bid.misere) {
    const made = won[contractor] === 0;
    delta[team] = made ? bid.value : -bid.value;
    return { teamTricks, delta, made, slam: false };
  }
  const t = teamTricks[team];
  const made = t >= bid.tricks;
  const slam = made && t === 10;
  // a slam on a contract worth less than 250 scores 250 instead
  const value = slam && bid.value < 250 ? 250 : bid.value;
  delta[team] = made ? value : -value;
  delta[1 - team] = 10 * teamTricks[1 - team];
  return { teamTricks, delta, made, slam };
}

/**
 * After a hand: the contracting side wins if it made its bid and reached 500;
 * a side on -500 or worse loses. Points won as defenders never win the game by themselves.
 */
export function checkWinner(scores: [number, number], contractTeam: number, made: boolean): number {
  if (made && scores[contractTeam] >= TARGET) return contractTeam;
  if (scores[contractTeam] <= -TARGET) return 1 - contractTeam;
  if (scores[1 - contractTeam] <= -TARGET) return contractTeam;
  return -1;
}

function finishHand(s: FHState) {
  const b = contractBid(s)!;
  const r = scoreHand(b, s.contract!.seat, s.won);
  s.history.push({ handNo: s.handNo, contract: s.contract, ...r });
  s.scores = [s.scores[0] + r.delta[0], s.scores[1] + r.delta[1]];
  const team = teamOf(s.contract!.seat);
  s.winner = checkWinner(s.scores, team, r.made);
  s.phase = s.winner >= 0 ? 'gameOver' : 'handOver';
}

export function viewFor(s: FHState, seat: number): FHState {
  const v = clone(s);
  const cseat = s.contract?.seat ?? -1;
  for (let p = 0; p < 4; p++) {
    if (p === seat) continue;
    if (p === cseat && s.revealed) continue;
    v.hands[p] = v.hands[p].map(hiddenCard);
  }
  v.kitty = v.kitty.map(hiddenCard);
  if (seat !== cseat) v.discards = v.discards.map(hiddenCard);
  v.seed = 0;
  return v;
}

export const fiveHundredEngine: MatchEngine<FHState, FHMove> = {
  id: 'five-hundred',
  init: (_o, seed) => newGame(seed),
  toMove,
  legalMoves,
  apply,
  isOver: (s) => s.phase === 'gameOver',
  result: (s) => [0, 1, 2, 3].map((p) => (teamOf(p) === s.winner ? 1 : 0)),
  viewFor,
};

export const cardsPlayed = (s: FHState): Card[] => [...s.tricks.flatMap((t) => t.plays.map((p) => p.card)), ...s.trick.map((p) => p.card)];
