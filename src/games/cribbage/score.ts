/**
 * Cribbage scoring: the show (hand and crib) and the points pegged during the play.
 * Pure functions, no state. Ace is low (rank 1), court cards count ten.
 */
import type { Card, Suit } from '@/cards/types';

export type ItemKind = 'fifteen' | 'pair' | 'run' | 'flush' | 'nobs' | 'heels' | 'go' | 'last' | 'thirtyone';
export interface ScoreItem {
  kind: ItemKind;
  pts: number;
  cards: Card[];
}
export interface ShowScore {
  total: number;
  items: ScoreItem[];
}

/** Pip value for counting: A = 1, 2..10 face value, J Q K = 10. */
export const pip = (c: Card) => (c.rank >= 10 ? 10 : c.rank);

/**
 * Score four cards plus the starter.
 * Fifteens 2 each, pairs 2 each, runs 1 per card (every distinct run counts), flush 4 (5 with the starter;
 * the crib only scores a five-card flush), his nobs 1 (Jack of the starter's suit in hand).
 */
export function scoreShow(hand: Card[], starter: Card | null, isCrib = false): ShowScore {
  const items: ScoreItem[] = [];
  const all = starter ? [...hand, starter] : hand.slice();
  const n = all.length;
  // fifteens: every subset
  for (let mask = 1; mask < 1 << n; mask++) {
    let sum = 0;
    for (let i = 0; i < n; i++) if (mask & (1 << i)) sum += pip(all[i]);
    if (sum === 15) items.push({ kind: 'fifteen', pts: 2, cards: all.filter((_, i) => mask & (1 << i)) });
  }
  // pairs
  for (let i = 0; i < n; i++) for (let j = i + 1; j < n; j++) if (all[i].rank === all[j].rank) items.push({ kind: 'pair', pts: 2, cards: [all[i], all[j]] });
  // runs: maximal stretches of consecutive ranks of length 3+, multiplied out over duplicates
  const byRank: Card[][] = Array.from({ length: 14 }, () => []);
  for (const c of all) byRank[c.rank].push(c);
  let r = 1;
  while (r <= 13) {
    if (!byRank[r].length) { r++; continue; }
    let e = r;
    while (e + 1 <= 13 && byRank[e + 1].length) e++;
    const len = e - r + 1;
    if (len >= 3) {
      // every combination picking one card of each rank
      let combos: Card[][] = [[]];
      for (let k = r; k <= e; k++) combos = combos.flatMap((cmb) => byRank[k].map((c) => [...cmb, c]));
      for (const cmb of combos) items.push({ kind: 'run', pts: len, cards: cmb });
    }
    r = e + 1;
  }
  // flush
  if (hand.length === 4) {
    const s = hand[0].suit;
    if (hand.every((c) => c.suit === s)) {
      if (starter && starter.suit === s) items.push({ kind: 'flush', pts: 5, cards: all });
      else if (!isCrib) items.push({ kind: 'flush', pts: 4, cards: hand.slice() });
    }
  }
  // his nobs
  if (starter) {
    const j = hand.find((c) => c.rank === 11 && c.suit === starter.suit);
    if (j) items.push({ kind: 'nobs', pts: 1, cards: [j] });
  }
  return { total: items.reduce((a, b) => a + b.pts, 0), items };
}

/** Points for the card just played (the last in `seq`), given the running sequence since the count was last reset. */
export function pegItems(seq: Card[]): ScoreItem[] {
  const out: ScoreItem[] = [];
  if (!seq.length) return out;
  const count = seq.reduce((a, c) => a + pip(c), 0);
  if (count === 15) out.push({ kind: 'fifteen', pts: 2, cards: seq.slice() });
  if (count === 31) out.push({ kind: 'thirtyone', pts: 2, cards: seq.slice() });
  // pairs: trailing cards of the same rank
  const last = seq[seq.length - 1];
  let k = 1;
  while (k < seq.length && seq[seq.length - 1 - k].rank === last.rank) k++;
  if (k >= 2) out.push({ kind: 'pair', pts: k === 2 ? 2 : k === 3 ? 6 : 12, cards: seq.slice(-k) });
  // runs: longest tail of 3+ distinct consecutive ranks, in any order
  for (let len = seq.length; len >= 3; len--) {
    const tail = seq.slice(-len).map((c) => c.rank);
    const set = new Set(tail);
    if (set.size !== len) continue;
    const lo = Math.min(...tail), hi = Math.max(...tail);
    if (hi - lo === len - 1) { out.push({ kind: 'run', pts: len, cards: seq.slice(-len) }); break; }
  }
  return out;
}

export const pegPoints = (seq: Card[]) => pegItems(seq).reduce((a, b) => a + b.pts, 0);

// ---------------------------------------------------------------------------------------------
// Words: "fifteen two, fifteen four, and a pair is six"

const NUM = ['nought', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten', 'eleven', 'twelve', 'thirteen',
  'fourteen', 'fifteen', 'sixteen', 'seventeen', 'eighteen', 'nineteen', 'twenty', 'twenty-one', 'twenty-two', 'twenty-three',
  'twenty-four', 'twenty-five', 'twenty-six', 'twenty-seven', 'twenty-eight', 'twenty-nine'];
export const numWord = (n: number) => NUM[n] ?? String(n);

/**
 * The traditional spoken count. Fifteens first ("fifteen two, fifteen four"), then pairs, runs, flush, nobs,
 * each stated as a running total: "fifteen two, fifteen four, and a pair is six".
 */
export function countAloud(s: ShowScore): string {
  if (!s.total) return 'Nothing. Players call it "nineteen", since no hand can score nineteen. Gallows humour.';
  const parts: string[] = [];
  let run = 0;
  const fifteens = s.items.filter((i) => i.kind === 'fifteen');
  for (const _ of fifteens) { run += 2; parts.push(`fifteen ${numWord(run)}`); }
  const pairs = s.items.filter((i) => i.kind === 'pair');
  // group pairs by rank
  const byRank = new Map<number, number>();
  for (const p of pairs) byRank.set(p.cards[0].rank, (byRank.get(p.cards[0].rank) ?? 0) + 1);
  const runs = s.items.filter((i) => i.kind === 'run');
  const runLen = runs[0]?.pts ?? 0;
  for (const [, k] of byRank) {
    const pts = k * 2;
    const phrase = k === 1 ? 'a pair' : k === 3 ? 'three of a kind' : 'four of a kind';
    run += pts;
    parts.push(`${phrase} is ${numWord(run)}`);
  }
  if (runs.length) {
    const kind = runs.length === 1 ? `a run of ${numWord(runLen)}` : runs.length === 2 ? `a double run of ${numWord(runLen)}` : runs.length === 3 ? `a triple run of ${numWord(runLen)}` : `a quadruple run of ${numWord(runLen)}`;
    run += runs.length * runLen;
    parts.push(`${kind} is ${numWord(run)}`);
  }
  const fl = s.items.find((i) => i.kind === 'flush');
  if (fl) { run += fl.pts; parts.push(`a flush of ${numWord(fl.pts)} is ${numWord(run)}`); }
  if (s.items.some((i) => i.kind === 'nobs')) { run += 1; parts.push(`and one for his nobs is ${numWord(run)}`); }
  if (parts.length > 1 && !parts[parts.length - 1].startsWith('and ')) parts[parts.length - 1] = `and ${parts[parts.length - 1]}`;
  const txt = parts.join(', ');
  return txt.charAt(0).toUpperCase() + txt.slice(1) + '.';
}

const SUIT_FULL: Record<Suit, string> = { S: 'spades', H: 'hearts', D: 'diamonds', C: 'clubs' };
/** A one-line description of a pegging item, for Podrick. */
export function pegWords(items: ScoreItem[], count: number): string {
  const bits = items.map((i) => {
    switch (i.kind) {
      case 'fifteen': return 'fifteen for two';
      case 'thirtyone': return 'thirty-one for two';
      case 'pair': return i.pts === 2 ? 'a pair for two' : i.pts === 6 ? 'three of a kind for six' : 'four of a kind for twelve';
      case 'run': return `a run of ${numWord(i.pts)} for ${numWord(i.pts)}`;
      case 'go': return 'a go for one';
      case 'last': return 'last card for one';
      case 'heels': return 'two for his heels';
      case 'flush': return `a flush in ${SUIT_FULL[i.cards[0].suit as Suit]}`;
      case 'nobs': return 'his nobs';
    }
    return '';
  });
  void count;
  return bits.join(', ');
}
