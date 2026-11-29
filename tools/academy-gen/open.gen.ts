import { it } from 'vitest';
import { Chess } from '/home/claude/parlourbot/src/games/chess/engine';
import { COURSES } from '/home/claude/parlourbot/src/games/chess/academy/openings';
import { scoreAt } from '/home/claude/parlourbot/src/games/chess/academy/check';
it('open', () => {
  for (const c of COURSES) for (const l of [c.main, ...c.traps, ...c.ideas.map((x) => ({ name: 'idea', moves: x.moves }))]) {
    try { const ch = Chess.fromMoves(l.moves); const sc = scoreAt(ch.fen(), 7); console.log(c.id, l.name, ch.turn(), sc, ch.isCheckmate()); } catch (e) { console.log('ERR', c.id, l.name, String(e)); }
  }
});
