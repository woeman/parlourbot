/**
 * TD(0) self-play trainer for the backgammon nets (contact + race).
 *
 *   npx rolldown src/games/backgammon/train/train.ts -p node -o /tmp/bg-train.mjs
 *   node /tmp/bg-train.mjs <games> <out.json> [init.json]
 *
 * Each turn the player on roll picks the play with the best 0-ply money equity, and the net's estimate of
 * the position before the roll is moved toward its estimate of the position after the play (or the real
 * result when the game ends). Classic TD-Gammon, minus the eligibility traces (TD(0) is cheaper per step).
 */
import { writeFileSync, readFileSync, existsSync } from 'node:fs';
import { type Pos, initialPos, genPlays, flip, isRace, winKind } from '../core';
import { Net, Encoder, N_IN, N_OUT, netProbs, type NetPair, type NetJSON } from '../nn';
import { mulberry32 } from '../../../core/rng';

const games = Number(process.argv[2] ?? 1000);
const outFile = process.argv[3] ?? 'weights.json';
const initFile = process.argv[4];
const seed = Number(process.env.SEED ?? 1);
const rng = mulberry32(seed);

let nets: NetPair;
if (initFile && existsSync(initFile)) {
  const j = JSON.parse(readFileSync(initFile, 'utf8')) as { contact: NetJSON; race: NetJSON };
  nets = { contact: Net.fromJSON(j.contact), race: Net.fromJSON(j.race) };
  console.log('resumed from', initFile);
} else {
  nets = { contact: Net.random(N_IN, Number(process.env.HID ?? 64), rng), race: Net.random(N_IN, 32, rng) };
}
const enc = new Encoder();

const invert = (r: number[]) => [1 - r[0], r[3], r[4], r[1], r[2]];
const eq = (r: number[]) => 2 * r[0] - 1 + r[1] - r[3] + r[2] - r[4];

/** probabilities for the mover after playing to `after` (mover's perspective) */
function afterProbs(after: Pos): number[] {
  const k = winKind(after.me, after.opp);
  if (k) return [1, k >= 2 ? 1 : 0, k >= 3 ? 1 : 0, 0, 0];
  return invert(netProbs(nets, enc, flip(after)));
}

function update(net: Net, p: Pos, target: number[], alpha: number) {
  enc.encode(p);
  const o = net.forward(enc.idx, enc.val, enc.n);
  const H = net.nHid;
  const hid = net.hid;
  const dk = new Float64Array(N_OUT);
  for (let k = 0; k < N_OUT; k++) dk[k] = (target[k] - o[k]) * o[k] * (1 - o[k]);
  const dh = new Float64Array(H);
  for (let j = 0; j < H; j++) {
    let s = 0;
    for (let k = 0; k < N_OUT; k++) s += dk[k] * net.w2[k * H + j];
    dh[j] = s * hid[j] * (1 - hid[j]);
  }
  for (let k = 0; k < N_OUT; k++) {
    const a = alpha * dk[k];
    for (let j = 0; j < H; j++) net.w2[k * H + j] += a * hid[j];
    net.b2[k] += a;
  }
  for (let a = 0; a < enc.n; a++) {
    const base = enc.idx[a] * H;
    const v = alpha * enc.val[a];
    for (let j = 0; j < H; j++) net.w1[base + j] += v * dh[j];
  }
  for (let j = 0; j < H; j++) net.b1[j] += alpha * dh[j];
}

const die = () => 1 + Math.floor(rng() * 6);
const t0 = Date.now();
let gammons = 0;
const save = () => writeFileSync(outFile, JSON.stringify({ contact: nets.contact.toJSON(), race: nets.race.toJSON() }));
const alpha0 = Number(process.env.ALPHA ?? 0.1);
const alphaEnd = Number(process.env.ALPHA_END ?? 0.02);

for (let g = 0; g < games; g++) {
  const alpha = alpha0 + (alphaEnd - alpha0) * (g / games);
  let pos = initialPos();
  let first = true;
  for (let turn = 0; turn < 400; turn++) {
    let a = die();
    let b = die();
    if (first) { while (a === b) { a = die(); b = die(); } first = false; }
    const plays = genPlays(pos, a, b);
    let target: number[];
    let next: Pos;
    if (!plays.length) {
      next = pos;
      target = invert(netProbs(nets, enc, flip(pos)));
    } else {
      let best = -1e9;
      let bestR: number[] = [];
      let bestP = plays[0].pos;
      for (const pl of plays) {
        const r = afterProbs(pl.pos);
        const e = eq(r);
        if (e > best) { best = e; bestR = r; bestP = pl.pos; }
      }
      target = bestR;
      next = bestP;
    }
    const race = isRace(pos);
    update(race ? nets.race : nets.contact, pos, target, race ? alpha * 0.7 : alpha);
    const k = winKind(next.me, next.opp);
    if (k) { if (k >= 2) gammons++; break; }
    pos = flip(next);
  }
  if ((g + 1) % 5000 === 0) {
    console.log(`game ${g + 1}  ${((Date.now() - t0) / 1000).toFixed(0)}s  gammon rate ${(gammons / 5000).toFixed(3)}  alpha ${alpha.toFixed(3)}`);
    gammons = 0;
    save();
  }
}
save();
console.log('done', outFile);
