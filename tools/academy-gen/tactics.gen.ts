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

function gen(rng: () => number, backrank: boolean): string | null {
  const pick = <T,>(a: T[]) => a[Math.floor(rng() * a.length)];
  const pl: Pl = {};
  const free = (sq: string) => !pl[sq];
  const put = (rmin: number, rmax: number, pc: string) => {
    for (let i = 0; i < 40; i++) {
      const s = SQ(Math.floor(rng() * 8), rmin + Math.floor(rng() * (rmax - rmin + 1)));
      if (free(s)) { pl[s] = pc; return s; }
    }
    return null;
  };
  const bk = pick(['g8', 'g8', 'h8', 'f8', 'e8', 'c8', 'b8', 'g7', 'e7']);
  pl[bk] = 'k';
  const wk = pick(['g1', 'g1', 'h1', 'f1', 'c1', 'b1', 'g2', 'e1']);
  pl[wk] = 'K';
  if (backrank) {
    const f = bk.charCodeAt(0) - 97;
    for (const df of [-1, 0, 1]) { const ff = f + df; if (ff >= 0 && ff < 8 && rng() < 0.9) pl[SQ(ff, 6)] = 'p'; }
  }
  const wf = wk.charCodeAt(0) - 97;
  for (const df of [-1, 0, 1]) { const ff = wf + df; if (ff >= 0 && ff < 8 && rng() < 0.75 && free(SQ(ff, 1))) pl[SQ(ff, 1)] = 'P'; }
  const np = 2 + Math.floor(rng() * 3);
  for (let i = 0; i < np; i++) put(2, 5, 'P');
  for (let i = 0; i < np; i++) put(2, 6, 'p');
  const pieces = ['q', 'r', 'r', 'b', 'b', 'n', 'n'];
  const nb = 2 + Math.floor(rng() * 3), nw = 2 + Math.floor(rng() * 3);
  const take = (n: number) => { const a = pieces.slice(); const o: string[] = []; for (let i = 0; i < n; i++) o.push(a.splice(Math.floor(rng() * a.length), 1)[0]); return o; };
  for (const pc of take(nb)) put(backrank ? 3 : 2, 7, pc);
  for (const pc of take(nw)) put(0, backrank ? 5 : 5, pc.toUpperCase());
  const fen = fenOf(pl);
  try {
    const p = Position.fromFen(fen);
    if (p.inCheck()) return null;
    if (Math.abs(material(fen)) > 2) return null;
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
  const want: Record<Theme, number> = { fork: 0, pin: 8, skewer: 4, discovered: 8, backrank: 0 };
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
