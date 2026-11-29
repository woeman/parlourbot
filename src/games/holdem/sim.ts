/** Bot-vs-bot simulation, for tests and tuning. Each bot only ever sees viewFor(state, itsSeat). */
import { mulberry32 } from '@/core/rng';
import { apply, init, isLegal, viewFor, type PState } from './engine';
import { decide } from './bot';

export interface SimResult {
  hands: number;
  /** net chips per seat */
  net: number[];
  /** net in big blinds per 100 hands per seat */
  bbPer100: number[];
  illegal: number;
  ms: number;
}

/** Cash game: stacks reset to 100 big blinds every hand so results are not swamped by stack sizes. */
export function simulateCash(levels: string[], hands: number, seed: number): SimResult {
  const t0 = performance.now();
  const rng = mulberry32(seed ^ 0x5bd1e995);
  let s: PState = init({ seats: levels.map((l, i) => ({ name: `${l}-${i}`, kind: 'bot', level: l })), mode: 'cash', startStack: 1000, cashBlinds: [5, 10] }, seed);
  const net = levels.map(() => 0);
  let illegal = 0;
  let played = 0;
  let guard = 0;
  while (played < hands) {
    if (++guard > hands * 400) throw new Error('simulation stuck');
    if (s.result) {
      s.result.net.forEach((x, i) => (net[i] += x));
      played++;
      // reset stacks: every hand starts 100 big blinds deep
      s = { ...s, seats: s.seats.map((p) => ({ ...p, stack: s.startStack, out: false })) };
      s = apply(s, { type: 'next' });
      continue;
    }
    const seat = s.toAct;
    const m = decide(viewFor(s, seat), seat, levels[seat], rng);
    if (!isLegal(s, m)) {
      illegal++;
      throw new Error(`illegal bot move ${JSON.stringify(m)} by ${levels[seat]}`);
    }
    s = apply(s, m);
  }
  const bb = 10;
  return { hands: played, net, bbPer100: net.map((x) => (x / bb / played) * 100), illegal, ms: performance.now() - t0 };
}

/** Heads-up match, swapping seats halfway so neither bot gets the better cards. */
export function headsUp(a: string, b: string, hands: number, seed: number): { aBbPer100: number; ms: number } {
  const half = Math.floor(hands / 2);
  const r1 = simulateCash([a, b], half, seed);
  const r2 = simulateCash([b, a], hands - half, seed);
  const aNet = r1.net[0] + r2.net[1];
  return { aBbPer100: (aNet / 10 / hands) * 100, ms: r1.ms + r2.ms };
}
