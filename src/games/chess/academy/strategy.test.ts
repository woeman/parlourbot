import { describe, expect, it } from 'vitest';
import { Chess, Position, sqIndex, sqName, isLightSquare } from '../engine';
import { LESSONS, type Property } from './strategy';
import { rootScores } from './check';

/** squares that satisfy a tap property, computed from the position (for the side to move unless noted) */
export function propertySquares(fen: string, prop: Property): string[] {
  const pos = Position.fromFen(fen);
  const at = (f: number, r: number) => (f < 0 || f > 7 || r < 0 || r > 7 ? 0 : pos.sq[r * 8 + f]);
  const out: string[] = [];
  const us = pos.side;
  for (let s = 0; s < 64; s++) {
    const f = s & 7, r = s >> 3, p = pos.sq[s];
    if (prop === 'passed' && p === us) {
      if (Math.abs(p) !== 1) continue;
      let free = true;
      for (let rr = r + us; rr >= 0 && rr <= 7; rr += us) for (const ff of [f - 1, f, f + 1]) if (at(ff, rr) === -us) free = false;
      if (free) out.push(sqName(s));
    }
    if (prop === 'isolated' && Math.abs(p) === 1) {
      let friend = false;
      for (let rr = 0; rr < 8; rr++) for (const ff of [f - 1, f + 1]) if (at(ff, rr) === p) friend = true;
      if (!friend) out.push(sqName(s));
    }
    if (prop === 'outpost' && !p) {
      // in the enemy half, guarded by our pawn, never attackable by an enemy pawn
      const enemyHalf = us === 1 ? r >= 4 && r <= 6 : r >= 1 && r <= 3;
      if (!enemyHalf) continue;
      const guarded = at(f - 1, r - us) === us || at(f + 1, r - us) === us;
      if (!guarded) continue;
      let chased = false;
      for (let rr = r + us; rr >= 0 && rr <= 7; rr += us) for (const ff of [f - 1, f + 1]) if (at(ff, rr) === -us) chased = true;
      if (!chased) out.push(sqName(s));
    }
    if (prop === 'bad-bishop' && Math.abs(p) === 3) {
      let own = 0, other = 0;
      for (let t = 0; t < 64; t++) if (pos.sq[t] === Math.sign(p)) (isLightSquare(t) === isLightSquare(s) ? own++ : other++);
      if (own >= 4 && own > other * 2) out.push(sqName(s));
    }
  }
  return out;
}

describe('strategy lessons', () => {
  it('has the eight lessons', () => {
    expect(LESSONS.map((l) => l.id)).toEqual(['centre', 'development', 'outposts', 'open-files', 'pawns', 'bishops', 'trading', 'king-activity']);
  });
  for (const l of LESSONS) {
    describe(l.name, () => {
      it('every position is legal', () => {
        for (const st of [...l.steps, l.quiz]) {
          expect(() => new Chess(st.fen)).not.toThrow();
          for (const a of st.arrows ?? []) { expect(sqIndex(a.from)).toBeGreaterThanOrEqual(0); expect(sqIndex(a.to)).toBeGreaterThanOrEqual(0); }
        }
      });
      for (const st of [...l.steps, l.quiz].filter((x) => x.task)) {
        const t = st.task!;
        if (t.kind === 'move') {
          it(`move task "${st.text.slice(0, 40)}" accepts only sound, legal moves`, () => {
            const c = new Chess(st.fen);
            for (const u of t.accept) expect(c.find(u), u).not.toBeNull();
            const rs = rootScores(st.fen, 6);
            const best = rs[0].score;
            for (const u of t.accept) {
              const sc = rs.find((x) => x.uci === u)!.score;
              expect(best - sc, `${u} vs best ${rs[0].uci}`).toBeLessThanOrEqual(60);
            }
          });
        } else {
          it(`tap task "${st.text.slice(0, 40)}" matches the ${t.property} property exactly`, () => {
            expect(propertySquares(st.fen, t.property).sort()).toEqual(t.squares.slice().sort());
          });
        }
      }
    });
  }
});
