/**
 * Nine Men's Morris opponents: negamax alpha-beta with make/unmake and iterative deepening.
 * Evaluation: men (on board plus in hand), closed mills, open twos (two of a mill and an empty third),
 * mobility and blocked men in the moving phase.
 */
import { ADJ, COORDS, MILLS, MILLS_AT, POINTS, closesMill, colourOf, inMill, piecesOnBoard, type MorMove, type MorState } from './engine';

export type MorLevel = 'pip' | 'thimble' | 'crowe' | 'vicar' | 'oracle';
export const LEVEL_IDS: MorLevel[] = ['pip', 'thimble', 'crowe', 'vicar', 'oracle'];

interface LevelCfg { depth: number; timeMs: number; random: number; noise: number; missMill: number; minDepth?: number }
const CFG: Record<MorLevel, LevelCfg> = {
  pip: { depth: 1, timeMs: 0, random: 0.5, noise: 30, missMill: 0.4 },
  thimble: { depth: 2, timeMs: 0, random: 0.15, noise: 20, missMill: 0.1 },
  crowe: { depth: 3, timeMs: 0, random: 0, noise: 8, missMill: 0 },
  vicar: { depth: 8, timeMs: 450, random: 0, noise: 0, missMill: 0, minDepth: 4 },
  oracle: { depth: 14, timeMs: 1100, random: 0, noise: 0, missMill: 0, minDepth: 5 },
};

export const pointName = (p: number) => 'abcdefg'[COORDS[p][0]] + String(7 - COORDS[p][1]);

const WIN = 100000;
export class Abort extends Error {}

export class MorSearch {
  b = new Int8Array(POINTS);
  hand = [0, 0];
  cnt = [0, 0];
  flying = true;
  nodes = 0;
  deadline = Infinity;

  load(s: MorState) {
    for (let i = 0; i < POINTS; i++) this.b[i] = s.board[i];
    this.hand = [s.hand[0], s.hand[1]];
    this.cnt = [piecesOnBoard(s.board, 1), piecesOnBoard(s.board, 2)];
    this.flying = s.opts.flying;
  }

  /** Moves packed as from*10000 + to*100 + remove (each offset by 1 so -1 becomes 0). */
  gen(seat: number): number[] {
    const b = this.b;
    const me = seat + 1, opp = 2 - seat;
    const caps: number[] = [], quiet: number[] = [];
    let remFree: number[] | null = null;
    const removals = (): number[] => {
      if (remFree) return remFree;
      const all: number[] = [], free: number[] = [];
      for (let i = 0; i < POINTS; i++) if (b[i] === opp) { all.push(i); if (!inMill(b, i)) free.push(i); }
      return (remFree = free.length ? free : all);
    };
    const push = (from: number, to: number) => {
      if (closesMill(b, from, to, me)) {
        // removal options are judged on the board after the move; opp men are unaffected by our move,
        // but "in a mill" for opp men does not depend on our men, so the cached list is valid.
        const rs = removals();
        if (!rs.length) quiet.push((from + 1) * 10000 + (to + 1) * 100);
        for (const r of rs) caps.push((from + 1) * 10000 + (to + 1) * 100 + r + 1);
      } else quiet.push((from + 1) * 10000 + (to + 1) * 100);
    };
    if (this.hand[seat] > 0) {
      for (let i = 0; i < POINTS; i++) if (!b[i]) push(-1, i);
    } else if (this.flying && this.cnt[seat] === 3) {
      for (let f = 0; f < POINTS; f++) if (b[f] === me) for (let t = 0; t < POINTS; t++) if (!b[t]) push(f, t);
    } else {
      for (let f = 0; f < POINTS; f++) if (b[f] === me) for (const t of ADJ[f]) if (!b[t]) push(f, t);
    }
    return caps.length ? caps.concat(quiet) : quiet;
  }

  make(code: number, seat: number) {
    const from = Math.floor(code / 10000) - 1, to = (Math.floor(code / 100) % 100) - 1, rem = (code % 100) - 1;
    const me = seat + 1;
    if (from < 0) { this.hand[seat]--; this.cnt[seat]++; } else this.b[from] = 0;
    this.b[to] = me;
    if (rem >= 0) { this.b[rem] = 0; this.cnt[1 - seat]--; }
  }

  unmake(code: number, seat: number) {
    const from = Math.floor(code / 10000) - 1, to = (Math.floor(code / 100) % 100) - 1, rem = (code % 100) - 1;
    const me = seat + 1;
    if (rem >= 0) { this.b[rem] = 2 - seat; this.cnt[1 - seat]++; }
    this.b[to] = 0;
    if (from < 0) { this.hand[seat]++; this.cnt[seat]--; } else this.b[from] = me;
  }

  evaluate(seat: number): number {
    const b = this.b;
    const me = seat + 1, opp = 2 - seat;
    const opn = 1 - seat;
    let v = 120 * (this.cnt[seat] + this.hand[seat] - this.cnt[opn] - this.hand[opn]);
    const placing = this.hand[0] + this.hand[1] > 0;
    for (const m of MILLS) {
      let a = 0, o = 0, e = 0;
      for (const p of m) { if (b[p] === me) a++; else if (b[p] === opp) o++; else e++; }
      if (a === 3) v += 14;
      else if (o === 3) v -= 14;
      else if (a === 2 && e === 1) v += placing ? 10 : 7;
      else if (o === 2 && e === 1) v -= placing ? 10 : 7;
    }
    if (this.hand[seat] === 0 || this.hand[opn] === 0) {
      let mobA = 0, mobO = 0, blkA = 0, blkO = 0;
      for (let i = 0; i < POINTS; i++) {
        if (!b[i]) continue;
        let free = 0;
        for (const q of ADJ[i]) if (!b[q]) free++;
        if (b[i] === me) { mobA += free; if (!free) blkA++; } else { mobO += free; if (!free) blkO++; }
      }
      const flyA = this.flying && this.hand[seat] === 0 && this.cnt[seat] === 3;
      const flyO = this.flying && this.hand[opn] === 0 && this.cnt[opn] === 3;
      if (!flyA) v += 3 * mobA - 6 * blkA;
      if (!flyO) v -= 3 * mobO - 6 * blkO;
    }
    return v;
  }

  negamax(depth: number, alpha: number, beta: number, seat: number, ply: number): number {
    if ((++this.nodes & 2047) === 0 && Date.now() > this.deadline) throw new Abort();
    if (this.cnt[seat] + this.hand[seat] < 3) return -WIN + ply;
    const ms = this.gen(seat);
    if (!ms.length) return -WIN + ply;
    if (depth <= 0) return this.quiesce(alpha, beta, seat, ply, 2, ms);
    let best = -Infinity;
    for (const c of ms) {
      this.make(c, seat);
      const v = -this.negamax(depth - 1, -beta, -alpha, 1 - seat, ply + 1);
      this.unmake(c, seat);
      if (v > best) best = v;
      if (v > alpha) alpha = v;
      if (alpha >= beta) break;
    }
    return best;
  }

  /** Captures-only search at the horizon, so a mill about to close is never missed. */
  quiesce(alpha: number, beta: number, seat: number, ply: number, qd: number, ms: number[]): number {
    const stand = this.evaluate(seat);
    if (qd <= 0 || stand >= beta) return stand;
    if (stand > alpha) alpha = stand;
    let best = stand;
    for (const c of ms) {
      if (c % 100 === 0) break; // captures come first
      this.make(c, seat);
      let v: number;
      const opp = 1 - seat;
      if (this.cnt[opp] + this.hand[opp] < 3) v = WIN - ply - 1;
      else {
        const next = this.gen(opp);
        v = next.length ? -this.quiesce(-beta, -alpha, opp, ply + 1, qd - 1, next) : WIN - ply - 1;
      }
      this.unmake(c, seat);
      if (v > best) best = v;
      if (v > alpha) alpha = v;
      if (alpha >= beta) break;
    }
    return best;
  }
}

export const decode = (code: number): MorMove => ({
  from: Math.floor(code / 10000) - 1, to: (Math.floor(code / 100) % 100) - 1, remove: (code % 100) - 1,
});

export interface MorAnalysis { move: MorMove; score: number; depth: number }

export function analyse(s: MorState, depth: number, timeMs: number, noise = 0, rng: () => number = Math.random, minDepth = 1): MorAnalysis {
  const seat = s.turn;
  const S = new MorSearch();
  S.load(s);
  const roots = S.gen(seat);
  if (!roots.length) throw new Error('no legal move');
  const jitter = new Map(roots.map((c) => [c, noise ? (rng() * 2 - 1) * noise : 0]));
  let order = roots;
  let last: Map<number, number> | null = null;
  let lastDepth = 0;
  const t0 = Date.now();
  for (let d = 1; d <= depth; d++) {
    // the first minDepth plies always finish (within a hard cap), so the bot never plays shallower than its level
    S.deadline = !timeMs ? Infinity : d <= minDepth ? t0 + timeMs * 4 : t0 + timeMs;
    try {
      const sc = new Map<number, number>();
      let alpha = -Infinity;
      for (const c of order) {
        S.make(c, seat);
        const v = -S.negamax(d - 1, -Infinity, noise ? Infinity : -alpha, 1 - seat, 1);
        S.unmake(c, seat);
        sc.set(c, v);
        if (v > alpha) alpha = v;
      }
      last = sc;
      lastDepth = d;
      order = order.slice().sort((a, b) => sc.get(b)! - sc.get(a)!);
      if (Math.abs(sc.get(order[0])!) > WIN / 2) break;
      if (timeMs && d >= minDepth && Date.now() - t0 > timeMs * 0.4) break;
    } catch (e) {
      if (!(e instanceof Abort)) throw e;
      S.load(s);
      break;
    }
  }
  if (!last) last = new Map(roots.map((c) => [c, 0]));
  // iterate in searched order: later moves only have bounds, so a tie must keep the earlier (exact) move
  let best = order[0], bv = -Infinity;
  for (const c of order) {
    const v = last.get(c)! + jitter.get(c)!;
    if (v > bv) { bv = v; best = c; }
  }
  return { move: decode(best), score: last.get(best)!, depth: lastDepth };
}

export function chooseMove(s: MorState, level: MorLevel, rng: () => number): MorMove {
  const cfg = CFG[level];
  const S = new MorSearch();
  S.load(s);
  const all = S.gen(s.turn).map(decode);
  if (all.length === 1) return all[0];
  if (rng() < cfg.random) {
    // beginners: random, and often blind to mills that are there for the taking
    const pool = rng() < cfg.missMill ? all.filter((m) => m.remove < 0) : all;
    const from = pool.length ? pool : all;
    const m = from[Math.floor(rng() * from.length)];
    if (m.remove >= 0) {
      const rs = all.filter((x) => x.from === m.from && x.to === m.to);
      return rs[Math.floor(rng() * rs.length)];
    }
    return m;
  }
  return analyse(s, cfg.depth, cfg.timeMs, cfg.noise, rng, cfg.minDepth ?? 1).move;
}

// ---------- hints that teach ----------
export interface MorHint { move: MorMove; text: string }

export function suggest(s: MorState): MorHint {
  const a = analyse(s, 8, 500, 0, Math.random, 4);
  const m = a.move;
  const me = colourOf(s.turn), opp = 3 - me;
  const verb = m.from < 0 ? `Place a man on ${pointName(m.to)}` : `Move ${pointName(m.from)} to ${pointName(m.to)}`;
  if (a.score > WIN / 2) return { move: m, text: `${verb}. I can see a forced win from here. Do try not to waste it.` };
  if (m.remove >= 0) return { move: m, text: `${verb}: that closes a mill, so you remove the man on ${pointName(m.remove)}. Choose men that threaten mills.` };
  // blocking an opponent mill?
  const blocks = MILLS_AT[m.to].some((mill) => mill.filter((p) => p !== m.to && s.board[p] === opp).length === 2);
  if (blocks) return { move: m, text: `${verb}. It blocks a mill your opponent was one man away from. Defence is dull but it works.` };
  // sets up a mill next turn?
  const b = s.board.slice();
  if (m.from >= 0) b[m.from] = 0;
  b[m.to] = me;
  const twos = MILLS_AT[m.to].filter((mill) => mill.filter((p) => b[p] === me).length === 2 && mill.some((p) => !b[p])).length;
  if (twos >= 2) return { move: m, text: `${verb}. It threatens two mills at once. They can only block one. Ruthless.` };
  if (twos === 1) return { move: m, text: `${verb}. It lines up two in a row, threatening a mill next turn.` };
  if (m.from >= 0 && inMill(s.board, m.from)) return { move: m, text: `${verb}. Opening a mill lets you close it again next turn and remove another man.` };
  if (m.from < 0) {
    const room = ADJ[m.to].length;
    return { move: m, text: room === 4 ? `${verb}. A crossing point with four neighbours: room to build mills and to move later.` : `${verb}. The safest spot I can find: it hands over no mill and spoils none of your lines.` };
  }
  return { move: m, text: `${verb}. It keeps your men free to move. A boxed-in man is no use to anyone, like an umbrella in a drawer.` };
}
