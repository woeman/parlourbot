/**
 * 500 bots. They see only `viewFor(state, seat)`.
 *  - novice: bids on hope (overbids), trumps partner's winners, leads trumps for fun.
 *  - club: honest hand evaluation, follows the usual rules of thumb (second hand low, third hand high,
 *    don't trump partner, cash aces).
 *  - expert: club play plus card counting (which trumps and top cards are gone, who is void)
 *    and reading partner's discards as signals.
 *  - master: expert bidding; in play a determinized Monte Carlo search: it deals the unseen cards
 *    many ways that fit what it knows, plays each candidate out with expert play, and keeps the best.
 */
import type { Card, Suit } from '@/cards/types';
import {
  ALL_BIDS, cardsPlayed, contractBid, effSuit, highBid, isJoker, legalBids, legalPlays, makeDeck500, parseBid,
  partnerOf, power, scoreHand, sittingOut, teamOf, toMove, trumpOf, type FHMove, type FHState, type Trump,
} from './engine';

export type FHLevel = 'novice' | 'club' | 'expert' | 'master';
const SUITS: Suit[] = ['S', 'C', 'D', 'H'];
const DECK = makeDeck500();
const IDX = new Map(DECK.map((c, i) => [c.id, i]));
const ix = (c: Card) => IDX.get(c.id)!;
const JK = IDX.get('JK')!;

// =====================================================================
// Hand evaluation for bidding
// =====================================================================
export interface Estimate { trump: Trump; tricks: number; notes: string[] }

/** Expected tricks for this partnership if `trump` were trumps, counting on partner and kitty for a share. */
export function estimateTricks(hand: Card[], trump: Trump): Estimate {
  const notes: string[] = [];
  let t = 0;
  if (trump === 'NT') {
    const by: Record<string, Card[]> = { S: [], C: [], D: [], H: [] };
    let joker = false;
    for (const c of hand) if (isJoker(c)) joker = true; else by[c.suit].push(c);
    if (joker) { t += 1; notes.push('the Joker'); }
    let unstopped = 0;
    for (const s of SUITS) {
      const rs = by[s].map((c) => (c.rank === 1 ? 14 : c.rank)).sort((a, b) => b - a);
      const ace = rs[0] === 14, king = rs.includes(13), queen = rs.includes(12);
      if (ace) t += 0.95;
      if (king) t += ace ? 0.8 : rs.length >= 2 ? 0.45 : 0.1;
      if (queen && (ace || king) && rs.length >= 3) t += 0.4;
      if (ace && rs.length >= 4) t += (rs.length - 3) * 0.7;
      if (!ace && !(king && rs.length >= 2)) unstopped++;
    }
    t -= unstopped * 0.55;
    t += 1.6; // partner and kitty
    return { trump, tricks: t, notes };
  }
  const es = (c: Card) => effSuit(c, trump, null);
  const trumps = hand.filter((c) => es(c) === trump);
  const n = trumps.length;
  const pw = new Set(trumps.map((c) => power(c, trump)));
  if (pw.has(18)) { t += 1; notes.push('the Joker'); }
  if (pw.has(17)) { t += 1; notes.push('the right bower'); }
  if (pw.has(16)) { t += n >= 2 ? 0.9 : 0.6; notes.push('the left bower'); }
  if (pw.has(14)) t += pw.has(17) || pw.has(18) ? 0.85 : 0.7;
  if (pw.has(13)) t += n >= 4 ? 0.6 : 0.35;
  if (pw.has(12)) t += n >= 5 ? 0.45 : 0.2;
  if (n > 3) t += (n - 3) * 0.8;
  if (n >= 5) notes.push(`${n} trumps`);
  else if (n) notes.push(`${n} trump${n > 1 ? 's' : ''}`);
  let aces = 0;
  for (const s of SUITS) {
    if (s === trump) continue;
    const side = hand.filter((c) => es(c) === s);
    const rs = side.map((c) => (c.rank === 1 ? 14 : c.rank));
    if (rs.includes(14)) { t += 0.85; aces++; }
    if (rs.includes(13)) t += rs.includes(14) ? 0.6 : side.length >= 2 ? 0.3 : 0.05;
    if (n >= 4 && side.length === 0) t += 0.45;
    else if (n >= 4 && side.length === 1 && !rs.includes(14)) t += 0.2;
  }
  if (aces) notes.push(`${aces} side ace${aces > 1 ? 's' : ''}`);
  if (n <= 2) t -= 0.8;
  t += 1.9; // partner and kitty
  return { trump, tricks: t, notes };
}

/** How safely the hand can lose every trick (higher = safer). */
export function misereSafety(hand: Card[]): number {
  if (hand.some(isJoker)) return -10;
  let score = 0;
  for (const s of SUITS) {
    const rs = hand.filter((c) => c.suit === s).map((c) => (c.rank === 1 ? 14 : c.rank)).sort((a, b) => a - b);
    // each card should have enough lower cards out there below it: compare with the ideal low ladder
    const lowest = s === 'H' || s === 'D' ? 4 : 5;
    rs.forEach((r, i) => {
      const gap = r - (lowest + i * 2);
      score -= Math.max(0, gap) * 0.6;
    });
  }
  return score;
}

function bestEstimate(hand: Card[]): Estimate {
  return BID_TRUMPS_ALL.map((t) => estimateTricks(hand, t)).sort((a, b) => b.tricks - a.tricks)[0];
}
const BID_TRUMPS_ALL: Trump[] = ['S', 'C', 'D', 'H', 'NT'];

export function chooseBid(view: FHState, seat: number, level: FHLevel, rng: () => number): { bid: string; est?: Estimate } {
  const legal = legalBids(view);
  const hand = view.hands[seat];
  const hi = highBid(view);
  const partnerHigh = view.bids.length > 0 && view.bids[view.bids.length - 1].seat === partnerOf(seat);
  const ests = BID_TRUMPS_ALL.map((t) => estimateTricks(hand, t));
  const slack = level === 'novice' ? 1.2 + rng() * 0.8 : level === 'club' ? 0.1 : 0;
  // misère
  if (level !== 'novice') {
    const safe = misereSafety(hand);
    if (legal.includes('OPEN') && safe > -0.5 && (level === 'expert' || level === 'master') && (!hi || hi.order < 22)) return { bid: 'OPEN' };
    if (legal.includes('MIS') && safe > -2.5 && !partnerHigh) return { bid: 'MIS' };
  }
  let best: { bid: string; margin: number; est: Estimate } | null = null;
  for (const e of ests) {
    const can = Math.floor(e.tricks + slack);
    for (const b of ALL_BIDS) {
      if (b.misere || b.trump !== e.trump || !legal.includes(b.id)) continue;
      if (b.tricks > can) break;
      const margin = e.tricks + slack - b.tricks + (e.trump === 'NT' ? -0.3 : 0);
      if (!best || margin > best.margin || (margin === best.margin && b.value < parseBid(best.bid).value)) best = { bid: b.id, margin, est: e };
      break; // cheapest legal level in this suit
    }
  }
  if (!best) return { bid: 'PASS' };
  // don't climb over partner without a real reason
  if (partnerHigh && level !== 'novice') {
    const pb = hi!;
    const support = pb.trump === best.est.trump ? 0 : 1.2;
    if (best.margin < support + 0.6) return { bid: 'PASS' };
  }
  return { bid: best.bid, est: best.est };
}

// =====================================================================
// Kitty and nomination
// =====================================================================
export function chooseDiscards(hand: Card[], bidId: string): Card[] {
  const b = parseBid(bidId);
  if (b.misere) {
    // throw the most dangerous (highest) cards, the Joker first
    const danger = (c: Card) => (isJoker(c) ? 100 : (c.rank === 1 ? 14 : c.rank) + 4 - hand.filter((x) => x.suit === c.suit).length);
    return hand.slice().sort((a, b2) => danger(b2) - danger(a)).slice(0, 3);
  }
  const trump = b.trump;
  const len = (s: Suit | 'X') => hand.filter((c) => effSuit(c, trump, null) === s).length;
  const keep = (c: Card) => {
    const es = effSuit(c, trump, null);
    const p = power(c, trump);
    if (trump !== 'NT' && es === trump) return 100 + p;
    if (isJoker(c)) return 120;
    let v = p;
    if (p === 14) v += 30;
    if (p === 13 && hand.some((x) => x.suit === c.suit && x.rank === 1)) v += 15;
    const l = len(es);
    if (trump !== 'NT') v -= l <= 2 ? 6 - l : 0; // shorten short suits to ruff them
    else v += l * 1.5; // in no trumps, long suits run
    return v;
  };
  return hand.slice().sort((a, b2) => keep(a) - keep(b2)).slice(0, 3);
}

export function chooseNomination(view: FHState, seat: number): Suit | null {
  const b = contractBid(view)!;
  if (!b.misere) return null; // keep the Joker free: it beats everything
  // in misère: name the suit we hold most of, so it can hide among them
  const hand = view.hands[seat].filter((c) => !isJoker(c));
  return SUITS.slice().sort((a, b2) => hand.filter((c) => c.suit === b2).length - hand.filter((c) => c.suit === a).length)[0];
}

// =====================================================================
// Fast play simulation (shared by the heuristics and the rollouts)
// =====================================================================
interface Sim {
  trump: number; // suit index 0..3 into SUITS, or -1 for no trumps
  misere: boolean;
  contractor: number;
  skip: number;
  es: Int8Array; // effective suit 0..3, or 4 for a free Joker
  pw: Int8Array;
  hands: number[][];
  tSeat: number[];
  tCard: number[];
  named: number; // suit named by a led free Joker
  leader: number;
  trickNo: number;
  won: number[];
  suitsLed: boolean[];
  played: Uint8Array;
  voids: boolean[][];
  /** partner signals: suit index a seat asked for with a high discard, or -1 */
  signal: number[];
}

function makeTables(trump: Trump, jokerSuit: Suit | null) {
  const es = new Int8Array(43), pw = new Int8Array(43);
  DECK.forEach((c, i) => {
    const e = effSuit(c, trump, jokerSuit);
    es[i] = e === 'X' ? 4 : SUITS.indexOf(e);
    pw[i] = power(c, trump);
  });
  return { es, pw };
}

function simFromView(v: FHState, seat: number, hands?: number[][]): Sim {
  const trump = trumpOf(v)!;
  const b = contractBid(v)!;
  const { es, pw } = makeTables(trump, v.jokerSuit);
  const played = new Uint8Array(43);
  for (const c of cardsPlayed(v)) played[ix(c)] = 1;
  const hs = hands ? hands.map((h) => h.slice()) : [[], [], [], []];
  hs[seat] = v.hands[seat].map(ix);
  for (let p = 0; p < 4; p++) if (!hands && p !== seat && v.hands[p].length && !v.hands[p][0].id.startsWith('?')) hs[p] = v.hands[p].map(ix);
  const signal = [-1, -1, -1, -1];
  for (const t of v.tricks) {
    for (const p of t.plays) {
      const e = effSuit(p.card, trump, v.jokerSuit);
      if (t.ledSuit && e !== t.ledSuit && (trump === 'NT' || e !== trump) && signal[p.seat] < 0 && p.card.rank !== 0) {
        const r = p.card.rank === 1 ? 14 : p.card.rank;
        if (r >= 10) signal[p.seat] = SUITS.indexOf(p.card.suit as Suit);
      }
    }
  }
  return {
    trump: trump === 'NT' ? -1 : SUITS.indexOf(trump), misere: b.misere, contractor: v.contract!.seat, skip: sittingOut(v),
    es, pw, hands: hs,
    tSeat: v.trick.map((p) => p.seat), tCard: v.trick.map((p) => ix(p.card)),
    named: v.trick[0]?.named ? SUITS.indexOf(v.trick[0].named) : -1,
    leader: v.leader, trickNo: v.trickNo, won: v.won.slice(),
    suitsLed: SUITS.map((s) => v.suitsLed.includes(s)), played,
    voids: v.voids.map((o) => [...SUITS.map((s) => o[s]), false]),
    signal,
  };
}

function cloneSim(s: Sim): Sim {
  return { ...s, hands: s.hands.map((h) => h.slice()), tSeat: s.tSeat.slice(), tCard: s.tCard.slice(), won: s.won.slice(), suitsLed: s.suitsLed.slice(), played: s.played.slice(), voids: s.voids.map((v) => v.slice()), signal: s.signal.slice() };
}

const active = (s: Sim) => (s.skip >= 0 ? 3 : 4);
function nextSeat(s: Sim, p: number) { let n = (p + 1) % 4; if (n === s.skip) n = (n + 1) % 4; return n; }
function simToMove(s: Sim) { let p = s.leader; for (let i = 0; i < s.tCard.length; i++) p = nextSeat(s, p); return p; }
const ledOf = (s: Sim) => (s.tCard.length ? (s.es[s.tCard[0]] === 4 ? s.named : s.es[s.tCard[0]]) : -1);

/** Strength key of card c in the current trick (higher wins); -1 cannot win. */
function key(s: Sim, c: number, led: number): number {
  const e = s.es[c];
  if (e === 4) return 1000;
  if (s.trump >= 0 && e === s.trump) return 100 + s.pw[c];
  return e === led ? s.pw[c] : -1;
}
function currentWinner(s: Sim): { pos: number; k: number } {
  const led = ledOf(s);
  let pos = 0, k = -2;
  for (let i = 0; i < s.tCard.length; i++) { const kk = key(s, s.tCard[i], led); if (kk > k) { k = kk; pos = i; } }
  return { pos, k };
}

/** Legal cards; for a led free Joker the second element is the list of suits it may name. */
function simLegal(s: Sim, p: number): number[] {
  const h = s.hands[p];
  if (!s.tCard.length) {
    return h.filter((c) => s.es[c] !== 4 || h.length === 1 || s.suitsLed.some((x) => !x));
  }
  const led = ledOf(s);
  const f = h.filter((c) => s.es[c] === led);
  if (f.length) return f;
  if (s.misere) { const j = h.filter((c) => s.es[c] === 4); if (j.length) return j; }
  return h.slice();
}

function simPlay(s: Sim, c: number, name = -1) {
  const p = simToMove(s);
  const h = s.hands[p];
  h.splice(h.indexOf(c), 1);
  s.played[c] = 1;
  const led = ledOf(s);
  if (led >= 0 && s.es[c] !== led) {
    s.voids[p][led] = true;
    if (s.signal[p] < 0 && s.es[c] !== s.trump && s.es[c] < 4 && s.pw[c] >= 10) s.signal[p] = s.es[c];
  }
  if (!s.tCard.length) {
    if (s.es[c] === 4) s.named = name >= 0 ? name : Math.max(0, s.suitsLed.indexOf(false));
    else s.named = -1;
    s.suitsLed[ledOf({ ...s, tCard: [c] } as Sim)] = true;
  }
  s.tSeat.push(p);
  s.tCard.push(c);
  if (s.tCard.length === active(s)) {
    const w = s.tSeat[currentWinner(s).pos];
    s.won[w]++;
    s.leader = w;
    s.tCard = [];
    s.tSeat = [];
    s.named = -1;
    s.trickNo++;
  }
}

const simOver = (s: Sim) => s.trickNo >= 10 || (s.misere && s.won[s.contractor] > 0);

// =====================================================================
// Heuristic card play
// =====================================================================
export type PlayReason =
  | 'only' | 'drawTrumps' | 'cashBoss' | 'cashAce' | 'leadSignal' | 'leadPartnerSuit' | 'leadLow' | 'leadShort' | 'leadJoker'
  | 'partnerWinning' | 'cheapWin' | 'secondLow' | 'thirdHigh' | 'ruff' | 'overruff' | 'cantWin' | 'discard'
  | 'misDuck' | 'misHigh' | 'misLead' | 'misDefLow' | 'jokerWins';
let lastReason: PlayReason = 'leadLow';

function isBoss(s: Sim, p: number, c: number): boolean {
  // every stronger card of the same effective suit is gone or ours
  const e = s.es[c];
  if (e === 4) return true;
  for (let i = 0; i < 43; i++) {
    if (i === c || s.es[i] !== e || s.pw[i] <= s.pw[c]) continue;
    if (s.played[i] || s.hands[p].includes(i)) continue;
    return false;
  }
  // a free Joker beats anything (no trumps)
  if (s.trump < 0 && s.es[JK] === 4 && !s.played[JK] && !s.hands[p].includes(JK)) return false;
  return true;
}

function trumpsOut(s: Sim, p: number): number {
  if (s.trump < 0) return 0;
  let n = 0;
  for (let i = 0; i < 43; i++) if (s.es[i] === s.trump && !s.played[i] && !s.hands[p].includes(i)) n++;
  return n;
}

function lowest(s: Sim, cards: number[], avoidTrump = true): number {
  let best = cards[0], bk = 1e9;
  for (const c of cards) {
    const k = s.pw[c] + (avoidTrump && s.es[c] === s.trump ? 50 : 0) + (s.es[c] === 4 ? 80 : 0);
    if (k < bk) { bk = k; best = c; }
  }
  return best;
}
function highest(s: Sim, cards: number[]): number {
  let best = cards[0], bk = -1e9;
  for (const c of cards) { const k = s.pw[c] + (s.es[c] === s.trump ? 50 : 0) + (s.es[c] === 4 ? 80 : 0); if (k > bk) { bk = k; best = c; } }
  return best;
}

function heuristicPick(s: Sim, p: number, level: FHLevel, rng: () => number): { c: number; name: number } {
  const legal = simLegal(s, p);
  const counting = level === 'expert' || level === 'master';
  const boss = (c: number) => (counting ? isBoss(s, p, c) : s.pw[c] >= 14 && (s.es[c] !== s.trump || s.pw[c] >= 17));
  const team = teamOf(p);
  const partner = partnerOf(p);
  const attacking = teamOf(s.contractor) === team;
  const jokerName = () => {
    // name the not-yet-led suit we hold most of
    let best = -1, bn = -1;
    for (let x = 0; x < 4; x++) if (!s.suitsLed[x]) { const n = s.hands[p].filter((c) => s.es[c] === x).length; if (n > bn) { bn = n; best = x; } }
    return best >= 0 ? best : 0;
  };
  if (legal.length === 1) { lastReason = 'only'; return { c: legal[0], name: s.es[legal[0]] === 4 ? jokerName() : -1 }; }

  // ---------------- misère ----------------
  if (s.misere) {
    if (p === s.contractor) {
      if (!s.tCard.length) { lastReason = 'misLead'; return { c: lowest(s, legal, false), name: jokerName() }; }
      const w = currentWinner(s);
      const led = ledOf(s);
      const under = legal.filter((c) => key(s, c, led) < w.k);
      if (under.length) { lastReason = 'misDuck'; return { c: highest(s, under), name: -1 }; }
      lastReason = 'misHigh';
      return { c: s.tCard.length === active(s) - 1 ? highest(s, legal) : lowest(s, legal, false), name: -1 };
    }
    // defenders: make the contractor win something
    if (!s.tCard.length) {
      const ok = legal.filter((c) => !s.voids[s.contractor][s.es[c]]);
      lastReason = 'misDefLow';
      return { c: lowest(s, ok.length ? ok : legal, false), name: jokerName() };
    }
    const led = ledOf(s);
    const follow = legal.some((c) => s.es[c] === led);
    lastReason = 'misDefLow';
    return { c: follow ? lowest(s, legal, false) : highest(s, legal), name: -1 };
  }

  // ---------------- novice silliness ----------------
  if (level === 'novice' && rng() < 0.35) {
    const tr = legal.filter((c) => s.es[c] === s.trump);
    if (tr.length && rng() < 0.6) { lastReason = 'ruff'; return { c: highest(s, tr), name: -1 }; }
    lastReason = 'leadLow';
    const c = legal[Math.floor(rng() * legal.length)];
    return { c, name: s.es[c] === 4 ? jokerName() : -1 };
  }

  // ---------------- leading ----------------
  if (!s.tCard.length) {
    const nonFree = legal.filter((c) => s.es[c] !== 4);
    const pool = nonFree.length ? nonFree : legal;
    const trumps = pool.filter((c) => s.es[c] === s.trump);
    const side = pool.filter((c) => s.es[c] !== s.trump);
    // the contractor draws trumps with top trumps while the enemy may still hold some
    if (attacking && s.trump >= 0 && trumps.length) {
      const top = highest(s, trumps);
      const enemyMayHave = counting ? trumpsOut(s, p) > 0 && !(s.voids[(p + 1) % 4][s.trump] && s.voids[(p + 3) % 4][s.trump]) : true;
      if (enemyMayHave && (boss(top) || (p === s.contractor && trumps.length >= 4))) { lastReason = 'drawTrumps'; return { c: top, name: -1 }; }
    }
    const safeSide = side.filter((c) => !(s.trump >= 0 && counting && (s.voids[(p + 1) % 4][s.es[c]] || s.voids[(p + 3) % 4][s.es[c]])));
    const bossSide = safeSide.filter(boss);
    if (bossSide.length) { lastReason = counting ? 'cashBoss' : 'cashAce'; return { c: highest(s, bossSide), name: -1 }; }
    // a free Joker in no trumps: lead it when it is the best we have left
    if (legal.includes(JK) && s.es[JK] === 4 && (s.trickNo >= 6 || !nonFree.length)) { lastReason = 'leadJoker'; return { c: JK, name: jokerName() }; }
    if (counting && s.signal[partner] >= 0) {
      const sig = pool.filter((c) => s.es[c] === s.signal[partner]);
      if (sig.length) { lastReason = 'leadSignal'; return { c: lowest(s, sig), name: -1 }; }
    }
    if (!attacking && s.trump >= 0 && side.length) {
      // lead through: from the shortest side suit to set up ruffs, avoiding suits the enemy can ruff
      const src = safeSide.length ? safeSide : side;
      let best = src[0], bk = 1e9;
      for (const c of src) { const n = s.hands[p].filter((x) => s.es[x] === s.es[c]).length; const k = n * 3 + s.pw[c] * 0.3; if (k < bk) { bk = k; best = c; } }
      lastReason = 'leadShort';
      return { c: best, name: -1 };
    }
    if (side.length) {
      // from the longest side suit, low
      let bestSuit = -1, bn = -1;
      for (const c of side) { const n = side.filter((x) => s.es[x] === s.es[c]).length; if (n > bn) { bn = n; bestSuit = s.es[c]; } }
      lastReason = 'leadLow';
      return { c: lowest(s, side.filter((c) => s.es[c] === bestSuit)), name: -1 };
    }
    lastReason = 'leadLow';
    return { c: lowest(s, pool, false), name: s.es[pool[0]] === 4 ? jokerName() : -1 };
  }

  // ---------------- following ----------------
  const led = ledOf(s);
  const w = currentWinner(s);
  const winSeat = s.tSeat[w.pos];
  const lastToPlay = s.tCard.length === active(s) - 1;
  const beats = legal.filter((c) => key(s, c, led) > w.k);
  const following = legal.some((c) => s.es[c] === led);
  const partnerWinning = winSeat === partner;
  const partnerSafe = partnerWinning && (lastToPlay || (counting ? isBoss(s, p, s.tCard[w.pos]) || w.k >= 100 && trumpsOut(s, p) === 0 : w.k >= 14));
  if (level === 'novice' && !following && beats.length) {
    // novices love to trump, partner or no partner, and with their biggest trump
    lastReason = 'ruff';
    return { c: highest(s, beats), name: -1 };
  }
  if (partnerSafe || (partnerWinning && !beats.length)) {
    lastReason = 'partnerWinning';
    return { c: lowest(s, legal), name: -1 };
  }
  if (beats.length) {
    const free = beats.find((c) => s.es[c] === 4);
    if (free !== undefined && (lastToPlay || s.trickNo >= 5)) { lastReason = 'jokerWins'; return { c: free, name: -1 }; }
    const nonFree = beats.filter((c) => s.es[c] !== 4);
    if (nonFree.length) {
      const cheapest = lowest(s, nonFree, false);
      if (!following) { lastReason = lastToPlay ? 'ruff' : 'overruff'; return { c: cheapest, name: -1 }; }
      if (lastToPlay) { lastReason = 'cheapWin'; return { c: cheapest, name: -1 }; }
      const bossBeats = nonFree.filter((c) => boss(c));
      if (bossBeats.length) { lastReason = 'thirdHigh'; return { c: lowest(s, bossBeats, false), name: -1 }; }
      if (s.tCard.length === 1) { lastReason = 'secondLow'; return { c: lowest(s, legal), name: -1 }; }
      lastReason = 'thirdHigh';
      return { c: highest(s, nonFree), name: -1 };
    }
  }
  lastReason = following ? 'cantWin' : 'discard';
  // discard: lowest card, keeping trumps and the free Joker
  return { c: lowest(s, legal.filter((c) => s.es[c] !== 4).length ? legal.filter((c) => s.es[c] !== 4) : legal), name: -1 };
}

// =====================================================================
// Monte Carlo (master)
// =====================================================================
function sampleHands(v: FHState, seat: number, rng: () => number): number[][] | null {
  const known = new Set<number>(v.hands[seat].map(ix));
  for (const c of cardsPlayed(v)) known.add(ix(c));
  const fixed: number[][] = [[], [], [], [], []]; // seat 4 = the contractor's discards
  if (v.contract?.seat === seat) for (const c of v.discards) { known.add(ix(c)); }
  for (let p = 0; p < 4; p++) if (p !== seat && v.hands[p].length && v.hands[p][0].id !== '?') for (const c of v.hands[p]) { fixed[p].push(ix(c)); known.add(ix(c)); }
  const unknown: number[] = [];
  for (let i = 0; i < 43; i++) if (!known.has(i)) unknown.push(i);
  const cap = [0, 1, 2, 3].map((p) => (p === seat ? 0 : v.hands[p].length - fixed[p].length));
  cap.push(v.contract?.seat === seat ? 0 : 3);
  const T = trumpOf(v)!;
  const es = (i: number) => { const e = effSuit(DECK[i], T, v.jokerSuit); return e === 'X' ? null : e; };
  const wt = bidderWeights(v, T);
  for (let attempt = 0; attempt < 30; attempt++) {
    const relax = attempt >= 24;
    const room = cap.slice();
    const out = fixed.map((f) => f.slice());
    const allowed = (p: number, i: number) => p === 4 || relax || !(es(i) && v.voids[p][es(i)!]);
    const order = unknown.map((c) => { let k = 0; for (let p = 0; p < 5; p++) if (room[p] > 0 && allowed(p, c)) k++; return { c, k: k + rng() * 0.5 }; }).sort((a, b) => a.k - b.k);
    let ok = true;
    for (const { c } of order) {
      let tot = 0;
      for (let p = 0; p < 5; p++) if (room[p] > 0 && allowed(p, c)) tot += room[p] * wt[p][c];
      if (!tot) { ok = false; break; }
      let r = rng() * tot;
      for (let p = 0; p < 5; p++) if (room[p] > 0 && allowed(p, c)) { r -= room[p] * wt[p][c]; if (r < 0) { out[p].push(c); room[p]--; break; } }
    }
    if (ok) return out.slice(0, 4);
  }
  return null;
}

/**
 * Inference from the auction: a player who bid a suit probably holds its top cards; the contractor kept
 * the best of the kitty; a player who passed straight away probably lacks the Joker and bowers.
 */
function bidderWeights(v: FHState, T: Trump): number[][] {
  const wt = Array.from({ length: 5 }, () => new Array(43).fill(1));
  const bidSuits: Trump[][] = [[], [], [], []];
  for (const b of v.bids) { const pb = parseBid(b.bid); if (!pb.misere) bidSuits[b.seat].push(pb.trump); }
  for (let p = 0; p < 4; p++) {
    for (let i = 0; i < 43; i++) {
      const c = DECK[i];
      for (const bt of bidSuits[p]) {
        if (bt === 'NT') { if (c.rank === 1 || c.rank === 0) wt[p][i] *= 2; continue; }
        if (effSuit(c, bt, null) === bt) wt[p][i] *= power(c, bt) >= 14 ? 3 : 1.8;
      }
      if (v.contract?.seat === p && T !== 'NT' && effSuit(c, T, null) === T) wt[p][i] *= 1.5;
      if (!bidSuits[p].length && (c.rank === 0 || (c.rank === 11 && T !== 'NT' && effSuit(c, T, null) === T))) wt[p][i] *= 0.6;
      // misère bidders hold low cards
      if (v.contract?.seat === p && contractBid(v)?.misere) wt[p][i] *= c.rank === 0 ? 0.2 : (c.rank === 1 ? 14 : c.rank) > 10 ? 0.5 : 1.4;
    }
  }
  return wt;
}

function handValue(s: Sim, v: FHState, seat: number): number {
  const b = contractBid(v)!;
  const r = scoreHand(b, s.contractor, s.won);
  const t = teamOf(seat);
  return r.delta[t] - r.delta[1 - t];
}

function monteCarlo(v: FHState, seat: number, rng: () => number, opts: { deals: number; timeMs: number }): { c: number; name: number } {
  const base = simFromView(v, seat);
  const legal = simLegal(base, seat);
  const cands: { c: number; name: number }[] = [];
  for (const c of legal) {
    if (!base.tCard.length && base.es[c] === 4) {
      for (let x = 0; x < 4; x++) if (!base.suitsLed[x] || base.hands[seat].length === 1) cands.push({ c, name: x });
    } else cands.push({ c, name: -1 });
  }
  if (cands.length === 1) return cands[0];
  const total = new Float64Array(cands.length);
  const t0 = Date.now();
  let n = 0;
  for (let d = 0; d < opts.deals; d++) {
    if (d > 4 && Date.now() - t0 > opts.timeMs) break;
    const hs = sampleHands(v, seat, rng);
    if (!hs) break;
    const sim = simFromView(v, seat, hs);
    for (let i = 0; i < cands.length; i++) {
      const s2 = cloneSim(sim);
      simPlay(s2, cands[i].c, cands[i].name);
      while (!simOver(s2)) { const p = simToMove(s2); const m = heuristicPick(s2, p, 'expert', rng); simPlay(s2, m.c, m.name); }
      total[i] += handValue(s2, v, seat);
    }
    n++;
  }
  const h = heuristicPick(base, seat, 'expert', rng);
  if (!n) return h;
  // a small prior towards the expert's own choice keeps sampling noise from overruling sound play
  const hi = cands.findIndex((x) => x.c === h.c && (x.name === h.name || h.name < 0));
  if (hi >= 0) total[hi] += 4 * n;
  let best = 0;
  for (let i = 1; i < cands.length; i++) if (total[i] > total[best]) best = i;
  return cands[best];
}

// =====================================================================
// Public API
// =====================================================================
export function chooseMove(view: FHState, seat: number, level: FHLevel, rng: () => number, opts: { deals?: number; timeMs?: number } = {}): FHMove {
  if (toMove(view) !== seat) throw new Error('not my turn');
  if (view.phase === 'bid') return { t: 'bid', bid: chooseBid(view, seat, level, rng).bid };
  if (view.phase === 'kitty') {
    const hand = view.hands[seat];
    if (level === 'novice') {
      // novices throw away their three lowest cards, whatever the suit
      return { t: 'discard', cards: hand.slice().sort((a, b) => power(a, 'NT') - power(b, 'NT')).slice(0, 3).map((c) => c.id) };
    }
    return { t: 'discard', cards: chooseDiscards(hand, view.contract!.bid).map((c) => c.id) };
  }
  if (view.phase === 'nominate') return { t: 'nominate', suit: chooseNomination(view, seat) };
  const pick = level === 'master'
    ? monteCarlo(view, seat, rng, { deals: opts.deals ?? 80, timeMs: opts.timeMs ?? 260 })
    : heuristicPick(simFromView(view, seat), seat, level, rng);
  return toMoveObj(view, pick);
}

function toMoveObj(view: FHState, pick: { c: number; name: number }): FHMove {
  const id = DECK[pick.c].id;
  const lp = legalPlays(view).find((p) => p.card.id === id) ?? legalPlays(view)[0];
  if (lp.names) {
    const nm = pick.name >= 0 ? SUITS[pick.name] : undefined;
    return { t: 'play', card: lp.card.id, name: nm && lp.names.includes(nm) ? nm : lp.names[0] };
  }
  return { t: 'play', card: lp.card.id };
}

/** Podrick's suggestion for the seat to move, with a reason. */
export function suggest(view: FHState, seat: number): { move: FHMove; reason: string; est?: Estimate } {
  if (view.phase === 'bid') {
    const r = chooseBid(view, seat, 'expert', () => 0.5);
    return { move: { t: 'bid', bid: r.bid }, reason: r.bid === 'PASS' ? 'pass' : r.bid === 'MIS' || r.bid === 'OPEN' ? 'misere' : 'bid', est: r.est ?? bestEstimate(view.hands[seat]) };
  }
  if (view.phase === 'kitty') return { move: { t: 'discard', cards: chooseDiscards(view.hands[seat], view.contract!.bid).map((c) => c.id) }, reason: 'discard' };
  if (view.phase === 'nominate') return { move: { t: 'nominate', suit: chooseNomination(view, seat) }, reason: 'nominate' };
  const pick = heuristicPick(simFromView(view, seat), seat, 'expert', () => 0.5);
  return { move: toMoveObj(view, pick), reason: lastReason };
}

/** For tests: the simulator's idea of the legal cards must match the engine's. */
export function simLegalIds(view: FHState, seat: number): string[] {
  return simLegal(simFromView(view, seat), seat).map((i) => DECK[i].id).sort();
}
