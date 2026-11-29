/**
 * Four in a Row opponents. Every level sees the full (open) board.
 * The top level solves the position exactly when it can within its time budget,
 * and otherwise searches deeply with a threat-counting evaluation.
 */
import { COLS, ROWS, canPlay, apply, height, type FourState } from './engine';
import { Pos, Solver, Abort, heuristicScores, WIN } from './solver';

export type FourLevel = 'pip' | 'thimble' | 'crowe' | 'vicar' | 'oracle';
export const LEVEL_IDS: FourLevel[] = ['pip', 'thimble', 'crowe', 'vicar', 'oracle'];

interface LevelCfg { depth: number; mistake: number; timeMs: number; exact: boolean; missWin: number; missBlock: number }
const CFG: Record<FourLevel, LevelCfg> = {
  // a child can beat Pip: shallow, often random, sometimes misses a win or a block
  pip: { depth: 1, mistake: 0.45, timeMs: 0, exact: false, missWin: 0.35, missBlock: 0.5 },
  thimble: { depth: 3, mistake: 0.18, timeMs: 0, exact: false, missWin: 0.05, missBlock: 0.2 },
  crowe: { depth: 6, mistake: 0.06, timeMs: 0, exact: false, missWin: 0, missBlock: 0 },
  vicar: { depth: 10, mistake: 0, timeMs: 500, exact: false, missWin: 0, missBlock: 0 },
  oracle: { depth: 42, mistake: 0, timeMs: 900, exact: true, missWin: 0, missBlock: 0 },
};

const CENTRE_PREF = [0, 1, 2, 3, 2, 1, 0];

let solver: Solver | null = null;
function getSolver(): Solver {
  return (solver ??= new Solver(20));
}

/** Columns that win immediately for the side to move. */
export function winningCols(s: FourState): number[] {
  const P = Pos.fromState(s);
  const out: number[] = [];
  for (let c = 0; c < COLS; c++) if (P.canPlay(c) && P.isWinningMove(c)) out.push(c);
  return out;
}
/** Columns where the opponent would win next move (i.e. that we must block). */
export function threatCols(s: FourState): number[] {
  const out: number[] = [];
  for (let c = 0; c < COLS; c++) {
    if (!canPlay(s, c)) continue;
    const r = height(s, c);
    const opp = 2 - (s.moves.length % 2);
    const cells = s.cells.slice();
    cells[c * ROWS + r] = opp;
    if (fourAt(cells, c, r, opp)) out.push(c);
  }
  return out;
}
function fourAt(cells: number[], c: number, r: number, v: number): boolean {
  for (const [dc, dr] of [[1, 0], [0, 1], [1, 1], [1, -1]]) {
    let n = 1;
    for (const sg of [1, -1]) {
      let cc = c + dc * sg, rr = r + dr * sg;
      while (cc >= 0 && cc < COLS && rr >= 0 && rr < ROWS && cells[cc * ROWS + rr] === v) { n++; cc += dc * sg; rr += dr * sg; }
    }
    if (n >= 4) return true;
  }
  return false;
}

export interface Analysis {
  /** score per column from the mover's view (null = full). Exact scores are small ints; heuristic ones are large. */
  scores: (number | null)[];
  exact: boolean;
  depth: number;
}

/** Search the position: exact if the budget allows, otherwise iterative-deepening heuristic. */
export function analyse(s: FourState, depth: number, timeMs: number, tryExact: boolean): Analysis {
  const P = Pos.fromState(s);
  const t0 = Date.now();
  if (tryExact) {
    const sv = getSolver();
    sv.nodes = 0;
    sv.deadline = t0 + timeMs * 0.6;
    try {
      const scores = sv.analyse(P);
      return { scores, exact: true, depth: 42 - s.moves.length };
    } catch (e) {
      if (!(e instanceof Abort)) throw e;
    } finally {
      sv.deadline = Infinity;
    }
  }
  if (!timeMs) return { scores: heuristicScores(P, depth), exact: false, depth };
  const deadline = Date.now() + Math.max(50, timeMs - (Date.now() - t0));
  let best: (number | null)[] = heuristicScores(P, 2);
  let d = 2;
  for (let dd = 4; dd <= Math.min(depth, 42 - s.moves.length); dd += 2) {
    try {
      best = heuristicScores(P, dd, deadline);
      d = dd;
      if (best.some((x) => x != null && Math.abs(x) >= WIN)) {
        // decided: a forced win (or every move loses) has been seen
        if (best.some((x) => x != null && x >= WIN) || best.every((x) => x == null || x <= -WIN)) break;
      }
    } catch (e) {
      if (!(e instanceof Abort)) throw e;
      break;
    }
  }
  return { scores: best, exact: false, depth: d };
}

function bestCols(scores: (number | null)[]): number[] {
  let m = -Infinity;
  for (const x of scores) if (x != null && x > m) m = x;
  return scores.map((x, c) => (x === m ? c : -1)).filter((c) => c >= 0);
}

function pickCentre(cols: number[], rng: () => number): number {
  let m = -1;
  for (const c of cols) m = Math.max(m, CENTRE_PREF[c]);
  const top = cols.filter((c) => CENTRE_PREF[c] === m);
  return top[Math.floor(rng() * top.length)];
}

export function chooseMove(s: FourState, level: FourLevel, rng: () => number): number {
  const cfg = CFG[level] ?? CFG.crowe;
  const legal: number[] = [];
  for (let c = 0; c < COLS; c++) if (canPlay(s, c)) legal.push(c);
  if (legal.length === 1) return legal[0];
  // the opening move: the centre is best (and solved to be a first-player win)
  if (s.moves.length === 0 && cfg.depth >= 6) return 3;

  const wins = winningCols(s);
  if (wins.length && rng() >= cfg.missWin) return wins[0];
  const threats = threatCols(s);
  if (threats.length && rng() >= cfg.missBlock) return threats[0];
  if (rng() < cfg.mistake) {
    // a human-looking slip: any legal column, mildly drawn to the middle
    const w = legal.map((c) => 1 + CENTRE_PREF[c]);
    let r = rng() * w.reduce((a, b) => a + b, 0);
    for (let i = 0; i < legal.length; i++) { r -= w[i]; if (r <= 0) return legal[i]; }
    return legal[legal.length - 1];
  }
  const a = analyse(s, cfg.depth, cfg.timeMs, cfg.exact);
  return pickCentre(bestCols(a.scores), rng);
}

// ---------------- hints ----------------

export type HintReason = 'win' | 'block' | 'double' | 'avoid' | 'forced-win' | 'centre' | 'build' | 'lost' | 'only';
export interface Hint { col: number; reason: HintReason; avoid?: number }

/** Best column for the side to move, with a plain-English reason. */
export function suggest(s: FourState, timeMs = 700): Hint {
  const legal: number[] = [];
  for (let c = 0; c < COLS; c++) if (canPlay(s, c)) legal.push(c);
  if (legal.length === 1) return { col: legal[0], reason: 'only' };
  const wins = winningCols(s);
  if (wins.length) return { col: wins[0], reason: 'win' };
  const threats = threatCols(s);
  if (threats.length) return { col: threats[0], reason: threats.length > 1 ? 'lost' : 'block' };
  if (s.moves.length === 0) return { col: 3, reason: 'centre' };
  const a = analyse(s, 12, timeMs, true);
  const col = pickCentre(bestCols(a.scores), () => 0.5);
  const best = a.scores[col]!;
  // does it create two immediate threats for next turn?
  const after = apply(s, { col });
  const myWinsNext = countOwnThreats(after);
  // a tempting column that loses at once (gives them a square on top)?
  let avoid: number | undefined;
  for (const c of legal) {
    if (c === col || !canPlay(s, c)) continue;
    const t = apply(s, { col: c });
    if (t.result === -1 && winningCols(t).length) { avoid = c; break; }
  }
  if (myWinsNext >= 2) return { col, reason: 'double' };
  if ((a.exact && best > 0) || (!a.exact && best >= WIN)) return { col, reason: 'forced-win', avoid };
  if (avoid != null && CENTRE_PREF[avoid] >= CENTRE_PREF[col]) return { col, reason: 'avoid', avoid };
  if (myWinsNext === 1) return { col, reason: 'build' };
  return { col, reason: col === 3 || CENTRE_PREF[col] >= 2 ? 'centre' : 'build', avoid };
}

/** how many distinct columns the player who just moved could win in, if it were their turn again */
function countOwnThreats(after: FourState): number {
  if (after.result !== -1) return 0;
  const me = 2 - (after.moves.length % 2); // the player who just moved (1 or 2)
  let n = 0;
  for (let c = 0; c < COLS; c++) {
    if (!canPlay(after, c)) continue;
    const r = height(after, c);
    const cells = after.cells.slice();
    cells[c * ROWS + r] = me;
    if (fourAt(cells, c, r, me)) n++;
  }
  return n;
}
