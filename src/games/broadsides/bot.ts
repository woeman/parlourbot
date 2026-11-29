/**
 * Broadsides opponents. They see only their own view (viewFor): their own shots and the enemy ships already sunk.
 *  - beginner: fires at random, and only sometimes follows up a hit
 *  - regular: hunt and target: checkerboard hunting, then works along a hit until the ship sinks
 *  - expert: probability density: counts every way each surviving ship could still lie, and fires where most fit
 */
import type { Rng } from '@/core/rng';
import { FLEET, SIZE, around, sunkCells, type BsMove, type BsState } from './engine';

export type BsLevel = 'beginner' | 'regular' | 'expert';

interface Know {
  shots: number[];
  /** cells known to be empty sea: misses, plus cells next to sunk ships when ships may not touch */
  empty: Set<number>;
  /** hits on ships not yet sunk */
  open: number[];
  sunkSet: Set<number>;
  alive: number[];
}

function know(s: BsState, seat: number): Know {
  const foe = 1 - seat;
  const shots = s.shots[seat];
  const sunkSet = sunkCells(s, foe);
  const empty = new Set<number>();
  for (let c = 0; c < SIZE * SIZE; c++) if (shots[c] === 1) empty.add(c);
  if (s.opts.noTouch) for (const c of sunkSet) for (const a of around(c)) if (!sunkSet.has(a)) empty.add(a);
  const open: number[] = [];
  for (let c = 0; c < SIZE * SIZE; c++) if (shots[c] === 2 && !sunkSet.has(c)) open.push(c);
  const alive = FLEET.map((_, j) => j).filter((j) => !s.sunk[foe].includes(j));
  return { shots, empty, open, sunkSet, alive };
}

const orth = (c: number) => {
  const r = Math.floor(c / SIZE);
  const k = c % SIZE;
  const out: number[] = [];
  if (r > 0) out.push(c - SIZE);
  if (r < SIZE - 1) out.push(c + SIZE);
  if (k > 0) out.push(c - 1);
  if (k < SIZE - 1) out.push(c + 1);
  return out;
};

function pickRandom(cells: number[], rng: Rng): number {
  return cells[Math.floor(rng() * cells.length)];
}

export interface Density {
  /** weight per cell (0 for already-fired cells) */
  w: number[];
  best: number;
  /** true when there are unsunk hits, so placements through them dominate */
  target: boolean;
}

/** Count placements of every surviving ship consistent with what is known. */
export function density(s: BsState, seat: number): Density {
  const k = know(s, seat);
  const w = Array(SIZE * SIZE).fill(0);
  const openSet = new Set(k.open);
  const target = k.open.length > 0;
  const blocked = (c: number) => k.empty.has(c) || k.sunkSet.has(c);
  for (const j of k.alive) {
    const len = FLEET[j].len;
    for (const dir of ['h', 'v'] as const) {
      for (let r = 0; r < SIZE; r++) for (let c = 0; c < SIZE; c++) {
        if (dir === 'h' ? c + len > SIZE : r + len > SIZE) continue;
        let ok = true;
        let hits = 0;
        const cells: number[] = [];
        for (let t = 0; t < len; t++) {
          const cell = dir === 'h' ? r * SIZE + c + t : (r + t) * SIZE + c;
          if (blocked(cell)) { ok = false; break; }
          if (openSet.has(cell)) hits++;
          cells.push(cell);
        }
        if (!ok) continue;
        if (s.opts.noTouch) {
          // a surviving ship cannot touch a sunk one
          if (cells.some((cell) => around(cell).some((a) => k.sunkSet.has(a)))) continue;
        }
        const weight = target ? (hits ? Math.pow(20, hits) : 0.02) : 1;
        for (const cell of cells) if (!k.shots[cell]) w[cell] += weight;
      }
    }
  }
  let best = -1;
  let bv = -1;
  for (let c = 0; c < SIZE * SIZE; c++) {
    if (k.shots[c]) { w[c] = 0; continue; }
    // gentle checkerboard preference while hunting breaks ties sensibly
    const v = w[c] + (target ? 0 : ((Math.floor(c / SIZE) + c) % 2 === 0 ? 0.01 : 0));
    if (v > bv) { bv = v; best = c; }
  }
  return { w, best, target };
}

function untried(k: Know): number[] {
  const out: number[] = [];
  for (let c = 0; c < SIZE * SIZE; c++) if (!k.shots[c]) out.push(c);
  return out;
}

function huntTarget(k: Know, rng: Rng): number {
  if (k.open.length) {
    // line up two or more hits and extend the line
    const openSet = new Set(k.open);
    const ends: number[] = [];
    for (const h of k.open) {
      for (const [d, ok] of [[1, (x: number) => x % SIZE !== SIZE - 1], [-1, (x: number) => x % SIZE !== 0], [SIZE, (x: number) => x < SIZE * (SIZE - 1)], [-SIZE, (x: number) => x >= SIZE]] as [number, (x: number) => boolean][]) {
        const back = h - d;
        if (!openSet.has(back)) continue; // h is the end of a line running in direction d
        if (ok(h) && !k.shots[h + d] && !k.empty.has(h + d)) ends.push(h + d);
      }
    }
    if (ends.length) return pickRandom(ends, rng);
    const nb = k.open.flatMap(orth).filter((c) => !k.shots[c] && !k.empty.has(c));
    if (nb.length) return pickRandom(nb, rng);
  }
  const minLen = Math.min(...k.alive.map((j) => FLEET[j].len));
  const all = untried(k).filter((c) => !k.empty.has(c));
  const parity = all.filter((c) => (Math.floor(c / SIZE) + (c % SIZE)) % minLen === 0);
  return pickRandom(parity.length ? parity : all.length ? all : untried(k), rng);
}

export function chooseMove(view: BsState, seat: number, level: BsLevel, rng: Rng): BsMove {
  const k = know(view, seat);
  if (level === 'beginner') {
    if (k.open.length && rng() < 0.25) {
      const nb = k.open.flatMap(orth).filter((c) => !k.shots[c]);
      if (nb.length) return { t: 'fire', cell: pickRandom(nb, rng) };
    }
    return { t: 'fire', cell: pickRandom(untried(k), rng) };
  }
  if (level === 'regular') return { t: 'fire', cell: huntTarget(k, rng) };
  const d = density(view, seat);
  // break exact ties at random so the expert is not predictable
  const top = d.w.reduce((m, v) => Math.max(m, v), 0);
  const ties = d.w.map((v, c) => (v === top && !k.shots[c] ? c : -1)).filter((c) => c >= 0);
  return { t: 'fire', cell: ties.length > 1 ? pickRandom(ties, rng) : d.best };
}
