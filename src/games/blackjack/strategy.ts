/**
 * Basic strategy for 4 to 8 decks, double on any two cards, double after split, late surrender,
 * dealer peeks for blackjack. Base chart is for S17 (dealer stands on soft 17), with the published H17 changes.
 * Checked against the Wizard of Odds 4-8 deck chart (see RULES.md).
 */
import type { Card } from '@/cards/types';
import { cardValue, handValue, type BJRules } from './engine';

export type Move = 'H' | 'S' | 'D' | 'P' | 'R';
/** Chart codes: Dh = double else hit, Ds = double else stand, Rh/Rs/Rp = surrender else hit/stand/split */
type Code = 'H' | 'S' | 'Dh' | 'Ds' | 'P' | 'Rh' | 'Rs' | 'Rp';

// columns: dealer 2 3 4 5 6 7 8 9 10 A
const row = (s: string) => s.trim().split(/\s+/) as Code[];

const HARD_S17: Record<number, Code[]> = {
  8: row('H  H  H  H  H  H  H  H  H  H'),
  9: row('H  Dh Dh Dh Dh H  H  H  H  H'),
  10: row('Dh Dh Dh Dh Dh Dh Dh Dh H  H'),
  11: row('Dh Dh Dh Dh Dh Dh Dh Dh Dh H'),
  12: row('H  H  S  S  S  H  H  H  H  H'),
  13: row('S  S  S  S  S  H  H  H  H  H'),
  14: row('S  S  S  S  S  H  H  H  H  H'),
  15: row('S  S  S  S  S  H  H  H  Rh H'),
  16: row('S  S  S  S  S  H  H  Rh Rh Rh'),
  17: row('S  S  S  S  S  S  S  S  S  S'),
};
const SOFT_S17: Record<number, Code[]> = {
  12: row('H  H  H  H  H  H  H  H  H  H'),
  13: row('H  H  H  Dh Dh H  H  H  H  H'),
  14: row('H  H  H  Dh Dh H  H  H  H  H'),
  15: row('H  H  Dh Dh Dh H  H  H  H  H'),
  16: row('H  H  Dh Dh Dh H  H  H  H  H'),
  17: row('H  Dh Dh Dh Dh H  H  H  H  H'),
  18: row('S  Ds Ds Ds Ds S  S  H  H  H'),
  19: row('S  S  S  S  S  S  S  S  S  S'),
  20: row('S  S  S  S  S  S  S  S  S  S'),
};
/** by the value of one card of the pair (11 = aces); assumes double after split */
const PAIRS_S17: Record<number, Code[]> = {
  2: row('P  P  P  P  P  P  H  H  H  H'),
  3: row('P  P  P  P  P  P  H  H  H  H'),
  4: row('H  H  H  P  P  H  H  H  H  H'),
  5: row('Dh Dh Dh Dh Dh Dh Dh Dh H  H'),
  6: row('P  P  P  P  P  H  H  H  H  H'),
  7: row('P  P  P  P  P  P  H  H  H  H'),
  8: row('P  P  P  P  P  P  P  P  P  P'),
  9: row('P  P  P  P  P  S  P  P  S  S'),
  10: row('S  S  S  S  S  S  S  S  S  S'),
  11: row('P  P  P  P  P  P  P  P  P  P'),
};

const col = (up: number) => (up === 11 ? 9 : up - 2);

/** The H17 changes from the published chart (all against an ace unless said). */
function h17(kind: 'hard' | 'soft' | 'pair', total: number, up: number, code: Code): Code {
  if (kind === 'hard') {
    if (total === 11 && up === 11) return 'Dh';
    if (total === 15 && up === 11) return 'Rh';
    if (total === 17 && up === 11) return 'Rs';
  }
  if (kind === 'soft') {
    if (total === 18 && up === 2) return 'Ds';
    if (total === 19 && up === 6) return 'Ds';
  }
  if (kind === 'pair' && total === 8 && up === 11) return 'Rp';
  return code;
}

export interface Situation {
  cards: Card[];
  dealerUp: Card;
  canDouble: boolean;
  canSplit: boolean;
  canSurrender: boolean;
}

/** The raw chart code for a situation (before falling back for unavailable moves). */
export function chartCode(cards: Card[], dealerUp: Card, rules: Pick<BJRules, 'dealerHitsSoft17'>, usePairs: boolean): { code: Code; kind: 'hard' | 'soft' | 'pair'; total: number } {
  const up = cardValue(dealerUp);
  const c = col(up);
  if (usePairs && cards.length === 2 && cardValue(cards[0]) === cardValue(cards[1])) {
    const pv = cardValue(cards[0]);
    let code = PAIRS_S17[pv][c];
    if (rules.dealerHitsSoft17) code = h17('pair', pv, up, code);
    // 5,5 is played as hard 10; with H17 that table already agrees
    return { code, kind: 'pair', total: pv };
  }
  const { total, soft } = handValue(cards);
  if (soft && total <= 20) {
    let code = SOFT_S17[Math.max(12, total)][c];
    if (rules.dealerHitsSoft17) code = h17('soft', total, up, code);
    return { code, kind: 'soft', total };
  }
  const t = Math.min(17, Math.max(8, total));
  let code = total >= 21 ? 'S' : HARD_S17[t][c];
  if (rules.dealerHitsSoft17) code = h17('hard', total, up, code);
  return { code, kind: 'hard', total };
}

/** The basic-strategy move given what is actually allowed right now. Never recommends insurance. */
export function bestMove(sit: Situation, rules: Pick<BJRules, 'dealerHitsSoft17'>): Move {
  const { code } = chartCode(sit.cards, sit.dealerUp, rules, sit.canSplit);
  switch (code) {
    case 'H': return 'H';
    case 'S': return 'S';
    case 'P': return 'P';
    case 'Dh': return sit.canDouble ? 'D' : 'H';
    case 'Ds': return sit.canDouble ? 'D' : 'S';
    case 'Rh': return sit.canSurrender ? 'R' : 'H';
    case 'Rs': return sit.canSurrender ? 'R' : 'S';
    case 'Rp': return sit.canSurrender ? 'R' : 'P';
  }
}

export const MOVE_NAME: Record<Move, string> = { H: 'hit', S: 'stand', D: 'double', P: 'split', R: 'surrender' };

const upName = (up: Card) => (up.rank === 1 ? 'an ace' : cardValue(up) === 10 ? 'a ten' : cardValue(up) === 8 ? 'an eight' : `a ${cardValue(up)}`);

/** A plain-English reason for the move, for Podrick. */
export function explain(sit: Situation, rules: Pick<BJRules, 'dealerHitsSoft17'>): string {
  const m = bestMove(sit, rules);
  const { kind, total } = chartCode(sit.cards, sit.dealerUp, rules, sit.canSplit);
  const up = cardValue(sit.dealerUp);
  const vs = `against ${upName(sit.dealerUp)}`;
  const what = kind === 'pair' ? `a pair of ${total === 11 ? 'aces' : total === 10 ? 'tens' : total + 's'}` : `${kind} ${total}`;
  const weak = up >= 2 && up <= 6;
  switch (m) {
    case 'S':
      if (kind !== 'pair' && total >= 17) return `Stand on ${what}. Any card might spoil it.`;
      if (weak) return `Stand on ${what} ${vs}. The dealer is weak and may well bust. Let them.`;
      return `Stand on ${what} ${vs}.${kind === 'pair' ? ' Twenty is too good to break up.' : ''}`;
    case 'H':
      if (total <= 11 && kind === 'hard') return `Hit ${what}. You cannot bust, so take a card.`;
      if (!weak) return `Hit ${what} ${vs}. The dealer is likely to make 17 or more, so you must improve.`;
      return `Hit ${what} ${vs}. It is too weak to stand on.`;
    case 'D':
      return `Double ${what} ${vs}. You are the favourite here: twice the bet, one more card.`;
    case 'P':
      if (total === 11) return 'Always split aces. Two fresh starts beat one soft 12.';
      if (total === 8) return 'Always split eights. Sixteen is the worst hand in the game.';
      return `Split ${what} ${vs}. Two hands are better than this one.`;
    case 'R':
      return `Surrender ${what} ${vs}. You lose more than half the time, so give up half the bet and keep the rest.`;
  }
}
