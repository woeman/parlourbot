/**
 * Plain-English explanations of a suggested play, and Podrick's coaching lines.
 */
import { type Pos, type Step, applySteps, isRace, playNotation, pips } from './core';

const POINT_NAMES: Record<number, string> = { 5: 'your 5 point (the golden point)', 7: 'your bar point', 4: 'your 4 point', 6: 'your 6 point', 20: 'their 5 point (an anchor)', 21: 'their 4 point (an anchor)' };
const ptName = (n: number) => POINT_NAMES[n] ?? (n >= 19 ? `an anchor on their ${25 - n} point` : `your ${n} point`);

function blots(s: number[], lo = 1, hi = 24) {
  const r: number[] = [];
  for (let i = lo; i <= hi; i++) if (s[i] === 1) r.push(i);
  return r;
}
function longestPrime(s: number[]) {
  let run = 0, best = 0;
  for (let i = 1; i <= 24; i++) { run = s[i] >= 2 ? run + 1 : 0; best = Math.max(best, run); }
  return best;
}

/** Reasons (short clauses) why a play is good, from the mover's perspective. */
export function reasons(before: Pos, steps: Step[]): string[] {
  const after = applySteps(before, steps);
  const out: string[] = [];
  if (!steps.length) return ['there is no legal move'];
  if (before.me[25] > 0) out.push(before.me[25] > 1 ? 'it brings your checkers in from the bar' : 'it brings your checker in from the bar');
  const hits = after.opp[25] - before.opp[25];
  if (hits > 0) out.push(hits > 1 ? `it hits ${hits} blots, sending them to the bar` : 'it hits a blot and sends it to the bar');
  const off = after.me[0] - before.me[0];
  if (off > 0) out.push(off > 1 ? `it bears off ${off} checkers` : 'it bears off a checker');
  const newPts: number[] = [];
  for (let i = 1; i <= 24; i++) if (after.me[i] >= 2 && before.me[i] < 2) newPts.push(i);
  if (newPts.length && !isRace(after)) out.push(`it makes ${newPts.slice(0, 2).map(ptName).join(' and ')}`);
  const pr = longestPrime(after.me);
  if (pr >= 4 && pr > longestPrime(before.me)) out.push(`it builds a ${pr}-point wall (a prime) they must jump`);
  let backB = 0, backA = 0;
  for (let i = 19; i <= 25; i++) { backB += before.me[i]; backA += after.me[i]; }
  if (backA < backB && !isRace(after) && !hits) out.push('it gets a back checker moving to safety');
  const bA = blots(after.me).length;
  if (!isRace(after)) {
    if (bA === 0 && blots(before.me).length > 0) out.push('it leaves nothing for them to hit');
    else if (bA === 0) out.push('it leaves no blots');
  }
  if (isRace(after) && !off) out.push('in a pure race, bring checkers home without waste');
  return out;
}

export function explainPlay(before: Pos, steps: Step[], others?: { steps: Step[]; eq: number }[], bestEq?: number): string {
  const name = playNotation(steps, before);
  const why = reasons(before, steps);
  let s = `Play ${name}`;
  if (why.length) s += `: ${why.slice(0, 2).join(', and ')}`;
  s += '.';
  if (others && others.length && bestEq != null) {
    const gap = bestEq - others[0].eq;
    if (gap < 0.02) s += ` ${playNotation(others[0].steps, before)} is nearly as good.`;
  }
  return s;
}

export function raceLine(p: Pos): string {
  const d = pips(p.opp) - pips(p.me);
  if (d > 0) return `You lead the race by ${d} pips.`;
  if (d < 0) return `You trail the race by ${-d} pips.`;
  return 'The race is dead level.';
}

const COACH_BAD = [
  'Bold. Wrong, but bold.',
  'I have seen worse. Mostly from you.',
  'Courageous, in the sense that it will hurt.',
  'An interesting choice. Interesting is not good.',
  'The dice forgive. The equity does not.',
  'Let us call it a learning experience.',
  'I shall note it in the ledger of regret.',
];
const COACH_BLUNDER = [
  'A proper blunder. I am almost proud.',
  'That one will be talked about. Quietly. With pity.',
  'Even the portraits winced.',
  'Catastrophic, but with flair.',
];
export function coachLine(loss: number, best: string, n: number): string {
  const pts = loss.toFixed(2).replace(/^0/, '0');
  const tail = loss > 0.1 ? COACH_BLUNDER[n % COACH_BLUNDER.length] : COACH_BAD[n % COACH_BAD.length];
  return `That was ${pts} worse than ${best}. ${tail}`;
}
export function coachCube(loss: number, action: string, best: string, n: number): string {
  const tail = loss > 0.1 ? COACH_BLUNDER[n % COACH_BLUNDER.length] : COACH_BAD[n % COACH_BAD.length];
  return `Your ${action} cost ${loss.toFixed(2)}. Better: ${best}. ${tail}`;
}
