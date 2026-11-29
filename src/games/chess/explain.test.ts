import { describe, expect, it } from 'vitest';
import { ideaOf, describeMove, explainPlayed, threatsAgainst } from './explain';
import { START_FEN } from './engine';

describe('explanations', () => {
  it('names mates, free captures, trades and forks', () => {
    expect(ideaOf('6k1/5ppp/8/8/8/8/8/R5K1 w - - 0 1', 'a1a8')).toMatch(/checkmate/);
    expect(ideaOf('4k3/8/8/3q4/8/8/8/3RK3 w - - 0 1', 'd1d5')).toMatch(/wins the queen on d5 for free/);
    expect(ideaOf('4k3/8/2p5/3n4/8/8/8/3RK3 w - - 0 1', 'd1d5')).toMatch(/takes the knight/);
    // knight fork of king and rook
    expect(ideaOf('r3k3/8/8/1N6/8/8/8/4K3 w - - 0 1', 'b5c7')).toMatch(/forks the king and the rook on a8/);
  });
  it('spots attacks on undefended pieces and development', () => {
    expect(ideaOf('4k3/8/8/8/1n6/8/8/R3K3 w - - 0 1', 'a1a4')).toMatch(/attacks the undefended knight on b4/);
    expect(ideaOf(START_FEN, 'g1f3')).toMatch(/develops/);
    expect(ideaOf(START_FEN, 'e2e4')).toMatch(/centre/);
    expect(ideaOf('r3k2r/8/8/8/8/8/8/R3K2R w KQkq - 0 1', 'e1g1')).toMatch(/castles/);
  });
  it('describes moves and threats for the viewer', () => {
    expect(describeMove(START_FEN, 'g1f3')).toBe("White's knight went from g1 to f3.");
    expect(describeMove('r3k2r/8/8/8/8/8/8/R3K2R b KQkq - 0 1', 'e8c8')).toBe('Black castled queen-side.');
    expect(threatsAgainst('4k3/8/8/8/Rn6/8/8/4K3 b - - 0 1', 'b')[0]).toMatch(/knight on b4 is attacked and not defended/);
    const t = explainPlayed('4k3/8/8/8/1n6/8/8/R3K3 w - - 0 1', 'a1a4', 'b');
    expect(t).toMatch(/^White's rook went from a1 to a4\. It attacks the undefended knight on b4\. Careful/);
  });
});
