/** Shuffled play order for a station's recordings. Pure. */
import type { Rng } from '@/core/rng';

/** A random order of 0..n-1. With `notFirst`, that index never opens the order (so a reshuffle never repeats). */
export function shuffleOrder(n: number, rng: Rng, notFirst?: number): number[] {
  const a = Array.from({ length: n }, (_, i) => i);
  for (let i = n - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  if (n > 1 && notFirst != null && a[0] === notFirst) {
    const j = 1 + Math.floor(rng() * (n - 1));
    [a[0], a[j]] = [a[j], a[0]];
  }
  return a;
}

/**
 * Deals tracks one at a time: every playable track once per round, a fresh shuffle each round, never the same track
 * twice in a row. Tracks found to be missing are dropped; `next()` returns null when none are left.
 */
export class ShuffleQueue {
  private order: number[] = [];
  private pos = 0;
  private dead = new Set<number>();
  private last: number | undefined;
  constructor(private n: number, private rng: Rng) {}

  next(): number | null {
    for (let guard = 0; guard < this.n * 2 + 2; guard++) {
      if (this.alive() === 0) return null;
      if (this.pos >= this.order.length) {
        this.order = shuffleOrder(this.n, this.rng, this.alive() > 1 ? this.last : undefined);
        this.pos = 0;
      }
      const i = this.order[this.pos++];
      if (this.dead.has(i)) continue;
      if (i === this.last && this.alive() > 1) continue;
      this.last = i;
      return i;
    }
    return null;
  }

  markMissing(i: number) { this.dead.add(i); }
  alive() { return this.n - this.dead.size; }
}
