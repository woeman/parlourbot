import type { DifficultyId, KakuroPuzzle } from './engine';
import { randomSeed } from '@/core/rng';

let worker: Worker | null = null;
let broken = false;
let nextId = 1;
const pending = new Map<number, { resolve: (p: KakuroPuzzle) => void; reject: (e: unknown) => void }>();
/** one puzzle drawn up ahead of time per difficulty, so "New puzzle" is instant */
const ahead = new Map<DifficultyId, Promise<KakuroPuzzle>>();

function getWorker(): Worker | null {
  if (broken || typeof Worker === 'undefined') return null;
  if (worker) return worker;
  try {
    worker = new Worker(new URL('./worker.ts', import.meta.url), { type: 'module' });
    worker.onmessage = (e) => {
      const { id, puzzle, error } = e.data;
      const p = pending.get(id);
      if (!p) return;
      pending.delete(id);
      if (error) p.reject(error);
      else p.resolve(puzzle);
    };
    worker.onerror = () => {
      broken = true;
      worker = null;
      pending.forEach((p) => p.reject('worker failed'));
      pending.clear();
    };
  } catch {
    broken = true;
    return null;
  }
  return worker;
}

function make(difficulty: DifficultyId, seed: number): Promise<KakuroPuzzle> {
  const w = getWorker();
  const sync = () => import('./engine').then((e) => e.generate(difficulty, seed));
  if (!w) return sync();
  return new Promise<KakuroPuzzle>((resolve, reject) => {
    const id = nextId++;
    pending.set(id, { resolve, reject });
    w.postMessage({ id, difficulty, seed });
  }).catch(sync);
}

/** A fresh puzzle (uses one drawn up ahead if there is one), then quietly draws up the next. */
export function freshPuzzle(difficulty: DifficultyId): Promise<KakuroPuzzle> {
  const p = ahead.get(difficulty) ?? make(difficulty, randomSeed());
  ahead.delete(difficulty);
  p.then(() => ahead.set(difficulty, make(difficulty, randomSeed()))).catch(() => {});
  return p;
}

/** A puzzle from a fixed seed (today's daily): the same for everyone. */
export function seededPuzzle(difficulty: DifficultyId, seed: number): Promise<KakuroPuzzle> {
  return make(difficulty, seed);
}
