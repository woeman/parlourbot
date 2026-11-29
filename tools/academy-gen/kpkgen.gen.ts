import { it } from 'vitest';
import { writeFileSync } from 'node:fs';
import { Position, sqName } from '/home/claude/parlourbot/src/games/chess/engine';
import { probe, rateMoves } from '/home/claude/parlourbot/src/games/chess/academy/kpk';
import { mulberry32 } from '/home/claude/parlourbot/src/core/rng';
const fenOf = (wk: number, bk: number, p: number, stm: string) => {
  const b: string[] = new Array(64).fill('');
  b[wk] = 'K'; b[bk] = 'k'; b[p] = 'P';
  let s = '';
  for (let r = 7; r >= 0; r--) { let e = 0; for (let f = 0; f < 8; f++) { const c = b[r * 8 + f]; if (!c) { e++; continue; } if (e) { s += e; e = 0; } s += c; } if (e) s += e; if (r) s += '/'; }
  return `${s} ${stm} - - 0 1`;
};
const dist = (a: number, b: number) => Math.max(Math.abs((a & 7) - (b & 7)), Math.abs((a >> 3) - (b >> 3)));
it('kpk gen', () => {
  const rng = mulberry32(42);
  const out: Record<string, { fen: string; goal: string; ok: number; n: number; d: number }[]> = { opp: [], hold: [], square: [] };
  const seen = new Set<string>();
  for (let t = 0; t < 400000; t++) {
    const p = 8 + Math.floor(rng() * 40), wk = Math.floor(rng() * 64), bk = Math.floor(rng() * 64);
    const f = p & 7;
    if (f === 0 || f === 7) continue;
    const kind = rng() < 0.4 ? 'opp' : rng() < 0.6 ? 'hold' : 'square';
    const stm = kind === 'opp' ? 'w' : 'b';
    let fen: string; try { fen = fenOf(wk, bk, p, stm); Position.fromFen(fen); } catch { continue; }
    if (seen.has(fen)) continue; seen.add(fen);
    const pr = probe(Position.fromFen(fen)); if (!pr) continue;
    const ms = rateMoves(fen);
    if (kind === 'opp') {
      if (pr.result !== 'win' || dist(wk, p) > 2 || dist(bk, p) > 3 || pr.dist > 40 || pr.dist < 9) continue;
      const wins = ms.filter((m) => m.result === 'win').length;
      if (wins !== 1 || ms.length < 5) continue;
      if (out.opp.length < 10) out.opp.push({ fen, goal: 'win', ok: wins, n: ms.length, d: pr.dist });
    } else if (kind === 'hold') {
      if (pr.result !== 'draw' || dist(wk, p) > 2 || dist(bk, p) > 3 || (p >> 3) < 2) continue;
      const draws = ms.filter((m) => m.result === 'draw').length;
      if (draws !== 1 || ms.length < 4) continue;
      if (out.hold.length < 8) out.hold.push({ fen, goal: 'draw', ok: draws, n: ms.length, d: 0 });
    } else {
      if (pr.result !== 'draw' || dist(wk, p) < 4 || dist(bk, p) < 3) continue;
      const draws = ms.filter((m) => m.result === 'draw').length;
      if (draws > 2 || ms.length < 4) continue;
      if (out.square.length < 8) out.square.push({ fen, goal: 'draw', ok: draws, n: ms.length, d: 0 });
    }
    if (out.opp.length >= 10 && out.hold.length >= 8 && out.square.length >= 8) break;
  }
  for (const k of Object.keys(out)) out[k].sort((a, b) => a.d - b.d);
  console.log(JSON.stringify(out, null, 0));
  writeFileSync('/tmp/claude-0/-home-claude/971f7834-b58a-51f7-bfa3-3e919cadca17/scratchpad/academy/kpk.json', JSON.stringify(out, null, 1));
});
