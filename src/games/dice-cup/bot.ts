/**
 * Dice Cup bots and the hint engine.
 *
 * expert: exact expected-value search over the rest of the current turn (every way of holding dice,
 *   every outcome of every reroll), scoring the end of the turn with a utility that charges each box an
 *   "opportunity cost" (what that box is worth on average if kept for later) and values progress toward
 *   the 35-point upper bonus.
 * regular: sensible rules of thumb (keep the biggest group, chase straights and full houses).
 * beginner: greedy: keeps the highest dice, scores the biggest number it sees.
 */
import {
  CATS, LOWER, UPPER, UPPER_BONUS, UPPER_TARGET, CUP_BONUS, MAX_ROLLS,
  allowedCats, counts, cupBonusFor, faceOf, scoreFor, upperTotal,
  type Cat, type DCLevel, type DCMove, type DCState, type ScoreCard,
} from './engine';

/** Average value of each box under strong play: what you give up by filling it now. */
export const BASELINE: Record<Cat, number> = {
  ones: 1.9, twos: 5.3, threes: 8.6, fours: 12.2, fives: 15.7, sixes: 19.2,
  three: 21.7, four: 13.1, house: 22.6, small: 29.5, large: 32.7, cup: 16.9, chance: 22.0,
};

// ---------- multiset tables (built once) ----------
interface MS { c: number[]; size: number; dice: number[] }
const KEY = (c: number[]) => c.slice(1).join('');
const all: MS[] = [];
const idx = new Map<string, number>();
(function build() {
  const rec = (f: number, left: number, c: number[]) => {
    if (f > 6) {
      const size = c.reduce((a, b) => a + b, 0);
      const dice: number[] = [];
      for (let k = 1; k <= 6; k++) for (let j = 0; j < c[k]; j++) dice.push(k);
      idx.set(KEY(c), all.length);
      all.push({ c: c.slice(), size, dice });
      return;
    }
    for (let n = 0; n <= left; n++) { c[f] = n; rec(f + 1, left - n, c); }
    c[f] = 0;
  };
  rec(1, 5, [0, 0, 0, 0, 0, 0, 0]);
})();
const fact = [1, 1, 2, 6, 24, 120];
const full = all.map((m, i) => (m.size === 5 ? i : -1)).filter((i) => i >= 0);
/** outcome table: for keep k, list of [index of resulting 5-dice multiset, probability] */
const outcomes: [number, number][][] = all.map((keep) => {
  const r = 5 - keep.size;
  const res: [number, number][] = [];
  for (const m of all) {
    if (m.size !== r) continue;
    let ways = fact[r];
    for (let f = 1; f <= 6; f++) ways /= fact[m.c[f]];
    const c = keep.c.map((x, f) => x + m.c[f]);
    res.push([idx.get(KEY(c))!, ways / 6 ** r]);
  }
  return res;
});
/** sub-multisets (keeps) of each 5-dice multiset */
const subs: number[][] = all.map((m) => {
  if (m.size !== 5) return [];
  const res: number[] = [];
  const rec = (f: number, c: number[]) => {
    if (f > 6) { res.push(idx.get(KEY(c))!); return; }
    for (let n = 0; n <= m.c[f]; n++) { c[f] = n; rec(f + 1, c); }
    c[f] = 0;
  };
  rec(1, [0, 0, 0, 0, 0, 0, 0]);
  return res;
});
const indexOfDice = (dice: number[]) => idx.get(KEY(counts(dice)))!;

// ---------- utility of ending the turn in a box ----------
function bonusChance(upper: number, openFaces: number[]): number {
  if (upper >= UPPER_TARGET) return 1;
  if (!openFaces.length) return 0;
  const need = UPPER_TARGET - upper;
  const par = openFaces.reduce((a, f) => a + 3 * f, 0);
  const spread = 3 + openFaces.reduce((a, f) => a + f, 0) / 2.5;
  return 1 / (1 + Math.exp(-(par - need) / spread));
}

export function boxUtility(cat: Cat, dice: number[], card: ScoreCard): { util: number; points: number } {
  const pts = scoreFor(cat, dice, card) + cupBonusFor(dice, card);
  let util = pts - BASELINE[cat];
  if (UPPER.includes(cat)) {
    const up = upperTotal(card);
    const open = UPPER.filter((c) => card[c] === null).map(faceOf);
    const before = bonusChance(up, open);
    const after = bonusChance(up + pts, open.filter((f) => f !== faceOf(cat)));
    util += UPPER_BONUS * (after - before);
  }
  // keep the Full Cup box alive while 100-point bonuses are possible: a zero there is expensive
  if (cat === 'cup' && pts === 0) util -= 4;
  return { util, points: pts };
}

export function bestBox(dice: number[], card: ScoreCard): { cat: Cat; util: number; points: number } {
  let best: { cat: Cat; util: number; points: number } | null = null;
  for (const c of allowedCats(dice, card)) {
    const u = boxUtility(c, dice, card);
    if (!best || u.util > best.util) best = { cat: c, ...u };
  }
  return best!;
}

// ---------- expected-value search ----------
export interface TurnPlan {
  /** value tables for each multiset index */
  v0: Float64Array; p0: Float64Array; c0: (Cat | null)[];
  e1: Float64Array; ep1: Float64Array;
  v1: Float64Array; p1: Float64Array;
  e2: Float64Array; ep2: Float64Array;
}

export function planTurn(card: ScoreCard): TurnPlan {
  const N = all.length;
  const v0 = new Float64Array(N), p0 = new Float64Array(N), c0: (Cat | null)[] = new Array(N).fill(null);
  for (const i of full) {
    const b = bestBox(all[i].dice, card);
    v0[i] = b.util; p0[i] = b.points; c0[i] = b.cat;
  }
  const expect = (v: Float64Array, p: Float64Array) => {
    const e = new Float64Array(N), ep = new Float64Array(N);
    for (let k = 0; k < N; k++) {
      let a = 0, b = 0;
      for (const [j, pr] of outcomes[k]) { a += pr * v[j]; b += pr * p[j]; }
      e[k] = a; ep[k] = b;
    }
    return [e, ep] as const;
  };
  const best = (e: Float64Array, ep: Float64Array) => {
    const v = new Float64Array(N), p = new Float64Array(N);
    for (const i of full) {
      let bv = -Infinity, bp = 0;
      for (const k of subs[i]) if (e[k] > bv) { bv = e[k]; bp = ep[k]; }
      v[i] = bv; p[i] = bp;
    }
    return [v, p] as const;
  };
  const [e1, ep1] = expect(v0, p0);
  const [v1, p1] = best(e1, ep1);
  const [e2, ep2] = expect(v1, p1);
  return { v0, p0, c0, e1, ep1, v1, p1, e2, ep2 };
}

/** Turn a kept multiset back into a hold mask over the actual dice. */
function holdMask(dice: number[], keep: number): boolean[] {
  const need = all[keep].c.slice();
  return dice.map((d) => (need[d] > 0 ? (need[d]--, true) : false));
}

export interface Advice {
  kind: 'roll' | 'score';
  hold?: boolean[];
  cat?: Cat;
  /** points the box scores right now (score advice) */
  points?: number;
  /** average points this turn under the advised plan */
  expected: number;
  /** average points if you scored the best box right now instead */
  scoreNow?: { cat: Cat; points: number };
}

export function expertAdvice(s: DCState): Advice {
  const card = s.players[s.cur].card;
  if (s.rolls === 0) {
    const plan = planTurn(card);
    // expected points from the start of a turn: average over first rolls of the best plan
    const ep = outcomes[idx.get('000000')!].reduce((a, [j, pr]) => {
      let bv = -Infinity, bp = 0;
      for (const k of subs[j]) if (plan.e2[k] > bv) { bv = plan.e2[k]; bp = plan.ep2[k]; }
      return a + pr * bp;
    }, 0);
    return { kind: 'roll', hold: [false, false, false, false, false], expected: ep };
  }
  const i = indexOfDice(s.dice);
  const now = bestBox(s.dice, card);
  if (s.rolls >= MAX_ROLLS) return { kind: 'score', cat: now.cat, points: now.points, expected: now.points };
  const plan = planTurn(card);
  const e = s.rolls === 1 ? plan.e2 : plan.e1;
  const ep = s.rolls === 1 ? plan.ep2 : plan.ep1;
  let bk = i, bv = -Infinity;
  for (const k of subs[i]) {
    // ties go to keeping more dice (fewer surprises)
    if (e[k] > bv + 1e-9 || (Math.abs(e[k] - bv) <= 1e-9 && all[k].size > all[bk].size)) { bv = e[k]; bk = k; }
  }
  if (bk === i || now.util >= bv - 1e-9) return { kind: 'score', cat: now.cat, points: now.points, expected: now.points };
  return { kind: 'roll', hold: holdMask(s.dice, bk), expected: ep[bk], scoreNow: { cat: now.cat, points: now.points } };
}

// ---------- simple bots ----------
function greedyBox(dice: number[], card: ScoreCard): Cat {
  const allowed = allowedCats(dice, card);
  let best = allowed[0], bp = -1;
  for (const c of allowed) {
    const p = scoreFor(c, dice, card);
    if (p > bp) { bp = p; best = c; }
  }
  return best;
}

function beginnerHold(dice: number[]): boolean[] {
  const hi = Math.max(...dice);
  return dice.map((d) => d === hi || d >= 5);
}

function regularHold(dice: number[], card: ScoreCard): boolean[] {
  const n = counts(dice);
  const open = (c: Cat) => card[c] === null;
  // a made full house or large straight: keep everything
  if (open('house') && n.includes(3) && n.includes(2)) return dice.map(() => true);
  const distinct = [...new Set(dice)].sort((a, b) => a - b);
  const runs = [[1, 2, 3, 4, 5], [2, 3, 4, 5, 6], [1, 2, 3, 4], [2, 3, 4, 5], [3, 4, 5, 6]];
  const maxN = Math.max(...n);
  if ((open('small') || open('large')) && maxN < 3) {
    for (const r of runs) {
      const have = r.filter((f) => distinct.includes(f)).length;
      if (have >= r.length - 1 && have >= 3 && (open('large') || r.length === 4)) {
        const want = new Set(r);
        const used = new Set<number>();
        return dice.map((d) => (want.has(d) && !used.has(d) ? (used.add(d), true) : false));
      }
    }
  }
  // keep the biggest group (higher face on ties), preferring faces whose upper box is open
  let face = 6, best = -1;
  for (let f = 6; f >= 1; f--) {
    const w = n[f] * 10 + (open(UPPER[f - 1]) ? 3 : 0) + f * 0.5;
    if (n[f] && w > best) { best = w; face = f; }
  }
  return dice.map((d) => d === face);
}

function regularBox(dice: number[], card: ScoreCard): Cat {
  let best: Cat = allowedCats(dice, card)[0], bu = -Infinity;
  for (const c of allowedCats(dice, card)) {
    const p = scoreFor(c, dice, card) + cupBonusFor(dice, card);
    let u = p - BASELINE[c] * 0.8;
    if (c === 'chance' && CATS.filter((x) => card[x] === null).length > 3) u -= 6;
    if (UPPER.includes(c)) u += (p - 3 * faceOf(c)) * 0.4;
    if (u > bu) { bu = u; best = c; }
  }
  return best;
}

export function chooseMove(s: DCState, _seat: number, level: DCLevel, rng: () => number = Math.random): DCMove {
  const card = s.players[s.cur].card;
  if (s.rolls === 0) return { t: 'roll', hold: [false, false, false, false, false] };
  if (level === 'expert') {
    const a = expertAdvice(s);
    return a.kind === 'roll' ? { t: 'roll', hold: a.hold! } : { t: 'score', cat: a.cat! };
  }
  if (level === 'regular') {
    if (s.rolls < MAX_ROLLS) {
      const hold = regularHold(s.dice, card);
      if (!hold.every(Boolean)) return { t: 'roll', hold };
    }
    return { t: 'score', cat: regularBox(s.dice, card) };
  }
  // beginner: sometimes stops early when something looks good, often forgets the plan
  if (s.rolls < MAX_ROLLS) {
    const hold = beginnerHold(s.dice);
    const p = scoreFor(greedyBox(s.dice, card), s.dice, card);
    if (!hold.every(Boolean) && !(p >= 25 && rng() < 0.7)) return { t: 'roll', hold };
  }
  return { t: 'score', cat: greedyBox(s.dice, card) };
}

export { LOWER, CUP_BONUS };
