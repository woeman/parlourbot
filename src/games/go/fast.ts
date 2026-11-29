/**
 * A fast Go board for Monte Carlo playouts. Padded with an edge border, stones kept in chains
 * (circular linked lists) with pseudo-liberty counts, which make capture and suicide tests exact and cheap.
 *
 * Indexing: fast index p = (y + 1) * W + (x + 1), with W = N + 2. Engine index i = y * N + x.
 * PASS is -1. Colours: 0 empty, 1 black, 2 white, 3 edge.
 */
export const EMPTY = 0;
export const BLACK = 1;
export const WHITE = 2;
export const EDGE = 3;
export const PASS = -1;

export class FastBoard {
  readonly N: number;
  readonly W: number;
  color: Uint8Array;
  head: Int32Array;
  nxt: Int32Array;
  size: Int32Array;
  plib: Int32Array;
  empties: Int32Array;
  emptyPos: Int32Array;
  nEmpty = 0;
  ko = -1;
  toPlay = BLACK;
  last = PASS;
  passes = 0;
  /** stamp marks for liberty counting */
  private mark: Int32Array;
  private stamp = 1;
  readonly dirs: number[];
  readonly diags: number[];

  constructor(N: number) {
    this.N = N;
    const W = (this.W = N + 2);
    const S = W * W;
    this.color = new Uint8Array(S).fill(EDGE);
    this.head = new Int32Array(S);
    this.nxt = new Int32Array(S);
    this.size = new Int32Array(S);
    this.plib = new Int32Array(S);
    this.empties = new Int32Array(S);
    this.emptyPos = new Int32Array(S).fill(-1);
    this.mark = new Int32Array(S);
    this.dirs = [-W, 1, W, -1];
    this.diags = [-W - 1, -W + 1, W - 1, W + 1];
    for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
      const p = (y + 1) * W + x + 1;
      this.color[p] = EMPTY;
      this.addEmpty(p);
    }
  }

  fi(i: number): number {
    return (Math.floor(i / this.N) + 1) * this.W + (i % this.N) + 1;
  }
  ei(p: number): number {
    return (Math.floor(p / this.W) - 1) * this.N + (p % this.W) - 1;
  }

  /** Build from an engine board array (y * N + x). Stones are placed without captures (the position must be legal). */
  static from(N: number, board: ArrayLike<number>, toPlay: number, koEngineIdx = -1): FastBoard {
    const b = new FastBoard(N);
    for (let i = 0; i < N * N; i++) if (board[i]) b.place(b.fi(i), board[i]);
    b.toPlay = toPlay;
    b.ko = koEngineIdx >= 0 ? b.fi(koEngineIdx) : -1;
    return b;
  }

  copyFrom(o: FastBoard) {
    this.color.set(o.color);
    this.head.set(o.head);
    this.nxt.set(o.nxt);
    this.size.set(o.size);
    this.plib.set(o.plib);
    this.empties.set(o.empties);
    this.emptyPos.set(o.emptyPos);
    this.nEmpty = o.nEmpty;
    this.ko = o.ko;
    this.toPlay = o.toPlay;
    this.last = o.last;
    this.passes = o.passes;
  }

  private addEmpty(p: number) {
    this.emptyPos[p] = this.nEmpty;
    this.empties[this.nEmpty++] = p;
  }
  private removeEmpty(p: number) {
    const k = this.emptyPos[p];
    const lastP = this.empties[--this.nEmpty];
    this.empties[k] = lastP;
    this.emptyPos[lastP] = k;
    this.emptyPos[p] = -1;
  }

  /** place a stone and join chains, no captures (setup only) */
  private place(p: number, c: number) {
    this.color[p] = c;
    this.removeEmpty(p);
    this.head[p] = p;
    this.nxt[p] = p;
    this.size[p] = 1;
    let lib = 0;
    for (const d of this.dirs) {
      const q = p + d;
      const cq = this.color[q];
      if (cq === EMPTY) lib++;
      else if (cq === BLACK || cq === WHITE) this.plib[this.head[q]]--;
    }
    this.plib[p] = lib;
    for (const d of this.dirs) {
      const q = p + d;
      if (this.color[q] === c && this.head[q] !== this.head[p]) this.merge(this.head[p], this.head[q]);
    }
  }

  private merge(a: number, b: number) {
    if (this.size[a] < this.size[b]) { const t = a; a = b; b = t; }
    let s = b;
    do { this.head[s] = a; s = this.nxt[s]; } while (s !== b);
    const t = this.nxt[a];
    this.nxt[a] = this.nxt[b];
    this.nxt[b] = t;
    this.size[a] += this.size[b];
    this.plib[a] += this.plib[b];
  }

  private removeChain(h: number): number {
    let s = h;
    let n = 0;
    do { this.color[s] = EMPTY; this.addEmpty(s); n++; s = this.nxt[s]; } while (s !== h);
    s = h;
    do {
      for (const d of this.dirs) {
        const q = s + d;
        const cq = this.color[q];
        if (cq === BLACK || cq === WHITE) this.plib[this.head[q]]++;
      }
      s = this.nxt[s];
    } while (s !== h);
    return n;
  }

  /** adjacency count of chain h to point p */
  private adj(h: number, p: number): number {
    let n = 0;
    for (const d of this.dirs) {
      const q = p + d;
      const cq = this.color[q];
      if ((cq === BLACK || cq === WHITE) && this.head[q] === h) n++;
    }
    return n;
  }

  isLegal(p: number, c: number): boolean {
    if (p === PASS) return true;
    if (this.color[p] !== EMPTY || p === this.ko) return false;
    const o = 3 - c;
    for (const d of this.dirs) if (this.color[p + d] === EMPTY) return true;
    for (const d of this.dirs) {
      const q = p + d;
      const cq = this.color[q];
      if (cq === c) { if (this.plib[this.head[q]] > this.adj(this.head[q], p)) return true; }
      else if (cq === o) { if (this.plib[this.head[q]] === this.adj(this.head[q], p)) return true; }
    }
    return false;
  }

  /** Play a (legal) move. Returns the number of stones captured. */
  play(p: number, c: number): number {
    if (p === PASS) {
      this.ko = -1;
      this.toPlay = 3 - c;
      this.last = PASS;
      this.passes++;
      return 0;
    }
    this.passes = 0;
    const o = 3 - c;
    this.place(p, c);
    let cap = 0;
    let capPos = -1;
    for (const d of this.dirs) {
      const q = p + d;
      if (this.color[q] === o && this.plib[this.head[q]] === 0) {
        capPos = q;
        cap += this.removeChain(this.head[q]);
      }
    }
    const h = this.head[p];
    this.ko = cap === 1 && this.size[h] === 1 && this.plib[h] === 1 ? capPos : -1;
    this.toPlay = o;
    this.last = p;
    return cap;
  }

  /** Real liberties of chain h, counted up to `max`; writes the first liberty found into libOut[0]. */
  libs(h: number, max: number, libOut?: number[]): number {
    const st = ++this.stamp;
    let n = 0;
    let s = h;
    do {
      for (const d of this.dirs) {
        const q = s + d;
        if (this.color[q] === EMPTY && this.mark[q] !== st) {
          this.mark[q] = st;
          if (libOut) libOut[n] = q;
          if (++n >= max) return n;
        }
      }
      s = this.nxt[s];
    } while (s !== h);
    return n;
  }

  /** Point surrounded by own stones (with at most a tolerable number of enemy diagonals): do not fill it. */
  isEyeish(p: number, c: number): boolean {
    for (const d of this.dirs) {
      const cq = this.color[p + d];
      if (cq !== c && cq !== EDGE) return false;
    }
    const o = 3 - c;
    let bad = 0;
    let edge = 0;
    for (const d of this.diags) {
      const cq = this.color[p + d];
      if (cq === EDGE) edge = 1;
      else if (cq === o) bad++;
    }
    return edge ? bad === 0 : bad < 2;
  }

  /** Would a move at p leave the resulting chain with fewer than 2 liberties (and capture nothing)? Returns resulting chain size, or 0 if safe. */
  selfAtari(p: number, c: number): number {
    const o = 3 - c;
    const st = ++this.stamp;
    let libsN = 0;
    let sz = 1;
    for (const d of this.dirs) {
      const q = p + d;
      const cq = this.color[q];
      if (cq === EMPTY) {
        if (this.mark[q] !== st) { this.mark[q] = st; libsN++; }
      } else if (cq === o) {
        if (this.plib[this.head[q]] === this.adj(this.head[q], p)) return 0; // captures
      }
    }
    if (libsN >= 2) return 0;
    this.mark[p] = st;
    for (const d of this.dirs) {
      const q = p + d;
      if (this.color[q] !== c) continue;
      const h = this.head[q];
      if (this.mark[h] === -st) continue; // chain already counted (heads marked negatively)
      sz += this.size[h];
      let s = h;
      do {
        for (const e of this.dirs) {
          const r = s + e;
          if (this.color[r] === EMPTY && this.mark[r] !== st) {
            this.mark[r] = st;
            if (++libsN >= 2) return 0;
          }
        }
        s = this.nxt[s];
      } while (s !== h);
      this.mark[h] = -st;
    }
    return sz;
  }

  /** Light playout policy with simple tactical patterns. */
  policyMove(rng: () => number): number {
    const c = this.toPlay;
    const o = 3 - c;
    const last = this.last;
    if (last !== PASS) {
      const lib: number[] = [0, 0];
      // capture an opponent chain next to the last move that is in atari (including the last stone itself)
      for (let k = 0; k < 5; k++) {
        const q = k === 4 ? last : last + this.dirs[k];
        if (this.color[q] !== o) continue;
        if (this.libs(this.head[q], 2, lib) === 1 && this.isLegal(lib[0], c)) return lib[0];
      }
      // escape: own chain next to the last move put in atari
      for (let k = 0; k < 4; k++) {
        const q = last + this.dirs[k];
        if (this.color[q] !== c) continue;
        if (this.libs(this.head[q], 2, lib) === 1) {
          const e = lib[0];
          if (this.isLegal(e, c) && !this.selfAtari(e, c) && rng() < 0.9) return e;
        }
      }
    }
    const n = this.nEmpty;
    if (!n) return PASS;
    const start = Math.floor(rng() * n);
    for (let i = 0; i < n; i++) {
      const p = this.empties[(start + i) % n];
      if (p === this.ko || this.isEyeish(p, c) || !this.isLegal(p, c)) continue;
      const sa = this.selfAtari(p, c);
      if (sa && (sa > 1 ? rng() < 0.95 : rng() < 0.5)) continue;
      return p;
    }
    return PASS;
  }

  /** Simple end-of-playout area score: stones plus single-colour-bordered empty points. Returns black minus white (no komi). */
  scoreSimple(): number {
    let s = 0;
    const N = this.N;
    const W = this.W;
    for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
      const p = (y + 1) * W + x + 1;
      const c = this.color[p];
      if (c === BLACK) s++;
      else if (c === WHITE) s--;
      else {
        let b = 0;
        let w = 0;
        for (const d of this.dirs) {
          const cq = this.color[p + d];
          if (cq === BLACK) b++;
          else if (cq === WHITE) w++;
        }
        if (b && !w) s++;
        else if (w && !b) s--;
      }
    }
    return s;
  }

  /** owner of a point after a finished playout: 1 black, 2 white, 0 neither */
  ownerAt(p: number): number {
    const c = this.color[p];
    if (c === BLACK || c === WHITE) return c;
    let b = 0;
    let w = 0;
    for (const d of this.dirs) {
      const cq = this.color[p + d];
      if (cq === BLACK) b++;
      else if (cq === WHITE) w++;
    }
    return b && !w ? BLACK : w && !b ? WHITE : 0;
  }

  /** Play out to the end with the policy. Returns moves played into `seq` / `cols` if given. */
  playout(rng: () => number, maxMoves: number, seq?: number[], cols?: number[]): void {
    let moves = 0;
    while (this.passes < 2 && moves < maxMoves) {
      const c = this.toPlay;
      const p = this.policyMove(rng);
      this.play(p, c);
      if (seq && p !== PASS) { seq.push(p); cols!.push(c); }
      moves++;
    }
  }
}
