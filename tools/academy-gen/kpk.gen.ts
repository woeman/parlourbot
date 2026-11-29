import { it } from 'vitest';
import { Position } from '/home/claude/parlourbot/src/games/chess/engine';
import { probe, kpkBestMove } from '/home/claude/parlourbot/src/games/chess/academy/kpk';
it('kpk', () => {
  let t = Date.now();
  for (const f of ['4k3/4P3/4K3/8/8/8/8/8 w - - 0 1','4k3/4P3/4K3/8/8/8/8/8 b - - 0 1','k7/8/8/8/8/8/P7/K7 w - - 0 1','4k3/8/4K3/4P3/8/8/8/8 w - - 0 1','4k3/8/4K3/4P3/8/8/8/8 b - - 0 1',
  '8/8/8/8/8/4k3/4p3/4K3 w - - 0 1', '8/4k3/8/4K3/4P3/8/8/8 w - - 0 1','8/4k3/8/4K3/4P3/8/8/8 b - - 0 1', '8/8/4k3/8/4K3/4P3/8/8 w - - 0 1','8/8/4k3/8/4K3/4P3/8/8 b - - 0 1']) {
    console.log(f, JSON.stringify(probe(Position.fromFen(f))), Date.now()-t); t=Date.now();
  }
});
