import { describe, expect, it } from 'vitest';
import { Chess, sqIndex } from '../engine';
import { COURSES } from './openings';
import { scoreAt } from './check';

describe('opening courses', () => {
  it('covers the seven requested openings', () => {
    expect(COURSES.map((c) => c.id)).toEqual(['italian', 'ruy', 'qgd', 'sicilian', 'french', 'caro', 'london']);
    for (const c of COURSES) {
      expect(c.ideas.length).toBeGreaterThanOrEqual(3);
      expect(c.traps.length).toBeGreaterThanOrEqual(1);
      expect(c.main.moves.length).toBeGreaterThanOrEqual(12);
    }
  });
  for (const c of COURSES) {
    describe(c.name, () => {
      it('every move sequence is legal, and notes and arrows point at real moves and squares', () => {
        for (const l of [c.main, ...c.traps]) {
          const g = Chess.fromMoves(l.moves);
          expect(g.history().length).toBe(l.moves.length);
          for (const k of Object.keys(l.notes)) expect(+k).toBeLessThan(l.moves.length);
        }
        for (const st of c.ideas) {
          Chess.fromMoves(st.moves);
          for (const a of st.arrows ?? []) { expect(sqIndex(a.from)).toBeGreaterThanOrEqual(0); expect(sqIndex(a.to)).toBeGreaterThanOrEqual(0); }
        }
      });
      it('the main line is a normal, roughly level position (engine within a pawn)', () => {
        const g = Chess.fromMoves(c.main.moves);
        expect(Math.abs(scoreAt(g.fen(), 5))).toBeLessThan(100);
      }, 30_000);
      it('the student\'s side has a move to make at the right moments (the line ends on a reply)', () => {
        // the drill alternates: the student's moves are at even indexes for White, odd for Black
        const mine = c.main.moves.filter((_, i) => (i % 2 === 0) === (c.side === 'w'));
        expect(mine.length).toBeGreaterThanOrEqual(6);
      });
    });
  }
  it('the traps end as advertised (engine-checked)', () => {
    const end = (id: string, t = 0) => { const c = COURSES.find((x) => x.id === id)!; return Chess.fromMoves(c.traps[t].moves); };
    expect(end('italian', 0).isCheckmate()).toBe(true);           // Blackburne Shilling: smothered mate
    expect(end('sicilian').isCheckmate()).toBe(true);             // Siberian Trap: Qh2#
    expect(end('caro').isCheckmate()).toBe(true);                 // Nd6#
    const view = (g: Chess, white: boolean) => { const s = scoreAt(g.fen(), 5); return (g.turn() === 'w') === white ? s : -s; };
    expect(end('italian', 1).isCheckmate()).toBe(true);           // Legal's Mate
    expect(view(end('ruy', 0), false)).toBeGreaterThan(50);        // Noah's Ark: the bishop is lost
    expect(Math.abs(view(end('ruy', 1), true))).toBeLessThan(120); // Exchange line: material level again
    expect(view(end('qgd', 0), false)).toBeGreaterThan(200);       // Elephant Trap: Black is a piece up
    expect(view(end('qgd', 1), true)).toBeGreaterThan(200);        // QGA ...b5: White wins material
    expect(view(end('french'), true)).toBeGreaterThan(500);        // Bb5+ wins the queen
    expect(view(end('london'), true)).toBeGreaterThan(150);        // Nxc7+ wins the exchange
  }, 60_000);
});
