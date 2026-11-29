/**
 * Rating calibration (slow; skipped unless CHESS_CALIBRATE=1).
 *   CHESS_CALIBRATE=1 CHESS_PAIR=lady,colonel CHESS_GAMES=12 npx vitest run src/games/chess/calibrate.test.ts
 * Add CHESS_VARIANT=atomic (or chess960, king-of-the-hill, three-check, horde) for a variant ladder.
 * Prints the score and the Elo gap implied by the logistic formula. See RULES.md for results.
 */
import { describe, expect, it } from 'vitest';
import { playMatchGame, eloDiff } from './sim';
import { variantStartFen, type Variant } from './engine';

const on = !!process.env.CHESS_CALIBRATE;
const pair = (process.env.CHESS_PAIR ?? 'maud,pip').split(',');
const games = parseInt(process.env.CHESS_GAMES ?? '10', 10);
const variant = (process.env.CHESS_VARIANT ?? 'standard') as Variant;

describe.skipIf(!on)('calibration', () => {
  it(`${pair[0]} vs ${pair[1]}`, async () => {
    let s = 0;
    for (let i = 0; i < games; i++) s += playMatchGame(pair[0], pair[1], i % 2 === 0, 5000 + i, 300, variant === 'standard' ? undefined : variantStartFen(variant, 37 * i + 11));
    const line = `CALIBRATION ${variant} ${pair[0]} vs ${pair[1]}: ${s}/${games} = ${(100 * s / games).toFixed(0)}%, Elo gap ~${Math.round(eloDiff(s / games, games))}`;
    console.log(line);
    if (process.env.CHESS_OUT) {
      const fsName = 'node:fs'; // untyped dynamic import: the app's tsconfig has no Node types
      const fs = await import(/* @vite-ignore */ fsName);
      fs.appendFileSync(process.env.CHESS_OUT, line + '\n');
    }
    expect(s).toBeGreaterThanOrEqual(0);
  }, 3_600_000);
});
