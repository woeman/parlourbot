/**
 * Nonograms engine: clues, the line solver, puzzle generation and hints.
 * Pure logic, no DOM. Deterministic given a seed.
 *
 * Cell values: -1 unknown, 0 empty (crossed), 1 filled.
 */
import { mulberry32, type Rng } from '@/core/rng';
import { PICTURES, type Picture } from './pictures';

export type DifficultyId = 'easy' | 'medium' | 'hard' | 'expert';
export const SIZES: Record<DifficultyId, number> = { easy: 5, medium: 10, hard: 15, expert: 20 };

export interface Puzzle {
  w: number;
  h: number;
  /** solution, row-major, 1 = filled */
  cells: number[];
  rows: number[][];
  cols: number[][];
  title: string;
  /** Podrick's glum caption for the reveal */
  caption: string;
  /** colour per filled cell for the reveal (row-major, '' for empty) */
  colours: string[];
  /** library picture id, or 'gen:<seed>' */
  id: string;
  difficulty: string;
}

// ---------- clues ----------

export function lineClue(line: ArrayLike<number>): number[] {
  const out: number[] = [];
  let run = 0;
  for (let i = 0; i < line.length; i++) {
    if (line[i] === 1) run++;
    else if (run) {
      out.push(run);
      run = 0;
    }
  }
  if (run) out.push(run);
  return out;
}

export function cluesOf(w: number, h: number, cells: ArrayLike<number>): { rows: number[][]; cols: number[][] } {
  const rows: number[][] = [], cols: number[][] = [];
  for (let r = 0; r < h; r++) rows.push(lineClue(Array.from({ length: w }, (_, c) => cells[r * w + c])));
  for (let c = 0; c < w; c++) cols.push(lineClue(Array.from({ length: h }, (_, r) => cells[r * w + c])));
  return { rows, cols };
}

// ---------- line solver ----------

/**
 * Settle every cell of a line that is the same in all arrangements of the clue consistent with
 * the known cells. Returns the new line, or null if no arrangement fits.
 */
export function solveLine(clue: number[], line: ArrayLike<number>): number[] | null {
  const n = line.length;
  const k = clue.length;
  // prefix: L[i][j] = cells 0..i-1 hold exactly blocks 0..j-1
  const L: Uint8Array[] = [];
  for (let i = 0; i <= n; i++) L.push(new Uint8Array(k + 1));
  // noZero[i] = number of empties among 0..i-1 (to test "no empty in range" quickly)
  const zeros = new Int32Array(n + 1);
  const ones = new Int32Array(n + 1);
  for (let i = 0; i < n; i++) {
    zeros[i + 1] = zeros[i] + (line[i] === 0 ? 1 : 0);
    ones[i + 1] = ones[i] + (line[i] === 1 ? 1 : 0);
  }
  const noZero = (s: number, e: number) => zeros[e] - zeros[s] === 0;
  L[0][0] = 1;
  for (let i = 1; i <= n; i++) {
    for (let j = 0; j <= k; j++) {
      let v = line[i - 1] !== 1 && L[i - 1][j] === 1;
      if (!v && j > 0) {
        const b = clue[j - 1];
        const s = i - b;
        if (s >= 0 && noZero(s, i)) {
          if (s === 0) v = L[0][j - 1] === 1;
          else v = line[s - 1] !== 1 && L[s - 1][j - 1] === 1;
        }
      }
      L[i][j] = v ? 1 : 0;
    }
  }
  if (!L[n][k]) return null;
  const R: Uint8Array[] = [];
  for (let i = 0; i <= n; i++) R.push(new Uint8Array(k + 1));
  R[n][k] = 1;
  for (let i = n - 1; i >= 0; i--) {
    for (let j = k; j >= 0; j--) {
      let v = line[i] !== 1 && R[i + 1][j] === 1;
      if (!v && j < k) {
        const e = i + clue[j];
        if (e <= n && noZero(i, e)) {
          if (e === n) v = R[n][j + 1] === 1;
          else v = line[e] !== 1 && R[e + 1][j + 1] === 1;
        }
      }
      R[i][j] = v ? 1 : 0;
    }
  }
  const canEmpty = new Uint8Array(n);
  for (let i = 0; i < n; i++) {
    if (line[i] === 1) continue;
    for (let j = 0; j <= k; j++) if (L[i][j] && R[i + 1][j]) {
      canEmpty[i] = 1;
      break;
    }
  }
  const diff = new Int32Array(n + 1);
  for (let j = 0; j < k; j++) {
    const b = clue[j];
    for (let s = 0; s + b <= n; s++) {
      const e = s + b;
      if (!noZero(s, e)) continue;
      const left = s === 0 ? j === 0 : line[s - 1] !== 1 && L[s - 1][j] === 1;
      if (!left) continue;
      const right = e === n ? j + 1 === k : line[e] !== 1 && R[e + 1][j + 1] === 1;
      if (!right) continue;
      diff[s]++;
      diff[e]--;
    }
  }
  const out: number[] = new Array(n);
  let acc = 0;
  for (let i = 0; i < n; i++) {
    acc += diff[i];
    const canFill = acc > 0;
    if (!canFill && !canEmpty[i]) return null;
    out[i] = canFill && canEmpty[i] ? -1 : canFill ? 1 : 0;
    if (line[i] !== -1 && out[i] !== line[i]) return null;
  }
  void ones;
  return out;
}

export interface SolveOutcome {
  grid: number[];
  solved: boolean;
  contradiction: boolean;
  /** number of line-solving passes (a rough difficulty measure) */
  passes: number;
}

/** Iterate row and column line-solving to a fixed point. */
export function lineSolve(w: number, h: number, rows: number[][], cols: number[][], start?: number[]): SolveOutcome {
  const g = start ? start.slice() : new Array(w * h).fill(-1);
  const rowDirty = new Uint8Array(h).fill(1), colDirty = new Uint8Array(w).fill(1);
  let passes = 0;
  let any = true;
  while (any) {
    any = false;
    passes++;
    for (let r = 0; r < h; r++) {
      if (!rowDirty[r]) continue;
      rowDirty[r] = 0;
      const line = g.slice(r * w, r * w + w);
      const res = solveLine(rows[r], line);
      if (!res) return { grid: g, solved: false, contradiction: true, passes };
      for (let c = 0; c < w; c++) if (res[c] !== line[c]) {
        g[r * w + c] = res[c];
        colDirty[c] = 1;
        any = true;
      }
    }
    for (let c = 0; c < w; c++) {
      if (!colDirty[c]) continue;
      colDirty[c] = 0;
      const line = Array.from({ length: h }, (_, r) => g[r * w + c]);
      const res = solveLine(cols[c], line);
      if (!res) return { grid: g, solved: false, contradiction: true, passes };
      for (let r = 0; r < h; r++) if (res[r] !== line[r]) {
        g[r * w + c] = res[r];
        rowDirty[r] = 1;
        any = true;
      }
    }
  }
  return { grid: g, solved: g.every((v) => v !== -1), contradiction: false, passes };
}

// ---------- puzzles ----------

export function fromPicture(p: Picture, difficulty: string): Puzzle {
  const h = p.rows.length, w = p.rows[0].length;
  const cells: number[] = [], colours: string[] = [];
  for (const row of p.rows)
    for (const ch of row) {
      const on = ch !== '.';
      cells.push(on ? 1 : 0);
      colours.push(on ? p.palette[ch] ?? p.palette['#'] ?? '#444' : '');
    }
  const { rows, cols } = cluesOf(w, h, cells);
  return { w, h, cells, rows, cols, title: p.title, caption: p.caption ?? '', colours, id: p.id, difficulty };
}

export function picturesFor(size: number): Picture[] {
  return PICTURES.filter((p) => p.rows.length === size);
}

/** Random blobby image: noise smoothed by a cellular automaton (majority rule), retried until line-solvable. */
export function generateRandom(size: number, seed: number, difficulty: string, stats?: { attempts: number; ms: number }): Puzzle {
  const rng = mulberry32(seed);
  const t0 = typeof performance !== 'undefined' ? performance.now() : Date.now();
  let attempts = 0;
  for (;;) {
    attempts++;
    const density = 0.5 + rng() * 0.12;
    const cells = blobs(size, density, rng);
    const filled = cells.reduce((a, b) => a + b, 0);
    if (filled < size * size * 0.3 || filled > size * size * 0.75) continue;
    const { rows, cols } = cluesOf(size, size, cells);
    const empties = rows.filter((r) => !r.length).length + cols.filter((c) => !c.length).length;
    if (empties > size / 5) continue;
    const out = lineSolve(size, size, rows, cols);
    if (!out.solved) continue;
    if (stats) {
      stats.attempts = attempts;
      stats.ms = (typeof performance !== 'undefined' ? performance.now() : Date.now()) - t0;
    }
    const hue = 20 + Math.floor(rng() * 25); // sepia family
    const colours = cells.map((v, i) => (v ? blobColour(hue, i, size) : ''));
    const [title, caption] = GEN_TITLES[Math.floor(rng() * GEN_TITLES.length)];
    return { w: size, h: size, cells, rows, cols, title, caption, colours, id: `gen:${seed}`, difficulty };
  }
}

const GEN_TITLES: [string, string][] = [
  ['An ink blot.', 'Possibly a portent. Probably just a blot.'],
  ['A rain cloud.', 'Seen from above. It looks no happier from up there.'],
  ['A map of an island.', 'Uninhabited. Sensible place.'],
  ['A damp patch.', 'On the ceiling of the east wing. It is growing.'],
  ['A puddle.', 'Deeper than it looks. They always are.'],
  ['A spill of tea.', 'A tragedy in several shapes.'],
];

function blobColour(hue: number, i: number, size: number): string {
  const r = Math.floor(i / size), c = i % size;
  const l = 42 + ((r + c) / (2 * size)) * 18;
  return `hsl(${(hue + (r - c) + 360) % 360} 32% ${l.toFixed(0)}%)`;
}

export function blobs(size: number, density: number, rng: Rng): number[] {
  let g = Array.from({ length: size * size }, () => (rng() < density ? 1 : 0));
  for (let it = 0; it < 2; it++) {
    const n = g.slice();
    for (let r = 0; r < size; r++)
      for (let c = 0; c < size; c++) {
        let s = 0, t = 0;
        for (let dr = -1; dr <= 1; dr++)
          for (let dc = -1; dc <= 1; dc++) {
            const rr = r + dr, cc = c + dc;
            if (rr < 0 || cc < 0 || rr >= size || cc >= size) continue;
            t++;
            s += g[rr * size + cc];
          }
        n[r * size + c] = s * 2 > t ? 1 : s * 2 < t ? 0 : g[r * size + c];
      }
    g = n;
  }
  return g;
}

// ---------- player state ----------

export interface PlayState {
  /** -1 blank, 1 filled, 0 crossed */
  marks: number[];
}

export function isSolved(p: Puzzle, marks: number[]): boolean {
  // solved when every filled cell matches; crosses are optional
  for (let i = 0; i < p.cells.length; i++) if ((marks[i] === 1 ? 1 : 0) !== p.cells[i]) return false;
  return true;
}

export function mistakes(p: Puzzle, marks: number[]): number[] {
  const out: number[] = [];
  marks.forEach((m, i) => {
    if (m === 1 && p.cells[i] !== 1) out.push(i);
    if (m === 0 && p.cells[i] === 1) out.push(i);
  });
  return out;
}

/** Whether the player's fills in a line match its clue exactly (for greying out clues). */
export function lineSatisfied(clue: number[], line: number[]): boolean {
  const c = lineClue(line.map((v) => (v === 1 ? 1 : 0)));
  return c.length === clue.length && c.every((v, i) => v === clue[i]);
}

/**
 * Per-block satisfaction for clue numbers: a block is ticked off when a run of exactly that length,
 * bounded by the edge or crosses, is matched from the nearest end.
 */
export function satisfiedBlocks(clue: number[], line: number[]): boolean[] {
  const out = clue.map(() => false);
  if (lineSatisfied(clue, line)) return clue.map(() => true);
  // from the left: walk while runs are closed (bounded by cross or edge)
  const runs = (arr: number[]) => {
    const res: number[] = [];
    let i = 0;
    while (i < arr.length) {
      if (arr[i] === 0) {
        i++;
        continue;
      }
      if (arr[i] === -1) break;
      let j = i;
      while (j < arr.length && arr[j] === 1) j++;
      if (j < arr.length && arr[j] === -1) break; // not closed
      res.push(j - i);
      i = j;
    }
    return res;
  };
  const left = runs(line);
  for (let i = 0; i < left.length && i < clue.length; i++) {
    if (left[i] !== clue[i]) break;
    out[i] = true;
  }
  const right = runs(line.slice().reverse());
  for (let i = 0; i < right.length && i < clue.length; i++) {
    const ci = clue.length - 1 - i;
    if (right[i] !== clue[ci]) break;
    out[ci] = true;
  }
  return out;
}

// ---------- hints ----------

export interface Hint {
  kind: 'mistake' | 'line';
  /** 'row' or 'col', and its index */
  axis?: 'row' | 'col';
  index?: number;
  /** cells to highlight */
  cells: number[];
  /** what each highlighted cell should become */
  values?: number[];
  text: string;
}

function lineName(axis: 'row' | 'col', i: number) {
  return `${axis === 'row' ? 'Row' : 'Column'} ${i + 1}`;
}
function listClue(clue: number[]): string {
  if (!clue.length) return '0';
  if (clue.length === 1) return String(clue[0]);
  return clue.slice(0, -1).join(', ') + ' and ' + clue[clue.length - 1];
}

/** Explain in plain English why `after` follows from `before` for this clue. */
export function explainLine(axis: 'row' | 'col', idx: number, clue: number[], before: number[], after: number[]): string {
  const name = lineName(axis, idx);
  const n = before.length;
  const known = before.filter((v) => v !== -1).length;
  const newCells = after.map((v, i) => (before[i] === -1 && v !== -1 ? i : -1)).filter((i) => i >= 0);
  const newFills = newCells.filter((i) => after[i] === 1);
  const sum = clue.reduce((a, b) => a + b, 0);
  const need = sum + Math.max(0, clue.length - 1);
  const filledBefore = before.filter((v) => v === 1).length;
  const lo = axis === 'row' ? 'left' : 'up', hi = axis === 'row' ? 'right' : 'down';
  if (!clue.length) return `${name} has clue 0: cross out every square. An empty line. Relatable.`;
  if (!newFills.length && filledBefore === sum)
    return `${name} has all its blocks (${listClue(clue)}). Cross out the rest. Finished. Would that more things were.`;
  if (known === 0 && need === n)
    return `${name}: blocks ${listClue(clue)}, with gaps, fill all ${n} squares exactly. Only one way. Like Mondays.`;
  if (known === 0)
    return `Overlap rule, ${name}: slide the blocks fully ${lo}, then fully ${hi}. Squares covered both times are filled. Some things are certain.`;
  // edge logic: a fill within the first block's reach of an edge
  const first = clue[0], last = clue[clue.length - 1];
  const firstFill = before.indexOf(1);
  const lastFill = before.lastIndexOf(1);
  if (firstFill >= 0 && firstFill < first && newFills.some((i) => i < first + firstFill && i > firstFill)) {
    let wall = 0;
    while (wall < n && before[wall] === 0) wall++;
    if (firstFill - wall < first)
      return `Edge logic, ${name}: the first block (${first}) must cover the square near that end, so it reaches this far. Walls have their uses.`;
  }
  if (lastFill >= 0 && n - 1 - lastFill < last && newFills.some((i) => i > lastFill - last && i < lastFill)) {
    return `Edge logic, ${name}: the last block (${last}) must cover the square near that end, so it stretches this far. Reluctantly.`;
  }
  const max = Math.max(...clue);
  const newEmpty = newCells.filter((i) => after[i] === 0);
  if (newEmpty.length && !newFills.length) {
    for (const i of newEmpty) {
      const leftRun = i > 0 && before[i - 1] === 1;
      const rightRun = i < n - 1 && before[i + 1] === 1;
      if (!leftRun && !rightRun) continue;
      const dir = leftRun ? -1 : 1;
      let len = 0, j = i + dir;
      while (j >= 0 && j < n && before[j] === 1) {
        len++;
        j += dir;
      }
      if (len === max)
        return `${name}: that run of ${len} is already the longest block, so the square beside it is empty. Knowing when to stop. Rare.`;
    }
    return `${name}: no arrangement of ${listClue(clue)} reaches the marked squares. Cross them out. Left out, like me at Christmas.`;
  }
  return `${name}: every arrangement of ${listClue(clue)} fills the marked squares. Fill them. Inevitable, like rain.`;
}

/**
 * Find the next deduction. If the player has made a mistake, point that out first.
 * Otherwise find the line where line-solving settles new squares (smallest/easiest first).
 */
export function findHint(p: Puzzle, marks: number[]): Hint | null {
  const wrong = mistakes(p, marks);
  if (wrong.length) {
    const i = wrong[0];
    const r = Math.floor(i / p.w) + 1, c = (i % p.w) + 1;
    return { kind: 'mistake', cells: [i], text: `Row ${r}, column ${c} does not fit the clues. Mistakes now show in red. These things happen. Mostly to us.` };
  }
  const known = marks.map((m, i) => (m === 1 ? 1 : m === 0 ? 0 : -1) as number).map((v, i) => (v === -1 ? -1 : p.cells[i] === v ? v : -1));
  // Also treat a blank in a line as unknown even if the player left it (crosses are optional)
  let best: Hint | null = null;
  let bestScore = -Infinity;
  const consider = (axis: 'row' | 'col', idx: number, before: number[], clue: number[], toCell: (i: number) => number) => {
    const after = solveLine(clue, before);
    if (!after) return;
    const newIdx = after.map((v, i) => (before[i] === -1 && v !== -1 ? i : -1)).filter((i) => i >= 0);
    if (!newIdx.length) return;
    const fills = newIdx.filter((i) => after[i] === 1).length;
    // prefer lines that give filled squares, and simpler (fewer known) lines
    const score = fills * 2 + newIdx.length - before.filter((v) => v !== -1).length * 0.1;
    if (score > bestScore) {
      bestScore = score;
      best = {
        kind: 'line', axis, index: idx,
        cells: newIdx.map(toCell),
        values: newIdx.map((i) => after[i]),
        text: explainLine(axis, idx, clue, before, after),
      };
    }
  };
  for (let r = 0; r < p.h; r++) consider('row', r, known.slice(r * p.w, r * p.w + p.w), p.rows[r], (c) => r * p.w + c);
  for (let c = 0; c < p.w; c++) consider('col', c, Array.from({ length: p.h }, (_, r) => known[r * p.w + c]), p.cols[c], (r) => r * p.w + c);
  return best;
}

// ---------- tutorial ----------

export const TUTORIAL_PICTURE: Picture = {
  id: 'tutorial-heart',
  title: 'A heart.',
  caption: 'Mended, for now.',
  rows: ['.#.#.', '#####', '#####', '.###.', '..#..'],
  palette: { '#': '#94503f' },
};
