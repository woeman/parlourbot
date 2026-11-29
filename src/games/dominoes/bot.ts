/**
 * Dominoes bots. They only ever see viewFor(state, seat).
 * beginner: plays the first tile that fits.
 * regular: dumps heavy tiles and doubles, keeps a spread of numbers, takes All Fives points when offered.
 * expert: counts every tile played, remembers who passed on which numbers, blocks deliberately,
 *   and weighs the All Fives points it scores against what the next player can score back.
 */
import {
  boardTiles, endsCount, has, isDouble, legalMoves, openEnds, pips, placeTile, sameTile, fullSet,
  type Arm, type Board, type DomMove, type DomState, type Tile,
} from './engine';

export type DomLevel = 'beginner' | 'regular' | 'expert';

export type Reason = 'domino' | 'score' | 'block' | 'double' | 'heavy' | 'follow' | 'only' | 'draw' | 'pass' | 'set' | 'any';

export interface Scored {
  move: DomMove;
  value: number;
  reason: Reason;
  pts: number;
  /** seat that will be shut out, for 'block' */
  victim?: number;
  /** numbers the victim is known to lack, for 'block' */
  lacking?: number[];
}

function fivesPoints(b: Board): number {
  const c = endsCount(b);
  return c > 0 && c % 5 === 0 ? c : 0;
}

/** tiles this seat cannot see: not in its hand and not on the table */
export function unseenTiles(v: DomState, seat: number): Tile[] {
  const seen = [...v.hands[seat], ...boardTiles(v.board).map((p) => p.t)];
  return fullSet().filter((t) => !seen.some((x) => sameTile(x, t)));
}

function distinctNumbers(h: Tile[]): number {
  const s = new Set<number>();
  for (const t of h) { s.add(t[0]); s.add(t[1]); }
  return s.size;
}

export function scoreMoves(v: DomState, seat: number): Scored[] {
  const moves = legalMoves(v);
  if (moves[0].t !== 'play') return [{ move: moves[0], value: 0, reason: moves[0].t === 'draw' ? 'draw' : 'pass', pts: 0 }];
  const hand = v.hands[seat];
  const unseen = unseenTiles(v, seat);
  const fives = v.mode === 'fives';
  const out: Scored[] = [];
  for (const m of moves) {
    if (m.t !== 'play') continue;
    const b = placeTile(v.board, v.mode, m.tile, m.arm, seat, v.playedCount);
    const rest = hand.filter((t) => !sameTile(t, m.tile));
    const pts = fives ? fivesPoints(b) : 0;
    if (!rest.length) { out.push({ move: m, value: 1000 + pts, reason: 'domino', pts }); continue; }
    const ends = openEnds(b);
    const vals = [...new Set(ends.map((e) => e.value))];
    const follow = rest.filter((t) => vals.some((x) => has(t, x))).length;
    let value = 0;
    // points in hand matter at the end of the hand
    value += pips(m.tile) * (fives ? 0.25 : 0.55);
    if (isDouble(m.tile)) value += 2.5;
    value += Math.min(follow, 3) * 1.3 - (follow === 0 ? 4 : 0);
    value += distinctNumbers(rest) * 0.5;
    value += pts * 1.2;
    // blocking: chance each opponent has nothing to play on the new ends
    let blockBest = 0, victim = -1;
    for (let k = 1; k < v.n; k++) {
      const o = (seat + k) % v.n;
      const lacks = v.lacks[o] ?? [];
      let pNone = 1;
      for (const t of unseen) {
        if (!vals.some((x) => has(t, x))) continue;
        if (lacks.some((x) => has(t, x))) continue;
        pNone *= 1 - Math.min(1, v.hands[o].length / Math.max(1, unseen.length));
      }
      pNone = Math.max(0, Math.min(1, pNone));
      const weight = (k === 1 ? 7 : 3) * (v.hands[o].length <= 2 ? 1.8 : 1);
      const bonus = pNone * weight;
      value += bonus;
      if (bonus > blockBest) { blockBest = bonus; victim = o; }
    }
    // All Fives: what can the next player score back on this layout?
    if (fives) {
      const next = (seat + 1) % v.n;
      const lacks = v.lacks[next] ?? [];
      let reply = 0;
      for (const t of unseen) {
        if (lacks.some((x) => has(t, x))) continue;
        let best = 0;
        for (const e of ends) {
          if (!has(t, e.value)) continue;
          best = Math.max(best, fivesPoints(placeTile(b, v.mode, t, e.arm, next, 0)));
        }
        reply += best * Math.min(1, v.hands[next].length / Math.max(1, unseen.length));
      }
      value -= Math.min(reply, 20) * 0.7;
    }
    let reason: Reason = 'any';
    const victimLacks = victim >= 0 ? (v.lacks[victim] ?? []).filter((x) => vals.includes(x)) : [];
    if (!v.board.center) reason = 'set';
    else if (pts >= 10 || (pts > 0 && pts * 1.2 >= blockBest)) reason = 'score';
    else if (blockBest >= 4 && victimLacks.length) reason = 'block';
    else if (isDouble(m.tile)) reason = 'double';
    else if (pips(m.tile) >= 8) reason = 'heavy';
    else if (follow > 0) reason = 'follow';
    out.push({ move: m, value, reason, pts, victim: reason === 'block' ? victim : undefined, lacking: victimLacks });
  }
  out.sort((a, b) => b.value - a.value);
  if (out.length === 1 && out[0].reason !== 'domino') out[0].reason = v.board.center ? 'only' : 'set';
  return out;
}

function regularPick(v: DomState, seat: number): DomMove {
  const moves = legalMoves(v);
  if (moves[0].t !== 'play') return moves[0];
  const hand = v.hands[seat];
  let best = moves[0], bv = -Infinity;
  for (const m of moves) {
    if (m.t !== 'play') continue;
    const rest = hand.filter((t) => !sameTile(t, m.tile));
    let val = pips(m.tile) + (isDouble(m.tile) ? 1.5 : 0) + distinctNumbers(rest) * 0.8;
    if (v.mode === 'fives') val += fivesPoints(placeTile(v.board, v.mode, m.tile, m.arm, seat, 0)) * 1.5;
    if (!rest.length) val += 1000;
    if (val > bv) { bv = val; best = m; }
  }
  return best;
}

export function chooseMove(v: DomState, seat: number, level: DomLevel, rng: () => number = Math.random): DomMove {
  const moves = legalMoves(v);
  if (level === 'beginner') {
    // the first tile that fits; now and then it even forgets to take a domino win first
    const dom = moves.find((m) => m.t === 'play' && v.hands[seat].length === 1);
    if (dom && rng() < 0.9) return dom;
    return moves[0];
  }
  if (level === 'regular') return regularPick(v, seat);
  return scoreMoves(v, seat)[0].move;
}

export function suggest(v: DomState, seat: number): Scored {
  return scoreMoves(v, seat)[0];
}

export type { Arm };
