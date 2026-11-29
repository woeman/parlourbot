import { describe, it, expect } from 'vitest';
import { bracketOrder, champions, createTournament, isComplete, nextMatch, roundRobinRounds, setResult, simulate, standings, tournamentRecord, type Entrant } from './tournament';

const E = (n: number): Entrant[] => Array.from({ length: n }, (_, i) => ({ key: `p${i}`, kind: 'profile', profileId: `p${i}`, name: `P${i}` }));

describe('tournament', () => {
  it('round robin pairs everyone exactly once', () => {
    for (const n of [2, 3, 4, 5, 6, 7]) {
      const rounds = roundRobinRounds([...Array(n).keys()]);
      const seen = new Set<string>();
      for (const r of rounds) {
        const inRound = new Set<number>();
        for (const [a, b] of r) {
          for (const x of [a, b]) if (x != null) { expect(inRound.has(x)).toBe(false); inRound.add(x); }
          if (a != null && b != null) seen.add([a, b].sort().join('-'));
        }
      }
      expect(seen.size).toBe((n * (n - 1)) / 2);
    }
  });
  it('seeds a bracket so top seeds meet last', () => {
    expect(bracketOrder(4)).toEqual([0, 3, 1, 2]);
    expect(bracketOrder(8)).toEqual([0, 7, 3, 4, 1, 6, 2, 5]);
  });
  it('plays a round robin to a champion', () => {
    let t = createTournament({ format: 'round-robin', entrants: E(3), games: ['chess', 'checkers'] });
    expect(t.matches).toHaveLength(3);
    expect(new Set(t.matches.map((m) => m.gameId))).toEqual(new Set(['chess', 'checkers']));
    for (const m of t.matches) t = setResult(t, m.id, m.a === 'p0' || m.b === 'p0' ? (m.a === 'p0' ? 'a' : 'b') : 'draw');
    expect(isComplete(t)).toBe(true);
    expect(t.champions).toEqual(['p0']);
    expect(standings(t)[0]).toMatchObject({ key: 'p0', won: 2, points: 4 });
    expect(tournamentRecord([t], 'p0')).toEqual({ played: 1, won: 1 });
    expect(tournamentRecord([t], 'p1')).toEqual({ played: 1, won: 0 });
  });
  it('runs a knockout with byes, refuses draws, and rewinds on a change', () => {
    let t = createTournament({ format: 'knockout', entrants: E(5), games: ['chess'] });
    expect(t.matches.filter((m) => m.round === 1)).toHaveLength(4);
    expect(t.matches.filter((m) => m.via === 'bye')).toHaveLength(3);
    const m1 = nextMatch(t)!;
    expect(setResult(t, m1.id, 'draw')).toBe(t);
    t = setResult(t, m1.id, 'a');
    // round 2 now exists (2 matches), and so on to the final
    while (!isComplete(t)) { const m = nextMatch(t)!; t = setResult(t, m.id, 'a'); }
    expect(champions(t)).toEqual(['p0']);
    expect(t.finished).toBeTruthy();
    // change the first-round result: later rounds are dropped and rebuilt
    t = setResult(t, m1.id, 'b');
    expect(isComplete(t)).toBe(false);
    expect(Math.max(...t.matches.map((m) => m.round))).toBe(2);
  });
  it('simulates bot matches by rating', () => {
    const a: Entrant = { key: 'a', kind: 'bot', name: 'A', rating: 2000 };
    const b: Entrant = { key: 'b', kind: 'bot', name: 'B', rating: 800 };
    let wins = 0;
    let s = 1;
    const rng = () => ((s = (s * 16807) % 2147483647) / 2147483647);
    for (let i = 0; i < 400; i++) if (simulate(a, b, rng) === 'a') wins++;
    expect(wins).toBeGreaterThan(300);
  });
});
