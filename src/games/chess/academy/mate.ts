/**
 * Mate-in-N helpers for the Academy (pure, no DOM).
 *
 * The puzzle data stores every winning first move (checked against bot.solveMate in tests), so the UI only
 * needs these cheap follow-ups: is the player's later move still a forced mate, and which reply defends
 * longest ("best defence")?
 */
import { Position } from '../engine';

/** Memoised "side to move can force mate in <= k" search over one Position (mutated and restored). */
export class MateSearch {
  private memo = new Map<string, boolean>();
  constructor(readonly pos: Position) {}

  /** attacker to move: mate in <= k ? */
  win(k: number): boolean {
    if (k <= 0) return false;
    const pos = this.pos;
    const key = `${pos.lo},${pos.hi},${k}`;
    const c = this.memo.get(key);
    if (c !== undefined) return c;
    let ok = false;
    const moves = pos.legalMoves();
    // checks first: mates come from checks most of the time
    const checks: number[] = [], quiet: number[] = [];
    for (const m of moves) { pos.make(m); (pos.inCheck() ? checks : quiet).push(m); pos.unmake(); }
    for (const m of [...checks, ...quiet]) {
      pos.make(m);
      const r = this.lost(k);
      pos.unmake();
      if (r) { ok = true; break; }
    }
    this.memo.set(key, ok);
    return ok;
  }

  /** defender to move: is every defence lost (mated now, or mate in <= k-1 after any reply)? */
  lost(k: number): boolean {
    const pos = this.pos;
    const replies = pos.legalMoves();
    if (!replies.length) return pos.inCheck();
    if (k <= 1) return false;
    for (const r of replies) {
      pos.make(r);
      const w = this.win(k - 1);
      pos.unmake();
      if (!w) return false;
    }
    return true;
  }

  /** fewest moves (<= k) the attacker to move needs to mate, or null */
  distance(k: number): number | null {
    for (let j = 1; j <= k; j++) if (this.win(j)) return j;
    return null;
  }
}

/**
 * After the attacker's move (defender to move in `fenAfter`), does every defence still lose within
 * `k` attacker moves counting the one just played? (k = 1: it is mate now.)
 */
export function stillForced(fenAfter: string, k: number): boolean {
  const pos = Position.fromFen(fenAfter);
  return new MateSearch(pos).lost(k);
}

/**
 * The most stubborn reply for the defender to move in `fenAfter`, where the attacker will have `k` moves
 * left after the reply. Prefers replies that delay mate longest, then captures.
 * Returns UCI, or null when the defender has no move.
 */
export function stubbornReply(fenAfter: string, k: number): string | null {
  const pos = Position.fromFen(fenAfter);
  const ms = new MateSearch(pos);
  const replies = pos.legalMoves();
  if (!replies.length) return null;
  let best = replies[0], bestLen = -1, bestCap = false;
  for (const r of replies) {
    const cap = pos.sq[(r >> 6) & 63] !== 0;
    pos.make(r);
    const d = ms.distance(Math.max(0, k)) ?? 99;
    pos.unmake();
    if (d > bestLen || (d === bestLen && cap && !bestCap)) { best = r; bestLen = d; bestCap = cap; }
  }
  return pos.uci(best);
}
