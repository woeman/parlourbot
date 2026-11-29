import { it } from 'vitest';
// @ts-ignore node types are not part of the app build
import { appendFileSync } from 'node:fs';
import { mulberry32 } from '@/core/rng';
import * as R from '../reversi/engine';
import * as RB from '../reversi/bot';
import * as M from '../mancala/engine';
import * as MB from '../mancala/bot';
import * as N from './engine';
import * as NB from './bot';
const env = (globalThis as any).process.env;
const log = (...a: unknown[]) => appendFileSync(env.OUT ?? '/dev/null', a.join(' ') + '\n');
const L = ['pip', 'thimble', 'crowe', 'vicar', 'oracle'] as const;
it.skipIf(!env.BENCH)('ladder', () => {
  const games = Number(env.N ?? 8);
  const which = env.GAME;
  for (let i = 0; i < 4; i++) {
    const strong = L[i + 1], weak = L[i];
    let score = 0;
    for (let g = 0; g < games; g++) {
      const rng = mulberry32(1000 + g * 7 + i);
      const sf = g % 2 === 0;
      const lv = (seat: number) => ((seat === 0) === sf ? strong : weak);
      let r: number;
      if (which === 'mancala') {
        let s = M.init({ seeds: 4 });
        while (!s.over) s = M.apply(s, { pit: MB.chooseMove(s, lv(s.turn), rng) });
        r = M.winner(s);
      } else if (which === 'morris') {
        let s = N.init();
        let n = 0;
        while (s.result === -1 && n++ < 300) s = N.apply(s, NB.chooseMove(s, lv(s.turn), rng));
        r = s.result === -1 ? 2 : s.result;
      } else {
        let s = R.newGame();
        for (let k = 0; k < 2; k++) { const ms = R.legalMoves(s); s = R.apply(s, ms[Math.floor(rng() * ms.length)]); }
        while (!s.over) s = R.apply(s, { sq: RB.chooseMove(s, lv(s.turn), rng) });
        r = R.winner(s);
      }
      if (r === 2) score += 0.5; else if ((r === 0) === sf) score += 1;
    }
    log(which, strong, 'vs', weak, score, '/', games);
  }
}, 3600000);
