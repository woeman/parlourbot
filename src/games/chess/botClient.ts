/**
 * Runs the bot in a Web Worker so the board never freezes. Falls back to the main thread
 * (after a short yield) if workers are unavailable.
 *
 *   const choice = await botMove(game, 'colonel');      // BotChoice (uci, score, pv, ...)
 *   const a = await botAnalyse(game, 700);               // best move + line for hints
 *   const yes = await botAcceptsDraw(game, 'b');
 */
import type { ChessGame } from './engine';
import type { BotChoice } from './bot';

type G = Pick<ChessGame, 'startFen' | 'moves'>;
export type BotRequest =
  | { kind: 'move'; game: G; level: string; seed: number; timeMs?: number }
  | { kind: 'analyse'; game: G; timeMs?: number }
  | { kind: 'draw'; game: G; botColor: 'w' | 'b' };

let worker: Worker | null = null;
let broken = false;
let nextId = 1;
const pending = new Map<number, { resolve: (v: unknown) => void; reject: (e: unknown) => void }>();

function getWorker(): Worker | null {
  if (broken || typeof Worker === 'undefined') return null;
  if (worker) return worker;
  try {
    worker = new Worker(new URL('./worker.ts', import.meta.url), { type: 'module' });
    worker.onmessage = (e) => {
      const { id, result, error } = e.data;
      const p = pending.get(id);
      if (!p) return;
      pending.delete(id);
      if (error) p.reject(error); else p.resolve(result);
    };
    worker.onerror = () => {
      broken = true;
      worker = null;
      pending.forEach((p) => p.reject('worker failed'));
      pending.clear();
    };
  } catch {
    broken = true;
  }
  return worker;
}

async function local(req: BotRequest): Promise<unknown> {
  await new Promise((r) => setTimeout(r, 30));
  const bot = await import('./bot');
  const { mulberry32 } = await import('@/core/rng');
  if (req.kind === 'move') return bot.chooseMove(req.game, req.level, mulberry32(req.seed), { timeMs: req.timeMs });
  if (req.kind === 'analyse') return bot.analyse(req.game, { timeMs: req.timeMs });
  return bot.acceptsDraw(req.game, req.botColor);
}

function ask<T>(req: BotRequest): Promise<T> {
  const w = getWorker();
  const plain = { ...req, game: { startFen: req.game.startFen, moves: req.game.moves.slice() } };
  if (!w) return local(plain) as Promise<T>;
  return new Promise<unknown>((resolve, reject) => {
    const id = nextId++;
    pending.set(id, { resolve, reject });
    w.postMessage({ ...plain, id });
  }).catch(() => local(plain)) as Promise<T>;
}

export const botMove = (game: G, level: string, timeMs?: number) =>
  ask<BotChoice>({ kind: 'move', game, level, seed: (Math.random() * 2 ** 32) >>> 0, timeMs });
export const botAnalyse = (game: G, timeMs = 700) => ask<BotChoice>({ kind: 'analyse', game, timeMs });
export const botAcceptsDraw = (game: G, botColor: 'w' | 'b') => ask<boolean>({ kind: 'draw', game, botColor });
