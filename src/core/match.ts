/**
 * Contract for turn-based two-player (or multiplayer) games.
 *
 * Every head-to-head engine implements MatchEngine with plain-JSON state and moves.
 * Seats are filled by a 'human' (local), a 'bot', or — later — a 'remote' player whose
 * moves arrive through a relay. Because the engine is pure (state + move -> state) and
 * moves are serialisable, adding online play means only writing a relay transport that
 * forwards Move objects; no engine or UI rebuild is needed.
 *
 * Hidden-information games (poker, blackjack) keep the full state on the host and expose
 * `viewFor(state, seat)` so a remote player only ever receives what their seat may see.
 */
export type SeatKind = 'human' | 'bot' | 'remote';

export interface Seat {
  kind: SeatKind;
  name: string;
  botLevel?: string;
  profileId?: string;
}

export interface MatchEngine<S, M, Opts = unknown> {
  id: string;
  init(opts: Opts, seed: number): S;
  /** index of the seat to move, or -1 if the game is over / waiting on chance */
  toMove(state: S): number;
  legalMoves(state: S): M[];
  apply(state: S, move: M): S;
  isOver(state: S): boolean;
  /** final score per seat, 1 = win, 0.5 = draw, 0 = loss (or points) */
  result(state: S): number[];
  /** redact hidden information for a given seat; identity for open-information games */
  viewFor?(state: S, seat: number): S;
}

export interface Bot<S, M> {
  chooseMove(state: S, seat: number, level: string, rng: () => number): M | Promise<M>;
}

/** Message shape a future relay will carry. */
export interface RelayMessage<M> {
  matchId: string;
  seq: number;
  seat: number;
  move: M;
}
