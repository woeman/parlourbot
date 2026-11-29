/**
 * Head-to-head benchmark of evaluators / search depths (cubeless money games, gammons count).
 *
 *   npx rolldown src/games/backgammon/train/bench.ts -p node -o /tmp/bg-bench.mjs
 *   node /tmp/bg-bench.mjs <games> <A> <B> [weightsA.json] [weightsB.json]
 *   where A/B are like net0, net1, heur0, heur1, random
 *
 * Games are played in pairs with the same dice and seats swapped, which cuts the luck a good deal.
 */
import { readFileSync } from 'node:fs';
import { type Pos, initialPos, legalPlays, flip, winKind } from '../core';
import { Net, Encoder, netProbs, type NetJSON } from '../nn';
import { heuristicProbs } from '../heuristic';
import { rankPlays, type EvalFn } from '../search';
import { MONEY } from '../cube';
import { mulberry32 } from '../../../core/rng';

const [, , nStr, aSpec = 'net0', bSpec = 'heur0', wa = 'weights.json', wb] = process.argv;
const N = Number(nStr ?? 200);

function loadNet(file: string): EvalFn {
  const j = JSON.parse(readFileSync(file, 'utf8')) as { contact: NetJSON; race: NetJSON };
  const nets = { contact: Net.fromJSON(j.contact), race: Net.fromJSON(j.race) };
  const enc = new Encoder();
  return (p) => netProbs(nets, enc, p);
}
type Policy = (p: Pos, a: number, b: number, rng: () => number) => Pos;
function policy(spec: string, file?: string): Policy {
  if (spec === 'random') return (p, a, b, rng) => { const l = legalPlays(p, a, b); return l[Math.floor(rng() * l.length)].pos; };
  const depth = Number(spec.slice(-1));
  const ev: EvalFn = spec.startsWith('net') ? loadNet(file ?? wa) : heuristicProbs;
  return (p, a, b) => rankPlays(ev, p, a, b, MONEY, depth, [6, 3])[0].pos;
}
const A = policy(aSpec, wa);
const B = policy(bSpec, wb ?? wa);

function play(first: Policy, second: Policy, seed: number): number {
  const dice = mulberry32(seed);
  const r = mulberry32(seed ^ 0x9e3779b9);
  let pos = initialPos();
  let a = 0, b = 0;
  while (a === b) { a = 1 + Math.floor(dice() * 6); b = 1 + Math.floor(dice() * 6); }
  let turn = 0;
  for (let ply = 0; ply < 1000; ply++) {
    const pol = turn === 0 ? first : second;
    const next = pol(pos, a, b, r);
    const k = winKind(next.me, next.opp);
    if (k) return turn === 0 ? k : -k;
    pos = flip(next);
    turn ^= 1;
    a = 1 + Math.floor(dice() * 6);
    b = 1 + Math.floor(dice() * 6);
  }
  return 0;
}

let total = 0, wins = 0;
const t0 = Date.now();
for (let g = 0; g < N; g++) {
  const seed = 1000 + Math.floor(g / 2);
  const res = g % 2 === 0 ? play(A, B, seed) : -play(B, A, seed);
  total += res;
  if (res > 0) wins++;
}
console.log(`${aSpec} vs ${bSpec}: ${N} games, A wins ${(100 * wins / N).toFixed(1)}%, A ppg ${(total / N).toFixed(3)}  (${((Date.now() - t0) / 1000).toFixed(0)}s)`);
