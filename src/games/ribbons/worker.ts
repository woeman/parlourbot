/// <reference lib="webworker" />
import { generate, type DifficultyId } from './engine';

self.onmessage = (e: MessageEvent<{ id: number; difficulty: DifficultyId; seed: number }>) => {
  const { id, difficulty, seed } = e.data;
  const puzzle = generate(difficulty, seed);
  (self as unknown as Worker).postMessage({ id, puzzle });
};
