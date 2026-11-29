/**
 * Cribbage bots. They see only `viewFor(state, seat)`.
 *  - beginner: keeps whatever looks pretty without the cut (plus a dash of chance), pegs almost at random
 *    (grabs an obvious fifteen or pair half the time), and miscounts the odd hand.
 *  - regular: keeps the four cards with the best average over all 46 possible starters; sensible pegging
 *    (takes points, avoids leaving 5 or 21, avoids leads that invite fifteens).
 *  - expert: the same hand average plus the crib's expected value (added to its own crib, subtracted from
 *    the opponent's), measured over every starter and sampled opposing discards; pegs with a
 *    Monte Carlo look-ahead over the opponent's possible remaining cards.
 */
import { makeDeck } from '@/cards/deck';
import type { Card } from '@/cards/types';
import { canPlay, legalCards, other, pone, showCards, toMove, type CribMove, type CribState } from './engine';
import { pegPoints, pip, scoreShow } from './score';

export type CribLevel = 'beginner' | 'regular' | 'expert';
const DECK = makeDeck();

const keepsOf = (hand: Card[]): { keep: Card[]; toss: Card[] }[] => {
  const out: { keep: Card[]; toss: Card[] }[] = [];
  for (let a = 0; a < hand.length; a++)
    for (let b = a + 1; b < hand.length; b++) out.push({ toss: [hand[a], hand[b]], keep: hand.filter((_, i) => i !== a && i !== b) });
  return out;
};

/** Average show score of four kept cards over every starter not in `seen`. */
export function handEV(keep: Card[], seen: Set<string>): number {
  let tot = 0, n = 0;
  for (const c of DECK) {
    if (seen.has(c.id)) continue;
    tot += scoreShow(keep, c).total;
    n++;
  }
  return tot / n;
}

/** Expected crib score for two thrown cards, sampled over starters and the other player's two cards. */
export function cribEV(toss: Card[], seen: Set<string>, rng: () => number, samples = 260): number {
  const pool = DECK.filter((c) => !seen.has(c.id));
  let tot = 0;
  for (let i = 0; i < samples; i++) {
    const a = Math.floor(rng() * pool.length);
    let b = Math.floor(rng() * (pool.length - 1)); if (b >= a) b++;
    let c = Math.floor(rng() * (pool.length - 2)); if (c >= Math.min(a, b)) c++; if (c >= Math.max(a, b)) c++;
    tot += scoreShow([toss[0], toss[1], pool[a], pool[b]], pool[c], true).total;
  }
  return tot / samples;
}

/** Fast rank-only crib guess, used by the regular bot: fives, pairs, fifteens and near-runs are dangerous. */
function cribGuess(toss: Card[]): number {
  const [x, y] = toss;
  let v = 4.3; // a typical crib
  if (x.rank === 5) v += 2; if (y.rank === 5) v += 2;
  if (x.rank === y.rank) v += 2.5;
  if (pip(x) + pip(y) === 15) v += 2;
  const d = Math.abs(x.rank - y.rank);
  if (d === 1) v += 1.2; else if (d === 2) v += 0.6;
  if (x.suit === y.suit) v += 0.2;
  return v;
}

export interface DiscardChoice { toss: Card[]; keep: Card[]; hand: number; crib: number; net: number }

export function chooseDiscard(hand: Card[], myCrib: boolean, level: CribLevel, rng: () => number, opts: { cribWeight?: number; samples?: number } = {}): DiscardChoice {
  const cw = opts.cribWeight ?? 1, ns = opts.samples ?? 260;
  const seen = new Set(hand.map((c) => c.id));
  const options = keepsOf(hand);
  if (level === 'beginner') {
    // looks at the four cards on their own, never at the crib, with a wobble
    const scored = options.map((o) => ({ o, v: scoreShow(o.keep, null).total + rng() * 4 }));
    scored.sort((a, b) => b.v - a.v);
    const o = rng() < 0.3 ? options[Math.floor(rng() * options.length)] : scored[0].o;
    return { ...o, hand: 0, crib: 0, net: 0 };
  }
  let best: DiscardChoice | null = null;
  // the same random sample for every option (fairer comparison)
  const seedBase = Math.floor(rng() * 1e9);
  for (const o of options) {
    const h = handEV(o.keep, seen);
    let c: number;
    if (level === 'expert') {
      let st = seedBase;
      const r2 = () => { st = (st + 0x6d2b79f5) >>> 0; let t = st; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
      c = cribEV(o.toss, seen, r2, ns) * cw;
    } else c = cribGuess(o.toss) * 0.6;
    const net = h + (myCrib ? c : -c);
    if (!best || net > best.net) best = { ...o, hand: h, crib: c, net };
  }
  return best!;
}

// ------------------------------------------------------------------------------------------------
// Pegging

/** Immediate points for playing `card`, plus a rough danger score for what it leaves the opponent. */
function pegHeuristic(seq: Card[], count: number, card: Card, myLeft: Card[]): number {
  const s2 = [...seq, card];
  const n = count + pip(card);
  let v = pegPoints(s2) * 1.0;
  if (n === 5 || n === 21) v -= 1.2; // a ten makes 15 or 31
  if (n < 15 && n + 10 >= 15 && n !== 5) v -= 0.25;
  if (n === 15 || n === 31) v += 0;
  // inviting a pair
  v -= 0.35;
  // leading: a card under five can't be made fifteen; a 5 is the worst lead
  if (!seq.length) {
    if (card.rank === 5) v -= 1.5;
    if (pip(card) < 5) v += 0.5;
    if (card.rank === 4) v += 0.3;
    // lead from a pair (to reply with three of a kind)
    if (myLeft.some((c) => c !== card && c.rank === card.rank)) v += 0.4;
  }
  // keep low cards for later go points
  v -= pip(card) <= 3 && seq.length ? 0.15 : 0;
  // close to 31 is good: the opponent probably must go
  if (n >= 26 && n < 31) v += 0.2;
  return v;
}

function greedyPick(seq: Card[], count: number, legal: Card[], hand: Card[]): Card {
  let best = legal[0], bv = -1e9;
  for (const c of legal) {
    const v = pegHeuristic(seq, count, c, hand.filter((x) => x.id !== c.id)) + pip(c) * 0.01;
    if (v > bv) { bv = v; best = c; }
  }
  return best;
}

/** Play out the rest of the pegging with greedy play; returns my points minus theirs. */
function rollout(hands: Card[][], seq: Card[], count: number, turn: number, me: number, rng: () => number): number {
  const h = [hands[0].slice(), hands[1].slice()];
  let s = seq.slice(), cnt = count, t = turn, diff = 0, last = -1;
  const can = (p: number) => h[p].some((c) => cnt + pip(c) <= 31);
  let guard = 0;
  while ((h[0].length || h[1].length) && guard++ < 40) {
    if (!can(t)) {
      if (!can(1 - t)) {
        // go
        if (last >= 0 && cnt !== 31) diff += last === me ? 1 : -1;
        s = []; cnt = 0;
        t = last >= 0 ? 1 - last : t;
        if (!h[t].length) t = 1 - t;
        continue;
      }
      t = 1 - t;
      continue;
    }
    const legal = h[t].filter((c) => cnt + pip(c) <= 31);
    const c = legal.length === 1 ? legal[0] : rng() < 0.15 ? legal[Math.floor(rng() * legal.length)] : greedyPick(s, cnt, legal, h[t]);
    h[t].splice(h[t].indexOf(c), 1);
    s.push(c); cnt += pip(c);
    const pts = pegPoints(s);
    diff += t === me ? pts : -pts;
    last = t;
    if (cnt === 31) { s = []; cnt = 0; t = 1 - t; if (!h[t].length) t = 1 - t; continue; }
    t = 1 - t;
  }
  if (last >= 0 && cnt > 0 && cnt !== 31) diff += last === me ? 1 : -1;
  return diff;
}

function unseenFor(v: CribState, seat: number): Card[] {
  const seen = new Set<string>();
  for (const c of v.kept[seat]) seen.add(c.id);
  for (const c of v.discards[seat] ?? []) seen.add(c.id);
  if (v.starter) seen.add(v.starter.id);
  for (const p of v.plays) seen.add(p.card.id);
  return DECK.filter((c) => !seen.has(c.id));
}

export function choosePlay(v: CribState, seat: number, level: CribLevel, rng: () => number, samples = 70): Card {
  const legal = legalCards(v, seat);
  if (legal.length === 1) return legal[0];
  if (level === 'beginner') {
    if (rng() < 0.5) {
      const scoring = legal.filter((c) => pegPoints([...v.seq, c]) > 0);
      if (scoring.length) return scoring[Math.floor(rng() * scoring.length)];
    }
    return legal[Math.floor(rng() * legal.length)];
  }
  if (level === 'regular') return greedyPick(v.seq, v.count, legal, v.hands[seat]);
  // expert: Monte Carlo over the opponent's unseen cards
  const opp = other(seat);
  const oppN = v.hands[opp].length;
  const pool = unseenFor(v, seat);
  const totals = new Map<string, number>(legal.map((c) => [c.id, 0]));
  for (let i = 0; i < samples; i++) {
    const p = pool.slice();
    const oh: Card[] = [];
    for (let k = 0; k < oppN && p.length; k++) oh.push(p.splice(Math.floor(rng() * p.length), 1)[0]);
    // the opponent said go in this count: they hold nothing that fits
    if (v.go[opp] && oh.some((c) => v.count + pip(c) <= 31)) { i--; if (rng() < 0.02) break; continue; }
    for (const c of legal) {
      const mine = v.hands[seat].filter((x) => x.id !== c.id);
      const s2 = [...v.seq, c];
      const cnt = v.count + pip(c);
      let diff = pegPoints(s2);
      const hands = seat === 0 ? [mine, oh] : [oh, mine];
      let nextSeq = s2, nextCnt = cnt, nextTurn = opp;
      if (cnt === 31) { nextSeq = []; nextCnt = 0; }
      diff += rollout(hands, nextSeq, nextCnt, nextTurn, seat, rng) + (cnt === 31 ? 0 : 0);
      totals.set(c.id, totals.get(c.id)! + diff);
    }
  }
  let best = legal[0], bv = -1e9;
  for (const c of legal) {
    const val = totals.get(c.id)! + pegHeuristic(v.seq, v.count, c, []) * 0.01;
    if (val > bv) { bv = val; best = c; }
  }
  return best;
}

/** How a bot announces its own show. Beginners sometimes overlook a fifteen or a nob. */
export function chooseClaim(v: CribState, level: CribLevel, rng: () => number): number {
  const sc = showCards(v);
  const res = scoreShow(sc.cards, v.starter, sc.crib);
  if (level === 'beginner' && res.total >= 4 && rng() < 0.25) {
    const nobs = res.items.some((i) => i.kind === 'nobs');
    return res.total - (nobs && rng() < 0.5 ? 1 : 2);
  }
  return res.total;
}

export function chooseMove(v: CribState, seat: number, level: CribLevel, rng: () => number): CribMove {
  if (toMove(v) !== seat) throw new Error('not my turn');
  if (v.phase === 'discard') return { t: 'discard', cards: chooseDiscard(v.hands[seat], v.dealer === seat, level, rng).toss.map((c) => c.id) };
  if (v.phase === 'cut') return { t: 'cut', at: 4 + Math.floor(rng() * (v.pack.length - 8)) };
  if (v.phase === 'play') return { t: 'play', card: choosePlay(v, seat, level, rng).id };
  return { t: 'count', claim: chooseClaim(v, level, rng) };
}

// ------------------------------------------------------------------------------------------------
// Hints

export type PlayReason = 'only' | 'fifteen' | 'thirtyone' | 'pair' | 'run' | 'safeLead' | 'avoid5' | 'close' | 'low' | 'best';
export function explainPlay(v: CribState, seat: number, card: Card): PlayReason {
  const legal = legalCards(v, seat);
  if (legal.length === 1) return 'only';
  const s2 = [...v.seq, card];
  const n = v.count + pip(card);
  if (n === 31) return 'thirtyone';
  if (n === 15) return 'fifteen';
  const pts = pegPoints(s2);
  if (pts && s2.length >= 2 && s2[s2.length - 2].rank === card.rank) return 'pair';
  if (pts) return 'run';
  if (!v.seq.length && pip(card) < 5) return 'safeLead';
  if (!v.seq.length) return 'best';
  if (n !== 5 && n !== 21 && legal.some((c) => [5, 21].includes(v.count + pip(c)))) return 'avoid5';
  if (n >= 26) return 'close';
  return 'best';
}

export { canPlay, pone };
