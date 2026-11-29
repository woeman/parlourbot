/**
 * Crossings opponents. Each sees only its own view (its rack, the board, the bag count).
 *
 * Every level generates all legal placements with the Appel-Jacobson generator, then:
 *  - weaker staff only know commoner words (SCOWL tiers), cap word length, aim for the middle of the
 *    ranked list and often miss seven-tile plays;
 *  - the top level ranks by score plus a rack-leave estimate and exchanges a hopeless rack.
 */
import { BLANK, PREMIUM, RACK, VALUES, analysePlay, rackLettersOf, sqName, takeFromRack, unseenFor, type CrMove, type CrState, type Placement } from './engine';
import { TIER_BLOCKED, type Lexicon } from './lexicon';
import { generate, copyRaw, toPlacements, type RawMove } from './movegen';

export type CrLevel = 'dora' | 'lugg' | 'grimshaw' | 'fennimore' | 'dankworth';
export const LEVEL_IDS: CrLevel[] = ['dora', 'lugg', 'grimshaw', 'fennimore', 'dankworth'];

interface LevelCfg {
  /** highest commonness tier the bot knows (0 commonest .. 4 everything) */
  tier: number;
  maxLen: number;
  /** aim for this fraction down the ranked list (0 = best), with spread */
  aim: number;
  spread: number;
  /** chance of seeing a seven-tile play when one exists */
  bingoSight: number;
  /** weight on rack leave (0 = ignores it) */
  leave: number;
  /** consider exchanging a bad rack */
  exchanges: boolean;
}
export const CFG: Record<CrLevel, LevelCfg> = {
  dora: { tier: 0, maxLen: 5, aim: 0.55, spread: 0.3, bingoSight: 0, leave: 0, exchanges: false },
  lugg: { tier: 1, maxLen: 6, aim: 0.3, spread: 0.25, bingoSight: 0.25, leave: 0, exchanges: false },
  grimshaw: { tier: 2, maxLen: 8, aim: 0.08, spread: 0.1, bingoSight: 0.7, leave: 0.3, exchanges: false },
  fennimore: { tier: 3, maxLen: 15, aim: 0, spread: 0.02, bingoSight: 1, leave: 0.7, exchanges: true },
  dankworth: { tier: 4, maxLen: 15, aim: 0, spread: 0, bingoSight: 1, leave: 1, exchanges: true },
};

// ---------- rack leave ----------
/** rough equity of keeping each tile (points), in the spirit of published leave tables */
const TILE_LEAVE: Record<string, number> = {
  '?': 25, S: 8, Z: 3, X: 3.5, E: 3.5, R: 1.5, A: 1, H: 1, N: 0.5, T: 0.5, D: 0.5, C: 0.5, M: 0.5, L: 0, I: -1, O: -1.5,
  P: -0.5, K: -1, Y: -0.5, J: -1.5, F: -2, G: -2.5, B: -2.5, W: -3.5, U: -4.5, V: -6, Q: -7.5,
};
const VOWELS = new Set(['A', 'E', 'I', 'O', 'U']);
export function leaveValue(leave: string[]): number {
  if (!leave.length) return 0;
  let v = 0;
  const seen: Record<string, number> = {};
  let vow = 0, con = 0;
  for (const t of leave) {
    v += TILE_LEAVE[t] ?? 0;
    seen[t] = (seen[t] ?? 0) + 1;
    if (seen[t] > 1) v -= t === BLANK || t === 'S' ? 2 : t === 'E' ? 2.5 : 4 * (seen[t] - 1);
    if (VOWELS.has(t)) vow++; else if (t !== BLANK) con++;
  }
  if (leave.includes('Q') && !leave.includes('U')) v -= 3;
  const diff = vow - con;
  // a balanced leave has about as many vowels as consonants (slightly fewer)
  v -= Math.max(0, Math.abs(diff + 0.5) - 1.5) * 3;
  return v;
}

export interface Ranked { raw: RawMove; equity: number }

function rackLeave(rack: string[], m: RawMove): string[] {
  return takeFromRack(rack, m.sq.map((_, i) => (m.b[i] ? BLANK : String.fromCharCode(65 + m.l[i])))) ?? [];
}

/** Score-plus-leave ranking used by the top bot and the hint engine. Keeps the `keep` best. */
export function rankMoves(s: CrState, seat: number, lex: Lexicon, leaveW: number, keep: number, filter?: (m: RawMove) => boolean): Ranked[] {
  const rack = s.racks[seat];
  const bagLeft = s.bag.length;
  const top: Ranked[] = [];
  const endgame = bagLeft === 0;
  const unseen = endgame ? unseenFor(s, seat) : [];
  const oppRack = unseen.reduce((a, t) => a + (VALUES[t] ?? 0), 0);
  generate(s.board, rack, lex, (m) => {
    if (filter && !filter(m)) return;
    let eq = m.score;
    if (leaveW) {
      const lv = rackLeave(rack, m);
      if (endgame) {
        // going out wins the opponent's rack and ends their chances; stuck tiles cost double
        eq += lv.length === 0 ? 2 * oppRack : -2 * lv.reduce((a, t) => a + (VALUES[t] ?? 0), 0) - 6;
      } else {
        const w = bagLeft < RACK ? 0.4 : 1;
        eq += leaveW * w * leaveValue(lv);
      }
    }
    if (top.length < keep || eq > top[top.length - 1].equity) {
      const r = { raw: copyRaw(m), equity: eq };
      let i = top.length;
      while (i > 0 && top[i - 1].equity < eq) i--;
      top.splice(i, 0, r);
      if (top.length > keep) top.pop();
    }
  });
  return top;
}

/** Words formed by a raw move. */
export function wordsOf(board: string[], m: RawMove): string[] {
  return analysePlay(board, toPlacements(m)).words.map((w) => w.word);
}

/** Best tiles to throw back: keep the subset with the best leave (at most 3 kept). */
export function chooseExchange(rack: string[]): { tiles: string[]; keepValue: number } {
  let best: string[] = [], bestV = -Infinity;
  const n = rack.length;
  for (let mask = 0; mask < 1 << n; mask++) {
    let bits = 0;
    for (let k = mask; k; k &= k - 1) bits++;
    if (bits > 3) continue;
    const keep = rack.filter((_, i) => mask & (1 << i));
    const v = leaveValue(keep);
    if (v > bestV) { bestV = v; best = keep; }
  }
  const tiles = takeFromRack(rack, best)!;
  return { tiles, keepValue: bestV };
}

/** Pick a move for a level. `s` should be the bot's own view. */
export function chooseMove(s: CrState, level: CrLevel, lex: Lexicon, rng: () => number): CrMove {
  const cfg = CFG[level];
  const seat = s.turn;
  const rack = s.racks[seat];
  const knows = (w: string) => { const t = lex.tier(w); return t >= 0 && t <= cfg.tier && t !== TIER_BLOCKED; };
  const seesBingo = rng() < cfg.bingoSight;
  const filter = (m: RawMove) => (seesBingo || m.sq.length < RACK);

  if (level === 'dankworth' || level === 'fennimore') {
    const ranked = rankMoves(s, seat, lex, cfg.leave, 12, filter).filter((r) => wordsOf(s.board, r.raw).every(knows));
    let pick = ranked[0];
    if (pick && cfg.spread && ranked.length > 1 && rng() < 0.35) pick = ranked[1];
    if (cfg.exchanges && s.bag.length >= RACK) {
      const ex = chooseExchange(rack);
      // swapping scores nothing but buys a better rack; it beats a weak play with a poor leave
      const exEq = ex.keepValue + 4;
      if (!pick || pick.equity < exEq - 2) return { kind: 'exchange', tiles: ex.tiles };
    }
    if (pick) return { kind: 'place', tiles: toPlacements(pick.raw) };
    return passOrSwap(s);
  }

  // weaker staff: collect plays they would think of, ranked by score
  const all: RawMove[] = [];
  generate(s.board, rack, lex, (m) => {
    if (!filter(m)) return;
    all.push(copyRaw(m));
  });
  all.sort((a, b) => b.score - a.score);
  const ok = (m: RawMove) => {
    const ws = wordsOf(s.board, m);
    return ws.every((w) => w.length <= cfg.maxLen && knows(w));
  };
  // aim somewhere in the list; walk outwards until a word they know turns up
  const n = all.length;
  if (n) {
    const target = Math.min(n - 1, Math.max(0, Math.floor((cfg.aim + (rng() * 2 - 1) * cfg.spread) * n)));
    for (let d = 0; d < n; d++) {
      for (const k of [target + d, target - d]) {
        if (k < 0 || k >= n || (d === 0 && k !== target)) continue;
        if (ok(all[k])) return { kind: 'place', tiles: toPlacements(all[k]) };
      }
      if (d > 4000) break; // enough searching; nothing familiar
    }
  }
  return passOrSwap(s);
}

function passOrSwap(s: CrState): CrMove {
  const rack = s.racks[s.turn];
  if (s.bag.length >= RACK) {
    const ex = chooseExchange(rack);
    if (ex.tiles.length) return { kind: 'exchange', tiles: ex.tiles };
  }
  return { kind: 'pass' };
}

// ---------- hints that explain ----------
export interface CrHint {
  move: CrMove;
  text: string;
  /** words and score, for the UI */
  words: string[];
  score: number;
}

const list = (xs: string[]) => (xs.length <= 1 ? xs.join('') : `${xs.slice(0, -1).join(', ')} and ${xs[xs.length - 1]}`);

export function suggest(s: CrState, lex: Lexicon): CrHint {
  const seat = s.turn;
  const rack = s.racks[seat];
  const ranked = rankMoves(s, seat, lex, 1, 8, undefined).filter((r) => wordsOf(s.board, r.raw).every((w) => lex.tier(w) !== TIER_BLOCKED));
  const bestScore = ranked.reduce((a, r) => Math.max(a, r.raw.score), 0);
  if (!ranked.length || (s.bag.length >= RACK && ranked[0].equity < chooseExchange(rack).keepValue + 2)) {
    if (s.bag.length >= RACK) {
      const ex = chooseExchange(rack);
      const keep = takeFromRack(rack, ex.tiles)!;
      return { move: { kind: 'exchange', tiles: ex.tiles }, words: [], score: 0, text: ranked.length
        ? `Exchange ${list(ex.tiles)}${keep.length ? `, keeping ${list(keep)}` : ''}. The best play scores only ${bestScore} and leaves a dreadful rack.`
        : `There is no word to play. Exchange ${list(ex.tiles)} and hope for better. I always do.` };
    }
    return { move: { kind: 'pass' }, words: [], score: 0, text: 'No word fits and the bag is too low to exchange. You must pass. Character-building.' };
  }
  const r = ranked[0];
  const tiles = toPlacements(r.raw);
  const a = analysePlay(s.board, tiles);
  const main = a.words.find((w) => w.main) ?? a.words[0];
  const first = main.squares[0];
  const where = `${a.dir === 'down' ? 'down' : 'across'} from ${sqName(first)}`;
  const leave = takeFromRack(rack, rackLettersOf(tiles))!;
  const why: string[] = [];
  if (a.bingo) why.push('it uses all seven tiles, worth 50 extra');
  const prem = (p: string) => tiles.some((t) => premiumAt(t.sq) === p);
  if (prem('TW')) why.push('it reaches a triple word square');
  else if (prem('DW')) why.push('it sits on a double word square');
  const heavy = tiles.find((t) => !t.blank && VALUES[t.letter] >= 4 && (premiumAt(t.sq) === 'TL' || premiumAt(t.sq) === 'DL'));
  if (heavy) why.push(`the ${heavy.letter} lands on a ${premiumAt(heavy.sq) === 'TL' ? 'triple' : 'double'} letter`);
  if (a.words.length > 1) why.push(`it makes ${a.words.length} words at once`);
  if (s.bag.length && leave.length && leaveValue(leave) > 4) why.push(`it keeps ${list(leave)}, a promising rack`);
  else if (s.bag.length && r.raw.score < bestScore) why.push(`it scores less than the top play (${bestScore}) but leaves a far better rack`);
  if (!s.bag.length && !leave.length) why.push('it goes out and ends the game');
  const blanks = tiles.filter((t) => t.blank).map((t) => t.letter);
  const blankNote = blanks.length ? ` Use the blank as ${list(blanks)}.` : '';
  const body = why.length ? ` Why: ${list(why)}.` : '';
  return { move: { kind: 'place', tiles }, words: a.words.map((w) => w.word), score: a.score, text: `Play ${main.word} ${where} for ${a.score}.${blankNote}${body}` };
}

const premiumAt = (sq: number) => PREMIUM[sq];
export type { Placement };
