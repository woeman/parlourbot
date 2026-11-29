/** Headless self-play used by tests (and handy for tuning). */
import { mulberry32 } from '@/core/rng';
import { apply, check, init, viewFor, type Opts, type State } from './engine';
import { chooseMove, type Level } from './bot';

export interface HandStats {
  handsWon: number[];
  handsPlayed: number;
  points: number[];
  voids: number;
  gins: number[];
  moves: number;
  illegal: number;
}

/** Play `hands` hands with the given bot levels per seat. Every bot move is checked for legality. */
export function simHands(opts: Partial<Opts>, levels: Level[], hands: number, seed: number): HandStats {
  const st: HandStats = { handsWon: levels.map(() => 0), handsPlayed: 0, points: levels.map(() => 0), voids: 0, gins: levels.map(() => 0), moves: 0, illegal: 0 };
  const rng = mulberry32(seed);
  let s: State = init({ ...opts, players: levels.length, target: 1e9, hands: 0 }, seed);
  while (st.handsPlayed < hands) {
    if (s.phase === 'handEnd') {
      const r = s.last!;
      st.handsPlayed++;
      if (r.winner < 0) st.voids++;
      else st.handsWon[r.winner]++;
      if (r.kind === 'gin') st.gins[r.winner]++;
      r.points.forEach((p, i) => (st.points[i] += p));
      s = apply(s, { t: 'next' });
      continue;
    }
    const seat = s.turn;
    const m = chooseMove(viewFor(s, seat), seat, levels[seat], rng);
    st.moves++;
    if (check(s, m)) {
      st.illegal++;
      throw new Error(`illegal bot move ${JSON.stringify(m)}: ${check(s, m)}`);
    }
    s = apply(s, m);
    if (st.moves > hands * 400) throw new Error('simulation stuck');
  }
  return st;
}

/** Play whole games (to the target or N hands) and count game wins per seat (ties split). */
export function simGames(opts: Partial<Opts>, levels: Level[], games: number, seed: number): { wins: number[]; hands: number; ms: number } {
  const t0 = Date.now();
  const wins = levels.map(() => 0);
  let hands = 0;
  for (let g = 0; g < games; g++) {
    const rng = mulberry32(seed + g * 101);
    let s: State = init({ ...opts, players: levels.length }, seed * 1000 + g);
    let moves = 0;
    while (!s.final) {
      if (s.phase === 'handEnd') { s = apply(s, { t: 'next' }); continue; }
      const seat = s.turn;
      const m = chooseMove(viewFor(s, seat), seat, levels[seat], rng);
      const err = check(s, m);
      if (err) throw new Error(`illegal bot move ${JSON.stringify(m)}: ${err}`);
      s = apply(s, m);
      if (++moves > 20000) throw new Error('game stuck');
    }
    hands += s.handsPlayed;
    s.final.winners.forEach((w) => (wins[w] += 1 / s.final!.winners.length));
  }
  return { wins, hands, ms: Date.now() - t0 };
}
