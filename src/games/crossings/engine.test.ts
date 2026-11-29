import { describe, expect, it } from 'vitest';
import { mulberry32 } from '@/core/rng';
import {
  BLANK, CENTER, DIST, N, PREMIUM, RACK, VALUES, analysePlay, apply, badWords, fullBag, moveError, newGame, parseSq,
  rackValue, sqName, unseenFor, viewFor, winners, type CrMove, type CrState, type Placement,
} from './engine';
import { Lexicon } from './lexicon';
import { allPlacements, toPlacements } from './movegen';
import { CFG, LEVEL_IDS, chooseExchange, chooseMove, leaveValue, suggest, type CrLevel } from './bot';
import { handle, setLexiconSource } from './brain';
import { TUTORIAL } from './tutorialData';
import def from './def';

// node built-ins, typed loosely (the project has no @types/node)
type Bytes = Uint8Array & { buffer: ArrayBuffer };
const fs = (await import('node:' + 'fs')) as { readFileSync(p: string, enc?: string): Bytes & string };
const here = (rel: string) => decodeURIComponent(new URL(rel, import.meta.url).pathname);
const stderr = (globalThis as unknown as { process: { stderr: { write(s: string): void } } }).process.stderr;
const bin: Bytes = Uint8Array.from(atob(String(fs.readFileSync(here('./data/lexicon.b64.txt'), 'utf8')).trim()), (ch) => ch.charCodeAt(0));
const lex = new Lexicon(bin);
// the raw ENABLE list is only present once data/build-lexicon.mjs has downloaded it
let enableText = '';
try { enableText = fs.readFileSync(here('../../../node_modules/.cache/parlour-words/enable1.txt'), 'utf8'); } catch { /* not downloaded */ }
const enable = enableText
  .split(/\r?\n/).map((w) => w.trim()).filter((w) => /^[a-z]{2,15}$/.test(w));

const across = (word: string, start: string, blanks: number[] = []): Placement[] =>
  [...word].map((letter, i) => ({ sq: parseSq(start) + i, letter, ...(blanks.includes(i) ? { blank: true } : {}) }));
const down = (word: string, start: string): Placement[] => [...word].map((letter, i) => ({ sq: parseSq(start) + i * N, letter }));
const boardWith = (...plays: Placement[][]) => {
  const b = Array(N * N).fill('');
  for (const p of plays) for (const t of p) b[t.sq] = t.blank ? t.letter.toLowerCase() : t.letter;
  return b;
};

describe('equipment', () => {
  it('has the standard 100 tiles worth 187 points, with two blanks', () => {
    const bag = fullBag();
    expect(bag.length).toBe(100);
    expect(bag.filter((t) => t === BLANK).length).toBe(2);
    expect(bag.reduce((a, t) => a + VALUES[t], 0)).toBe(187);
    expect(DIST.E).toBe(12);
    expect(VALUES.Q).toBe(10);
    expect(VALUES.K).toBe(5);
  });
  it('has the standard premium layout: 8 TW, 17 DW (with the centre), 12 TL, 24 DL, symmetric', () => {
    const count = (p: string) => PREMIUM.filter((x) => x === p).length;
    expect([count('TW'), count('DW'), count('TL'), count('DL')]).toEqual([8, 17, 12, 24]);
    expect(PREMIUM[CENTER]).toBe('DW');
    expect(PREMIUM[parseSq('A1')]).toBe('TW');
    expect(PREMIUM[parseSq('D1')]).toBe('DL');
    expect(PREMIUM[parseSq('F2')]).toBe('TL');
    expect(PREMIUM[parseSq('B2')]).toBe('DW');
    expect(PREMIUM[parseSq('H1')]).toBe('TW');
    for (let r = 0; r < N; r++) for (let c = 0; c < N; c++) {
      expect(PREMIUM[r * N + c]).toBe(PREMIUM[c * N + r]);
      expect(PREMIUM[r * N + c]).toBe(PREMIUM[(14 - r) * N + c]);
    }
    expect(sqName(CENTER)).toBe('H8');
  });
});

describe('dictionary', () => {
  it.skipIf(!enable.length)('contains exactly the ENABLE words (2-15 letters)', () => {
    expect(lex.words).toBe(enable.length);
    const all = [...lex.all()];
    expect(all.length).toBe(enable.length);
    expect(all[0]).toBe(enable[0].toUpperCase());
    for (let i = 0; i < all.length; i += 997) expect(all[i]).toBe(enable[i].toUpperCase());
  });
  it('looks words up and rejects non-words', () => {
    for (const w of ['JO', 'XU', 'CAT', 'QUARTZ', 'ZYZZYVA', 'rains', 'soak']) expect(lex.has(w)).toBe(true);
    for (const w of ['QZ', 'CATX', 'A', '', 'XYZZY']) expect(lex.has(w)).toBe(false);
  });
  it.skipIf(!enable.length)('gives alphabetical indexes and commonness tiers', () => {
    for (let i = 0; i < enable.length; i += 1231) expect(lex.indexOf(enable[i])).toBe(i);
    expect(lex.tier('cat')).toBe(0);
    expect(lex.tier('house')).toBe(0);
    expect(lex.tier('zyzzyva')).toBeGreaterThanOrEqual(3);
    expect(lex.tier('notaword')).toBe(-1);
  });
  it('ships compact', () => {
    expect(bin.length).toBeLessThan(500_000);
  });
});

describe('play geometry and scoring', () => {
  const empty = Array(N * N).fill('');
  it('scores the first word with the centre double word', () => {
    const a = analysePlay(empty, across('CAT', 'G8'));
    expect(a.ok).toBe(true);
    expect(a.score).toBe((3 + 1 + 1) * 2);
  });
  it('requires the centre and two letters on the first move', () => {
    expect(analysePlay(empty, across('CAT', 'A1')).error).toMatch(/centre/);
    expect(analysePlay(empty, [{ sq: CENTER, letter: 'A' }]).error).toMatch(/two letters/);
  });
  it('rejects gaps, bends and floating words', () => {
    const b = boardWith(across('CAT', 'G8'));
    expect(analysePlay(b, [{ sq: parseSq('A1'), letter: 'A' }, { sq: parseSq('B1'), letter: 'T' }]).error).toMatch(/join on/);
    expect(analysePlay(b, [{ sq: parseSq('J8'), letter: 'S' }, { sq: parseSq('L8'), letter: 'S' }]).error).toMatch(/gaps/);
    expect(analysePlay(b, [{ sq: parseSq('J8'), letter: 'S' }, { sq: parseSq('K9'), letter: 'S' }]).error).toMatch(/straight line/);
  });
  it('counts premiums only for new tiles and scores cross words', () => {
    // CAT on G8..I8; play S at J8 making CATS (J8 plain)
    const b = boardWith(across('CAT', 'G8'));
    expect(analysePlay(b, [{ sq: parseSq('J8'), letter: 'S' }]).score).toBe(6);
    // AXE down from J7: J7 A, J8 X (makes CATX? no) -> use H7/H9 to form a cross word through A of CAT
    const p = [{ sq: parseSq('H7'), letter: 'Q' }, { sq: parseSq('H9'), letter: 'T' }]; // QAT down H7..H9
    const a = analysePlay(b, p);
    expect(a.ok).toBe(true);
    expect(a.words.map((w) => w.word)).toEqual(['QAT']);
    // H7 and H9 are plain squares
    expect(a.score).toBe(10 + 1 + 1);
  });
  it('a blank scores nothing but still takes the word multiplier', () => {
    const a = analysePlay(empty, across('ZAP', 'H8', [0]));
    expect(a.score).toBe((0 + 1 + 3) * 2);
  });
  it('adds 50 for using all seven tiles', () => {
    const a = analysePlay(empty, across('QUARTZY', 'B8'));
    expect(a.bingo).toBe(true);
    // B8 plain? row 8: A8 TW, D8 DL, H8 DW, L8 DL. QUARTZY on B..H: Q B8, U C8, A D8(DL), R E8, T F8, Z G8, Y H8(DW)
    expect(a.score).toBe((10 + 1 + 2 + 1 + 1 + 10 + 4) * 2 + 50);
  });
  it('reports bad words through the dictionary', () => {
    const a = analysePlay(empty, across('CATZ', 'H8'));
    expect(badWords(a, lex)).toEqual(['CATZ']);
  });
});

describe('turns and the end of the game', () => {
  it('deals seven tiles each and draws after a play', () => {
    const s = newGame({ players: 3 }, 5);
    expect(s.racks.map((r) => r.length)).toEqual([7, 7, 7]);
    expect(s.bag.length).toBe(100 - 21);
  });
  it('exchanges only with seven or more in the bag, and keeps tile counts', () => {
    let s = newGame({ players: 2 }, 9);
    const before = [...s.bag, ...s.racks.flat()].sort().join('');
    s = apply(s, { kind: 'exchange', tiles: s.racks[0].slice(0, 3) });
    expect([...s.bag, ...s.racks.flat()].sort().join('')).toBe(before);
    expect(s.turn).toBe(1);
    expect(s.scoreless).toBe(1);
    const low = { ...s, bag: s.bag.slice(0, 6) };
    expect(moveError(low, { kind: 'exchange', tiles: [low.racks[1][0]] })).toMatch(/seven or more/);
  });
  it('ends after six scoreless turns, each player losing their rack', () => {
    let s = newGame({ players: 2 }, 3);
    for (let i = 0; i < 6; i++) s = apply(s, { kind: 'pass' });
    expect(s.over).toBe(true);
    expect(s.scores).toEqual([-rackValue(s.racks[0]), -rackValue(s.racks[1])]);
  });
  it('going out wins the other racks', () => {
    const board = boardWith(across('CAT', 'G8'));
    let s: CrState = { ...newGame({ players: 2, bag: [], racks: [['S'], ['Q', 'Z']], board }, 1), scores: [10, 10] };
    s = apply(s, { kind: 'place', tiles: [{ sq: parseSq('J8'), letter: 'S' }] });
    expect(s.over).toBe(true);
    expect(s.final!.out).toBe(0);
    expect(s.scores).toEqual([10 + 6 + 20, 10 - 20]);
    expect(winners(s)).toEqual([0]);
  });
  it('hides other racks and the bag order in a seat view', () => {
    const s = newGame({ players: 2 }, 11);
    const v = viewFor(s, 1);
    expect(v.racks[1]).toEqual(s.racks[1]);
    expect(v.racks[0].every((t) => t === '#')).toBe(true);
    expect(v.bag.every((t) => t === '#')).toBe(true);
    expect(unseenFor(v, 1).length).toBe(100 - 7);
  });
});

/** brute force: every legal one- and two-tile placement */
function bruteSmall(board: string[], rack: string[]): Set<string> {
  const out = new Set<string>();
  const letters = (t: string) => (t === BLANK ? [...'ABCDEFGHIJKLMNOPQRSTUVWXYZ'].map((l) => ({ letter: l, blank: true })) : [{ letter: t, blank: false }]);
  const key = (tiles: Placement[]) => tiles.map((t) => `${t.sq}${t.blank ? t.letter.toLowerCase() : t.letter}`).sort().join(',');
  const ok = (tiles: Placement[]) => { const a = analysePlay(board, tiles); return a.ok && badWords(a, lex).length === 0; };
  const emptySqs = board.map((t, i) => (t ? -1 : i)).filter((i) => i >= 0);
  const near = emptySqs.filter((i) => [i - 1, i + 1, i - N, i + N].some((j) => j >= 0 && j < N * N && board[j] && (Math.abs((j % N) - (i % N)) <= 1)));
  for (const s1 of near) for (let a = 0; a < rack.length; a++) for (const L1 of letters(rack[a])) {
    const t1 = { sq: s1, letter: L1.letter, ...(L1.blank ? { blank: true } : {}) };
    if (ok([t1])) out.add(key([t1]));
    for (const s2 of emptySqs) {
      if (s2 === s1) continue;
      if (Math.floor(s2 / N) !== Math.floor(s1 / N) && s2 % N !== s1 % N) continue;
      if (Math.abs(s2 - s1) > 2 * N && Math.abs(s2 - s1) > 14) continue;
      for (let b = 0; b < rack.length; b++) {
        if (b === a) continue;
        for (const L2 of letters(rack[b])) {
          const t2 = { sq: s2, letter: L2.letter, ...(L2.blank ? { blank: true } : {}) };
          if (ok([t1, t2])) out.add(key([t1, t2]));
        }
      }
    }
  }
  return out;
}

describe('move generator', () => {
  const position = () => {
    let s = newGame({ players: 2 }, 2024);
    const rng = mulberry32(77);
    for (let i = 0; i < 10 && !s.over; i++) s = apply(s, chooseMove(viewFor(s, s.turn), 'dankworth', lex, rng));
    return s;
  };
  it('every generated move is legal, uses real words and is scored correctly', () => {
    const s = position();
    for (const rack of [s.racks[s.turn], ['?', 'E', 'S', 'T', 'R', 'A', 'N'], ['Q', 'U', 'I', 'Z', 'X', '?', 'J']]) {
      const moves = allPlacements(s.board, rack, lex);
      expect(moves.length).toBeGreaterThan(10);
      const seen = new Set<string>();
      for (const m of moves) {
        const tiles = toPlacements(m);
        const key = tiles.map((t) => `${t.sq}${t.blank ? t.letter.toLowerCase() : t.letter}`).sort().join(',');
        expect(seen.has(key)).toBe(false);
        seen.add(key);
        const a = analysePlay(s.board, tiles);
        expect(a.ok, a.error).toBe(true);
        expect(badWords(a, lex)).toEqual([]);
        expect(m.score).toBe(a.score);
      }
    }
  });
  it('finds every one- and two-tile play (checked by brute force)', () => {
    const s = position();
    for (const rack of [s.racks[s.turn], ['?', 'Q', 'E', 'O', 'X', 'A', 'S']]) {
      const gen = new Set(allPlacements(s.board, rack, lex).filter((m) => m.sq.length <= 2)
        .map((m) => toPlacements(m).map((t) => `${t.sq}${t.blank ? t.letter.toLowerCase() : t.letter}`).sort().join(',')));
      const brute = bruteSmall(s.board, rack);
      expect([...brute].filter((k) => !gen.has(k))).toEqual([]);
      expect(gen.size).toBe(brute.size);
    }
  });
  it('is fast even with two blanks on a busy board', () => {
    let s = newGame({ players: 2 }, 99);
    const rng = mulberry32(3);
    for (let i = 0; i < 16 && !s.over; i++) s = apply(s, chooseMove(viewFor(s, s.turn), 'dankworth', lex, rng));
    const t0 = performance.now();
    const n = allPlacements(s.board, ['?', '?', 'E', 'S', 'R', 'T', 'A'], lex).length;
    const ms = performance.now() - t0;
    stderr.write(`\nGEN two blanks: ${n} moves in ${Math.round(ms)} ms`);
    expect(ms).toBeLessThan(1500);
    const t1 = performance.now();
    suggest(viewFor({ ...s, racks: s.racks.map((r, i) => (i === s.turn ? ['?', '?', 'E', 'S', 'R', 'T', 'A'] : r)) }, s.turn), lex);
    stderr.write(`\nHINT two blanks: ${Math.round(performance.now() - t1)} ms`);
  });
  it('finds the opening bingo', () => {
    const empty = Array(N * N).fill('');
    const moves = allPlacements(empty, [...'RETAINS'], lex);
    expect(moves.some((m) => m.sq.length === 7)).toBe(true);
    expect(moves.every((m) => m.sq.some((q) => q === CENTER))).toBe(true);
  });
});

describe('bots', () => {
  it('lists the levels in def.bots, weakest first', () => {
    expect(def.bots!.map((b) => b.id)).toEqual(LEVEL_IDS);
    const r = def.bots!.map((b) => b.rating);
    expect([...r].sort((a, b) => a - b)).toEqual(r);
    expect(def.status).toBe('ready');
    expect(def.room).toBe('word');
  });
  it('leave values prefer blanks and S, dislike Q and duplicates', () => {
    expect(leaveValue(['?', 'S'])).toBeGreaterThan(leaveValue(['E', 'R']));
    expect(leaveValue(['Q'])).toBeLessThan(0);
    expect(leaveValue(['I', 'I', 'U'])).toBeLessThan(leaveValue(['E', 'R', 'T']));
    expect(chooseExchange([...'QVVUUIW']).tiles.length).toBeGreaterThanOrEqual(4);
  });
  it('weak staff only play common words and stay short', () => {
    let s = newGame({ players: 2 }, 31);
    const rng = mulberry32(5);
    for (let i = 0; i < 16 && !s.over; i++) {
      const m = chooseMove(viewFor(s, s.turn), 'dora', lex, rng);
      if (m.kind === 'place') {
        const ws = analysePlay(s.board, m.tiles).words.map((w) => w.word);
        for (const w of ws) { expect(lex.tier(w)).toBe(0); expect(w.length).toBeLessThanOrEqual(CFG.dora.maxLen); }
        expect(m.tiles.length).toBeLessThan(RACK);
      }
      s = apply(s, m);
    }
  });
  it('the hint names a play, its score and a reason', () => {
    const s = newGame({ players: 2, bag: fullBag().slice(0, 50), racks: [[...'QUARTZE'], [...'AEIOUST']] }, 1);
    const h = suggest(viewFor(s, 0), lex);
    expect(h.move.kind).toBe('place');
    expect(h.text).toMatch(/^Play [A-Z]+ (across|down) from [A-O]\d+ for \d+\./);
    expect(h.score).toBeGreaterThan(30);
  });
});

/** play a full seeded game; returns final scores and checks every move */
function playGame(levels: CrLevel[], seed: number): { scores: number[]; maxMs: number } {
  let s = newGame({ players: levels.length }, seed);
  const rng = mulberry32(seed * 7 + 1);
  let maxMs = 0, guard = 0;
  while (!s.over && guard++ < 200) {
    const view = viewFor(s, s.turn);
    const t0 = performance.now();
    const m: CrMove = chooseMove(view, levels[s.turn], lex, rng);
    maxMs = Math.max(maxMs, performance.now() - t0);
    expect(moveError(s, m)).toBeNull();
    if (m.kind === 'place') expect(badWords(analysePlay(s.board, m.tiles), lex)).toEqual([]);
    s = apply(s, m);
  }
  expect(s.over).toBe(true);
  // tiles are conserved
  const onBoard = s.board.filter(Boolean).length;
  expect(onBoard + s.bag.length + s.racks.flat().length).toBe(100);
  return { scores: s.scores, maxMs };
}

describe('bot ladder (seeded games)', () => {
  const pairs: [CrLevel, CrLevel][] = [['dora', 'lugg'], ['lugg', 'grimshaw'], ['grimshaw', 'fennimore'], ['fennimore', 'dankworth']];
  for (const [weak, strong] of pairs) {
    it(`${strong} outscores ${weak} over 8 games`, () => {
      let wWeak = 0, wStrong = 0, pWeak = 0, pStrong = 0, maxMs = 0;
      for (let g = 0; g < 8; g++) {
        // alternate who moves first
        const order: CrLevel[] = g % 2 ? [weak, strong] : [strong, weak];
        const r = playGame(order, 1000 + g);
        const sw = r.scores[order.indexOf(weak)], ss = r.scores[order.indexOf(strong)];
        pWeak += sw; pStrong += ss;
        if (ss > sw) wStrong++; else if (sw > ss) wWeak++;
        maxMs = Math.max(maxMs, r.maxMs);
      }
      stderr.write(`\nLADDER ${weak} vs ${strong}: wins ${wWeak}-${wStrong}, avg ${Math.round(pWeak / 8)}-${Math.round(pStrong / 8)}, slowest move ${Math.round(maxMs)} ms`);
      expect(maxMs).toBeLessThan(1000);
      expect(pStrong).toBeGreaterThan(pWeak);
      expect(wStrong).toBeGreaterThan(wWeak);
    }, 120_000);
  }
});

describe('worker handler', () => {
  it('loads the dictionary lazily and answers checks, validation, moves and hints', async () => {
    setLexiconSource(async () => bin.buffer.slice(bin.byteOffset, bin.byteOffset + bin.byteLength) as ArrayBuffer);
    expect((await handle({ kind: 'load' })).words).toBe(lex.words);
    expect((await handle({ kind: 'check', words: ['JO', 'QX'] })).valid).toEqual([true, false]);
    const empty = Array(N * N).fill('');
    expect((await handle({ kind: 'validate', board: empty, tiles: across('CATZ', 'H8') })).bad).toEqual(['CATZ']);
    const s = newGame({ players: 2 }, 4);
    const r = await handle({ kind: 'move', state: viewFor(s, 0), level: 'dankworth', seed: 1 });
    expect(moveError(s, r.move!)).toBeNull();
    expect((await handle({ kind: 'hint', state: viewFor(s, 0) })).hint!.text.length).toBeGreaterThan(10);
  });
});

describe('tutorial position', () => {
  it('uses real words and the scripted moves are legal', () => {
    let s = newGame({ players: 2, bag: TUTORIAL.bag, racks: TUTORIAL.racks, board: TUTORIAL.board }, 1);
    for (const w of ['RAIN', 'RAINS', 'DREAD', 'SOAK']) expect(lex.has(w)).toBe(true);
    for (const m of TUTORIAL.script) {
      const a = analysePlay(s.board, m);
      expect(a.ok, a.error).toBe(true);
      expect(badWords(a, lex)).toEqual([]);
      s = apply(s, { kind: 'place', tiles: m });
    }
  });
});
