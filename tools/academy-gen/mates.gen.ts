import { it } from 'vitest';
import { writeFileSync } from 'node:fs';
import { Position, Chess } from '/home/claude/parlourbot/src/games/chess/engine';
import { solveMate } from '/home/claude/parlourbot/src/games/chess/bot';
import { mulberry32 } from '/home/claude/parlourbot/src/core/rng';
import { mirrorFen, mirrorUci } from '/home/claude/parlourbot/src/games/chess/academy/check';

const SQ = (f: number, r: number) => 'abcdefgh'[f] + (r + 1);
type Pl = Record<string, string>; // square -> piece char

function fenOf(pl: Pl): string {
  let s = '';
  for (let r = 7; r >= 0; r--) {
    let e = 0;
    for (let f = 0; f < 8; f++) {
      const p = pl[SQ(f, r)];
      if (!p) { e++; continue; }
      if (e) { s += e; e = 0; }
      s += p;
    }
    if (e) s += e;
    if (r) s += '/';
  }
  return s + ' w - - 0 1';
}

function gen(rng: () => number): string | null {
  const pick = <T,>(a: T[]) => a[Math.floor(rng() * a.length)];
  const pl: Pl = {};
  const free = (sq: string) => !pl[sq];
  const randSq = (rmin: number, rmax: number, fmin = 0, fmax = 7) => {
    for (let i = 0; i < 50; i++) {
      const s = SQ(fmin + Math.floor(rng() * (fmax - fmin + 1)), rmin + Math.floor(rng() * (rmax - rmin + 1)));
      if (free(s)) return s;
    }
    return null;
  };
  const t = rng();
  if (t < 0.55) {
    // castled black king
    const k = pick(['g8', 'h8', 'g8', 'f8', 'b8', 'c8']);
    const qs = k === 'b8' || k === 'c8';
    pl[k] = 'k';
    const shields = qs ? [['a7', 'b7', 'c7'], ['a7', 'b6', 'c7'], ['a6', 'b7', 'c7'], ['a7', 'b7']] : [['f7', 'g7', 'h7'], ['f7', 'g6', 'h7'], ['f7', 'g7', 'h6'], ['g7', 'h7'], ['f6', 'g7', 'h7'], ['f7', 'g6', 'h5'], ['g6', 'h7'], ['f7', 'h7']];
    for (const s of pick(shields)) if (free(s)) pl[s] = 'p';
    const nb = 1 + Math.floor(rng() * 3);
    for (let i = 0; i < nb; i++) { const s = randSq(4, 7); if (s) pl[s] = pick(['r', 'r', 'q', 'b', 'n', 'p']); }
    pl[pick(['g1', 'h1', 'b1', 'c1'])] = 'K';
    for (const s of ['f2', 'g2', 'h2', 'a2', 'b2'].filter(() => rng() < 0.6)) if (free(s)) pl[s] = 'P';
    const nw = 2 + Math.floor(rng() * 2);
    for (let i = 0; i < nw; i++) { const s = randSq(1, 7); if (s) pl[s] = pick(['Q', 'R', 'R', 'B', 'N', 'N', 'B', 'P']); }
  } else if (t < 0.75) {
    // king in the centre
    pl[pick(['e8', 'd8', 'e7'])] = 'k';
    for (const s of ['d7', 'e7', 'f7', 'c7', 'g7'].filter(() => rng() < 0.55)) if (free(s)) pl[s] = 'p';
    const nb = 1 + Math.floor(rng() * 3);
    for (let i = 0; i < nb; i++) { const s = randSq(4, 7); if (s) pl[s] = pick(['r', 'q', 'b', 'n', 'n', 'b']); }
    pl[pick(['g1', 'e1', 'c1'])] = 'K';
    const nw = 2 + Math.floor(rng() * 2);
    for (let i = 0; i < nw; i++) { const s = randSq(0, 7); if (s) pl[s] = pick(['Q', 'R', 'B', 'N', 'B', 'N']); }
  } else {
    // endgame: lone or nearly lone king near an edge
    const edge = rng() < 0.5;
    const s = edge ? randSq(7, 7) : randSq(5, 7);
    if (!s) return null;
    pl[s] = 'k';
    if (rng() < 0.5) { const p = randSq(1, 6); if (p) pl[p] = 'p'; }
    const set = pick([['Q'], ['R'], ['R', 'R'], ['Q', 'R'], ['R', 'B'], ['R', 'N'], ['Q', 'N'], ['Q', 'B'], ['B', 'B'], ['R', 'P']]);
    const wk = randSq(0, 6);
    if (!wk) return null;
    pl[wk] = 'K';
    for (const pc of set) { const q = randSq(pc === 'P' ? 1 : 0, 6); if (q) pl[q] = pc; }
  }
  const cnt: Record<string, number> = {};
  for (const v of Object.values(pl)) cnt[v] = (cnt[v] ?? 0) + 1;
  const cap: Record<string, number> = { q: 1, r: 2, b: 2, n: 2, p: 8 };
  for (const [k, v] of Object.entries(cnt)) if (v > (cap[k.toLowerCase()] ?? 1)) return null;
  // bishops of one colour only once per side
  const fen = fenOf(pl);
  try {
    const p = Position.fromFen(fen);
    if (p.inCheck()) return null;
    return fen;
  } catch { return null; }
}

it('generate mates', () => {
  const out: Record<number, { fen: string; moves: string[]; line: string[] }[]> = { 1: [], 2: [], 3: [] };
  const seen = new Set<string>();
  const want: Record<number, number> = { 1: 40, 2: 40, 3: 30 };
  const rng = mulberry32(20261129);
  let tries = 0;
  const t0 = Date.now();
  while ((out[1].length < want[1] || out[2].length < want[2] || out[3].length < want[3]) && tries < 400000) {
    tries++;
    const fen = gen(rng);
    if (!fen || seen.has(fen)) continue;
    seen.add(fen);
    for (const n of [1, 2, 3]) {
      if (out[n].length >= want[n]) continue;
      const s = solveMate(fen, n, { exact: true });
      if (!s) continue;
      if (s.moves.length > (n === 1 ? 2 : 2)) break;
      // avoid mate-in-n where the first move is a trivial queen grab
      const c = new Chess(fen);
      const mi = c.find(s.moves[0])!;
      if (n > 1 && mi.captured === 'q') break;
      const flip = rng() < 0.4;
      out[n].push(flip ? { fen: mirrorFen(fen), moves: s.moves.map(mirrorUci), line: s.line.map(mirrorUci) } : { fen, moves: s.moves, line: s.line });
      break;
    }
  }
  console.log('tries', tries, Date.now() - t0, out[1].length, out[2].length, out[3].length);
  writeFileSync('/tmp/claude-0/-home-claude/971f7834-b58a-51f7-bfa3-3e919cadca17/scratchpad/academy/mates.json', JSON.stringify(out, null, 1));
});
