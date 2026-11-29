/**
 * Euchre bots. They see only `viewFor(state, seat)`.
 *  - novice: orders up on a count of trumps, trumps its own partner's winners, leads at random now and then.
 *  - club: weighs trump strength (bowers, ace, length, side aces, voids) with seat position and the turned card;
 *    plays the rules of thumb: lead trumps when partner made it, second hand low, third hand high,
 *    never trump a partner's sure winner, cheapest card that wins.
 *  - expert: club bidding plus counting in play: which trumps and top cards are gone, who is void.
 *  - master: bids and plays by determinized Monte Carlo: it deals the unseen cards many ways that fit what it
 *    knows, plays each choice out with expert play, and keeps the best on average.
 */
import type { Card, Suit } from '@/cards/types';
import {
  activeCount, cardsPlayed, effSuit, makeEuchreDeck, mustName, nameable, next, partnerOf, power, scoreHand, sameColour,
  SUITS, teamOf, toMove, legalCards, type EuchreMove, type EuchreState,
} from './engine';

export type EuchreLevel = 'novice' | 'club' | 'expert' | 'master';
const DECK = makeEuchreDeck();
const IDX = new Map(DECK.map((c, i) => [c.id, i]));
const ix = (c: Card) => IDX.get(c.id)!;

// =====================================================================
// Hand evaluation
// =====================================================================
export interface Estimate { suit: Suit; tricks: number; alone: number; notes: string[] }

/**
 * Tricks this hand should take with `trump` as trumps (its own share), and an estimate if played alone.
 * `extra` is a card the hand will gain (the dealer picking up), `gift` a card the opponents gain.
 */
export function estimate(hand: Card[], trump: Suit, opts: { extra?: Card; gift?: Card; partnerGets?: Card } = {}): Estimate {
  let h = hand.slice();
  if (opts.extra) {
    h.push(opts.extra);
    h = h.filter((c) => c.id !== dealerDiscard(h, trump).id);
  }
  const notes: string[] = [];
  const es = (c: Card) => effSuit(c, trump);
  const trumps = h.filter((c) => es(c) === trump);
  const n = trumps.length;
  const pw = new Set(trumps.map((c) => power(c, trump)));
  let t = 0;
  const right = pw.has(50), left = pw.has(49), ace = pw.has(44);
  if (right) { t += 1; notes.push('the right bower'); }
  if (left) { t += right || n >= 3 ? 0.9 : 0.7; notes.push('the left bower'); }
  if (ace) { t += right || left ? 0.75 : 0.6; notes.push('the ace of trumps'); }
  if (pw.has(43)) t += n >= 3 ? 0.5 : 0.3;
  if (pw.has(42)) t += n >= 3 ? 0.4 : 0.2;
  if (pw.has(40)) t += n >= 3 ? 0.35 : 0.15;
  if (pw.has(39)) t += n >= 3 ? 0.3 : 0.12;
  if (n >= 3) t += (n - 2) * 0.25;
  if (n) notes.push(`${n} trump${n > 1 ? 's' : ''}`);
  let aces = 0, voids = 0;
  for (const s of SUITS) {
    if (s === trump) continue;
    const side = h.filter((c) => es(c) === s);
    if (!side.length) { voids++; continue; }
    if (side.some((c) => c.rank === 1)) { t += side.length <= 2 ? 0.75 : 0.55; aces++; }
    else if (side.some((c) => c.rank === 13) && side.length >= 2) t += 0.2;
  }
  if (n >= 2) t += voids * 0.3;
  if (aces) notes.push(`${aces} side ace${aces > 1 ? 's' : ''}`);
  if (voids && n >= 2) notes.push(`${voids === 1 ? 'a void' : voids + ' voids'} to trump with`);
  if (opts.gift && effSuit(opts.gift, trump) === trump) t -= power(opts.gift, trump) >= 49 ? 0.75 : 0.35;
  if (opts.partnerGets && effSuit(opts.partnerGets, trump) === trump) t += power(opts.partnerGets, trump) >= 49 ? 0.6 : 0.3;
  // alone: no partner help; each loser costs more
  const alone = t + (n >= 4 ? 0.4 : 0) - (5 - n - aces) * 0.25;
  return { suit: trump, tricks: t + 1.05, alone, notes };
}

/** The dealer's discard after picking up: lowest off-suit card, preferring to make a void; never a trump if avoidable. */
export function dealerDiscard(hand: Card[], trump: Suit): Card {
  const es = (c: Card) => effSuit(c, trump);
  const side = hand.filter((c) => es(c) !== trump);
  if (!side.length) return hand.slice().sort((a, b) => power(a, trump) - power(b, trump))[0];
  const len = (s: Suit) => side.filter((c) => es(c) === s).length;
  const val = (c: Card) => power(c, trump) + (c.rank === 1 ? 20 : 0) + len(es(c)) * 3 + (c.rank === 13 && side.some((x) => x.suit === c.suit && x.rank === 1) ? 6 : 0);
  return side.sort((a, b) => val(a) - val(b))[0];
}

function bestSecondRound(v: EuchreState, seat: number): Estimate {
  return nameable(v).map((s) => estimate(v.hands[seat], s)).sort((a, b) => b.tricks - a.tricks)[0];
}

/** Round one: how the turned card changes things for this seat. */
function firstRoundEstimate(v: EuchreState, seat: number): Estimate {
  const up = v.upcard, t = up.suit as Suit;
  if (seat === v.dealer) return estimate(v.hands[seat], t, { extra: up });
  if (partnerOf(seat) === v.dealer) return estimate(v.hands[seat], t, { partnerGets: up });
  return estimate(v.hands[seat], t, { gift: up });
}

export interface BidChoice { move: EuchreMove; est?: Estimate; why: 'pass' | 'order' | 'pickup' | 'name' | 'stuck' | 'alone' }

export function chooseBid(v: EuchreState, seat: number, level: EuchreLevel, rng: () => number): BidChoice {
  if (level === 'master') return mcBid(v, seat, rng);
  const hand = v.hands[seat];
  if (v.phase === 'bid1') {
    const t = v.upcard.suit as Suit;
    if (level === 'novice') {
      const n = hand.filter((c) => effSuit(c, t) === t).length + (seat === v.dealer ? 1 : 0);
      const bower = hand.some((c) => c.rank === 11 && effSuit(c, t) === t);
      if (n >= 3 || (n === 2 && bower && rng() < 0.6)) return { move: { t: 'order', alone: n >= 5 }, why: seat === v.dealer ? 'pickup' : 'order' };
      return { move: { t: 'pass' }, why: 'pass' };
    }
    const e = firstRoundEstimate(v, seat);
    const need = 3.05 + (teamOf(seat) !== teamOf(v.dealer) && seat === next(v.dealer) ? 0.15 : 0);
    if (e.alone >= 4.3 && e.tricks >= 4.2) return { move: { t: 'order', alone: true }, est: e, why: 'alone' };
    if (e.tricks >= need) return { move: { t: 'order' }, est: e, why: seat === v.dealer ? 'pickup' : 'order' };
    return { move: { t: 'pass' }, est: e, why: 'pass' };
  }
  // round two
  const e = bestSecondRound(v, seat);
  const stuck = mustName(v);
  if (level === 'novice') {
    const n = hand.filter((c) => effSuit(c, e.suit) === e.suit).length;
    if (stuck || n >= 3) return { move: { t: 'name', suit: e.suit }, est: e, why: stuck ? 'stuck' : 'name' };
    return { move: { t: 'pass' }, est: e, why: 'pass' };
  }
  if (e.alone >= 4.3 && e.tricks >= 4.2) return { move: { t: 'name', suit: e.suit, alone: true }, est: e, why: 'alone' };
  // the seat after the dealer names a little more freely ("next"): the suit of the same colour as the turned-down card
  const bonus = seat === next(v.dealer) && e.suit === sameColour(v.upcard.suit as Suit) ? 0.15 : 0;
  if (stuck || e.tricks + bonus >= 3.05) return { move: { t: 'name', suit: e.suit }, est: e, why: stuck ? 'stuck' : 'name' };
  return { move: { t: 'pass' }, est: e, why: 'pass' };
}

// =====================================================================
// Fast play simulation
// =====================================================================
interface Sim {
  trump: Suit;
  es: Int8Array; // effective suit index 0..3
  pw: Int8Array;
  hands: number[][];
  tSeat: number[];
  tCard: number[];
  leader: number;
  trickNo: number;
  won: number[];
  played: Uint8Array;
  voids: boolean[][];
  out: number;
  maker: number;
  alone: boolean;
}

const tableCache = new Map<Suit, { es: Int8Array; pw: Int8Array }>();
function tables(trump: Suit) {
  let t = tableCache.get(trump);
  if (!t) {
    const es = new Int8Array(24), pw = new Int8Array(24);
    DECK.forEach((c, i) => { es[i] = SUITS.indexOf(effSuit(c, trump)); pw[i] = power(c, trump); });
    t = { es, pw };
    tableCache.set(trump, t);
  }
  return t;
}

function simFromView(v: EuchreState, hands?: number[][]): Sim {
  const trump = v.trump!;
  const { es, pw } = tables(trump);
  const played = new Uint8Array(24);
  for (const c of cardsPlayed(v)) played[ix(c)] = 1;
  const hs = hands ? hands.map((h) => h.slice()) : v.hands.map((h) => (h.length && h[0].id !== '?' ? h.map(ix) : []));
  return {
    trump, es, pw, hands: hs,
    tSeat: v.trick.map((p) => p.seat), tCard: v.trick.map((p) => ix(p.card)),
    leader: v.leader, trickNo: v.tricks.length, won: v.won.slice(), played,
    voids: v.voids.map((o) => SUITS.map((s) => o[s])), out: v.out, maker: v.maker, alone: v.alone,
  };
}
const cloneSim = (s: Sim): Sim => ({ ...s, hands: s.hands.map((h) => h.slice()), tSeat: s.tSeat.slice(), tCard: s.tCard.slice(), won: s.won.slice(), played: s.played.slice(), voids: s.voids.map((x) => x.slice()) });
const T = (s: Sim) => SUITS.indexOf(s.trump);
const nextSeat = (s: Sim, p: number) => { let n = (p + 1) % 4; if (n === s.out) n = (n + 1) % 4; return n; };
const active = (s: Sim) => (s.out >= 0 ? 3 : 4);
function simToMove(s: Sim) { let p = s.leader; for (let i = 0; i < s.tCard.length; i++) p = nextSeat(s, p); return p; }
const ledOf = (s: Sim) => (s.tCard.length ? s.es[s.tCard[0]] : -1);
function key(s: Sim, c: number, led: number) {
  const e = s.es[c];
  if (e === T(s)) return 100 + s.pw[c];
  return e === led ? s.pw[c] : -1;
}
function currentWinner(s: Sim) {
  const led = ledOf(s);
  let pos = 0, k = -2;
  for (let i = 0; i < s.tCard.length; i++) { const kk = key(s, s.tCard[i], led); if (kk > k) { k = kk; pos = i; } }
  return { pos, k };
}
function simLegal(s: Sim, p: number): number[] {
  const h = s.hands[p];
  if (!s.tCard.length) return h.slice();
  const led = ledOf(s);
  const f = h.filter((c) => s.es[c] === led);
  return f.length ? f : h.slice();
}
function simPlay(s: Sim, c: number) {
  const p = simToMove(s);
  const h = s.hands[p];
  h.splice(h.indexOf(c), 1);
  s.played[c] = 1;
  const led = ledOf(s);
  if (led >= 0 && s.es[c] !== led) s.voids[p][led] = true;
  s.tSeat.push(p);
  s.tCard.push(c);
  if (s.tCard.length === active(s)) {
    const w = s.tSeat[currentWinner(s).pos];
    s.won[w]++;
    s.leader = w;
    s.tCard = [];
    s.tSeat = [];
    s.trickNo++;
  }
}

// =====================================================================
// Heuristic play
// =====================================================================
export type PlayReason =
  | 'only' | 'drawTrumps' | 'leadTrumpForPartner' | 'cashAce' | 'cashBoss' | 'leadShort' | 'leadLow' | 'leadTrumpLast'
  | 'partnerWinning' | 'cheapWin' | 'secondLow' | 'thirdHigh' | 'ruff' | 'overruff' | 'cantWin' | 'discardShort' | 'saveTrump';
let lastReason: PlayReason = 'leadLow';

function isBoss(s: Sim, p: number, c: number): boolean {
  const e = s.es[c];
  for (let i = 0; i < 24; i++) {
    if (i === c || s.es[i] !== e || s.pw[i] <= s.pw[c]) continue;
    if (s.played[i] || s.hands[p].includes(i)) continue;
    return false;
  }
  return true;
}
function trumpsOut(s: Sim, p: number): number {
  let n = 0;
  const t = T(s);
  for (let i = 0; i < 24; i++) if (s.es[i] === t && !s.played[i] && !s.hands[p].includes(i)) n++;
  return n;
}
function lowest(s: Sim, cards: number[], avoidTrump = true) {
  let best = cards[0], bk = 1e9;
  for (const c of cards) { const k = s.pw[c] + (avoidTrump && s.es[c] === T(s) ? 60 : 0); if (k < bk) { bk = k; best = c; } }
  return best;
}
function highest(s: Sim, cards: number[]) {
  let best = cards[0], bk = -1e9;
  for (const c of cards) { const k = s.pw[c] + (s.es[c] === T(s) ? 60 : 0); if (k > bk) { bk = k; best = c; } }
  return best;
}
const suitLen = (s: Sim, p: number, e: number) => s.hands[p].filter((c) => s.es[c] === e).length;

function heuristicPick(s: Sim, p: number, level: EuchreLevel, rng: () => number): number {
  const legal = simLegal(s, p);
  if (legal.length === 1) { lastReason = 'only'; return legal[0]; }
  const t = T(s);
  const counting = level === 'expert' || level === 'master';
  const partner = (p + 2) % 4;
  const makers = (s.maker % 2) === (p % 2);
  const boss = (c: number) => (counting ? isBoss(s, p, c) : s.es[c] === t ? s.pw[c] === 50 : s.pw[c] === 14);

  if (level === 'novice' && rng() < 0.3) {
    lastReason = 'leadLow';
    return legal[Math.floor(rng() * legal.length)];
  }

  // ---------- leading ----------
  if (!s.tCard.length) {
    const trumps = legal.filter((c) => s.es[c] === t);
    const side = legal.filter((c) => s.es[c] !== t);
    const enemyMay = counting ? trumpsOut(s, p) > 0 && !(s.voids[(p + 1) % 4][t] && s.voids[(p + 3) % 4][t]) : true;
    if (makers && trumps.length) {
      const top = highest(s, trumps);
      if (p === s.maker && enemyMay && (boss(top) || trumps.length >= 3)) { lastReason = 'drawTrumps'; return top; }
      if (p !== s.maker && s.trickNo === 0 || (p !== s.maker && enemyMay && trumps.length >= 2)) {
        // partner made trumps: lead one back to help draw the rest
        lastReason = 'leadTrumpForPartner';
        return boss(top) ? top : lowest(s, trumps, false);
      }
    }
    const bossSide = side.filter((c) => boss(c) && !(counting && (s.voids[(p + 1) % 4][s.es[c]] || s.voids[(p + 3) % 4][s.es[c]])));
    if (bossSide.length) { lastReason = counting ? 'cashBoss' : 'cashAce'; return highest(s, bossSide); }
    if (!side.length) { lastReason = 'leadTrumpLast'; return highest(s, trumps); }
    if (!makers) {
      // defenders lead short side suits, hoping partner can win or trump later
      let best = side[0], bk = 1e9;
      for (const c of side) { const k = suitLen(s, p, s.es[c]) * 3 + s.pw[c] * 0.2; if (k < bk) { bk = k; best = c; } }
      lastReason = 'leadShort';
      return best;
    }
    lastReason = 'leadLow';
    return lowest(s, side);
  }

  // ---------- following ----------
  const led = ledOf(s);
  const w = currentWinner(s);
  const winSeat = s.tSeat[w.pos];
  const lastToPlay = s.tCard.length === active(s) - 1;
  const beats = legal.filter((c) => key(s, c, led) > w.k);
  const following = legal.some((c) => s.es[c] === led);
  const partnerWinning = winSeat === partner;
  const partnerSafe = partnerWinning && (lastToPlay || (counting ? isBoss(s, p, s.tCard[w.pos]) || (w.k >= 100 && trumpsOut(s, p) === 0) : w.k >= 100 || s.pw[s.tCard[w.pos]] === 14));
  if (level === 'novice' && !following && beats.length) { lastReason = 'ruff'; return highest(s, beats); }
  if (partnerSafe || (partnerWinning && !beats.length)) {
    lastReason = 'partnerWinning';
    return discardPick(s, p, legal);
  }
  if (partnerWinning && s.tCard.length === 2 && !lastToPlay) {
    // third hand behind a winning partner: only overtake with a sure winner
    const sure = beats.filter((c) => boss(c));
    if (!sure.length) { lastReason = 'partnerWinning'; return discardPick(s, p, legal); }
  }
  if (beats.length) {
    const cheapest = lowest(s, beats, false);
    if (!following) { lastReason = winSeat !== partner && w.k >= 100 ? 'overruff' : 'ruff'; return cheapest; }
    if (lastToPlay) { lastReason = 'cheapWin'; return cheapest; }
    const bossBeats = beats.filter((c) => boss(c));
    if (bossBeats.length) { lastReason = 'thirdHigh'; return lowest(s, bossBeats, false); }
    if (s.tCard.length === 1) { lastReason = 'secondLow'; return lowest(s, legal); }
    lastReason = 'thirdHigh';
    return highest(s, beats);
  }
  lastReason = following ? 'cantWin' : 'discardShort';
  return discardPick(s, p, legal);
}

/** Lowest card, preferring to throw from a short side suit and keeping trumps. */
function discardPick(s: Sim, p: number, legal: number[]): number {
  const t = T(s);
  let best = legal[0], bk = 1e9;
  for (const c of legal) {
    const k = s.pw[c] + (s.es[c] === t ? 60 : 0) + suitLen(s, p, s.es[c]) * 0.8 + (s.pw[c] === 14 ? 6 : 0);
    if (k < bk) { bk = k; best = c; }
  }
  if (s.es[best] === t && legal.some((c) => s.es[c] !== t)) lastReason = 'saveTrump';
  return best;
}

// =====================================================================
// Monte Carlo
// =====================================================================
/** Deal the cards this seat cannot see into the other hands (and the kitty), respecting known voids. */
function sampleWorld(v: EuchreState, seat: number, rng: () => number): number[][] | null {
  const known = new Set<number>(v.hands[seat].map(ix));
  for (const c of cardsPlayed(v)) known.add(ix(c));
  const fixed: number[][] = [[], [], [], []];
  const upId = ix(v.upcard);
  let kittyRoom = 3;
  if (!v.upTaken) known.add(upId); // turned down, or dead: nobody holds it
  else if (seat === v.dealer) { if (v.buried) known.add(ix(v.buried)); kittyRoom = 3; }
  else {
    kittyRoom = 4; // the buried card is one of the unknowns
    if (!known.has(upId)) {
      // assume the dealer kept the card it picked up
      fixed[v.dealer].push(upId);
      known.add(upId);
    }
  }
  const unknown: number[] = [];
  for (let i = 0; i < 24; i++) if (!known.has(i)) unknown.push(i);
  const room = [0, 1, 2, 3].map((p) => (p === seat ? 0 : v.hands[p].length - fixed[p].length));
  room.push(kittyRoom);
  const tr = v.trump;
  const es = (i: number) => effSuit(DECK[i], tr);
  for (let attempt = 0; attempt < 30; attempt++) {
    const relax = attempt >= 24;
    const r = room.slice();
    const out = fixed.map((f) => f.slice());
    const allowed = (p: number, c: number) => p === 4 || relax || !v.voids[p][es(c)];
    const order = unknown.map((c) => { let k = 0; for (let p = 0; p < 5; p++) if (r[p] > 0 && allowed(p, c)) k++; return { c, k: k + rng() * 0.5 }; }).sort((a, b) => a.k - b.k);
    let ok = true;
    for (const { c } of order) {
      let tot = 0;
      for (let p = 0; p < 5; p++) if (r[p] > 0 && allowed(p, c)) tot += r[p];
      if (!tot) { ok = false; break; }
      let x = rng() * tot;
      for (let p = 0; p < 5; p++) if (r[p] > 0 && allowed(p, c)) { x -= r[p]; if (x < 0) { if (p < 4) out[p].push(c); r[p]--; break; } }
    }
    if (ok) {
      out[seat] = v.hands[seat].map(ix);
      return out;
    }
  }
  return null;
}

function playOut(s: Sim, rng: () => number) {
  while (s.trickNo < 5) { const p = simToMove(s); simPlay(s, heuristicPick(s, p, 'expert', rng)); }
}
function handValue(s: Sim, seat: number): number {
  const mt = s.maker % 2;
  const tricks = [s.won[0] + s.won[2], s.won[1] + s.won[3]];
  const r = scoreHand(mt, tricks[mt], s.alone);
  const me = seat % 2;
  return r.points[me] - r.points[1 - me] + 0.02 * (tricks[me] - tricks[1 - me]);
}

function mcPlay(v: EuchreState, seat: number, rng: () => number, deals = 60, timeMs = 220): number {
  const base = simFromView(v);
  const legal = simLegal(base, seat);
  if (legal.length === 1) return legal[0];
  const total = new Float64Array(legal.length);
  const t0 = Date.now();
  let n = 0;
  for (let d = 0; d < deals; d++) {
    if (d > 6 && Date.now() - t0 > timeMs) break;
    const hs = sampleWorld(v, seat, rng);
    if (!hs) break;
    const sim = simFromView(v, hs);
    for (let i = 0; i < legal.length; i++) {
      const s2 = cloneSim(sim);
      simPlay(s2, legal[i]);
      playOut(s2, rng);
      total[i] += handValue(s2, seat);
    }
    n++;
  }
  const h = heuristicPick(base, seat, 'expert', rng);
  if (!n) return h;
  const hi = legal.indexOf(h);
  if (hi >= 0) total[hi] += 0.08 * n; // a nudge towards the textbook play when the samples are level
  let best = 0;
  for (let i = 1; i < legal.length; i++) if (total[i] > total[best]) best = i;
  return legal[best];
}

/** Master bidding: try each call over sampled deals and keep the best expected score. */
function mcBid(v: EuchreState, seat: number, rng: () => number, deals = 40): BidChoice {
  const cands: { move: EuchreMove; trump: Suit; alone: boolean }[] = [];
  if (v.phase === 'bid1') {
    const t = v.upcard.suit as Suit;
    cands.push({ move: { t: 'order' }, trump: t, alone: false }, { move: { t: 'order', alone: true }, trump: t, alone: true });
  } else {
    for (const s of nameable(v)) cands.push({ move: { t: 'name', suit: s }, trump: s, alone: false }, { move: { t: 'name', suit: s, alone: true }, trump: s, alone: true });
  }
  const total = new Float64Array(cands.length);
  let n = 0;
  for (let d = 0; d < deals; d++) {
    // deal the unseen cards (everything but my hand and the upcard) to the other three and the kitty
    const known = new Set<number>(v.hands[seat].map(ix));
    known.add(ix(v.upcard));
    const pool: number[] = [];
    for (let i = 0; i < 24; i++) if (!known.has(i)) pool.push(i);
    for (let i = pool.length - 1; i > 0; i--) { const j = Math.floor(rng() * (i + 1)); [pool[i], pool[j]] = [pool[j], pool[i]]; }
    const hands: number[][] = [[], [], [], []];
    let k = 0;
    for (let p = 0; p < 4; p++) hands[p] = p === seat ? v.hands[seat].map(ix) : pool.slice(k, (k += 5));
    for (let i = 0; i < cands.length; i++) {
      const c = cands[i];
      const hs = hands.map((h) => h.slice());
      const out = c.alone ? partnerOf(seat) : -1;
      if (v.phase === 'bid1' && out !== v.dealer) {
        const dh = [...hs[v.dealer].map((x) => DECK[x]), v.upcard];
        const drop = dealerDiscard(dh, c.trump);
        hs[v.dealer] = dh.filter((x) => x.id !== drop.id).map(ix);
      }
      let leader = next(v.dealer);
      if (leader === out) leader = next(leader);
      const { es, pw } = tables(c.trump);
      const sim: Sim = {
        trump: c.trump, es, pw, hands: hs, tSeat: [], tCard: [], leader, trickNo: 0, won: [0, 0, 0, 0],
        played: new Uint8Array(24), voids: [0, 1, 2, 3].map(() => [false, false, false, false]), out, maker: seat, alone: c.alone,
      };
      playOut(sim, rng);
      total[i] += handValue(sim, seat);
    }
    n++;
  }
  let best = 0;
  for (let i = 1; i < cands.length; i++) if (total[i] > total[best]) best = i;
  const ev = total[best] / n;
  // going alone must clearly beat playing with partner
  if (cands[best].alone) {
    const partnerIdx = best - 1;
    if (total[best] / n < total[partnerIdx] / n + 0.25) best = partnerIdx;
  }
  const evBest = total[best] / n;
  const e = v.phase === 'bid1' ? firstRoundEstimate(v, seat) : estimate(v.hands[seat], cands[best].trump);
  // passing is worth roughly nothing; demand a margin, more so when the dealer will be an opponent with the card
  const margin = v.phase === 'bid1' && teamOf(seat) !== teamOf(v.dealer) ? 0.3 : 0.15;
  void ev;
  if (mustName(v) || evBest > margin) {
    return { move: cands[best].move, est: { ...e, suit: cands[best].trump }, why: cands[best].alone ? 'alone' : mustName(v) ? 'stuck' : v.phase === 'bid2' ? 'name' : seat === v.dealer ? 'pickup' : 'order' };
  }
  return { move: { t: 'pass' }, est: e, why: 'pass' };
}

// =====================================================================
// Public API
// =====================================================================
export function chooseMove(v: EuchreState, seat: number, level: EuchreLevel, rng: () => number, opts: { deals?: number } = {}): EuchreMove {
  if (toMove(v) !== seat) throw new Error('not my turn');
  if (v.phase === 'bid1' || v.phase === 'bid2') return chooseBid(v, seat, level, rng).move;
  if (v.phase === 'discard') {
    const hand = v.hands[seat];
    if (level === 'novice') return { t: 'discard', card: hand.slice().sort((a, b) => power(a, null) - power(b, null))[0].id };
    return { t: 'discard', card: dealerDiscard(hand, v.trump!).id };
  }
  const c = level === 'master' ? mcPlay(v, seat, rng, opts.deals ?? 60) : heuristicPick(simFromView(v), seat, level, rng);
  return { t: 'play', card: DECK[c].id };
}

/** Podrick's suggestion for the seat to move, with the reason. */
export function suggest(v: EuchreState, seat: number): { move: EuchreMove; reason: string; est?: Estimate } {
  if (v.phase === 'bid1' || v.phase === 'bid2') {
    const b = chooseBid(v, seat, 'expert', () => 0.5);
    return { move: b.move, reason: b.why, est: b.est };
  }
  if (v.phase === 'discard') return { move: { t: 'discard', card: dealerDiscard(v.hands[seat], v.trump!).id }, reason: 'discard' };
  const c = heuristicPick(simFromView(v), seat, 'expert', () => 0.5);
  return { move: { t: 'play', card: DECK[c].id }, reason: lastReason };
}

/** For tests: the simulator's legal cards must match the engine's. */
export function simLegalIds(v: EuchreState, seat: number): string[] {
  return simLegal(simFromView(v), seat).map((i) => DECK[i].id).sort();
}
export const engineLegalIds = (v: EuchreState, seat: number) => legalCards(v, v.hands[seat]).map((c) => c.id).sort();
export { activeCount };
