import { describe, expect, it } from 'vitest';
import { ADJ, MILLS, apply, fromString, init, legalMoves, morrisEngine, phaseOf, removable, type MorState } from './engine';
import { analyse, chooseMove, LEVEL_IDS, MorSearch, suggest, type MorLevel } from './bot';
import { mulberry32 } from '@/core/rng';

describe('morris board', () => {
  it('has 24 points, symmetric adjacency (32 lines) and 16 mills', () => {
    let edges = 0;
    ADJ.forEach((ns, p) => ns.forEach((q) => { expect(ADJ[q]).toContain(p); edges++; }));
    expect(edges / 2).toBe(32);
    expect(MILLS.length).toBe(16);
    for (const m of MILLS) {
      expect(ADJ[m[0]]).toContain(m[1]);
      expect(ADJ[m[1]]).toContain(m[2]);
    }
  });
});

describe('morris rules', () => {
  it('placing phase: 24 placements to start, nine each', () => {
    const s = init();
    expect(legalMoves(s).length).toBe(24);
    expect(phaseOf(s, 0)).toBe('placing');
  });

  it('closing a mill while placing removes an opponent man', () => {
    // W on 0,1 ; B on 9,10 ; W to place on 2 closes [0,1,2]
    const s = fromString('WW...... .BB..... ........', 0, [7, 7]);
    const ms = legalMoves(s).filter((m) => m.to === 2);
    expect(ms.map((m) => m.remove).sort((a, b) => a - b)).toEqual([9, 10]);
    const t = apply(s, ms[0]);
    expect(t.board[ms[0].remove]).toBe(0);
    expect(t.turn).toBe(1);
  });

  it('men in a mill are protected unless every man is in a mill', () => {
    // B mill on 21,22,23 plus a loose man on 4
    const b = fromString('....B... ........ .....BBB', 0);
    expect(removable(b.board, 2)).toEqual([4]);
    const c = fromString('........ ........ .....BBB', 0);
    expect(removable(c.board, 2)).toEqual([21, 22, 23]);
  });

  it('moving phase: only to adjacent empty points', () => {
    const s = fromString('W...B... ...B.... ...WW.WB', 0, [0, 0], { flying: false });
    const from0 = legalMoves(s).filter((m) => m.from === 0).map((m) => m.to).sort((a, b) => a - b);
    expect(from0).toEqual([1, 9]);
  });

  it('flying with three men', () => {
    const s = fromString('WWB..... B..B.... B..W....', 0, [0, 0]);
    // W has 3 men, so flies anywhere empty
    expect(phaseOf(s, 0)).toBe('flying');
    const tos = new Set(legalMoves(s).filter((m) => m.from === 0).map((m) => m.to));
    expect(tos.size).toBe(24 - 7);
    const nf = fromString('WWB..... B..B.... B..W....', 0, [0, 0], { flying: false });
    expect(phaseOf(nf, 0)).toBe('moving');
  });

  it('a player reduced to two men loses', () => {
    // W to move 3->? : W 0,1 and W moving 10 -> 2? use a fly: W has 3 men, B has 3
    const s = fromString('WW...... .B.B.... .....B.W', 0, [0, 0]);
    const win = legalMoves(s).find((m) => m.from === 23 && m.to === 2)!;
    const t = apply(s, win);
    expect(t.result).toBe(0);
    expect(t.reason).toBe('pieces');
  });

  it('a player with no legal move loses', () => {
    // B man on 0 boxed in by W on 1 and 9; B has 4 men all blocked
    const s = fromString('........ ........ ........', 0, [0, 0]);
    const board = s.board;
    // B on 0, 2, 21, 23 (corners); W on 1, 9, 14, 22 blocks them; W extra on 4 to move
    for (const p of [0, 2, 21, 23]) board[p] = 2;
    for (const p of [1, 9, 14, 22, 4]) board[p] = 1;
    const m = legalMoves(s).find((x) => x.from === 4 && x.to === 3)!;
    const t = apply(s, m);
    expect(t.result).toBe(0);
    expect(t.reason).toBe('blocked');
  });

  it('threefold repetition is a draw', () => {
    let s = fromString('W....... ........ .......B', 0, [0, 0]);
    // give both sides 3+ men far apart so shuffling is legal
    s.board[3] = 1; s.board[5] = 1; s.board[18] = 2; s.board[20] = 2;
    s = { ...s, opts: { ...s.opts, flying: false } };
    const shuffle = [[0, 1], [23, 22], [1, 0], [22, 23]];
    let i = 0;
    while (s.result === -1 && i < 20) {
      const [f, t] = shuffle[i % 4];
      s = apply(s, { from: f, to: t, remove: -1 });
      i++;
    }
    expect(s.result).toBe(2);
    expect(s.reason).toBe('repetition');
  });

  it('random games always end legally', () => {
    const rng = mulberry32(11);
    for (let g = 0; g < 30; g++) {
      let s: MorState = init();
      let n = 0;
      while (s.result === -1 && n++ < 600) {
        const ms = legalMoves(s);
        expect(ms.length).toBeGreaterThan(0);
        s = apply(s, ms[Math.floor(rng() * ms.length)]);
      }
      expect(s.result).not.toBe(-1);
    }
  });

  it('is a JSON MatchEngine and rejects illegal moves', () => {
    const s = morrisEngine.init({}, 1);
    expect(() => apply(s, { from: 3, to: 4, remove: -1 })).toThrow();
    const t = morrisEngine.apply(s, JSON.parse(JSON.stringify({ from: -1, to: 4, remove: -1 })));
    expect(t.hand).toEqual([8, 9]);
    expect(JSON.parse(JSON.stringify(t))).toEqual(t);
  });
});

describe('morris bot', () => {
  it('search generates exactly the engine moves', () => {
    const rng = mulberry32(5);
    for (let g = 0; g < 10; g++) {
      let s = init();
      let n = 0;
      while (s.result === -1 && n++ < 80) {
        const S = new MorSearch();
        S.load(s);
        const a = S.gen(s.turn).length;
        expect(a).toBe(legalMoves(s).length);
        const ms = legalMoves(s);
        s = apply(s, ms[Math.floor(rng() * ms.length)]);
      }
    }
  });

  it('closes a mill when it can', () => {
    const s = fromString('WW...... .BB..... ........', 0, [7, 7]);
    const m = chooseMove(s, 'crowe', mulberry32(1));
    expect(m.to).toBe(2);
    expect(m.remove).toBeGreaterThanOrEqual(0);
  });

  it('blocks a mill threat', () => {
    const s = fromString('BB...... ........ ........', 0, [8, 7]);
    s.board[23] = 1;
    const m = chooseMove(s, 'crowe', mulberry32(1));
    expect(m.to).toBe(2);
  });

  it('every level answers quickly with a legal move', () => {
    let s = init();
    const rng = mulberry32(2);
    for (let i = 0; i < 18; i++) s = apply(s, legalMoves(s)[Math.floor(rng() * legalMoves(s).length)]);
    if (s.result !== -1) return;
    for (const lv of LEVEL_IDS) {
      const t = Date.now();
      const m = chooseMove(s, lv, mulberry32(3));
      expect(legalMoves(s).some((x) => x.from === m.from && x.to === m.to && x.remove === m.remove)).toBe(true);
      expect(Date.now() - t).toBeLessThan(3000);
    }
  });

  it('stronger levels beat weaker ones', () => {
    const play = (a: MorLevel, b: MorLevel, seed: number) => {
      const rng = mulberry32(seed);
      let s = init();
      let n = 0;
      while (s.result === -1 && n++ < 300) s = apply(s, chooseMove(s, s.turn === 0 ? a : b, rng));
      return s.result;
    };
    let score = 0;
    for (let g = 0; g < 6; g++) {
      const strongFirst = g % 2 === 0;
      const r = strongFirst ? play('crowe', 'pip', g) : play('pip', 'crowe', g);
      if (r === 2 || r === -1) score += 0.5;
      else if ((r === 0) === strongFirst) score += 1;
    }
    expect(score).toBeGreaterThanOrEqual(5);
  }, 60000);

  it('hints explain', () => {
    const s = fromString('WW...... .BB..... ........', 0, [7, 7]);
    expect(suggest(s).text).toMatch(/mill/);
    expect(analyse(init(), 2, 0).move.from).toBe(-1);
  });
});
