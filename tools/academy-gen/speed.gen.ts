import { it } from 'vitest';
import { solveMate } from '/home/claude/parlourbot/src/games/chess/bot';
it('speed', () => {
  for (const [f,n] of [['r1bqkb1r/pppp1ppp/2n2n2/4p2Q/2B1P3/8/PPPP1PPP/RNB1K1NR w KQkq - 4 4',1],['6k1/5ppp/8/8/8/8/5PPP/3R2K1 w - - 0 1',1],['2r3k1/5ppp/8/8/8/8/5PPP/1Q1R2K1 w - - 0 1',2], ['k7/8/2K5/8/8/8/8/7R w - - 0 1', 3]] as [string,number][]) {
    const t=Date.now(); const r=solveMate(f,n,{exact:true}); console.log(n, Date.now()-t, JSON.stringify(r));
  }
});
