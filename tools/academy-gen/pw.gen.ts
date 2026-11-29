import { it } from 'vitest';
import { pawnStart, pawnSolve, pawnWinningMoves, moveName } from '/home/claude/parlourbot/src/games/chess/academy/pawnwar';
it('pw', () => {
  const L: [string[], string[]][] = [
    [['e2'], ['d7']], [['b2'],['g7']], [['c4','d4'],['d6']], [['e2','f2'],['e7']], [['a2','b2'],['g7','h7']],
    [['c2','d2','e2'],['c7','d7','e7']], [['a5','b5','c5'],['a7','b7','c7']], [['f5','g5','h5'],['f7','g7','h7']],
    [['b4','c4','g2'],['b6','c6','g7']], [['a2','b2','c2','d2'],['a7','b7','c7','d7']], [['e4','d4'],['e5','c7']], [['a2','c2','e2','g2'],['b7','d7','f7','h7']],
  ];
  for (const [w,b] of L) { const t=Date.now(); const st=pawnStart(w,b); const v=pawnSolve(st); console.log(w.join(','), b.join(','), v, v===1?pawnWinningMoves(st).map(moveName).join(' '):'', Date.now()-t); }
});
