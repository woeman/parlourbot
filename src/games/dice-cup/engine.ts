/**
 * Dice Cup: five dice, three rolls a turn, thirteen boxes. Pure logic, no DOM.
 * All randomness comes from `state.seed` (a mulberry32 state carried in the JSON), so a game is
 * fully reproducible and serialisable.
 */
import type { MatchEngine } from '@/core/match';

export type Cat =
  | 'ones' | 'twos' | 'threes' | 'fours' | 'fives' | 'sixes'
  | 'three' | 'four' | 'house' | 'small' | 'large' | 'cup' | 'chance';

export const UPPER: Cat[] = ['ones', 'twos', 'threes', 'fours', 'fives', 'sixes'];
export const LOWER: Cat[] = ['three', 'four', 'house', 'small', 'large', 'cup', 'chance'];
export const CATS: Cat[] = [...UPPER, ...LOWER];

export const CAT_INFO: Record<Cat, { name: string; rule: string }> = {
  ones: { name: 'Ones', rule: 'Add up the 1s' },
  twos: { name: 'Twos', rule: 'Add up the 2s' },
  threes: { name: 'Threes', rule: 'Add up the 3s' },
  fours: { name: 'Fours', rule: 'Add up the 4s' },
  fives: { name: 'Fives', rule: 'Add up the 5s' },
  sixes: { name: 'Sixes', rule: 'Add up the 6s' },
  three: { name: 'Three of a Kind', rule: '3 the same: total of all dice' },
  four: { name: 'Four of a Kind', rule: '4 the same: total of all dice' },
  house: { name: 'Full House', rule: '3 of one and 2 of another: 25' },
  small: { name: 'Small Straight', rule: '4 in a row: 30' },
  large: { name: 'Large Straight', rule: '5 in a row: 40' },
  cup: { name: 'Full Cup', rule: 'All 5 the same: 50' },
  chance: { name: 'Chance', rule: 'Any dice: total of all dice' },
};

export const UPPER_BONUS = 35;
export const UPPER_TARGET = 63;
export const CUP_BONUS = 100;
export const MAX_ROLLS = 3;

export type ScoreCard = Record<Cat, number | null> & { cupBonus: number };

export function emptyCard(): ScoreCard {
  const c = { cupBonus: 0 } as ScoreCard;
  for (const k of CATS) c[k] = null;
  return c;
}

export const faceOf = (c: Cat): number => UPPER.indexOf(c) + 1;

export function counts(dice: number[]): number[] {
  const n = [0, 0, 0, 0, 0, 0, 0];
  for (const d of dice) n[d]++;
  return n;
}
const sum = (d: number[]) => d.reduce((a, b) => a + b, 0);

export function isFiveKind(dice: number[]): boolean {
  return dice.length === 5 && dice.every((d) => d === dice[0]);
}

function longestRun(dice: number[]): number {
  const n = counts(dice);
  let best = 0, run = 0;
  for (let f = 1; f <= 6; f++) {
    run = n[f] ? run + 1 : 0;
    best = Math.max(best, run);
  }
  return best;
}

/** Raw score of a category for these dice, with no joker. */
export function rawScore(cat: Cat, dice: number[]): number {
  const n = counts(dice);
  const max = Math.max(...n);
  switch (cat) {
    case 'three': return max >= 3 ? sum(dice) : 0;
    case 'four': return max >= 4 ? sum(dice) : 0;
    case 'house': return n.includes(3) && n.includes(2) ? 25 : 0;
    case 'small': return longestRun(dice) >= 4 ? 30 : 0;
    case 'large': return longestRun(dice) >= 5 ? 40 : 0;
    case 'cup': return max === 5 ? 50 : 0;
    case 'chance': return sum(dice);
    default: {
      const f = faceOf(cat);
      return n[f] * f;
    }
  }
}

/**
 * Joker rule (forced joker, as in the official rules): a five-of-a-kind rolled when the Full Cup box
 * is already filled (with 50 or with 0) is a joker.
 *  1. If the matching upper box (e.g. Fours for four... five fours) is open, you must score there.
 *  2. Otherwise you must use an open lower box; Full House, Small and Large Straight score in full.
 *  3. Otherwise you must put a 0 in an open upper box.
 * A 100-point bonus is added only if the Full Cup box holds 50.
 */
export function isJoker(dice: number[], card: ScoreCard): boolean {
  return isFiveKind(dice) && card.cup !== null;
}

/** The boxes you are allowed to choose for these dice. */
export function allowedCats(dice: number[], card: ScoreCard): Cat[] {
  const open = CATS.filter((c) => card[c] === null);
  if (!isJoker(dice, card)) return open;
  const up = UPPER[dice[0] - 1];
  if (card[up] === null) return [up];
  const low = LOWER.filter((c) => card[c] === null);
  if (low.length) return low;
  return open; // only upper boxes remain: they score 0
}

/** What a box would score now (joker applied). Does not include the 100 bonus. */
export function scoreFor(cat: Cat, dice: number[], card: ScoreCard): number {
  if (isJoker(dice, card) && LOWER.includes(cat)) {
    if (cat === 'house') return 25;
    if (cat === 'small') return 30;
    if (cat === 'large') return 40;
  }
  return rawScore(cat, dice);
}

/** The bonus a five-of-a-kind earns right now (100 if the Full Cup box holds 50). */
export function cupBonusFor(dice: number[], card: ScoreCard): number {
  return isFiveKind(dice) && card.cup === 50 ? CUP_BONUS : 0;
}

export function applyScore(card: ScoreCard, cat: Cat, dice: number[]): { card: ScoreCard; points: number; bonus: number } {
  if (card[cat] !== null) throw new Error(`box ${cat} already used`);
  if (!allowedCats(dice, card).includes(cat)) throw new Error(`box ${cat} not allowed (joker rule)`);
  const points = scoreFor(cat, dice, card);
  const bonus = cupBonusFor(dice, card);
  const next = { ...card, [cat]: points, cupBonus: card.cupBonus + bonus } as ScoreCard;
  return { card: next, points, bonus };
}

export function upperTotal(card: ScoreCard): number {
  return UPPER.reduce((a, c) => a + (card[c] ?? 0), 0);
}
export function totals(card: ScoreCard) {
  const upper = upperTotal(card);
  const bonus = upper >= UPPER_TARGET ? UPPER_BONUS : 0;
  const lower = LOWER.reduce((a, c) => a + (card[c] ?? 0), 0);
  return { upper, bonus, lower, cupBonus: card.cupBonus, total: upper + bonus + lower + card.cupBonus };
}
export const cardFull = (card: ScoreCard) => CATS.every((c) => card[c] !== null);

// ---------------- match state ----------------

export type DCLevel = 'beginner' | 'regular' | 'expert';

export interface DCPlayer {
  name: string;
  kind: 'human' | 'bot';
  level?: DCLevel;
  card: ScoreCard;
}

export interface DCState {
  v: 1;
  players: DCPlayer[];
  cur: number;
  dice: number[];
  held: boolean[];
  /** rolls taken this turn, 0..3 */
  rolls: number;
  /** mulberry32 state */
  seed: number;
  /** tutorial: forced die values, consumed one per rerolled die */
  fixed?: number[];
  over: boolean;
  last?: { player: number; cat: Cat; points: number; bonus: number };
  /** count of finished turns, all players together */
  turnsDone: number;
}

export type DCMove = { t: 'roll'; hold: boolean[] } | { t: 'score'; cat: Cat };

export interface DCOpts {
  players: { name: string; kind: 'human' | 'bot'; level?: DCLevel }[];
  fixed?: number[];
}

function nextRand(seed: number): [number, number] {
  const a = (seed + 0x6d2b79f5) >>> 0;
  let t = a;
  t = Math.imul(t ^ (t >>> 15), t | 1);
  t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
  return [((t ^ (t >>> 14)) >>> 0) / 4294967296, a];
}

export function init(opts: DCOpts, seed: number): DCState {
  return {
    v: 1,
    players: opts.players.map((p) => ({ ...p, card: emptyCard() })),
    cur: 0,
    dice: [1, 2, 3, 4, 5],
    held: [false, false, false, false, false],
    rolls: 0,
    seed: seed >>> 0,
    fixed: opts.fixed ? opts.fixed.slice() : undefined,
    over: false,
    turnsDone: 0,
  };
}

export function toMove(s: DCState): number {
  return s.over ? -1 : s.cur;
}

export function legalMoves(s: DCState): DCMove[] {
  if (s.over) return [];
  const out: DCMove[] = [];
  if (s.rolls < MAX_ROLLS) out.push({ t: 'roll', hold: s.rolls === 0 ? [false, false, false, false, false] : s.held.slice() });
  if (s.rolls > 0) for (const c of allowedCats(s.dice, s.players[s.cur].card)) out.push({ t: 'score', cat: c });
  return out;
}

export function isLegal(s: DCState, m: DCMove): boolean {
  if (s.over) return false;
  if (m.t === 'roll') return s.rolls < MAX_ROLLS && Array.isArray(m.hold) && m.hold.length === 5 && !(s.rolls > 0 && m.hold.every(Boolean));
  return s.rolls > 0 && allowedCats(s.dice, s.players[s.cur].card).includes(m.cat);
}

export function apply(s: DCState, m: DCMove): DCState {
  if (!isLegal(s, m)) throw new Error('illegal move');
  if (m.t === 'roll') {
    const hold = s.rolls === 0 ? [false, false, false, false, false] : m.hold.slice();
    let seed = s.seed;
    const fixed = s.fixed ? s.fixed.slice() : undefined;
    const dice = s.dice.map((d, i) => {
      if (hold[i]) return d;
      if (fixed && fixed.length) return fixed.shift()!;
      const [r, ns] = nextRand(seed);
      seed = ns;
      return 1 + Math.floor(r * 6);
    });
    return { ...s, dice, held: hold, rolls: s.rolls + 1, seed, fixed };
  }
  const p = s.players[s.cur];
  const { card, points, bonus } = applyScore(p.card, m.cat, s.dice);
  const players = s.players.map((q, i) => (i === s.cur ? { ...q, card } : q));
  const turnsDone = s.turnsDone + 1;
  const over = players.every((q) => cardFull(q.card));
  return {
    ...s,
    players,
    cur: over ? s.cur : (s.cur + 1) % players.length,
    held: [false, false, false, false, false],
    rolls: 0,
    over,
    turnsDone,
    last: { player: s.cur, cat: m.cat, points, bonus },
  };
}

export function finalScores(s: DCState): number[] {
  return s.players.map((p) => totals(p.card).total);
}

export function result(s: DCState): number[] {
  const sc = finalScores(s);
  const best = Math.max(...sc);
  const n = sc.filter((x) => x === best).length;
  return sc.map((x) => (x === best ? (n > 1 ? 0.5 : 1) : 0));
}

/** Round number (1..13) of the current player. */
export function roundNo(s: DCState): number {
  return Math.min(13, Math.floor(s.turnsDone / s.players.length) + 1);
}

export const diceCupEngine: MatchEngine<DCState, DCMove, DCOpts> = {
  id: 'dice-cup',
  init,
  toMove,
  legalMoves,
  apply,
  isOver: (s) => s.over,
  result,
  viewFor: (s) => ({ ...s, seed: 0, fixed: undefined }),
};
