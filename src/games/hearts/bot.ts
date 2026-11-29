/**
 * Hearts bots. They only ever see `viewFor(state, seat)`.
 *  - beginner: plays legal cards, often at random; dumps hearts wherever.
 *  - club: sensible passing, ducking, voiding, Queen of Spades care, basic moon stopping.
 *  - shark: counts cards (voids, what has gone), and at play time runs a determinized
 *    Monte Carlo search: it deals the unseen cards many ways that fit what it knows,
 *    plays each candidate out with club-level play, and picks the card that does best.
 */
import type { Card, Suit } from '@/cards/types';
import { makeDeck } from '@/cards/deck';
import { cardsPlayed, legalCards, passDir, passTarget, rv, toMove, type HeartsMove, type HeartsState } from './engine';

export type HeartsLevel = 'beginner' | 'club' | 'shark';

// ---------- compact card ints: suit*13 + (rank value - 2) ----------
const SUIT_IDX: Record<Suit, number> = { S: 0, H: 1, D: 2, C: 3 };
const IDX_SUIT: Suit[] = ['S', 'H', 'D', 'C'];
const S = 0, H = 1, C = 3;
const QS = 10; // spade, rank value 12 -> 10
const KS = 11, AS = 12;
const TWO_C = C * 13;
const toInt = (c: Card) => SUIT_IDX[c.suit as Suit] * 13 + rv(c) - 2;
const ALL: Card[] = makeDeck();
const BY_INT: Card[] = [];
for (const c of ALL) BY_INT[toInt(c)] = c;
export const intToCard = (i: number) => BY_INT[i];

const hi = (m: number) => 31 - Math.clz32(m);
const lo = (m: number) => 31 - Math.clz32(m & -m);
const popcnt = (m: number) => { let n = 0; while (m) { m &= m - 1; n++; } return n; };

/** Mutable, fast playing state used by both the heuristics and the rollouts. */
interface Sim {
  hand: Int32Array; // [p*4+s] = 13-bit rank mask
  trick: number[]; // card ints in play order
  leader: number;
  trickNo: number;
  broken: boolean;
  points: number[];
  /** played[s] = mask of cards already played (including the current trick) */
  played: Int32Array;
  voids: boolean[][]; // [p][s]
}

function simFromView(v: HeartsState, seat: number, hands?: number[][]): Sim {
  const hand = new Int32Array(16);
  const fill = (p: number, cards: number[]) => { for (const c of cards) hand[p * 4 + ((c / 13) | 0)] |= 1 << c % 13; };
  fill(seat, v.hands[seat].map(toInt));
  if (hands) hands.forEach((h, p) => p !== seat && fill(p, h));
  const played = new Int32Array(4);
  for (const c of cardsPlayed(v)) { const i = toInt(c); played[(i / 13) | 0] |= 1 << i % 13; }
  return {
    hand, trick: v.trick.map((p) => toInt(p.card)), leader: v.leader, trickNo: v.trickNo, broken: v.heartsBroken,
    points: v.handPoints.slice(), played, voids: v.voids.map((o) => IDX_SUIT.map((s) => o[s])),
  };
}

function cloneSim(s: Sim): Sim {
  return { hand: s.hand.slice(), trick: s.trick.slice(), leader: s.leader, trickNo: s.trickNo, broken: s.broken, points: s.points.slice(), played: s.played.slice(), voids: s.voids.map((v) => v.slice()) };
}

const seatToMove = (s: Sim) => (s.leader + s.trick.length) % 4;
const cardPts = (c: number) => (((c / 13) | 0) === H ? 1 : c === QS ? 13 : 0);

/** legal cards as a 4-entry list of masks */
function legalMasks(s: Sim, p: number): number[] {
  const h = [s.hand[p * 4], s.hand[p * 4 + 1], s.hand[p * 4 + 2], s.hand[p * 4 + 3]];
  if (s.trick.length === 0) {
    if (s.trickNo === 0 && h[C] & 1) return [0, 0, 0, 1];
    if (!s.broken && (h[0] | h[2] | h[3])) return [h[0], 0, h[2], h[3]];
    return h;
  }
  const led = (s.trick[0] / 13) | 0;
  if (h[led]) { const o = [0, 0, 0, 0]; o[led] = h[led]; return o; }
  if (s.trickNo === 0) {
    const clean = [h[0] & ~(1 << 10), 0, h[2], h[3]];
    if (clean[0] | clean[2] | clean[3]) return clean;
  }
  return h;
}

function playCard(s: Sim, c: number) {
  const p = seatToMove(s);
  const su = (c / 13) | 0;
  if (s.trick.length && su !== ((s.trick[0] / 13) | 0)) s.voids[p][(s.trick[0] / 13) | 0] = true;
  s.hand[p * 4 + su] &= ~(1 << c % 13);
  s.played[su] |= 1 << c % 13;
  if (su === H) s.broken = true;
  s.trick.push(c);
  if (s.trick.length === 4) {
    const led = (s.trick[0] / 13) | 0;
    let best = 0;
    for (let i = 1; i < 4; i++) if (((s.trick[i] / 13) | 0) === led && s.trick[i] > s.trick[best]) best = i;
    const w = (s.leader + best) % 4;
    let pts = 0;
    for (const x of s.trick) pts += cardPts(x);
    s.points[w] += pts;
    s.leader = w;
    s.trick = [];
    s.trickNo++;
  }
}

// ---------- the club heuristic (also the rollout policy) ----------
export type Reason =
  | 'lead2c' | 'leadLow' | 'smoke' | 'duck' | 'dumpQ' | 'mustWin' | 'lastCheap' | 'discardQ' | 'discardHighSpade'
  | 'discardHeart' | 'discardHigh' | 'stopMoon' | 'avoidQ' | 'only';
let lastReason: Reason = 'leadLow';

/** Someone other than p who has taken every point so far (and enough to be dangerous), or -1. */
function moonThreat(s: Sim, p: number, min: number): number {
  let who = -1, total = 0;
  for (let q = 0; q < 4; q++) if (s.points[q] > 0) { if (who >= 0) return -1; who = q; total = s.points[q]; }
  for (const c of s.trick) total += cardPts(c);
  return who >= 0 && who !== p && total >= min && s.trickNo >= 5 ? who : -1;
}

function clubPick(s: Sim, p: number, opt: { moonMin: number; rng: () => number }): number {
  const lm = legalMasks(s, p);
  const count = popcnt(lm[0]) + popcnt(lm[1]) + popcnt(lm[2]) + popcnt(lm[3]);
  const any = () => { for (let su = 0; su < 4; su++) if (lm[su]) return su * 13 + lo(lm[su]); return -1; };
  if (count === 1) { lastReason = 'only'; return any(); }
  const qsOut = !(s.played[S] & (1 << 10));
  const holdQ = !!(s.hand[p * 4] & (1 << 10));
  const threat = opt.moonMin < 99 ? moonThreat(s, p, opt.moonMin) : -1;

  if (s.trick.length === 0) {
    if (s.trickNo === 0) { lastReason = 'lead2c'; return TWO_C; }
    let best = -1, bestScore = 1e9;
    for (let su = 0; su < 4; su++) {
      const m = lm[su];
      if (!m) continue;
      let c = lo(m);
      let score = c; // low is good
      if (su === S) {
        if (holdQ) score += m === (1 << 10) ? 20 : 8;
        else if (qsOut && c < 10) score -= 4; // flush the queen out
        if (qsOut && !holdQ && c >= 11) score += 15;
      }
      if (su === H) score += 2;
      // a suit with few cards left out there is risky to lead
      const outThere = 13 - popcnt(s.played[su] | s.hand[p * 4 + su]);
      if (outThere === 0) score += 30;
      if (threat >= 0) { c = su * 13 + hi(m); score = -hi(m); } // lead high to grab a trick from the shooter
      if (score < bestScore || (score === bestScore && opt.rng() < 0.5)) { bestScore = score; best = su * 13 + (threat >= 0 ? hi(m) : c); }
    }
    lastReason = threat >= 0 ? 'stopMoon' : ((best / 13) | 0) === S && !holdQ && qsOut ? 'smoke' : 'leadLow';
    return best;
  }

  const led = (s.trick[0] / 13) | 0;
  let win = -1, winPos = 0;
  for (let i = 0; i < s.trick.length; i++) { const x = s.trick[i]; if (((x / 13) | 0) === led && x > win) { win = x; winPos = i; } }
  const winner = (s.leader + winPos) % 4;
  const wr = win % 13;
  let pts = 0;
  for (const x of s.trick) pts += cardPts(x);
  const last = s.trick.length === 3;

  if (s.hand[p * 4 + led]) {
    const m = lm[led];
    if (threat >= 0 && (winner === threat || pts > 0) && hi(m) > wr) { lastReason = 'stopMoon'; return led * 13 + hi(m); }
    if (led === S && holdQ && (wr === 11 || wr === 12)) { lastReason = 'dumpQ'; return QS; }
    const under = m & ((1 << wr) - 1);
    if (under) {
      let c = hi(under);
      if (led === S && c === 10 && (under & ~(1 << 10))) c = hi(under & ~(1 << 10));
      lastReason = 'duck';
      return led * 13 + c;
    }
    if (last) {
      let mm = m;
      if (led === S && (mm & ~(1 << 10))) mm &= ~(1 << 10);
      lastReason = pts === 0 ? 'lastCheap' : 'mustWin';
      return led * 13 + hi(mm);
    }
    if (led === S && qsOut) {
      const safe = m & ~(1 << 10);
      if (safe) { lastReason = 'avoidQ'; return S * 13 + lo(safe); }
    }
    lastReason = 'mustWin';
    return led * 13 + hi(m);
  }
  // void in the led suit: discard
  const shooterWinning = threat >= 0 && winner === threat;
  if (!shooterWinning) {
    if (holdQ && lm[S] & (1 << 10)) { lastReason = 'discardQ'; return QS; }
    if (qsOut && lm[S] & (1 << 12)) { lastReason = 'discardHighSpade'; return AS; }
    if (qsOut && lm[S] & (1 << 11)) { lastReason = 'discardHighSpade'; return KS; }
    if (lm[H] && threat < 0) { lastReason = 'discardHeart'; return H * 13 + hi(lm[H]); }
  }
  // highest card, preferring the shortest suit (to make more voids); keep points off the shooter
  let best = -1, bestScore = -1e9;
  for (let su = 0; su < 4; su++) {
    let m = lm[su];
    if (shooterWinning) m &= su === H ? 0 : su === S ? ~(1 << 10) : -1;
    if (!m) continue;
    const c = hi(m);
    const score = c - popcnt(s.hand[p * 4 + su]) * 1.5;
    if (score > bestScore) { bestScore = score; best = su * 13 + c; }
  }
  if (best < 0) best = any();
  lastReason = shooterWinning ? 'stopMoon' : 'discardHigh';
  return best;
}

function randomLegal(s: Sim, p: number, rng: () => number): number {
  const lm = legalMasks(s, p);
  const cards: number[] = [];
  for (let su = 0; su < 4; su++) for (let m = lm[su]; m; m &= m - 1) cards.push(su * 13 + lo(m));
  return cards[Math.floor(rng() * cards.length)];
}

function rollout(s: Sim, rng: () => number) {
  while (s.trickNo < 13) playCard(s, clubPick(s, seatToMove(s), { moonMin: 12, rng }));
}

/** Relative score of a finished hand for seat p (lower is better). */
function handValue(points: number[], p: number): number {
  const moon = points.indexOf(26);
  const added = moon >= 0 ? points.map((_, i) => (i === moon ? 0 : 26)) : points;
  let others = 0;
  for (let q = 0; q < 4; q++) if (q !== p) others += added[q];
  return added[p] - others / 3;
}

// ---------- determinization ----------
function sampleHands(v: HeartsState, seat: number, rng: () => number): number[][] | null {
  const known = new Set<number>(v.hands[seat].map(toInt));
  for (const c of cardsPlayed(v)) known.add(toInt(c));
  const fixed: number[][] = [[], [], [], []];
  const dir = passDir(v.handNo);
  if (dir !== 'none' && v.passes[seat] && v.received.some((r) => r)) {
    const to = passTarget(seat, dir);
    for (const c of v.passes[seat]!) { const i = toInt(c); if (!known.has(i)) { fixed[to].push(i); known.add(i); } }
  }
  const unknown: number[] = [];
  for (let i = 0; i < 52; i++) if (!known.has(i)) unknown.push(i);
  const cap = [0, 1, 2, 3].map((p) => (p === seat ? 0 : v.hands[p].length - fixed[p].length));
  for (let attempt = 0; attempt < 30; attempt++) {
    const relax = attempt >= 25;
    const room = cap.slice();
    const out = fixed.map((f) => f.slice());
    // most-constrained cards first
    const order = unknown.map((c) => {
      const su = (c / 13) | 0;
      let k = 0;
      for (let p = 0; p < 4; p++) if (p !== seat && (relax || !v.voids[p][IDX_SUIT[su]])) k++;
      return { c, k: k + rng() * 0.5 };
    }).sort((a, b) => a.k - b.k);
    let ok = true;
    for (const { c } of order) {
      const su = IDX_SUIT[(c / 13) | 0];
      let tot = 0;
      for (let p = 0; p < 4; p++) if (room[p] > 0 && (relax || !v.voids[p][su])) tot += room[p];
      if (!tot) { ok = false; break; }
      let r = rng() * tot;
      for (let p = 0; p < 4; p++) {
        if (room[p] > 0 && (relax || !v.voids[p][su])) {
          r -= room[p];
          if (r < 0) { out[p].push(c); room[p]--; break; }
        }
      }
    }
    if (ok) return out;
  }
  return null;
}

function monteCarlo(v: HeartsState, seat: number, rng: () => number, opts: { deals: number; timeMs: number }): number {
  const base = simFromView(v, seat);
  const lm = legalMasks(base, seat);
  const cands: number[] = [];
  for (let su = 0; su < 4; su++) for (let m = lm[su]; m; m &= m - 1) cands.push(su * 13 + lo(m));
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
      playCard(s2, cands[i]);
      rollout(s2, rng);
      total[i] += handValue(s2.points, seat);
    }
    n++;
  }
  if (!n) return clubPick(base, seat, { moonMin: 8, rng });
  let best = 0;
  for (let i = 1; i < cands.length; i++) if (total[i] < total[best]) best = i;
  return cands[best];
}

// ---------- passing ----------
export function choosePass(hand: Card[], level: HeartsLevel, rng: () => number): Card[] {
  if (level === 'beginner') {
    const pool = hand.slice();
    const out: Card[] = [];
    while (out.length < 3) out.push(pool.splice(Math.floor(rng() * pool.length), 1)[0]);
    return out;
  }
  const bySuit: Record<string, Card[]> = { S: [], H: [], D: [], C: [] };
  hand.forEach((c) => bySuit[c.suit].push(c));
  const lowSpades = bySuit.S.filter((c) => rv(c) < 12).length;
  const danger = (c: Card) => {
    const r = rv(c);
    let d = r;
    if (c.suit === 'S') {
      if (r === 12) d = lowSpades >= 4 ? 4 : 30;
      else if (r > 12) d = lowSpades >= 4 ? 6 : 24;
      else d = r * 0.3;
    } else if (c.suit === 'H') d = r + 3;
    else {
      const n = bySuit[c.suit].length;
      if (level === 'shark' && n <= 2) d = r + 8; // try to void a short minor suit
      else if (n <= 2) d = r + 4;
    }
    if (c.id === '2C') d = -5;
    return d;
  };
  return hand.slice().sort((a, b) => danger(b) - danger(a)).slice(0, 3);
}

// ---------- public API ----------
export function chooseMove(view: HeartsState, seat: number, level: HeartsLevel, rng: () => number, opts: { deals?: number; timeMs?: number } = {}): HeartsMove {
  if (view.phase === 'pass') return { t: 'pass', cards: choosePass(view.hands[seat], level, rng).map((c) => c.id) };
  if (toMove(view) !== seat) throw new Error('not my turn');
  const sim = simFromView(view, seat);
  let c: number;
  if (level === 'beginner') {
    c = rng() < 0.55 ? randomLegal(sim, seat, rng) : clubPick(sim, seat, { moonMin: 99, rng });
  } else if (level === 'club') {
    c = clubPick(sim, seat, { moonMin: 16, rng });
  } else {
    c = monteCarlo(view, seat, rng, { deals: opts.deals ?? 120, timeMs: opts.timeMs ?? 250 });
  }
  const card = intToCard(c);
  // belt and braces: never return an illegal card
  const legal = legalCards(view, view.hands[seat]);
  return { t: 'play', card: legal.some((x) => x.id === card.id) ? card.id : legal[0].id };
}

/** Podrick's suggestion for the seat to move, with a reason code. */
export function suggest(view: HeartsState, seat: number): { move: HeartsMove; reason: Reason | 'pass' } {
  if (view.phase === 'pass') return { move: { t: 'pass', cards: choosePass(view.hands[seat], 'club', () => 0.5).map((c) => c.id) }, reason: 'pass' };
  const sim = simFromView(view, seat);
  const c = clubPick(sim, seat, { moonMin: 14, rng: () => 0.5 });
  return { move: { t: 'play', card: intToCard(c).id }, reason: lastReason };
}

/** Who (if anyone) looks to be shooting the moon, from the public record. */
export function moonSuspect(view: HeartsState, seat: number): number {
  return moonThreat(simFromView(view, seat), seat, 10);
}
