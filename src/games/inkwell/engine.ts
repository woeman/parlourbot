/**
 * Inkwell: pure game logic. No DOM, no Preact.
 *
 * Scoring follows the standard two-pass rule for repeated letters (see RULES.md):
 *  1. mark every letter in the right place as 'correct' and use up that answer letter;
 *  2. left to right, mark a remaining letter 'present' only while the answer still has an
 *     unused copy of it; otherwise 'absent'.
 */
import { dailySeed, mulberry32, shuffle, hashString, type Rng } from '@/core/rng';

export type Mark = 'correct' | 'present' | 'absent';
export const WORD_LEN = 5;
export const MAX_GUESSES = 6;

export function scoreGuess(guess: string, answer: string): Mark[] {
  const g = guess.toUpperCase();
  const a = answer.toUpperCase();
  const marks: Mark[] = Array(WORD_LEN).fill('absent');
  const left: Record<string, number> = {};
  for (let i = 0; i < WORD_LEN; i++) {
    if (g[i] === a[i]) marks[i] = 'correct';
    else left[a[i]] = (left[a[i]] ?? 0) + 1;
  }
  for (let i = 0; i < WORD_LEN; i++) {
    if (marks[i] === 'correct') continue;
    const c = g[i];
    if (left[c] > 0) {
      marks[i] = 'present';
      left[c]--;
    }
  }
  return marks;
}

/** compact numeric code for a mark pattern (base 3), used for partitioning */
export function patternCode(marks: Mark[]): number {
  let n = 0;
  for (const m of marks) n = n * 3 + (m === 'correct' ? 2 : m === 'present' ? 1 : 0);
  return n;
}

const RANK: Record<Mark, number> = { absent: 1, present: 2, correct: 3 };
/** Best-known status per letter, for the on-screen keyboard. */
export function keyStatuses(rows: { word: string; marks: Mark[] }[]): Record<string, Mark> {
  const out: Record<string, Mark> = {};
  for (const r of rows) {
    for (let i = 0; i < WORD_LEN; i++) {
      const c = r.word[i];
      const m = r.marks[i];
      if (!out[c] || RANK[m] > RANK[out[c]]) out[c] = m;
    }
  }
  return out;
}

// ---------- word lists ----------

export interface WordLists {
  answers: string[];
  guesses: Set<string>;
}

export function parseList(text: string): string[] {
  return text.split(/\s+/).filter((w) => w.length === WORD_LEN);
}

let cached: Promise<WordLists> | null = null;
/** Lazily loads the bundled lists (separate chunks, so the app shell stays small). */
export function loadWordLists(): Promise<WordLists> {
  if (!cached) {
    cached = Promise.all([import('./data/answers.txt?raw'), import('./data/guesses.txt?raw')]).then(([a, g]) => {
      const answers = parseList(a.default);
      const guesses = new Set(parseList(g.default));
      for (const w of answers) guesses.add(w);
      return { answers, guesses };
    });
  }
  return cached;
}

// ---------- puzzle selection ----------

/** Fixed seed for the master shuffle so the answer order is not alphabetical. */
const MASTER_SEED = hashString('inkwell:answers:v1');

/** Days since 1 Jan 2026 for a YYYY-MM-DD key (calendar arithmetic, time-zone free). */
export function dayNumber(dateKey: string): number {
  const [y, m, d] = dateKey.split('-').map(Number);
  return Math.round((Date.UTC(y, m - 1, d) - Date.UTC(2026, 0, 1)) / 864e5);
}

/**
 * The daily answer: identical for everyone on a given local date, needs no network.
 * The list is shuffled once with a fixed seed, then reshuffled per cycle with
 * `dailySeed('inkwell', 'cycle-<n>')`; day d of the cycle takes slot d. So within each run of
 * N days (N = answer count, about five and a half years) no answer repeats.
 */
export function dailyAnswer(answers: string[], dateKey: string): string {
  const n = answers.length;
  const day = dayNumber(dateKey);
  const cycle = Math.floor(day / n);
  const pos = ((day % n) + n) % n;
  const master = shuffle(answers, mulberry32(MASTER_SEED));
  const perm = shuffle(master, mulberry32(dailySeed('inkwell', `cycle-${cycle}`)));
  return perm[pos];
}

/** Puzzle number shown to the player (1 on launch day). */
export function puzzleNumber(dateKey: string): number {
  return dayNumber(dateKey) + 1;
}

export function practiceAnswer(answers: string[], rng: Rng): string {
  return answers[Math.floor(rng() * answers.length)];
}

// ---------- strict mode ----------

/**
 * Strict mode: every revealed hint must be used. Letters marked correct must stay in place,
 * and letters marked present must appear (as many times as they have been revealed).
 * Returns a reason sentence, or null if the guess is allowed.
 */
export function strictViolation(guess: string, rows: { word: string; marks: Mark[] }[]): string | null {
  const ord = ['first', 'second', 'third', 'fourth', 'fifth'];
  for (const r of rows) {
    for (let i = 0; i < WORD_LEN; i++) {
      if (r.marks[i] === 'correct' && guess[i] !== r.word[i]) return `The ${ord[i]} letter must be ${r.word[i]}.`;
    }
    const need: Record<string, number> = {};
    for (let i = 0; i < WORD_LEN; i++) {
      if (r.marks[i] !== 'absent') need[r.word[i]] = (need[r.word[i]] ?? 0) + 1;
    }
    for (const [c, k] of Object.entries(need)) {
      const have = [...guess].filter((x) => x === c).length;
      if (have < k) return k > 1 ? `The word must contain ${k} ${c}s.` : `The word must contain ${c}.`;
    }
  }
  return null;
}

// ---------- hints ----------

/** Words still possible given every row so far. */
export function candidates(pool: string[], rows: { word: string; marks: Mark[] }[]): string[] {
  const codes = rows.map((r) => ({ w: r.word, c: patternCode(r.marks) }));
  return pool.filter((ans) => codes.every((r) => patternCode(scoreGuess(r.w, ans)) === r.c));
}

/** Expected number of words left after guessing `g` (lower is better). */
export function expectedRemaining(g: string, cands: string[]): number {
  const buckets = new Map<number, number>();
  for (const a of cands) {
    const k = patternCode(scoreGuess(g, a));
    buckets.set(k, (buckets.get(k) ?? 0) + 1);
  }
  let s = 0;
  for (const v of buckets.values()) s += v * v;
  return s / cands.length;
}

/** A good next guess among the candidates (so it always fits what is known). */
export function suggestGuess(cands: string[], rng: Rng = mulberry32(1)): { word: string; expected: number } {
  if (cands.length <= 2) return { word: cands[0], expected: 1 };
  const pool = cands.length > 250 ? shuffle(cands, rng).slice(0, 250) : cands;
  const target = cands.length > 600 ? shuffle(cands, rng).slice(0, 600) : cands;
  let best = pool[0];
  let bestE = Infinity;
  for (const g of pool) {
    const e = expectedRemaining(g, target) * (cands.length / target.length);
    if (e < bestE) {
      bestE = e;
      best = g;
    }
  }
  return { word: best, expected: bestE };
}

/** A friendly opening word from the answer list rich in common letters. */
export const OPENERS = ['CRANE', 'SLATE', 'TRACE', 'STARE', 'ROAST', 'LEANT', 'SNARE', 'CRATE'];

export interface LetterReveal {
  kind: 'position' | 'present' | 'absent';
  letter: string;
  index?: number;
}

/**
 * Reveal one new fact about the answer: prefer placing a letter the player knows is present,
 * then a present letter they have not found, then rule out a commonly-tried letter.
 */
export function revealLetter(answer: string, rows: { word: string; marks: Mark[] }[], rng: Rng): LetterReveal | null {
  const known = new Set<number>();
  for (const r of rows) r.marks.forEach((m, i) => m === 'correct' && known.add(i));
  const keys = keyStatuses(rows);
  const presentLetters = Object.keys(keys).filter((c) => keys[c] === 'present');
  // 1) a yellow letter: tell them where it goes
  for (const c of presentLetters) {
    const i = [...answer].findIndex((x, j) => x === c && !known.has(j));
    if (i >= 0) return { kind: 'position', letter: c, index: i };
  }
  // 2) an untried letter that is in the word
  const untried = [...new Set(answer)].filter((c) => !keys[c]);
  if (untried.length) return { kind: 'present', letter: untried[Math.floor(rng() * untried.length)] };
  // 3) any unsolved position
  const open = [...Array(WORD_LEN).keys()].filter((i) => !known.has(i));
  if (open.length) {
    const i = open[Math.floor(rng() * open.length)];
    return { kind: 'position', letter: answer[i], index: i };
  }
  return null;
}

// ---------- share text ----------

const SQUARE: Record<Mark, string> = { correct: '\u{1F7E9}', present: '\u{1F7E8}', absent: '⬜' };
export function shareText(opts: { title: string; rows: Mark[][]; won: boolean; strict: boolean; hints: number }): string {
  const score = opts.won ? String(opts.rows.length) : 'X';
  const head = `${opts.title} ${score}/${MAX_GUESSES}${opts.strict ? '*' : ''}${opts.hints ? ` (${opts.hints} hint${opts.hints === 1 ? '' : 's'})` : ''}`;
  return [head, '', ...opts.rows.map((r) => r.map((m) => SQUARE[m]).join(''))].join('\n');
}
