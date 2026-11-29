/**
 * Go opponents. Every level is the same Monte Carlo tree search (see mcts.ts); they differ by
 * how many playouts they may run and how often they blunder on purpose.
 */
import { FastBoard, PASS } from './fast';
import { search } from './mcts';
import { estimateDead, koPoint, scoreArea, tryPlay, type GoMove, type GoState } from './engine';

export type GoLevel = 'pip' | 'novice' | 'club' | 'master';
export const LEVELS: GoLevel[] = ['pip', 'novice', 'club', 'master'];

interface Cfg { playouts: number; mistake: number; timeMs: number; resign: boolean }
export const CFG: Record<GoLevel, Cfg> = {
  pip: { playouts: 40, mistake: 0.35, timeMs: 1500, resign: false },
  novice: { playouts: 300, mistake: 0.1, timeMs: 2500, resign: false },
  club: { playouts: 2500, mistake: 0, timeMs: 4000, resign: false },
  master: { playouts: 12000, mistake: 0, timeMs: 6000, resign: true },
};

export function rootBoard(s: GoState): { fb: FastBoard; banned: Set<number> } {
  const fb = FastBoard.from(s.size, s.board, s.toPlay, koPoint(s));
  const last = s.moves[s.moves.length - 1];
  fb.last = last && last.p >= 0 ? fb.fi(last.p) : PASS;
  fb.passes = s.passes;
  const banned = new Set<number>();
  for (let i = 0; i < s.board.length; i++) {
    if (s.board[i]) continue;
    const r = tryPlay(s, i);
    if ('error' in r && r.error === 'superko') banned.add(fb.fi(i));
  }
  return { fb, banned };
}

/** Area score margin for `colour` (positive = ahead) after the auto dead-stone estimate. */
export function estimateMargin(s: GoState, colour: 1 | 2): number {
  const dead = estimateDead(s.board, s.size, (s.seed ^ 0x5eed) >>> 0, s.size <= 9 ? 200 : 140);
  const sc = scoreArea(s.board, s.size, dead, s.komi);
  return colour === 1 ? sc.black - sc.white : sc.white - sc.black;
}

export interface Analysis {
  /** engine index, -1 = pass */
  best: number;
  winrate: number;
  top: { p: number; visits: number; winrate: number }[];
  playouts: number;
  ownership: number[];
}

export function analyse(s: GoState, playouts: number, rng: () => number, timeMs?: number): Analysis {
  const { fb, banned } = rootBoard(s);
  const r = search(fb, { playouts, komi: s.komi, rng, banned, timeLimitMs: timeMs });
  const toE = (p: number) => (p === PASS ? -1 : fb.ei(p));
  return {
    best: toE(r.best), winrate: r.winrate, playouts: r.playouts, ownership: r.ownership,
    top: r.stats.slice(0, 5).map((t) => ({ p: toE(t.move), visits: t.visits, winrate: t.winrate })),
  };
}

export function chooseMove(s: GoState, seat: number, level: GoLevel, rng: () => number): GoMove {
  if (s.phase === 'scoring') {
    // Agree when the marking is no worse for us than our own estimate; otherwise ask to play on.
    const colour = (seat + 1) as 1 | 2;
    const sc = scoreArea(s.board, s.size, s.dead, s.komi);
    const theirs = colour === 1 ? sc.black - sc.white : sc.white - sc.black;
    const ours = estimateMargin(s, colour);
    return theirs >= ours - 0.5 ? { t: 'accept' } : { t: 'resume' };
  }
  const cfg = CFG[level];
  const colour = s.toPlay;
  const oppPassed = s.moves.length > 0 && s.moves[s.moves.length - 1].p < 0;
  const a = analyse(s, cfg.playouts, rng, cfg.timeMs);
  if (a.best < 0) return { t: 'pass' };
  if (oppPassed) {
    const margin = estimateMargin(s, colour);
    if (margin > 0 || a.winrate < 0.2) return { t: 'pass' };
  }
  if (cfg.resign && a.winrate < 0.015 && a.playouts > 4000 && s.moves.length > s.size * s.size * 0.5) return { t: 'resign', seat };
  // the end of the game: nothing useful left (every move is inside settled territory) -> pass
  if (s.moves.length > s.size * s.size * 0.6 && a.winrate > 0.9 && isSettled(s, a)) return { t: 'pass' };
  if (cfg.mistake && rng() < cfg.mistake) {
    const { fb, banned } = rootBoard(s);
    const cands: number[] = [];
    for (let i = 0; i < fb.nEmpty; i++) {
      const p = fb.empties[i];
      if (banned.has(p) || !fb.isLegal(p, colour) || fb.isEyeish(p, colour) || fb.selfAtari(p, colour) > 1) continue;
      cands.push(p);
    }
    if (cands.length) return { t: 'play', p: fb.ei(cands[Math.floor(rng() * cands.length)]) };
  }
  if (level === 'pip' || level === 'novice') {
    // pick among the better-visited moves, weighted, so the weaker players vary their play
    const top = a.top.filter((t) => t.p >= 0);
    const wsum = top.reduce((x, t) => x + t.visits * t.visits, 0);
    if (wsum > 0) {
      let r = rng() * wsum;
      for (const t of top) { r -= t.visits * t.visits; if (r <= 0) return { t: 'play', p: t.p }; }
    }
  }
  return { t: 'play', p: a.best };
}

/** Every empty point is owned firmly by one side (so further moves change nothing). */
function isSettled(s: GoState, a: Analysis): boolean {
  for (let i = 0; i < s.board.length; i++) if (Math.abs(a.ownership[i]) < 0.8) return false;
  return true;
}
