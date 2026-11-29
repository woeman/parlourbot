import { it } from 'vitest';
import { Chess } from '/home/claude/parlourbot/src/games/chess/engine';
import { scoreAt } from '/home/claude/parlourbot/src/games/chess/academy/check';
it('fl', () => {
  for (const l of ['e4 e5 Nf3 Nc6 Bc4 Nf6 Ng5 d5 exd5 Nxd5 Nxf7 Kxf7 Qf3+ Ke6 Nc3', 'e4 e5 Nf3 d6 Bc4 Bg4 Nc3 g6 Nxe5 Bxd1 Bxf7+ Ke7 Nd5#', 'e4 e5 Nf3 Nc6 Bc4 Nf6 Ng5 d5 exd5 Nxd5 d4']) {
    const c = Chess.fromMoves(l.split(' ')); console.log(l, c.turn(), c.isCheckmate() ? 'MATE' : scoreAt(c.fen(), 8));
  }
});
