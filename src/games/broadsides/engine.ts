/**
 * Broadsides: a hidden-fleet naval game on a 10 x 10 chart (pure logic, JSON state).
 * Two seats. Each places a fleet of five ships (5, 4, 3, 3, 2), then they take turns firing at a square.
 * Cells are r * 10 + c, rows A-J top to bottom, columns 1-10 left to right.
 */
import type { MatchEngine } from '@/core/match';
import type { Rng } from '@/core/rng';

export const SIZE = 10;
export const ROWS = 'ABCDEFGHIJ';
export const FLEET = [
  { len: 5, name: 'Ship of the Line' },
  { len: 4, name: 'Frigate' },
  { len: 3, name: 'Corvette' },
  { len: 3, name: 'Sloop' },
  { len: 2, name: 'Cutter' },
] as const;

export type Dir = 'h' | 'v';
export interface ShipPlace {
  /** bow (top-left end) */
  r: number;
  c: number;
  dir: Dir;
}
export interface BsOpts {
  /** ships may not touch, not even at a corner */
  noTouch: boolean;
  /** a hit earns another shot */
  fireAgain: boolean;
}
export const DEFAULT_OPTS: BsOpts = { noTouch: false, fireAgain: false };

export type ShotResult = 'miss' | 'hit' | 'sunk';
export interface LogEntry { seat: number; cell: number; res: ShotResult; ship?: number }

export interface BsState {
  v: 1;
  opts: BsOpts;
  phase: 'place' | 'play' | 'over';
  /** fleets[seat][ship]; null = not placed (or, in a redacted view, still hidden) */
  fleets: (ShipPlace | null)[][];
  ready: [boolean, boolean];
  /** shots[s][cell] for shots fired BY seat s into the other seat's waters: 0 untried, 1 miss, 2 hit */
  shots: number[][];
  /** sunk[s] = indices of seat s's ships that have been sunk */
  sunk: number[][];
  turn: number;
  winner: number;
  log: LogEntry[];
  /** true in a redacted view */
  redacted?: boolean;
}

export type BsMove = { t: 'place'; ships: ShipPlace[] } | { t: 'fire'; cell: number };

export const cellName = (cell: number) => `${ROWS[Math.floor(cell / SIZE)]}${(cell % SIZE) + 1}`;
export function parseCell(name: string): number {
  return ROWS.indexOf(name[0].toUpperCase()) * SIZE + parseInt(name.slice(1), 10) - 1;
}

export function shipCells(s: ShipPlace, len: number): number[] {
  const out: number[] = [];
  for (let k = 0; k < len; k++) out.push(s.dir === 'h' ? s.r * SIZE + s.c + k : (s.r + k) * SIZE + s.c);
  return out;
}
export function fits(s: ShipPlace, len: number): boolean {
  if (s.r < 0 || s.c < 0) return false;
  return s.dir === 'h' ? s.r < SIZE && s.c + len <= SIZE : s.c < SIZE && s.r + len <= SIZE;
}
/** the 8 neighbours of a cell (for the no-touching rule) */
export function around(cell: number): number[] {
  const r = Math.floor(cell / SIZE);
  const c = cell % SIZE;
  const out: number[] = [];
  for (let dr = -1; dr <= 1; dr++) for (let dc = -1; dc <= 1; dc++) {
    if (!dr && !dc) continue;
    const rr = r + dr;
    const cc = c + dc;
    if (rr >= 0 && rr < SIZE && cc >= 0 && cc < SIZE) out.push(rr * SIZE + cc);
  }
  return out;
}

/**
 * Why a ship may not go here, or null if it may. `fleet` holds the other ships (null = unplaced);
 * `skip` is the index being moved.
 */
export function placementError(fleet: (ShipPlace | null)[], idx: number, s: ShipPlace, noTouch: boolean): string | null {
  const len = FLEET[idx].len;
  if (!fits(s, len)) return 'That ship would hang off the edge of the chart.';
  const mine = shipCells(s, len);
  const taken = new Set<number>();
  const near = new Set<number>();
  fleet.forEach((o, j) => {
    if (!o || j === idx) return;
    for (const c of shipCells(o, FLEET[j].len)) {
      taken.add(c);
      if (noTouch) around(c).forEach((a) => near.add(a));
    }
  });
  if (mine.some((c) => taken.has(c))) return 'Ships may not overlap. Even in this navy.';
  if (noTouch && mine.some((c) => near.has(c))) return 'With "no touching" on, ships need a square of sea all round, corners too.';
  return null;
}

export function fleetError(ships: (ShipPlace | null)[], noTouch: boolean): string | null {
  if (ships.length !== FLEET.length || ships.some((s) => !s)) return 'Place all five ships first.';
  for (let i = 0; i < ships.length; i++) {
    const e = placementError(ships.slice(0, i), i, ships[i]!, noTouch);
    if (e) return e;
  }
  return null;
}

export function randomFleet(rng: Rng, noTouch: boolean, spread = false): ShipPlace[] {
  for (;;) {
    const ships: ShipPlace[] = [];
    let ok = true;
    for (let i = 0; i < FLEET.length && ok; i++) {
      ok = false;
      for (let tries = 0; tries < 200; tries++) {
        const dir: Dir = rng() < 0.5 ? 'h' : 'v';
        const len = FLEET[i].len;
        const s: ShipPlace = { dir, r: Math.floor(rng() * (dir === 'v' ? SIZE - len + 1 : SIZE)), c: Math.floor(rng() * (dir === 'h' ? SIZE - len + 1 : SIZE)) };
        // "spread" (used by the expert) also avoids touching even when it is allowed, most of the time
        const strict = noTouch || (spread && tries < 120);
        if (!placementError(ships, i, s, strict)) { ships.push(s); ok = true; break; }
      }
    }
    if (ok) return ships;
  }
}

/** which ship of `fleet` covers `cell`, or -1 */
export function shipAt(fleet: (ShipPlace | null)[], cell: number): number {
  for (let j = 0; j < fleet.length; j++) {
    const s = fleet[j];
    if (s && shipCells(s, FLEET[j].len).includes(cell)) return j;
  }
  return -1;
}

export function init(opts: Partial<BsOpts> = {}): BsState {
  return {
    v: 1, opts: { ...DEFAULT_OPTS, ...opts }, phase: 'place',
    fleets: [FLEET.map(() => null), FLEET.map(() => null)], ready: [false, false],
    shots: [Array(SIZE * SIZE).fill(0), Array(SIZE * SIZE).fill(0)], sunk: [[], []],
    turn: 0, winner: -1, log: [],
  };
}

export function toMove(s: BsState): number {
  if (s.phase === 'place') return s.ready[0] ? (s.ready[1] ? -1 : 1) : 0;
  if (s.phase === 'play') return s.turn;
  return -1;
}

export function check(s: BsState, m: BsMove): string | null {
  const seat = toMove(s);
  if (seat < 0) return 'The battle is over.';
  if (m.t === 'place') {
    if (s.phase !== 'place') return 'The fleets are already at sea.';
    return fleetError(m.ships, s.opts.noTouch);
  }
  if (s.phase !== 'play') return 'Place your fleet first.';
  if (!Number.isInteger(m.cell) || m.cell < 0 || m.cell >= SIZE * SIZE) return 'That is not on the chart.';
  if (s.shots[seat][m.cell]) return 'You have already fired there. The sea does not forget.';
  return null;
}

export function apply(s: BsState, m: BsMove): BsState {
  const err = check(s, m);
  if (err) throw new Error(err);
  const seat = toMove(s);
  if (m.t === 'place') {
    const fleets = s.fleets.map((f) => f.slice());
    fleets[seat] = m.ships.map((x) => ({ ...x }));
    const ready: [boolean, boolean] = [...s.ready] as [boolean, boolean];
    ready[seat] = true;
    return { ...s, fleets, ready, phase: ready[0] && ready[1] ? 'play' : 'place', turn: 0 };
  }
  const foe = 1 - seat;
  const shots = s.shots.map((x) => x.slice());
  const sunk = s.sunk.map((x) => x.slice());
  const ship = shipAt(s.fleets[foe], m.cell);
  let res: ShotResult = 'miss';
  shots[seat][m.cell] = ship >= 0 ? 2 : 1;
  if (ship >= 0) {
    res = 'hit';
    if (shipCells(s.fleets[foe][ship]!, FLEET[ship].len).every((c) => shots[seat][c] === 2)) {
      res = 'sunk';
      sunk[foe].push(ship);
    }
  }
  const log = [...s.log, { seat, cell: m.cell, res, ...(ship >= 0 ? { ship } : {}) }];
  const won = sunk[foe].length === FLEET.length;
  const again = ship >= 0 && s.opts.fireAgain && !won;
  return { ...s, shots, sunk, log, phase: won ? 'over' : 'play', winner: won ? seat : -1, turn: won || again ? seat : foe };
}

/** Hide the other seat's unsunk ships (all ships are shown once the battle is over). */
export function viewFor(s: BsState, seat: number): BsState {
  if (s.phase === 'over') return s;
  const foe = 1 - seat;
  const fleets = s.fleets.map((f) => f.slice());
  fleets[foe] = s.fleets[foe].map((sh, j) => (s.sunk[foe].includes(j) ? sh : null));
  return { ...s, fleets, redacted: true };
}

export const engine: MatchEngine<BsState, BsMove, Partial<BsOpts>> = {
  id: 'broadsides',
  init: (opts) => init(opts),
  toMove,
  legalMoves(s) {
    const seat = toMove(s);
    if (seat < 0 || s.phase !== 'play') return [];
    const out: BsMove[] = [];
    for (let c = 0; c < SIZE * SIZE; c++) if (!s.shots[seat][c]) out.push({ t: 'fire', cell: c });
    return out;
  },
  apply,
  isOver: (s) => s.phase === 'over',
  result: (s) => (s.winner < 0 ? [0, 0] : s.winner === 0 ? [1, 0] : [0, 1]),
  viewFor,
};

/** Cells of seat's sunk ships, as known to the other side. */
export function sunkCells(s: BsState, owner: number): Set<number> {
  const out = new Set<number>();
  for (const j of s.sunk[owner]) {
    const sh = s.fleets[owner][j];
    if (sh) shipCells(sh, FLEET[j].len).forEach((c) => out.add(c));
  }
  return out;
}
