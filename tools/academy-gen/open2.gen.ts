import { it } from 'vitest';
import { Chess } from '/home/claude/parlourbot/src/games/chess/engine';
import { scoreAt, rootScores } from '/home/claude/parlourbot/src/games/chess/academy/check';
it('open2', () => {
  for (const l of [
    'd4 d5 Bf4 c5 e3 Nc6 c3 Qb6 Qb3 c4 Qxb6 axb6 Na3',
    'd4 d5 Bf4 c5 e3 Nc6 c3 Qb6 Qb3 c4 Qxb6 axb6 Na3 b5 Nxb5',
    'd4 d5 Bf4 c5 e3 Qb6 Nc3 Qxb2 Nb5',
    'd4 d5 Bf4 c5 e3 Qb6 Nc3 Qxb2 Bb5+',
    'd4 Nf6 Bf4 d6 e3 Nbd7 Nf3 e5 dxe5 dxe5 Nxe5 Nxe5 Bxe5',
    'd4 d5 Bf4 Nf6 e3 e6 Nf3 Bd6 Bxd6 Qxd6',
    'd4 d5 Bf4 Nf6 e3 c5 c3 Nc6 Nd2 Qb6 Qb3 c4 Qc2 Bf5',
    'd4 d5 Bf4 Nf6 Nc3 Bf5 Nb5 Na6 e3',
    'd4 d5 Bf4 Nf6 Nc3 Bf5 Nb5 Nc6 Nxc7+',
  ]) {
    try { const ch = Chess.fromMoves(l.split(' ')); const r = rootScores(ch.fen(), 7).slice(0, 3); console.log(l, ch.turn(), JSON.stringify(r)); } catch (e) { console.log('ERR', l, String(e)); }
  }
});
