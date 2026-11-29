/** Plain-English help for the player: what they hold, and the odds. Uses only what the player's seat can see. */
import { code, describe, describeHole, evaluate } from './eval';
import { equity, preflopPercentile } from './equity';
import { limits, playersInHand, potTotal, type PState } from './engine';
import { mulberry32 } from '@/core/rng';
import type { Card } from '@/cards/types';

function draws(hole: Card[], board: Card[]): string[] {
  if (board.length < 3 || board.length >= 5) return [];
  const all = [...hole, ...board].map(code);
  const out: string[] = [];
  const suits = [0, 0, 0, 0];
  for (const x of all) suits[x & 3]++;
  const hs = hole.map(code);
  if (suits.some((k, s) => k === 4 && hs.some((h) => (h & 3) === s))) out.push('a flush draw');
  let mask = 0;
  for (const x of all) mask |= 1 << (x >> 2);
  const m = (mask << 1) | ((mask >> 12) & 1);
  for (let lo = 0; lo <= 10; lo++) if (((m >> lo) & 0xf) === 0xf && !(((m >> lo) & 0x1f) === 0x1f)) { out.push('a straight draw'); break; }
  return out;
}

/** "You have a pair of eights, and a flush draw." */
export function handText(hole: Card[] | null, board: Card[]): string {
  if (!hole || hole.length < 2) return '';
  if (board.length < 3) {
    const p = preflopPercentile(code(hole[0]), code(hole[1]));
    const grade = p > 0.93 ? 'a very strong start' : p > 0.78 ? 'a good start' : p > 0.5 ? 'playable' : 'weak; folding is no shame';
    return `You have ${describeHole(hole)}: ${grade}.`;
  }
  const v = evaluate([...hole, ...board].map(code));
  const boardOnly = board.length === 5 ? evaluate(board.map(code)) : -1;
  const d = draws(hole, board);
  return `You have ${describe(v)}${v === boardOnly ? ' (all on the board, so everyone shares it)' : ''}${d.length ? `, plus ${d.join(' and ')}` : ''}.`;
}

const pct = (x: number) => `${Math.round(x * 100)}%`;

/** Podrick's hint: equity against the likely hands of the players still in, and the pot odds. */
export function adviceText(v: PState, seat: number): string {
  const me = v.seats[seat];
  if (!me.hole || me.hole.length < 2 || me.folded) return 'You are not in this hand. Watch and learn. Or sigh. Both are free.';
  const opps = playersInHand(v).filter((i) => i !== seat);
  const ranges = opps.map((o) => (v.pfrThisHand[o] ? 0.65 : v.vpipThisHand[o] ? 0.35 : 0));
  const eq = equity(me.hole.map(code), v.board.map(code), { ranges, iters: 2500, rng: mulberry32(v.handNo * 7919 + v.board.length) });
  const what = handText(me.hole, v.board);
  const vs = opps.length === 1 ? `Against ${v.seats[opps[0]].name}'s likely hands` : `Against the likely hands of these ${opps.length} players`;
  const base = `${what} ${vs}, you win about ${pct(eq)} of the time.`;
  if (v.toAct !== seat) return base;
  const L = limits(v, seat);
  const pot = potTotal(v);
  if (L.toCall <= 0) {
    if (eq > 0.6) return `${base} Nothing to call. You are ahead: bet and make them pay.`;
    if (eq > 0.4) return `${base} Nothing to call. A small bet or a free check are both fine.`;
    return `${base} Nothing to call, so check. Free cards are the only free thing in this house.`;
  }
  const need = L.toCall / (pot + L.toCall);
  const verdict = eq > need + 0.25 ? 'Well worth it: consider raising.' : eq > need ? 'Calling pays in the long run.' : eq > need - 0.06 ? 'It is close. A coin toss with a moustache.' : 'Folding is wise. Save your chips.';
  return `${base} It costs ${L.toCall} to win ${pot}, so you need to win ${pct(need)} of the time. ${verdict}`;
}
