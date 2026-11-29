/**
 * A tiny TD-Gammon-style neural network: sparse inputs -> one sigmoid hidden layer -> 5 sigmoid outputs.
 * Outputs are probabilities for the player ON ROLL (pos.me):
 *   [win, win gammon-or-better, win backgammon, lose gammon-or-better, lose backgammon]
 * Two nets are used: one for contact positions, one for pure races (trained together by self-play, see train/).
 */
import { type Pos, isRace, pips } from './core';

export const N_IN = 200;
export const N_OUT = 5;

export interface NetJSON {
  nIn: number;
  nHid: number;
  /** input-major: w1[i * nHid + j] */
  w1: number[];
  b1: number[];
  /** output-major: w2[k * nHid + j] */
  w2: number[];
  b2: number[];
}

export class Net {
  nIn: number;
  nHid: number;
  w1: Float64Array;
  b1: Float64Array;
  w2: Float64Array;
  b2: Float64Array;
  // scratch
  hid: Float64Array;
  out: Float64Array;
  constructor(nIn: number, nHid: number) {
    this.nIn = nIn;
    this.nHid = nHid;
    this.w1 = new Float64Array(nIn * nHid);
    this.b1 = new Float64Array(nHid);
    this.w2 = new Float64Array(N_OUT * nHid);
    this.b2 = new Float64Array(N_OUT);
    this.hid = new Float64Array(nHid);
    this.out = new Float64Array(N_OUT);
  }
  static random(nIn: number, nHid: number, rng: () => number, scale = 0.1): Net {
    const n = new Net(nIn, nHid);
    for (let i = 0; i < n.w1.length; i++) n.w1[i] = (rng() * 2 - 1) * scale;
    for (let i = 0; i < n.w2.length; i++) n.w2[i] = (rng() * 2 - 1) * scale;
    return n;
  }
  static fromJSON(j: NetJSON): Net {
    const n = new Net(j.nIn, j.nHid);
    n.w1.set(j.w1);
    n.b1.set(j.b1);
    n.w2.set(j.w2);
    n.b2.set(j.b2);
    return n;
  }
  toJSON(digits = 4): NetJSON {
    const r = (a: Float64Array) => Array.from(a, (x) => Number(x.toFixed(digits)));
    return { nIn: this.nIn, nHid: this.nHid, w1: r(this.w1), b1: r(this.b1), w2: r(this.w2), b2: r(this.b2) };
  }
  /** Forward pass over a sparse input (idx/val, length n). Result in this.out (and this.hid). */
  forward(idx: Int32Array, val: Float64Array, n: number): Float64Array {
    const H = this.nHid;
    const hid = this.hid;
    hid.set(this.b1);
    const w1 = this.w1;
    for (let a = 0; a < n; a++) {
      const base = idx[a] * H;
      const v = val[a];
      if (v === 1) for (let j = 0; j < H; j++) hid[j] += w1[base + j];
      else for (let j = 0; j < H; j++) hid[j] += v * w1[base + j];
    }
    for (let j = 0; j < H; j++) hid[j] = 1 / (1 + Math.exp(-hid[j]));
    const w2 = this.w2;
    for (let k = 0; k < N_OUT; k++) {
      let s = this.b2[k];
      const base = k * H;
      for (let j = 0; j < H; j++) s += w2[base + j] * hid[j];
      this.out[k] = 1 / (1 + Math.exp(-s));
    }
    return this.out;
  }
}

/** Reusable sparse encoding buffers. */
export class Encoder {
  idx = new Int32Array(N_IN);
  val = new Float64Array(N_IN);
  n = 0;
  encode(p: Pos): void {
    let n = 0;
    const { idx, val } = this;
    const side = (s: number[], off: number) => {
      for (let i = 1; i <= 24; i++) {
        const c = s[i];
        if (!c) continue;
        const b = off + (i - 1) * 4;
        idx[n] = b; val[n++] = 1;
        if (c >= 2) { idx[n] = b + 1; val[n++] = 1; }
        if (c >= 3) { idx[n] = b + 2; val[n++] = 1; }
        if (c > 3) { idx[n] = b + 3; val[n++] = (c - 3) / 2; }
      }
      if (s[25]) { idx[n] = off + 96; val[n++] = s[25] / 2; }
      if (s[0]) { idx[n] = off + 97; val[n++] = s[0] / 15; }
    };
    side(p.me, 0);
    side(p.opp, 98);
    // two global features: pip difference and race flag
    const d = (pips(p.opp) - pips(p.me)) / 40;
    if (d) { idx[n] = 196; val[n++] = d; }
    if (isRace(p)) { idx[n] = 197; val[n++] = 1; }
    // a constant-ish feature for the on-roll player's checkers back (in opponent home)
    let back = 0;
    for (let i = 19; i <= 25; i++) back += p.me[i];
    if (back) { idx[n] = 198; val[n++] = back / 4; }
    let oback = 0;
    for (let i = 19; i <= 25; i++) oback += p.opp[i];
    if (oback) { idx[n] = 199; val[n++] = oback / 4; }
    this.n = n;
  }
}

export interface NetPair {
  contact: Net;
  race: Net;
}

/** Net probabilities for the player on roll, with impossible outcomes zeroed and the outputs made consistent. */
export function netProbs(nets: NetPair, enc: Encoder, p: Pos, race = isRace(p)): number[] {
  enc.encode(p);
  const o = (race ? nets.race : nets.contact).forward(enc.idx, enc.val, enc.n);
  return sanitize([o[0], o[1], o[2], o[3], o[4]], p);
}

export function sanitize(r: number[], p: Pos): number[] {
  let [w, wg, wb, lg, lb] = r;
  if (wg > w) wg = w;
  if (wb > wg) wb = wg;
  if (lg > 1 - w) lg = 1 - w;
  if (lb > lg) lb = lg;
  if (p.opp[0] > 0) { wg = 0; wb = 0; }
  if (p.me[0] > 0) { lg = 0; lb = 0; }
  return [w, wg, wb, lg, lb];
}
