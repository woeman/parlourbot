import type { TutorialScript } from '@/tutorial/types';
import type { MoveInfo } from './engine';
import type { Mark } from './Board';

/** One board position per "do it yourself" step of the tutorial, in order. */
export interface TutorialStage {
  fen: string;
  /** which moves the board accepts */
  allow: (m: MoveInfo) => boolean;
  /** event emitted when done (matches the step's waitFor) */
  event: string;
  marks?: Mark[];
  /** nudge shown when the player tries something else */
  nudge: string;
}

export const TUTORIAL_STAGES: TutorialStage[] = [
  { fen: '7k/8/8/8/p7/8/8/R6K w - - 0 1', allow: (m) => m.uci === 'a1a4', event: 'rook', marks: [{ square: 'a4', kind: 'ring', color: 'warn' }], nudge: 'Tap the rook in the corner, then the pawn on a4.' },
  { fen: '7k/8/8/1n6/8/8/8/K4B2 w - - 0 1', allow: (m) => m.uci === 'f1b5', event: 'bishop', marks: [{ square: 'b5', kind: 'ring', color: 'warn' }], nudge: 'The bishop is on f1. Slide it diagonally to b5.' },
  { fen: '7k/8/8/8/6r1/8/8/K2Q4 w - - 0 1', allow: (m) => m.uci === 'd1g4', event: 'queen', marks: [{ square: 'g4', kind: 'ring', color: 'warn' }], nudge: 'Tap the queen on d1, then the rook on g4.' },
  { fen: 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1', allow: (m) => m.piece === 'n', event: 'knight', marks: [{ square: 'b1', kind: 'ring', color: 'warn' }, { square: 'g1', kind: 'ring', color: 'warn' }], nudge: 'Tap a knight (the horse), then one of its dots.' },
  { fen: 'rnbqkbnr/ppp1pppp/8/3p4/4P3/8/PPPP1PPP/RNBQKBNR w KQkq d6 0 2', allow: (m) => m.uci === 'e4d5', event: 'pawn', marks: [{ square: 'd5', kind: 'ring', color: 'warn' }], nudge: 'Your pawn on e4 captures diagonally, onto d5.' },
  { fen: '4k3/8/8/8/8/8/8/R3K3 w - - 0 1', allow: (m) => m.check, event: 'check', nudge: 'Move the rook to the top row, in line with the black king.' },
  { fen: '4r2k/8/8/8/8/8/8/4K3 w - - 0 1', allow: () => true, event: 'escaped', marks: [{ square: 'e8', kind: 'ring', color: 'bad' }], nudge: 'Tap your king and step off the e-file.' },
  { fen: '4k3/8/8/8/8/8/5PPP/4K2R w K - 0 1', allow: (m) => m.castle === 'K', event: 'castled', marks: [{ square: 'g1', kind: 'ring', color: 'warn' }], nudge: 'Tap the king, then g1, two squares toward the rook.' },
  { fen: '6k1/5ppp/8/8/8/8/8/R5K1 w - - 0 1', allow: (m) => m.mate, event: 'mate', nudge: 'The black king is boxed in by its own pawns. Reach the top row.' },
];

export const tutorial: TutorialScript = {
  title: 'How to play Chess',
  steps: [
    { say: 'Chess. Two armies, one board. Trap the enemy king and you win. That is all. That is plenty.', pose: 'wave', target: '[data-tut="board"]' },
    { say: 'Rooks move in straight lines, any distance. Take the pawn on a4: tap the rook, then a4.', target: '[data-tut="board"]', waitFor: 'rook', hint: 'Rook on a1, pawn on a4' },
    { say: 'Bishops move diagonally, any distance. Take the knight on b5.', target: '[data-tut="board"]', waitFor: 'bishop', hint: 'Bishop f1 to b5' },
    { say: 'The queen moves like a rook and a bishop combined. Take the rook on g4. Ruthless. Good.', target: '[data-tut="board"]', waitFor: 'queen', hint: 'Queen d1 to g4' },
    { say: 'Knights jump in an L: two squares, then one sideways. They hop over pieces. Move a knight.', target: '[data-tut="board"]', waitFor: 'knight', hint: 'Tap a knight, then a dot' },
    { say: 'Pawns step forward, two squares on their first go, but capture diagonally. Take on d5.', target: '[data-tut="board"]', waitFor: 'pawn', hint: 'Pawn e4 takes d5' },
    { say: 'The king moves one square any way. Attacking it is "check". Give check with your rook.', target: '[data-tut="board"]', waitFor: 'check', hint: 'Rook to a8' },
    { say: 'Now you are in check. You must escape at once: move the king off the rook\'s line.', target: '[data-tut="board"]', waitFor: 'escaped', hint: 'Move your king sideways' },
    { say: 'Castling: the king steps two squares toward a rook, which hops over it. Only if neither has moved.', target: '[data-tut="board"]', waitFor: 'castled', hint: 'King e1 to g1' },
    { say: 'Checkmate: check with no escape. It wins the game. Mate the king on g8.', target: '[data-tut="board"]', waitFor: 'mate', hint: 'Rook to the top row' },
    { say: 'Two oddities: a pawn reaching the far end becomes a queen (or anything), and en passant. The rules page has both.' },
    { say: 'New game: choose your opponent, your colour and a clock. Each opponent shows a rough rating.', target: '[data-tut="newgame"]' },
    { say: 'Below the board: take back, offer a draw, resign, explain the last move, and copy the game.', target: '[data-tut="actions"]' },
    { say: 'The lightbulb suggests a move and says why. Not in rated games, naturally. Honour, and so on.', target: '[data-tut="hint"]', pose: 'bow' },
  ],
};
