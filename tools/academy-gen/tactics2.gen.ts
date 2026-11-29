import { it } from 'vitest';
import { writeFileSync } from 'node:fs';
import { Position, Chess } from '/home/claude/parlourbot/src/games/chess/engine';
import { solveMate, bestMove } from '/home/claude/parlourbot/src/games/chess/bot';
import { mulberry32 } from '/home/claude/parlourbot/src/core/rng';
import { mirrorFen, mirrorUci, rootScores, material, playLine, isMateScore } from '/home/claude/parlourbot/src/games/chess/academy/check';
import { classify, type Theme } from '/home/claude/parlourbot/src/games/chess/academy/motifs';

const SQ = (f: number, r: number) => 'abcdefgh'[f] + (r + 1);
type Pl = Record<string, string>;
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

const DIRS = [[0,1],[0,-1],[1,0],[-1,0],[1,1],[-1,1],[1,-1],[-1,-1]];
function gen(rng: () => number, _br: boolean): string | null {
  const pick = <T,>(a: T[]) => a[Math.floor(rng() * a.length)];
  const pl: Pl = {};
  const free = (sq: string) => !pl[sq];
  const ok = (f: number, r: number) => f >= 0 && f < 8 && r >= 0 && r < 8;
  const put = (rmin: number, rmax: number, pc: string) => {
    for (let i = 0; i < 40; i++) {
      const s = SQ(Math.floor(rng() * 8), rmin + Math.floor(rng() * (rmax - rmin + 1)));
      if (free(s)) { pl[s] = pc; return s; }
    }
    return null;
  };
  const kind = rng() < 0.5 ? 'pin' : 'disc';
  const kf = Math.floor(rng() * 8), kr = 4 + Math.floor(rng() * 4);
  const d = pick(DIRS);
  const diag = d[0] !== 0 && d[1] !== 0;
  // walk away from the black king along -d
  const line: [number, number][] = [];
  for (let i = 1; i < 8; i++) { const f = kf - d[0] * i, r = kr - d[1] * i; if (!ok(f, r)) break; line.push([f, r]); }
  if (line.length < 3) return null;
  pl[SQ(kf, kr)] = rng() < 0.75 ? 'k' : 'q';
  const kingTarget = pl[SQ(kf, kr)] === 'k';
  if (kind === 'pin') {
    const xi = Math.floor(rng() * 2);
    const [xf, xr] = line[xi];
    pl[SQ(xf, xr)] = pick(kingTarget ? ['n', 'b', 'r', 'q', 'n', 'r'] : ['r', 'n', 'b']);
    const si = xi + 1 + Math.floor(rng() * (line.length - xi - 1));
    const [sf, sr] = line[si];
    // a white slider that can reach (sf, sr) in one move from off the line
    const W = diag ? pick(['B', 'Q', 'B']) : pick(['R', 'Q', 'R']);
    const dirs2 = W === 'B' ? DIRS.slice(4) : W === 'R' ? DIRS.slice(0, 4) : DIRS;
    const dd = pick(dirs2.filter((q) => !(q[0] === d[0] && q[1] === d[1]) && !(q[0] === -d[0] && q[1] === -d[1])));
    const k = 1 + Math.floor(rng() * 4);
    const wf = sf + dd[0] * k, wr = sr + dd[1] * k;
    if (!ok(wf, wr) || !free(SQ(wf, wr))) return null;
    for (let i = 1; i < k; i++) { const q = SQ(sf + dd[0] * i, sr + dd[1] * i); if (!free(q)) return null; }
    pl[SQ(wf, wr)] = W;
  } else {
    // white slider Y at the far end, white blocker B in between, target at (kf,kr)
    const yi = 2 + Math.floor(rng() * (line.length - 2));
    const [yf, yr] = line[yi];
    pl[SQ(yf, yr)] = diag ? pick(['B', 'Q']) : pick(['R', 'Q', 'R']);
    const bi = Math.floor(rng() * yi);
    const [bf, br] = line[bi];
    pl[SQ(bf, br)] = pick(['N', 'N', 'B', 'R', 'P']);
    if (pl[SQ(bf, br)] === 'P' && (br === 0 || br === 7)) return null;
  }
  if (kingTarget) { /* king placed */ } else { if (!put(6, 7, 'k')) return null; }
  if (!Object.values(pl).includes('K')) put(0, 1, 'K');
  const np = 2 + Math.floor(rng() * 3);
  for (let i = 0; i < np; i++) put(1, 5, 'P');
  for (let i = 0; i < np; i++) put(2, 6, 'p');
  const extra = 1 + Math.floor(rng() * 3);
  for (let i = 0; i < extra; i++) put(3, 7, pick(['r', 'b', 'n', 'q']));
  for (let i = 0; i < extra; i++) put(0, 4, pick(['R', 'B', 'N']));
  const cnt: Record<string, number> = {};
  for (const v of Object.values(pl)) cnt[v] = (cnt[v] ?? 0) + 1;
  const cap: Record<string, number> = { q: 1, r: 2, b: 2, n: 2, p: 8, k: 1 };
  for (const [kk, v] of Object.entries(cnt)) if (v > (cap[kk.toLowerCase()] ?? 1)) return null;
  for (const [sq, v] of Object.entries(pl)) if ((v === 'p' || v === 'P') && (sq[1] === '1' || sq[1] === '8')) return null;
  const fen = fenOf(pl);
  try {
    const p = Position.fromFen(fen);
    if (p.inCheck()) return null;
    if (Math.abs(material(fen)) > 3) return null;
    return fen;
  } catch { return null; }
}

interface Out { fen: string; line: string[]; alts: string[][]; theme: Theme; text: string; gain: number; margin: number }

function lineFor(fen: string, first: string): { line: string[]; gain: number } | null {
  // our move, best reply, our best: until material is banked
  const us = fen.split(' ')[1];
  const sign = us === 'w' ? 1 : -1;
  const m0 = material(fen) * sign;
  let line = [first];
  let cur = playLine(fen, line);
  for (let ply = 1; ply < 6; ply++) {
    const c = new Chess(cur);
    if (c.isGameOver()) break;
    const b = bestMove(cur, { depth: 5 });
    line.push(b.uci);
    cur = playLine(fen, line);
    if (ply % 2 === 0) {
      const g = material(cur) * sign - m0;
      if (g >= 2) {
        // make sure the opponent cannot immediately win it back: check the resulting position
        const after = bestMove(cur, { depth: 4 });
        const back = -after.score / 100; // our view
        if (back >= g - 1.2 || isMateScore(after.score)) return { line, gain: g };
      }
    }
  }
  return null;
}

it('generate tactics', () => {
  const want: Record<Theme, number> = { fork: 0, pin: 14, skewer: 6, discovered: 14, backrank: 0 };
  const out: Record<Theme, Out[]> = { fork: [], pin: [], skewer: [], discovered: [], backrank: [] };
  const rng = mulberry32(+(process.env.SEED ?? 777));
  const seen = new Set<string>();
  let tries = 0;
  const t0 = Date.now();
  const full = () => (Object.keys(want) as Theme[]).every((k) => out[k].length >= want[k]);
  while (!full() && tries < 200000 && Date.now() - t0 < 900_000) {
    tries++;
    const br = out.backrank.length < want.backrank && rng() < 0.3;
    void br;
    const fen = gen(rng, br);
    if (!fen || seen.has(fen)) continue;
    seen.add(fen);
    if (br) {
      for (const n of [1, 2]) {
        const s = solveMate(fen, n, { exact: true });
        if (!s) continue;
        if (s.moves.length > 1) break;
        const last = s.line[s.line.length - 1];
        const pos = Position.fromFen(playLine(fen, s.line.slice(0, -1)));
        const pc = pos.sq[pos.parseUci(last)! & 63];
        const bkSq = fen.split(' ')[0].split('/')[0].includes('k');
        if (!bkSq || last[3] !== '8' || ![4, 5].includes(Math.abs(pc))) break;
        const flip = rng() < 0.35;
        out.backrank.push({ fen: flip ? mirrorFen(fen) : fen, line: (flip ? s.line.map(mirrorUci) : s.line), alts: [], theme: 'backrank', text: `n=${n}`, gain: 99, margin: 0 });
        break;
      }
      continue;
    }
    // cheap prefilter: any motif move at all?
    const c = new Chess(fen);
    const cands = c.moves().filter((m) => classify(fen, m.uci).length);
    if (!cands.length) continue;
    const rs = rootScores(fen, 4);
    if (rs.length < 3) continue;
    const [b1, b2] = rs;
    const base = material(fen) * 100;
    if (isMateScore(b1.score)) continue;
    if (b1.score < 220 || b1.score - b2.score < 200 || b2.score > 120) continue;
    void base;
    const motifs = classify(fen, b1.uci);
    if (!motifs.length) continue;
    const m = motifs.find((x) => out[x.theme].length < want[x.theme]);
    if (!m) continue;
    // the key move should not just grab a piece for free
    const mi = c.find(b1.uci)!;
    if (mi.captured && mi.captured !== 'p') continue;
    // confirm deeper
    const deep = rootScores(fen, 6);
    if (deep[0].uci !== b1.uci || deep[0].score - deep[1].score < 180 || deep[0].score < 200) continue;
    const ln = lineFor(fen, b1.uci);
    if (!ln) continue;
    // alternatives on our later moves: anything within 40cp of the line move
    const alts: string[][] = [];
    for (let i = 2; i < ln.line.length; i += 2) {
      const f = playLine(fen, ln.line.slice(0, i));
      const r = rootScores(f, 4);
      const lm = r.find((x) => x.uci === ln.line[i])!;
      alts.push(r.filter((x) => x.uci !== ln.line[i] && x.score >= (lm?.score ?? r[0].score) - 30).map((x) => x.uci));
    }
    const flip = rng() < 0.4;
    out[m.theme].push({
      fen: flip ? mirrorFen(fen) : fen, line: flip ? ln.line.map(mirrorUci) : ln.line, alts: flip ? alts.map((a) => a.map(mirrorUci)) : alts,
      theme: m.theme, text: flip ? (classify(mirrorFen(fen), mirrorUci(b1.uci)).find((x) => x.theme === m.theme)?.text ?? m.text) : m.text, gain: ln.gain, margin: deep[0].score - deep[1].score,
    });
    console.log(m.theme, out[m.theme].length, tries, Math.round((Date.now() - t0) / 1000));
  }
  console.log('tries', tries, Date.now() - t0, JSON.stringify(Object.fromEntries(Object.entries(out).map(([k, v]) => [k, v.length]))));
  writeFileSync('/tmp/claude-0/-home-claude/971f7834-b58a-51f7-bfa3-3e919cadca17/scratchpad/academy/tactics-' + process.env.SEED + '.json', JSON.stringify(out, null, 1));
});
