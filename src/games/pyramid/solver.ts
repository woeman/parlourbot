/**
 * Pyramid solver: depth-first search with a visited set over the compact state
 * (pyramid removed mask, talon removed mask, stock pointer, pass). Kings are removed at once (always safe).
 * Returns engine Moves; tests replay every solution through the real rules.
 */
import { PYR, PASSES, coverers, type PState, type Move, type Pos } from './engine';

export interface SolveResult { status: 'solved' | 'impossible' | 'gaveup'; moves: Move[]; nodes: number }

const COV = Array.from({ length: PYR }, (_, i) => coverers(i).reduce((m, c) => m | (1 << c), 0));
const ALL = (1 << PYR) - 1;
const pop = (x: number) => { let n = 0; while (x) { x &= x - 1; n++; } return n; };
/** positions that can never be paired with i: i itself, everything covering it, and everything it covers */
const BLOCK = (() => {
  const below: number[] = Array.from({ length: PYR }, () => 0);
  for (let i = PYR - 1; i >= 0; i--) for (const c of coverers(i)) below[i] |= (1 << c) | below[c];
  const above: number[] = Array.from({ length: PYR }, () => 0);
  for (let i = 0; i < PYR; i++) for (let j = 0; j < PYR; j++) if (below[j] & (1 << i)) above[i] |= 1 << j;
  return below.map((b, i) => b | above[i] | (1 << i));
})();

export function solve(s0: PState, opts: { maxNodes?: number } = {}): SolveResult {
  const maxNodes = opts.maxNodes ?? 150_000;
  const pr = s0.pyr.map((c) => (c ? c.rank : 0));
  const tr = s0.talon.map((c) => c.rank);
  const T = tr.length;
  let pm0 = 0;
  s0.pyr.forEach((c, i) => { if (!c) pm0 |= 1 << i; });
  let tm0 = 0;
  s0.tgone.forEach((g, i) => { if (g) tm0 |= 1 << i; });
  const pyrRank: number[] = Array.from({ length: 14 }, () => 0);
  pr.forEach((r, i) => { if (r) pyrRank[r] |= 1 << i; });
  const talRank: number[] = Array.from({ length: 14 }, () => 0);
  tr.forEach((r, i) => { talRank[r] |= 1 << i; });
  /** some pyramid card has no partner left that could ever meet it: hopeless */
  const dead = (pm: number, tm: number): boolean => {
    for (let i = 0; i < PYR; i++) {
      if (pm & (1 << i)) continue;
      const r = pr[i];
      if (r === 13) continue;
      if (pyrRank[13 - r] & ~pm & ~BLOCK[i]) continue;
      if (talRank[13 - r] & ~tm) continue;
      return true;
    }
    // each pyramid card of rank r needs its own partner of rank 13 - r
    for (let r = 1; r <= 12; r++) {
      const need = pop(pyrRank[r] & ~pm);
      if (need && need > pop(pyrRank[13 - r] & ~pm) + pop(talRank[13 - r] & ~tm)) return true;
    }
    return false;
  };
  const seen = new Set<string>();
  let nodes = 0;
  let gaveUp = false;
  const path: Move[] = [];

  const drawI = (tm: number, p: number) => (p > 0 && !(tm & (1 << (p - 1))) ? p - 1 : -1);
  const wasteI = (tm: number, p: number) => {
    let i = (drawI(tm, p) >= 0 ? p - 1 : p) - 1;
    while (i >= 0 && tm & (1 << i)) i--;
    return i;
  };

  const dfs = (pm: number, tm: number, p: number, pass: number): boolean => {
    if (pm === ALL) return true;
    const key = `${pm},${tm},${p},${pass}`;
    if (seen.has(key)) return false;
    seen.add(key);
    if (++nodes > maxNodes) { gaveUp = true; return false; }
    if (dead(pm, tm)) return false;
    // available cards
    const av: { pos: Pos; r: number; pi: number; ti: number }[] = [];
    for (let i = 0; i < PYR; i++) {
      if (!(pm & (1 << i)) && (pm & COV[i]) === COV[i]) av.push({ pos: { k: 'p', i }, r: pr[i], pi: i, ti: -1 });
    }
    const d = drawI(tm, p);
    if (d >= 0) av.push({ pos: { k: 'd' }, r: tr[d], pi: -1, ti: d });
    const w = wasteI(tm, p);
    if (w >= 0) av.push({ pos: { k: 'w' }, r: tr[w], pi: -1, ti: w });
    const take = (pmN: number, tmN: number, mv: Move): boolean => {
      path.push(mv);
      if (dfs(pmN, tmN, p, pass)) return true;
      path.pop();
      return false;
    };
    // kings first: removing one never hurts, so take it and don't branch
    for (const a of av) {
      if (a.r === 13) {
        const mv: Move = { t: 'pair', a: a.pos };
        return take(a.pi >= 0 ? pm | (1 << a.pi) : pm, a.ti >= 0 ? tm | (1 << a.ti) : tm, mv);
      }
    }
    // pairs; ones that use pyramid cards first (deepest rows first)
    const pairs: { a: (typeof av)[0]; b: (typeof av)[0]; w: number }[] = [];
    for (let x = 0; x < av.length; x++) for (let y = x + 1; y < av.length; y++) {
      if (av[x].r + av[y].r === 13) pairs.push({ a: av[x], b: av[y], w: (av[x].pi >= 0 ? 1 : 0) + (av[y].pi >= 0 ? 1 : 0) });
    }
    pairs.sort((u, v) => v.w - u.w || Math.min(u.a.pi, u.b.pi < 0 ? 99 : u.b.pi) - Math.min(v.a.pi, v.b.pi < 0 ? 99 : v.b.pi));
    for (const { a, b } of pairs) {
      let pmN = pm, tmN = tm;
      for (const c of [a, b]) { if (c.pi >= 0) pmN |= 1 << c.pi; else tmN |= 1 << c.ti; }
      if (take(pmN, tmN, { t: 'pair', a: a.pos, b: b.pos })) return true;
      if (gaveUp) return false;
    }
    if (p < T) {
      path.push({ t: 'draw' });
      if (dfs(pm, tm, p + 1, pass)) return true;
      path.pop();
      if (gaveUp) return false;
    } else if (pass < PASSES && tm !== (1 << T) - 1) {
      path.push({ t: 'recycle' });
      if (dfs(pm, tm, 0, pass + 1)) return true;
      path.pop();
    }
    return false;
  };

  const ok = dfs(pm0, tm0, s0.p, s0.pass);
  return { status: ok ? 'solved' : gaveUp ? 'gaveup' : 'impossible', moves: ok ? path.slice() : [], nodes };
}
