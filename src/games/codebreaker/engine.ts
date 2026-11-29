/**
 * Codebreaker: pure logic. No DOM.
 *
 * A code is an array of colour indices (0..colours-1), one per slot.
 * Feedback for a guess against the secret (the standard rule, see RULES.md):
 *   exact     = slots where guess and secret hold the same colour
 *   misplaced = (sum over colours of min(count in guess, count in secret)) - exact
 */
import { mulberry32, type Rng } from '@/core/rng';

export type LevelId = 'easy' | 'classic' | 'hard';
export interface Level {
  id: LevelId;
  label: string;
  pegs: number;
  colours: number;
  guesses: number;
  repeats: boolean;
  blurb: string;
}

export const LEVELS: Level[] = [
  { id: 'easy', label: 'Easy', pegs: 4, colours: 6, guesses: 10, repeats: false, blurb: 'Four pegs, six colours, never the same colour twice.' },
  { id: 'classic', label: 'Classic', pegs: 4, colours: 6, guesses: 10, repeats: true, blurb: 'Four pegs, six colours, repeats allowed. Ten tries.' },
  { id: 'hard', label: 'Hard', pegs: 5, colours: 8, guesses: 12, repeats: true, blurb: 'Five pegs, eight colours, repeats allowed. Twelve tries.' },
];
export const levelById = (id: LevelId): Level => LEVELS.find((l) => l.id === id) ?? LEVELS[1];

/** The colour set: muted storybook pigments, each with its own shape for colour-blind players. */
export const COLOURS = [
  { name: 'Claret', fill: '#8e3b42', mark: 'circle', ink: '#f6ecd8' },
  { name: 'Moss', fill: '#4d7652', mark: 'triangle', ink: '#f6ecd8' },
  { name: 'Ink', fill: '#2f4677', mark: 'square', ink: '#f6ecd8' },
  { name: 'Ochre', fill: '#d0a03f', mark: 'diamond', ink: '#2a2017' },
  { name: 'Violet', fill: '#6f5486', mark: 'star', ink: '#f6ecd8' },
  { name: 'Bone', fill: '#ece2c8', mark: 'cross', ink: '#2a2017' },
  { name: 'Soot', fill: '#2b2724', mark: 'moon', ink: '#e9dfc8' },
  { name: 'Rust', fill: '#b8683a', mark: 'bar', ink: '#2a2017' },
] as const;

export interface Feedback {
  exact: number;
  misplaced: number;
}

export function score(secret: readonly number[], guess: readonly number[]): Feedback {
  let exact = 0;
  const cs = new Array(8).fill(0);
  const cg = new Array(8).fill(0);
  for (let i = 0; i < secret.length; i++) {
    if (secret[i] === guess[i]) exact++;
    cs[secret[i]]++;
    cg[guess[i]]++;
  }
  let common = 0;
  for (let c = 0; c < 8; c++) common += Math.min(cs[c], cg[c]);
  return { exact, misplaced: common - exact };
}

/** fast integer form: exact * 8 + misplaced */
function scoreKey(a: Uint8Array, ai: number, b: Uint8Array, bi: number, pegs: number, cs: Int8Array): number {
  let exact = 0;
  cs.fill(0);
  for (let i = 0; i < pegs; i++) {
    const x = a[ai + i];
    const y = b[bi + i];
    if (x === y) exact++;
    else {
      cs[x]++;
      cs[y + 8]++;
    }
  }
  let common = 0;
  for (let c = 0; c < 8; c++) common += cs[c] < cs[c + 8] ? cs[c] : cs[c + 8];
  return exact * 8 + common;
}

/** Every code allowed by the level, packed flat (pegs bytes each). */
export function allCodes(level: Level): Uint8Array {
  const { pegs, colours, repeats } = level;
  const out: number[] = [];
  const cur = new Array(pegs).fill(0);
  const rec = (i: number) => {
    if (i === pegs) {
      out.push(...cur);
      return;
    }
    for (let c = 0; c < colours; c++) {
      if (!repeats && cur.slice(0, i).includes(c)) continue;
      cur[i] = c;
      rec(i + 1);
    }
  };
  rec(0);
  return Uint8Array.from(out);
}

export function randomCode(level: Level, rng: Rng): number[] {
  const code: number[] = [];
  while (code.length < level.pegs) {
    const c = Math.floor(rng() * level.colours);
    if (!level.repeats && code.includes(c)) continue;
    code.push(c);
  }
  return code;
}

export function dailyCode(seed: number): number[] {
  return randomCode(levelById('classic'), mulberry32(seed));
}

export interface Row {
  guess: number[];
  fb: Feedback;
}

/** All codes still consistent with every row of feedback. */
export function candidates(level: Level, rows: readonly Row[]): number[][] {
  const all = allCodes(level);
  const p = level.pegs;
  const out: number[][] = [];
  const n = all.length / p;
  for (let k = 0; k < n; k++) {
    const code = Array.from(all.subarray(k * p, k * p + p));
    if (rows.every((r) => { const f = score(code, r.guess); return f.exact === r.fb.exact && f.misplaced === r.fb.misplaced; })) out.push(code);
  }
  return out;
}

export function isValidGuess(level: Level, guess: readonly number[]): boolean {
  if (guess.length !== level.pegs) return false;
  if (guess.some((c) => c < 0 || c >= level.colours || !Number.isInteger(c))) return false;
  if (!level.repeats && new Set(guess).size !== guess.length) return false;
  return true;
}

/** Knuth-style minimax over the consistent codes: the guess whose worst-case answer leaves the fewest codes. */
export function minimaxGuess(level: Level, cands: number[][], budget = 1_500_000, rng: Rng = mulberry32(7)): { guess: number[]; worst: number } {
  const p = level.pegs;
  const C = cands.length;
  if (C <= 2) return { guess: cands[0], worst: 1 };
  const flat = new Uint8Array(C * p);
  cands.forEach((c, i) => flat.set(c, i * p));
  // which guesses to try, and against which codes (sample when the table would be too big)
  let gi = Array.from({ length: C }, (_, i) => i);
  let ti = gi;
  if (C * C > budget) {
    const tSize = Math.min(C, Math.max(300, Math.floor(Math.sqrt(budget) * 1.5)));
    ti = sample(C, tSize, rng);
    const gSize = Math.max(30, Math.floor(budget / ti.length));
    gi = sample(C, Math.min(C, gSize), rng);
  }
  const counts = new Int32Array(64);
  const cs = new Int8Array(16);
  let best = -1;
  let bestWorst = Infinity;
  for (const g of gi) {
    counts.fill(0);
    let worst = 0;
    for (const t of ti) {
      const k = scoreKey(flat, g * p, flat, t * p, p, cs);
      const v = ++counts[k];
      if (v > worst) {
        worst = v;
        if (worst >= bestWorst) break;
      }
    }
    if (worst < bestWorst) {
      bestWorst = worst;
      best = g;
    }
  }
  const scale = ti.length === C ? 1 : C / ti.length;
  return { guess: cands[best], worst: Math.max(1, Math.round(bestWorst * scale)) };
}

function sample(n: number, k: number, rng: Rng): number[] {
  const idx = Array.from({ length: n }, (_, i) => i);
  for (let i = 0; i < k; i++) {
    const j = i + Math.floor(rng() * (n - i));
    [idx[i], idx[j]] = [idx[j], idx[i]];
  }
  return idx.slice(0, k);
}

/** A sensible first guess before any clues. */
export function openingGuess(level: Level): number[] {
  if (level.id === 'easy') return [0, 1, 2, 3];
  if (level.pegs === 4) return [0, 0, 1, 1]; // Knuth's opening
  return [0, 0, 1, 1, 2];
}

export interface Deduction {
  remaining: number;
  /** slot -> colour fixed in every remaining code */
  fixed: { slot: number; colour: number }[];
  /** colours that appear in no remaining code (only colours that have been tried) */
  absent: number[];
  /** colours present in every remaining code */
  present: number[];
}

export function deduce(level: Level, rows: readonly Row[], cands: number[][]): Deduction {
  const fixed: Deduction['fixed'] = [];
  for (let s = 0; s < level.pegs; s++) {
    const c0 = cands[0]?.[s];
    if (c0 !== undefined && cands.every((c) => c[s] === c0)) fixed.push({ slot: s, colour: c0 });
  }
  const tried = new Set(rows.flatMap((r) => r.guess));
  const absent: number[] = [];
  const present: number[] = [];
  for (let col = 0; col < level.colours; col++) {
    if (!cands.some((c) => c.includes(col))) {
      if (tried.has(col)) absent.push(col);
    } else if (cands.every((c) => c.includes(col))) present.push(col);
  }
  return { remaining: cands.length, fixed, absent, present };
}

export const colourName = (c: number) => COLOURS[c].name;
export const codeName = (code: readonly number[]) => code.map(colourName).join(', ');

function list(xs: string[]): string {
  if (xs.length <= 1) return xs.join('');
  return `${xs.slice(0, -1).join(', ')} and ${xs[xs.length - 1]}`;
}

export interface HintResult {
  guess: number[];
  text: string;
}

/**
 * Podrick's hint: a guess consistent with all feedback, and the reasoning.
 * Easy: any consistent code (cheap). Classic and hard: Knuth-style minimax over the consistent codes.
 */
export function hint(level: Level, rows: readonly Row[], rng: Rng = mulberry32(11)): HintResult {
  if (rows.length === 0) {
    const g = openingGuess(level);
    return {
      guess: g,
      text: level.id === 'easy'
        ? `No clues yet, so try four different colours: ${codeName(g)}. Every answer tells you something.`
        : `No clues yet. Open with two pairs: ${codeName(g)}. A famous mathematician did. It ended well for him.`,
    };
  }
  const cands = candidates(level, rows);
  if (cands.length === 0) return { guess: [], text: 'No code fits those clues. Something has gone very wrong. Probably the weather.' };
  const d = deduce(level, rows, cands);
  const last = rows[rows.length - 1];
  const facts: string[] = [];
  if (d.fixed.length) facts.push(`every code that fits has ${list(d.fixed.map((f) => `${colourName(f.colour)} in slot ${f.slot + 1}`))}`);
  if (d.absent.length && d.fixed.length < 2) facts.push(`${list(d.absent.map(colourName))} ${d.absent.length === 1 ? 'is' : 'are'} not in it at all`);
  else if (d.present.length) facts.push(`${list(d.present.map(colourName))} must be in it somewhere`);
  if (cands.length === 1) {
    return { guess: cands[0], text: `Only one code fits every clue: ${codeName(cands[0])}. Logic has cornered it.` };
  }
  let guess: number[];
  let tail: string;
  if (level.id === 'easy') {
    guess = cands[Math.floor(rng() * cands.length)];
    tail = `Try ${codeName(guess)}: it fits every clue.`;
  } else {
    const m = minimaxGuess(level, cands, level.id === 'hard' ? 1_200_000 : 2_000_000, rng);
    guess = m.guess;
    tail = `Try ${codeName(guess)}: it fits every clue, and at worst ${m.worst <= 1 ? 'reveals the answer' : `leaves about ${m.worst}`}.`;
  }
  const lead = facts.length
    ? `${cands.length} codes fit. ${cap(facts.join('; '))}.`
    : `${last.fb.exact} exact and ${last.fb.misplaced} misplaced leaves ${cands.length} possible codes.`;
  return { guess, text: `${lead} ${tail}` };
}

const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);
