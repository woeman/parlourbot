/**
 * Lost Marbles: pure rules. A 9x9 board, marbles of several colours.
 * Move one marble along a clear orthogonal path; a line of five or more of one colour
 * (across, down or diagonal) is removed and scores. If nothing was removed, new marbles arrive.
 * The game ends when the board is full. No DOM here; deterministic given a seed.
 */
export const SIZE = 9;
export const CELLS = SIZE * SIZE;
export const MIN_LINE = 5;
export const EMPTY = -1;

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

export type LevelId = 'gentle' | 'classic' | 'cruel';
export interface Level {
  id: LevelId;
  label: string;
  colours: number;
  /** marbles that arrive after a move that removes nothing */
  spawn: number;
  /** marbles on the board at the start */
  start: number;
  blurb: string;
}
export const LEVELS: Level[] = [
  { id: 'gentle', label: 'Gentle', colours: 6, spawn: 3, start: 5, blurb: 'Six colours. Gentle is relative. The board still fills.' },
  { id: 'classic', label: 'Classic', colours: 7, spawn: 3, start: 5, blurb: 'Seven colours, three new marbles a turn. The proper misery.' },
  { id: 'cruel', label: 'Cruel', colours: 8, spawn: 3, start: 5, blurb: 'Eight colours. Lines are rare. So is joy.' },
];
export const levelById = (id: string): Level => LEVELS.find((l) => l.id === id) ?? LEVELS[1];

export interface State {
  level: LevelId;
  /** CELLS entries: colour index or EMPTY. Index = row * SIZE + col. */
  grid: number[];
  /** colours of the marbles that arrive next */
  next: number[];
  score: number;
  /** moves made */
  moves: number;
  /** lines removed */
  lines: number;
  /** most marbles removed at once */
  biggest: number;
  /** RNG state (mulberry32 accumulator), so a saved game continues identically */
  rng: number;
  over: boolean;
}

// ---- RNG with explicit, serialisable state ----
function step(a: number): [number, number] {
  a = (a + 0x6d2b79f5) >>> 0;
  let t = a;
  t = Math.imul(t ^ (t >>> 15), t | 1);
  t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
  return [((t ^ (t >>> 14)) >>> 0) / 4294967296, a];
}
class Dice {
  constructor(public a: number) {}
  next(): number {
    const [v, a] = step(this.a);
    this.a = a;
    return v;
  }
  int(n: number): number {
    return Math.floor(this.next() * n);
  }
}

export const rowOf = (i: number) => Math.floor(i / SIZE);
export const colOf = (i: number) => i % SIZE;
export const cellName = (i: number) => `row ${rowOf(i) + 1}, column ${colOf(i) + 1}`;
export const colourName = (c: number) => COLOURS[c].name;

/** Points for removing n marbles at once: 5 → 10, 6 → 14, 7 → 22, 8 → 34, 9 → 50, and on. */
export function points(n: number): number {
  if (n < MIN_LINE) return 0;
  const extra = n - MIN_LINE;
  return 2 * n + 2 * extra * extra;
}

export function empties(grid: readonly number[]): number[] {
  const out: number[] = [];
  for (let i = 0; i < CELLS; i++) if (grid[i] === EMPTY) out.push(i);
  return out;
}

const DIRS: [number, number][] = [[0, 1], [1, 0], [1, 1], [1, -1]];

/** Every marble that is part of a line of MIN_LINE or more running through any of `cells`. */
export function linesThrough(grid: readonly number[], cells: readonly number[]): number[] {
  const hit = new Set<number>();
  for (const c of cells) {
    const colour = grid[c];
    if (colour === EMPTY) continue;
    const r0 = rowOf(c), c0 = colOf(c);
    for (const [dr, dc] of DIRS) {
      const run = [c];
      for (const s of [1, -1]) {
        let r = r0 + dr * s, k = c0 + dc * s;
        while (r >= 0 && r < SIZE && k >= 0 && k < SIZE && grid[r * SIZE + k] === colour) {
          run.push(r * SIZE + k);
          r += dr * s;
          k += dc * s;
        }
      }
      if (run.length >= MIN_LINE) run.forEach((x) => hit.add(x));
    }
  }
  return [...hit].sort((a, b) => a - b);
}

function neighbours(i: number): number[] {
  const r = rowOf(i), c = colOf(i);
  const out: number[] = [];
  if (r > 0) out.push(i - SIZE);
  if (r < SIZE - 1) out.push(i + SIZE);
  if (c > 0) out.push(i - 1);
  if (c < SIZE - 1) out.push(i + 1);
  return out;
}

/** Shortest path of empty cells from `from` to `to` (both included), moving across and down only. */
export function findPath(grid: readonly number[], from: number, to: number): number[] | null {
  if (from === to || grid[from] === EMPTY || grid[to] !== EMPTY) return null;
  const prev = new Int16Array(CELLS).fill(-1);
  prev[from] = from;
  const q = [from];
  for (let h = 0; h < q.length; h++) {
    const cur = q[h];
    for (const n of neighbours(cur)) {
      if (prev[n] !== -1 || grid[n] !== EMPTY) continue;
      prev[n] = cur;
      if (n === to) {
        const path = [to];
        let p = to;
        while (p !== from) {
          p = prev[p];
          path.push(p);
        }
        return path.reverse();
      }
      q.push(n);
    }
  }
  return null;
}

/** Every empty cell the marble at `from` can reach. */
export function reachable(grid: readonly number[], from: number): Set<number> {
  const seen = new Set<number>();
  const q = [from];
  for (let h = 0; h < q.length; h++) {
    for (const n of neighbours(q[h])) {
      if (seen.has(n) || grid[n] !== EMPTY) continue;
      seen.add(n);
      q.push(n);
    }
  }
  return seen;
}

function drawNext(d: Dice, L: Level): number[] {
  return Array.from({ length: L.spawn }, () => d.int(L.colours));
}

export function newGame(level: LevelId, seed: number): State {
  const L = levelById(level);
  const d = new Dice(seed >>> 0);
  let grid: number[];
  // the opening scatter never contains a line
  do {
    grid = Array(CELLS).fill(EMPTY);
    const free = Array.from({ length: CELLS }, (_, i) => i);
    for (let k = 0; k < L.start; k++) {
      const at = free.splice(d.int(free.length), 1)[0];
      grid[at] = d.int(L.colours);
    }
  } while (linesThrough(grid, grid.map((_, i) => i)).length);
  return { level: L.id, grid, next: drawNext(d, L), score: 0, moves: 0, lines: 0, biggest: 0, rng: d.a, over: false };
}

export interface MoveResult {
  state: State;
  path: number[];
  /** removed by the player's move */
  cleared: number[];
  gained: number;
  /** cells where new marbles arrived (empty if the move removed a line) */
  spawned: number[];
  /** removed because the new arrivals happened to make a line */
  spawnCleared: number[];
  spawnGained: number;
}

/** Move a marble. Returns null if the move is illegal (no marble, target taken, or no clear path). */
export function move(s: State, from: number, to: number): MoveResult | null {
  if (s.over) return null;
  const path = findPath(s.grid, from, to);
  if (!path) return null;
  const L = levelById(s.level);
  const grid = s.grid.slice();
  grid[to] = grid[from];
  grid[from] = EMPTY;
  let { score, lines, biggest } = s;
  const cleared = linesThrough(grid, [to]);
  const gained = points(cleared.length);
  const res: MoveResult = { state: s, path, cleared, gained, spawned: [], spawnCleared: [], spawnGained: 0 };
  if (cleared.length) {
    cleared.forEach((i) => (grid[i] = EMPTY));
    score += gained;
    lines += 1;
    biggest = Math.max(biggest, cleared.length);
    res.state = { ...s, grid, score, lines, biggest, moves: s.moves + 1 };
    return res;
  }
  // nothing removed: the next marbles arrive
  const d = new Dice(s.rng);
  const spawned: number[] = [];
  for (const colour of s.next) {
    const free = empties(grid);
    if (!free.length) break;
    const at = free[d.int(free.length)];
    grid[at] = colour;
    spawned.push(at);
  }
  const spawnCleared = linesThrough(grid, spawned);
  const spawnGained = points(spawnCleared.length);
  if (spawnCleared.length) {
    spawnCleared.forEach((i) => (grid[i] = EMPTY));
    score += spawnGained;
    lines += 1;
    biggest = Math.max(biggest, spawnCleared.length);
  }
  const next = drawNext(d, L);
  const over = empties(grid).length === 0;
  res.spawned = spawned;
  res.spawnCleared = spawnCleared;
  res.spawnGained = spawnGained;
  res.state = { ...s, grid, next, score, lines, biggest, moves: s.moves + 1, rng: d.a, over };
  return res;
}

// ---- hints ----

/** How promising a marble of `colour` at `at` is: the most of that colour in any open window of five. */
function promise(grid: readonly number[], at: number, colour: number): number {
  let best = 0;
  const r0 = rowOf(at), c0 = colOf(at);
  for (const [dr, dc] of DIRS) {
    for (let off = -(MIN_LINE - 1); off <= 0; off++) {
      let mine = 0, ok = true;
      for (let k = 0; k < MIN_LINE; k++) {
        const r = r0 + dr * (off + k), c = c0 + dc * (off + k);
        if (r < 0 || r >= SIZE || c < 0 || c >= SIZE) { ok = false; break; }
        const v = grid[r * SIZE + c];
        if (v === colour) mine++;
        else if (v !== EMPTY) { ok = false; break; }
      }
      if (ok) best = Math.max(best, mine);
    }
  }
  return best;
}

export interface Hint {
  from: number;
  to: number;
  /** marbles the move removes at once (0 if it only builds) */
  clears: number;
  /** marbles of that colour in the best open window of five after the move */
  builds: number;
  text: string;
}

/** The most useful move: complete the biggest line if one is ready, otherwise build the most promising open row. */
export function bestMove(s: State): Hint | null {
  if (s.over) return null;
  let best: { from: number; to: number; clears: number; builds: number; val: number } | null = null;
  const g = s.grid.slice();
  for (let from = 0; from < CELLS; from++) {
    const colour = s.grid[from];
    if (colour === EMPTY) continue;
    const reach = reachable(s.grid, from);
    if (!reach.size) continue;
    g[from] = EMPTY;
    const before = promise(g, from, colour);
    for (const to of reach) {
      g[to] = colour;
      const clears = linesThrough(g, [to]).length;
      const builds = clears ? MIN_LINE : promise(g, to, colour);
      g[to] = EMPTY;
      // a clear beats everything; otherwise build, and don't wreck a row the marble already helps
      const val = clears ? 1000 + clears : builds * 10 - before * 6 - (Math.abs(rowOf(to) - 4) + Math.abs(colOf(to) - 4)) * 0.01;
      if (!best || val > best.val) best = { from, to, clears, builds, val };
    }
    g[from] = colour;
  }
  if (!best) return null;
  const name = colourName(s.grid[best.from]);
  const where = `the ${name} marble at ${cellName(best.from)} to ${cellName(best.to)}`;
  let text: string;
  if (best.clears) text = `Move ${where}. That completes a line of ${best.clears}, and a removed line means no new marbles this turn.`;
  else if (best.builds >= 4) text = `Move ${where}. That makes four ${name} in an open row. One more and they go.`;
  else if (best.builds >= 2) text = `Move ${where}. It gathers ${best.builds} ${name} marbles in a row with room for five. Build where there is space.`;
  else text = `Move ${where}. Nothing lines up yet, so keep the middle open and group colours together.`;
  return { from: best.from, to: best.to, clears: best.clears, builds: best.builds, text };
}
