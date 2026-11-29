/**
 * Bot ladder: plays level A against level B (cubeless money games, gammons count, seats alternate with the same dice).
 *   npx rolldown src/games/backgammon/train/ladder.ts -p node -o /tmp/bg-ladder.mjs && node /tmp/bg-ladder.mjs 200 club casual
 */
import { newMatch, apply, chanceMove, type BgState } from '../engine';
import { botMove, type LevelId } from '../bot';
import { mulberry32 } from '../../../core/rng';

const [, , nStr, a = 'club', b = 'casual'] = process.argv;
const N = Number(nStr ?? 100);
const CUBE = !!process.env.CUBE;
const stats = { doubles: 0, takes: 0, drops: 0 };

function game(levels: [LevelId, LevelId], seed: number): BgState {
  const rng = mulberry32(seed * 3 + 7);
  const dice = mulberry32(seed);
  let s = newMatch(CUBE ? { cube: true, jacoby: true, matchLength: Number(process.env.LEN ?? 0) } : { cube: false, jacoby: false });
  while (s.phase !== 'matchOver') {
    const c = chanceMove(s, dice);
    if (c) { s = apply(s, c); continue; }
    const seat = s.phase === 'offered' ? 1 - s.turn : s.turn;
    const m = botMove(s, levels[seat], rng);
    if (m.t === 'double') stats.doubles++;
    if (m.t === 'take') stats.takes++;
    if (m.t === 'drop') stats.drops++;
    s = apply(s, m);
  }
  return s;
}
let pts = 0, wins = 0;
const t0 = Date.now();
for (let g = 0; g < N; g++) {
  const swap = g % 2 === 1;
  const s = game(swap ? [b as LevelId, a as LevelId] : [a as LevelId, b as LevelId], 500 + Math.floor(g / 2));
  const winner = s.opts.matchLength ? (s.score[0] >= s.opts.matchLength ? 0 : 1) : s.result!.winner;
  const aWon = (winner === 0) !== swap;
  pts += s.opts.matchLength ? (aWon ? 1 : -1) : aWon ? s.result!.points : -s.result!.points;
  if (aWon) wins++;
}
console.log(`${a} vs ${b}: ${N} games, ${a} wins ${(100 * wins / N).toFixed(1)}%, ppg ${(pts / N).toFixed(3)} (${((Date.now() - t0) / 1000).toFixed(0)}s)`, CUBE ? stats : '');
