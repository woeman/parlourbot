/**
 * Rating calibration (slow; skipped unless CHESS_CALIBRATE=1).
 *   CHESS_CALIBRATE=1 CHESS_PAIR=lady,colonel CHESS_GAMES=12 npx vitest run src/games/chess/calibrate.test.ts
 * Prints the score and the Elo gap implied by the logistic formula. See RULES.md for results.
 */
import { describe, expect, it } from 'vitest';
import { playMatchGame, eloDiff } from './sim';

const on = !!process.env.CHESS_CALIBRATE;
const pair = (process.env.CHESS_PAIR ?? 'maud,pip').split(',');
const games = parseInt(process.env.CHESS_GAMES ?? '10', 10);

describe.skipIf(!on)('calibration', () => {
  it(`${pair[0]} vs ${pair[1]}`, async () => {
    let s = 0;
    for (let i = 0; i < games; i++) s += playMatchGame(pair[0], pair[1], i % 2 === 0, 5000 + i);
    const line = `CALIBRATION ${pair[0]} vs ${pair[1]}: ${s}/${games} = ${(100 * s / games).toFixed(0)}%, Elo gap ~${Math.round(eloDiff(s / games, games))}`;
    console.log(line);
    if (process.env.CHESS_OUT) {
      const fsName = 'node:fs'; // untyped dynamic import: the app's tsconfig has no Node types
      const fs = await import(/* @vite-ignore */ fsName);
      fs.appendFileSync(process.env.CHESS_OUT, line + '\n');
    }
    expect(s).toBeGreaterThanOrEqual(0);
  }, 3_600_000);
});
