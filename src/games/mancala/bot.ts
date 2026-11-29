/**
 * Mancala (Kalah) opponents: negamax alpha-beta where an extra turn keeps the same side to move.
 * The top level deepens until its time runs out and usually sees to the end of the game late on.
 */
import { housesOf, opposite, ownerOf, sideEmpty, sowInPlace, STORE, sweepInPlace, type ManState } from './engine';

export type ManLevel = 'pip' | 'thimble' | 'crowe' | 'vicar' | 'oracle';
export const LEVEL_IDS: ManLevel[] = ['pip', 'thimble', 'crowe', 'vicar', 'oracle'];

interface LevelCfg { depth: number; timeMs: number; random: number; noise: number }
const CFG: Record<ManLevel, LevelCfg> = {
  pip: { depth: 1, timeMs: 0, random: 0.45, noise: 2.5 },
  thimble: { depth: 2, timeMs: 0, random: 0.15, noise: 1.5 },
  crowe: { depth: 5, timeMs: 0, random: 0, noise: 0.6 },
  vicar: { depth: 9, timeMs: 400, random: 0, noise: 0 },
  oracle: { depth: 40, timeMs: 1000, random: 0, noise: 0 },
};

export class Abort extends Error {}
const WIN = 1000;

export class ManSearch {
  nodes = 0;
  deadline = Infinity;
  /** the game was searched to its very end on every line */
  complete = true;
  constructor(public emptyCapture: boolean) {}

  /** Static value for `seat`: store difference, with a small nod to seeds still on your side. */
  evaluate(p: Int8Array, seat: number): number {
    const opp = 1 - seat;
    let mine = 0, theirs = 0;
    for (const h of housesOf(seat)) mine += p[h];
    for (const h of housesOf(opp)) theirs += p[h];
    return p[STORE[seat]] - p[STORE[opp]] + 0.25 * (mine - theirs);
  }

  final(p: Int8Array, seat: number): number {
    const q = p.slice();
    sweepInPlace(q);
    const d = q[STORE[seat]] - q[STORE[1 - seat]];
    return d > 0 ? WIN + d : d < 0 ? -WIN + d : 0;
  }

  /** Houses ordered: extra turns first, then captures, then the rest from the store end. */
  ordered(p: Int8Array, seat: number): number[] {
    const hs = housesOf(seat);
    const out: [number, number][] = [];
    for (const h of hs) {
      const n = p[h];
      if (!n) continue;
      const dist = STORE[seat] - h;
      let key = h;
      if (n === dist) key += 100;
      else if (n < dist && p[h + n] === 0 && p[opposite(h + n)] > 0) key += 50 + p[opposite(h + n)];
      out.push([h, key]);
    }
    out.sort((a, b) => b[1] - a[1]);
    return out.map((x) => x[0]);
  }

  negamax(p: Int8Array, seat: number, depth: number, alpha: number, beta: number): number {
    if ((++this.nodes & 4095) === 0 && Date.now() > this.deadline) throw new Abort();
    if (depth <= 0) {
      this.complete = false;
      return this.evaluate(p, seat);
    }
    let best = -Infinity;
    for (const h of this.ordered(p, seat)) {
      const q = p.slice();
      const again = sowInPlace(q, h, seat, this.emptyCapture);
      let v: number;
      if (sideEmpty(q)) v = this.final(q, seat);
      else if (again) v = this.negamax(q, seat, depth, alpha, beta);
      else v = -this.negamax(q, 1 - seat, depth - 1, -beta, -alpha);
      if (v > best) best = v;
      if (v > alpha) alpha = v;
      if (alpha >= beta) break;
    }
    return best;
  }
}

export interface ManAnalysis {
  pit: number;
  score: number;
  /** searched to the end of the game */
  solved: boolean;
  depth: number;
  scores: { pit: number; score: number }[];
}

export function analyse(s: ManState, depth: number, timeMs: number, noise = 0, rng: () => number = Math.random): ManAnalysis {
  const seat = s.turn;
  const S = new ManSearch(s.opts.emptyCapture);
  const p = Int8Array.from(s.pits);
  const roots = S.ordered(p, seat);
  if (!roots.length) throw new Error('no legal move');
  const jitter = new Map(roots.map((h) => [h, noise ? (rng() * 2 - 1) * noise : 0]));
  let last: Map<number, number> | null = null;
  let lastDepth = 0;
  let solved = false;
  let order = roots;
  const t0 = Date.now();
  S.deadline = timeMs ? t0 + timeMs : Infinity;
  for (let d = 1; d <= depth; d++) {
    try {
      S.complete = true;
      const sc = new Map<number, number>();
      let alpha = -Infinity;
      for (const h of order) {
        const q = p.slice();
        const again = sowInPlace(q, h, seat, S.emptyCapture);
        let v: number;
        const wide = noise > 0;
        if (sideEmpty(q)) v = S.final(q, seat);
        else if (again) v = S.negamax(q, seat, d, wide ? -Infinity : alpha, Infinity);
        else v = -S.negamax(q, 1 - seat, d - 1, -Infinity, wide ? Infinity : -alpha);
        sc.set(h, v);
        if (v > alpha) alpha = v;
      }
      last = sc;
      lastDepth = d;
      solved = S.complete;
      order = order.slice().sort((a, b) => sc.get(b)! - sc.get(a)!);
      if (solved) break;
      if (timeMs && Date.now() - t0 > timeMs * 0.4) break;
    } catch (e) {
      if (!(e instanceof Abort)) throw e;
      break;
    }
  }
  if (!last) last = new Map(roots.map((h) => [h, 0]));
  // iterate in searched order: later moves only have bounds, so a tie must keep the earlier (exact) move
  let pit = order[0], best = -Infinity;
  for (const h of order) {
    const v = last.get(h)! + jitter.get(h)!;
    if (v > best) { best = v; pit = h; }
  }
  return { pit, score: last.get(pit)!, solved, depth: lastDepth, scores: roots.map((h) => ({ pit: h, score: last!.get(h)! })) };
}

export function chooseMove(s: ManState, level: ManLevel, rng: () => number): number {
  const cfg = CFG[level];
  const legal = housesOf(s.turn).filter((h) => s.pits[h] > 0);
  if (legal.length === 1) return legal[0];
  if (rng() < cfg.random) return legal[Math.floor(rng() * legal.length)];
  return analyse(s, cfg.depth, cfg.timeMs, cfg.noise, rng).pit;
}

// ---------- hints that teach ----------
export interface ManHint { pit: number; text: string }

/** Human-friendly house number 1..6 counted from the player's left. */
export const houseNumber = (pit: number) => (pit <= 5 ? pit + 1 : pit - 6);

export function suggest(s: ManState): ManHint {
  const a = analyse(s, 14, 500);
  const seat = s.turn;
  const pit = a.pit;
  const n = s.pits[pit];
  const dist = STORE[seat] - pit;
  const name = `house ${houseNumber(pit)}`;
  const q = s.pits.slice();
  const info = { seat, pit, path: [] as number[], extra: false, capture: null as null | { from: number; at: number; seeds: number }, sweep: null };
  sowInPlace(q, pit, seat, s.opts.emptyCapture, info);
  if (a.solved && a.score > 1000) return { pit, text: `Sow ${name}. I have looked to the very end: this wins by ${a.score - 1000}, whatever they do.` };
  if (n === dist) return { pit, text: `Sow ${name}. It has ${n} seeds, exactly enough to end in your store, so you go again. Free turns are the best kind.` };
  if (info.capture) return { pit, text: `Sow ${name}. The last seed lands in your empty house, so you capture it and the ${info.capture.seeds - 1} opposite.` };
  // is the opponent threatening a capture we can spoil?
  const opp = 1 - seat;
  let threat = 0, threatened = -1;
  for (const h of housesOf(opp)) {
    const k = s.pits[h];
    if (!k) continue;
    const t = h + k;
    const land = t < 14 && t !== STORE[seat] ? t : -1;
    if (land >= 0 && ownerOf(land) === opp && land !== STORE[opp] && s.pits[land] === 0 && s.pits[opposite(land)] > threat) {
      threat = s.pits[opposite(land)];
      threatened = opposite(land);
    }
  }
  if (threatened === pit) return { pit, text: `Sow ${name}. Your opponent was lining up to capture those ${n} seeds. Move them before they are stolen.` };
  if (n > 13) return { pit, text: `Sow ${name}. A big pile goes all the way round and drops seeds everywhere, including your store.` };
  return { pit, text: `Sow ${name}. It sets up your next turn without leaving an easy capture. Patience, the dullest virtue, wins Mancala.` };
}
