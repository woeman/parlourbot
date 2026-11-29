import { describe, expect, it } from 'vitest';
import { apply, init, legalMoves, mancalaEngine, winner, type ManState } from './engine';
import { analyse, chooseMove, LEVEL_IDS, suggest, type ManLevel } from './bot';
import { mulberry32 } from '@/core/rng';

const total = (s: ManState) => s.pits.reduce((a, b) => a + b, 0);
const withPits = (pits: number[], turn: 0 | 1 = 0, emptyCapture = false): ManState => ({ ...init({ emptyCapture }), pits, turn });

describe('kalah rules', () => {
  it('sets up 6 houses each with 3 to 6 seeds and empty stores', () => {
    for (const seeds of [3, 4, 5, 6]) {
      const s = init({ seeds });
      expect(total(s)).toBe(12 * seeds);
      expect(s.pits[6]).toBe(0);
      expect(s.pits[13]).toBe(0);
    }
  });

  it('sows one seed per pit counter-clockwise and gives an extra turn in your store', () => {
    const s = init({ seeds: 4 });
    const t = apply(s, { pit: 2 }); // 4 seeds from house 3: 3,4,5,store
    expect(t.pits.slice(0, 7)).toEqual([4, 4, 0, 5, 5, 5, 1]);
    expect(t.last!.path).toEqual([3, 4, 5, 6]);
    expect(t.last!.extra).toBe(true);
    expect(t.turn).toBe(0);
    const u = apply(t, { pit: 0 });
    expect(u.turn).toBe(1);
  });

  it("skips the opponent's store", () => {
    const pits = [0, 0, 0, 0, 0, 20, 0, 1, 1, 1, 1, 1, 1, 0];
    const s = apply(withPits(pits), { pit: 5 });
    expect(s.pits[13]).toBe(0);
    expect(s.last!.path).not.toContain(13);
    expect(s.last!.path.length).toBe(20);
    expect(total(s)).toBe(26);
  });

  it('captures from the opposite house when the last seed lands in your own empty house', () => {
    // house 1 has 2 seeds -> lands in house 3 (index 2) which is empty; opposite is 10 with 7
    const pits = [2, 0, 0, 1, 1, 1, 0, 1, 1, 1, 7, 1, 1, 0];
    const s = apply(withPits(pits), { pit: 0 });
    expect(s.last!.capture).toEqual({ from: 10, at: 2, seeds: 8 });
    expect(s.pits[6]).toBe(8);
    expect(s.pits[2]).toBe(0);
    expect(s.pits[10]).toBe(0);
    expect(s.turn).toBe(1);
  });

  it('does not capture when the opposite house is empty (standard), but does with the empty-capture house rule', () => {
    const pits = [2, 0, 0, 1, 1, 1, 0, 1, 1, 1, 0, 1, 1, 0];
    const a = apply(withPits(pits), { pit: 0 });
    expect(a.last!.capture).toBeNull();
    expect(a.pits[2]).toBe(1);
    const b = apply(withPits(pits, 0, true), { pit: 0 });
    expect(b.last!.capture).toEqual({ from: 10, at: 2, seeds: 1 });
    expect(b.pits[6]).toBe(1);
  });

  it('does not capture on the opponent side', () => {
    const pits = [1, 0, 0, 0, 0, 2, 0, 0, 1, 1, 1, 1, 1, 0];
    const s = apply(withPits(pits), { pit: 5 });
    expect(s.last!.capture).toBeNull();
    expect(s.pits[7]).toBe(1);
  });

  it('ends when one side is empty and sweeps the rest to its owner', () => {
    const pits = [0, 0, 0, 0, 0, 1, 20, 3, 0, 2, 0, 0, 0, 18];
    const s = apply(withPits(pits), { pit: 5 });
    expect(s.over).toBe(true);
    expect(s.last!.sweep).toEqual([0, 5]);
    expect(s.pits[6]).toBe(21);
    expect(s.pits[13]).toBe(23);
    expect(winner(s)).toBe(1);
    expect(legalMoves(s)).toEqual([]);
  });

  it('a seed total is conserved through random games', () => {
    const rng = mulberry32(4);
    for (let g = 0; g < 50; g++) {
      let s = init({ seeds: 3 + (g % 4) });
      const t = total(s);
      while (!s.over) {
        const ms = legalMoves(s);
        expect(ms.length).toBeGreaterThan(0);
        s = apply(s, ms[Math.floor(rng() * ms.length)]);
        expect(total(s)).toBe(t);
      }
      expect(s.pits[6] + s.pits[13]).toBe(t);
    }
  });

  it('rejects illegal moves and is a JSON MatchEngine', () => {
    const s = mancalaEngine.init({ seeds: 4 }, 1);
    expect(() => apply(s, { pit: 8 })).toThrow();
    expect(() => apply(s, { pit: 6 })).toThrow();
    const t = mancalaEngine.apply(s, JSON.parse(JSON.stringify({ pit: 5 })));
    expect(JSON.parse(JSON.stringify(t))).toEqual(t);
  });
});

describe('kalah bot', () => {
  it('takes an extra turn or a big capture when available', () => {
    // house 5 has exactly 2 seeds: the last lands in the store
    const ex = [0, 0, 0, 0, 2, 0, 20, 3, 3, 3, 3, 3, 3, 10];
    expect(chooseMove(withPits(ex), 'thimble', mulberry32(2))).toBe(4);
    const pits = [2, 0, 0, 1, 1, 9, 0, 1, 1, 1, 12, 1, 1, 0];
    expect(chooseMove(withPits(pits), 'vicar', mulberry32(1))).toBe(0);
  });

  it('solves small endgames to the end', () => {
    const pits = [0, 0, 0, 1, 1, 1, 20, 1, 1, 0, 0, 0, 1, 20];
    const a = analyse(withPits(pits), 40, 0);
    expect(a.solved).toBe(true);
  });

  it('every level answers fast with a legal move', () => {
    const s = apply(init({ seeds: 6 }), { pit: 1 });
    for (const lv of LEVEL_IDS) {
      const t = Date.now();
      const m = chooseMove(s, lv, mulberry32(3));
      expect(s.pits[m]).toBeGreaterThan(0);
      expect(m).toBeGreaterThanOrEqual(7);
      expect(Date.now() - t).toBeLessThan(3000);
    }
  });

  it('stronger levels beat weaker ones', () => {
    const play = (a: ManLevel, b: ManLevel, seed: number) => {
      const rng = mulberry32(seed);
      let s = init({ seeds: 4 });
      while (!s.over) s = apply(s, { pit: chooseMove(s, s.turn === 0 ? a : b, rng) });
      return winner(s);
    };
    let wins = 0;
    for (let g = 0; g < 8; g++) {
      const w = g % 2 === 0 ? play('crowe', 'pip', g) : play('pip', 'crowe', g);
      if (w === (g % 2 === 0 ? 0 : 1)) wins++;
    }
    expect(wins).toBeGreaterThanOrEqual(7);
  });

  it('hints explain the reason', () => {
    const h = suggest(withPits([0, 0, 0, 0, 2, 0, 20, 3, 3, 3, 3, 3, 3, 10]));
    expect(h.pit).toBe(4);
    expect(h.text).toMatch(/store/);
    const c = suggest(withPits([2, 0, 0, 1, 1, 9, 0, 1, 1, 1, 12, 1, 1, 0]));
    expect(c.text).toMatch(/capture/);
  });
});
