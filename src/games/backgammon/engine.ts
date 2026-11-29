/**
 * Backgammon match engine (MatchEngine contract). Pure JSON state and moves.
 *
 * Chance is a separate step: whenever dice are needed, toMove() returns -1 and phase is 'opening' or 'chance'.
 * The HOST (local app today, a relay later) generates the dice and applies { t: 'dice' } / { t: 'opening' }.
 * Players never generate their own rolls, so online play cannot be cheated by a client.
 */
import type { MatchEngine } from '@/core/match';
import {
  type Pos, type Side, type Step, initialSide, legalPlays, posKey, applySteps, stepTarget, doStep, winKind, pips,
} from './core';

export type Seat = 0 | 1;
export type Phase =
  | 'opening' // waiting for the opening roll (chance)
  | 'decide' // player on turn may double or roll
  | 'chance' // waiting for the dice (chance)
  | 'move' // dice rolled, player must play
  | 'offered' // a double was offered: the other player must take or drop
  | 'gameOver' // a game finished; in a match, 'next' starts the following game
  | 'matchOver';

export interface Options {
  /** 0 = single (money) game; otherwise match to N points */
  matchLength: number;
  /** money play only: gammons and backgammons count only after the cube has been turned */
  jacoby: boolean;
  /** use the doubling cube at all */
  cube: boolean;
}

export interface GameResult {
  winner: Seat;
  /** points scored: cube value x (1, 2 or 3) */
  points: number;
  kind: 1 | 2 | 3;
  how: 'played' | 'dropped' | 'resigned';
}

export interface LogEntry {
  seat: Seat;
  kind: 'opening' | 'roll' | 'play' | 'double' | 'take' | 'drop' | 'resign';
  dice?: number[];
  steps?: Step[];
  /** position (mover's perspective) before the play, for review */
  before?: Pos;
  cube?: number;
}

export interface BgState {
  opts: Options;
  /** board[s] is seat s's side in seat s's own numbering (see core.ts) */
  board: [Side, Side];
  turn: Seat;
  phase: Phase;
  /** current roll [a, b] (the opening roll has a = seat 0's die, b = seat 1's die) */
  dice: number[];
  cube: { value: number; owner: -1 | 0 | 1 };
  score: [number, number];
  /** this game is the Crawford game (no doubling) */
  crawford: boolean;
  /** the Crawford game has already been played in this match */
  crawfordDone: boolean;
  gameNo: number;
  result?: GameResult;
  /** results of finished games in the match */
  games: GameResult[];
  log: LogEntry[];
}

export type BgMove =
  | { t: 'opening'; dice: [number, number] }
  | { t: 'dice'; dice: [number, number] }
  | { t: 'roll' }
  | { t: 'double' }
  | { t: 'take' }
  | { t: 'drop' }
  | { t: 'play'; steps: Step[] }
  | { t: 'resign' }
  | { t: 'next' };

export const DEFAULT_OPTS: Options = { matchLength: 0, jacoby: true, cube: true };

export function newMatch(opts: Partial<Options> = {}): BgState {
  const o = { ...DEFAULT_OPTS, ...opts };
  return {
    opts: o,
    board: [initialSide(), initialSide()],
    turn: 0,
    phase: 'opening',
    dice: [],
    cube: { value: 1, owner: -1 },
    score: [0, 0],
    crawford: false,
    crawfordDone: false,
    gameNo: 1,
    games: [],
    log: [],
  };
}

/** Position from seat s's perspective (shares arrays with state: do not mutate). */
export function posFor(s: BgState, seat: Seat): Pos {
  return { me: s.board[seat], opp: s.board[1 - seat] };
}

export function other(seat: Seat): Seat {
  return (1 - seat) as Seat;
}

export function isMatch(s: BgState): boolean {
  return s.opts.matchLength > 0;
}
export function away(s: BgState, seat: Seat): number {
  return s.opts.matchLength - s.score[seat];
}

/** May `seat` offer a double right now (ignoring phase)? */
export function canDouble(s: BgState, seat: Seat): boolean {
  if (!s.opts.cube) return false;
  if (s.cube.owner !== -1 && s.cube.owner !== seat) return false;
  if (isMatch(s)) {
    if (s.crawford) return false;
    // a double that cannot change anything (the player already wins the match with the current cube) is pointless
    if (s.cube.value >= away(s, seat)) return false;
  }
  return true;
}

/** Legal plays for the current roll (UI-friendly: each has steps and resulting position). */
export function currentPlays(s: BgState) {
  if (s.phase !== 'move') return [];
  return legalPlays(posFor(s, s.turn), s.dice[0], s.dice[1]);
}

function cloneState(s: BgState): BgState {
  return structuredClone(s);
}

function startGame(s: BgState) {
  s.board = [initialSide(), initialSide()];
  s.cube = { value: 1, owner: -1 };
  s.phase = 'opening';
  s.dice = [];
  s.result = undefined;
  s.log = [];
}

function afterTurn(s: BgState) {
  s.turn = other(s.turn);
  s.dice = [];
  s.phase = canDouble(s, s.turn) ? 'decide' : 'chance';
}

function finishGame(s: BgState, winner: Seat, kindRaw: 1 | 2 | 3, how: GameResult['how']) {
  let kind = kindRaw;
  if (!isMatch(s) && s.opts.jacoby && s.cube.owner === -1 && s.cube.value === 1) kind = 1;
  const points = how === 'dropped' ? s.cube.value : s.cube.value * kind;
  const r: GameResult = { winner, points, kind: how === 'dropped' ? 1 : kind, how };
  s.result = r;
  s.games.push(r);
  s.dice = [];
  if (isMatch(s)) {
    const before = s.score[winner];
    s.score[winner] = Math.min(s.opts.matchLength, before + points);
    const L = s.opts.matchLength;
    if (s.score[winner] >= L) {
      s.phase = 'matchOver';
      return;
    }
    // Crawford: the game right after someone first reaches match point (1-away) has no doubling.
    if (s.crawford) {
      s.crawford = false;
      s.crawfordDone = true;
    } else if (!s.crawfordDone && L - s.score[winner] === 1 && L - before > 1) {
      s.crawford = true;
    }
    s.phase = 'gameOver';
  } else {
    s.score[winner] += points;
    s.phase = 'matchOver';
  }
}

/** The points the loser would concede by resigning now: the game as it stands (gammon if none borne off). */
export function resignKind(s: BgState, resigner: Seat): 1 | 2 | 3 {
  const loser = s.board[resigner];
  if (loser[0] > 0) return 1;
  for (let i = 19; i <= 25; i++) if (loser[i]) return 3;
  return 2;
}

export function toMove(s: BgState): number {
  switch (s.phase) {
    case 'opening':
    case 'chance':
    case 'matchOver':
      return -1;
    case 'offered':
      return other(s.turn);
    case 'gameOver':
      return s.turn; // either player may press "next"; the engine accepts it from anyone
    default:
      return s.turn;
  }
}

export function legalMoves(s: BgState): BgMove[] {
  switch (s.phase) {
    case 'decide':
      return [{ t: 'roll' }, { t: 'double' }, { t: 'resign' }];
    case 'move':
      return [...currentPlays(s).map((p) => ({ t: 'play' as const, steps: p.steps })), { t: 'resign' }];
    case 'offered':
      return [{ t: 'take' }, { t: 'drop' }];
    case 'gameOver':
      return [{ t: 'next' }];
    default:
      return [];
  }
}

/** Validate a play by replaying its steps one at a time and matching the result to a legal play. */
export function isLegalPlay(s: BgState, steps: Step[]): boolean {
  if (s.phase !== 'move') return false;
  const pos = posFor(s, s.turn);
  const plays = legalPlays(pos, s.dice[0], s.dice[1]);
  if (!steps.length) return plays.length === 1 && plays[0].steps.length === 0;
  const me = pos.me.slice();
  const opp = pos.opp.slice();
  const dice = s.dice[0] === s.dice[1] ? [s.dice[0], s.dice[0], s.dice[0], s.dice[0]] : [s.dice[0], s.dice[1]];
  for (const [f, t] of steps) {
    // find a remaining die that makes this exact step legal
    const di = dice.findIndex((d) => stepTarget(me, opp, f, d) === t);
    if (di < 0) return false;
    dice.splice(di, 1);
    doStep(me, opp, f, t);
  }
  const k = posKey({ me, opp });
  return plays.some((p) => posKey(p.pos) === k);
}

export function apply(state: BgState, m: BgMove): BgState {
  const s = cloneState(state);
  switch (m.t) {
    case 'opening': {
      if (s.phase !== 'opening') throw new Error('not opening');
      const [a, b] = m.dice;
      s.log.push({ seat: 0, kind: 'opening', dice: [a, b] });
      if (a === b) return s; // tie: roll again
      s.turn = a > b ? 0 : 1;
      s.dice = [a, b];
      s.phase = 'move';
      return s;
    }
    case 'roll':
      if (s.phase !== 'decide') throw new Error('cannot roll now');
      s.phase = 'chance';
      return s;
    case 'dice':
      if (s.phase !== 'chance') throw new Error('not waiting for dice');
      s.dice = [m.dice[0], m.dice[1]];
      s.log.push({ seat: s.turn, kind: 'roll', dice: s.dice.slice() });
      s.phase = 'move';
      return s;
    case 'double':
      if (s.phase !== 'decide' || !canDouble(s, s.turn)) throw new Error('cannot double');
      s.log.push({ seat: s.turn, kind: 'double', cube: s.cube.value * 2, before: structuredClone(posFor(s, s.turn)) });
      s.phase = 'offered';
      return s;
    case 'take':
      if (s.phase !== 'offered') throw new Error('no double to take');
      s.cube = { value: s.cube.value * 2, owner: other(s.turn) };
      s.log.push({ seat: other(s.turn), kind: 'take', cube: s.cube.value, before: structuredClone(posFor(s, other(s.turn))) });
      s.phase = 'chance';
      return s;
    case 'drop':
      if (s.phase !== 'offered') throw new Error('no double to drop');
      s.log.push({ seat: other(s.turn), kind: 'drop', cube: s.cube.value, before: structuredClone(posFor(s, other(s.turn))) });
      finishGame(s, s.turn, 1, 'dropped');
      return s;
    case 'play': {
      if (!isLegalPlay(state, m.steps)) throw new Error('illegal play');
      const before = posFor(state, s.turn);
      const after = applySteps(before, m.steps);
      s.board[s.turn] = after.me;
      s.board[other(s.turn)] = after.opp;
      s.log.push({ seat: s.turn, kind: 'play', dice: s.dice.slice(), steps: m.steps, before: structuredClone(before) });
      const k = winKind(after.me, after.opp);
      if (k) finishGame(s, s.turn, k, 'played');
      else afterTurn(s);
      return s;
    }
    case 'resign': {
      if (s.phase === 'gameOver' || s.phase === 'matchOver') throw new Error('game over');
      const loser = (s.phase === 'offered' ? other(s.turn) : s.turn) as Seat;
      s.log.push({ seat: loser, kind: 'resign' });
      finishGame(s, other(loser), resignKind(s, loser), 'resigned');
      return s;
    }
    case 'next':
      if (s.phase !== 'gameOver') throw new Error('not between games');
      s.gameNo++;
      startGame(s);
      return s;
  }
}

/** Host-side dice. A relay would call this (or its own RNG) and broadcast the chance move. */
export function chanceMove(s: BgState, rng: () => number): BgMove | null {
  const d = () => 1 + Math.floor(rng() * 6);
  if (s.phase === 'opening') return { t: 'opening', dice: [d(), d()] };
  if (s.phase === 'chance') return { t: 'dice', dice: [d(), d()] };
  return null;
}

export function isOver(s: BgState): boolean {
  return s.phase === 'matchOver';
}

/** Match: 1 for the match winner. Single game: the points won (+) or lost (-) per seat. */
export function result(s: BgState): number[] {
  if (isMatch(s)) return s.score[0] >= s.opts.matchLength ? [1, 0] : s.score[1] >= s.opts.matchLength ? [0, 1] : [0.5, 0.5];
  const r = s.result;
  if (!r) return [0, 0];
  return r.winner === 0 ? [r.points, -r.points] : [-r.points, r.points];
}

export function pipCounts(s: BgState): [number, number] {
  return [pips(s.board[0]), pips(s.board[1])];
}

export const engine: MatchEngine<BgState, BgMove, Partial<Options>> = {
  id: 'backgammon',
  init: (opts) => newMatch(opts),
  toMove,
  legalMoves,
  apply,
  isOver,
  result,
  viewFor: (s) => s,
};
