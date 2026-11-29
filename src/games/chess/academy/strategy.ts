/**
 * Strategy lessons: a few steps each (position, arrows, plain words), some with a small task, then a quiz.
 * Move tasks are checked by the engine in the tests (every accepted move is within a small margin of the
 * engine's best); tap tasks are checked by computing the property (isolated pawn, open file, outpost...).
 */
import type { Arrow, Mark } from '../Board';

export type Task =
  | { kind: 'move'; accept: string[]; right: string; wrong: string }
  | { kind: 'tap'; squares: string[]; right: string; wrong: string; property: Property };
/** what makes a tap answer right (re-computed by the tests) */
export type Property =
  | 'isolated' | 'doubled' | 'passed' | 'outpost' | 'bad-bishop' | 'open-file';

export interface LessonStep {
  fen: string;
  text: string;
  arrows?: Arrow[];
  marks?: Mark[];
  task?: Task;
}
export interface Lesson {
  id: string;
  name: string;
  blurb: string;
  steps: LessonStep[];
  /** the final quiz step (always has a task) */
  quiz: LessonStep & { task: Task };
}

const g = (from: string, to: string): Arrow => ({ from, to, color: 'good' });
const i = (from: string, to: string): Arrow => ({ from, to, color: 'info' });
const bad = (from: string, to: string): Arrow => ({ from, to, color: 'bad' });
const ring = (square: string, color: Mark['color'] = 'warn', label?: string): Mark => ({ square, kind: 'ring', color, label });
const fill = (square: string, color: Mark['color'] = 'good'): Mark => ({ square, kind: 'fill', color });
const START = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';

export const LESSONS: Lesson[] = [
  {
    id: 'centre', name: 'Control the centre', blurb: 'The middle of the board. Where the trouble is, and the view.',
    steps: [
      { fen: START, text: 'The four centre squares: d4, e4, d5 and e5. Pieces there reach the most squares.', marks: ['d4', 'e4', 'd5', 'e5'].map((s) => fill(s, 'warn')) },
      { fen: '4k3/8/8/8/4N3/8/8/N3K3 w - - 0 1', text: 'A knight in the centre attacks eight squares. In the corner, two. Corners are for sulking.', arrows: [g('e4', 'f6'), g('e4', 'd6'), g('e4', 'c5'), g('e4', 'c3'), i('a1', 'b3'), i('a1', 'c2')] },
      { fen: START, text: 'Start by putting a pawn in the centre. Play e4 or d4.', task: { kind: 'move', accept: ['e2e4', 'd2d4'], right: 'Good. The pawn claims the centre and opens a path for a bishop and the queen.', wrong: 'Push the e-pawn or d-pawn two squares, into the middle.' } },
      { fen: 'rnbqkbnr/ppp1pppp/8/8/2pP4/8/PP2PPPP/RNBQKBNR w KQkq - 0 3', text: 'Here Black has taken on c4 and left the centre empty. White can step straight in.', arrows: [g('e2', 'e4')] },
    ],
    quiz: {
      fen: 'rnbqkbnr/ppp1pppp/8/8/2pP4/8/PP2PPPP/RNBQKBNR w KQkq - 0 3',
      text: 'Quiz: take the centre with a pawn while it is free.',
      task: { kind: 'move', accept: ['e2e4'], right: 'Exactly. Two pawns abreast in the centre. Black must now work to undermine them.', wrong: 'Look for a pawn that can reach e4 or d5. e4 is the one.' },
    },
  },
  {
    id: 'development', name: 'Develop and castle', blurb: 'Get the pieces out, tuck the king away. Like a fire drill, but with horses.',
    steps: [
      { fen: START, text: 'Development means moving pieces off the back rank to useful squares. Knights usually first.', arrows: [g('g1', 'f3'), g('b1', 'c3')] },
      { fen: 'rnbqkbnr/pppp1ppp/8/4p3/4P3/8/PPPP1PPP/RNBQKBNR w KQkq - 0 2', text: 'Each move, bring out a new piece. Moving one piece twice, or the queen early, wastes time.', arrows: [g('g1', 'f3'), g('f1', 'c4'), bad('d1', 'h5')] },
      { fen: 'r1bqk2r/pppp1ppp/2n2n2/2b1p3/2B1P3/5N2/PPPP1PPP/RNBQK2R w KQkq - 4 4', text: 'Castling hides the king behind pawns and brings a rook toward the centre. Do it early.', arrows: [g('e1', 'g1'), i('h1', 'f1')] },
    ],
    quiz: {
      fen: 'r1bqk2r/pppp1ppp/2n2n2/2b1p3/2B1P3/2NP1N2/PPP2PPP/R1BQK2R w KQkq - 1 5',
      text: 'Quiz: knights and a bishop are out. Make your king safe.',
      task: { kind: 'move', accept: ['e1g1'], right: 'Castled. The king is safe and the rook is ready for the centre.', wrong: 'Tap the king and move it two squares toward the rook: castle.' },
    },
  },
  {
    id: 'outposts', name: 'Weak squares and outposts', blurb: 'A square no pawn can ever chase you from. Property, at last.',
    steps: [
      { fen: '4k3/pp3ppp/3p4/3Np3/4P3/8/PPP2PPP/4K3 w - - 0 1', text: 'An outpost: a square in enemy territory that no enemy pawn can attack. d5 here: Black has no c- or e-pawn able to reach it.', marks: [ring('d5', 'good')], arrows: [i('e4', 'd5')] },
      { fen: '4k3/pp3ppp/3p4/3Np3/4P3/8/PPP2PPP/4K3 w - - 0 1', text: 'A knight on an outpost, guarded by a pawn, is a monster: it can only be removed by a piece trade.', arrows: [g('d5', 'c7'), g('d5', 'e7'), g('d5', 'f6'), g('d5', 'b6')] },
      { fen: '4k3/pp3ppp/3p4/4p3/4P3/5N2/PPP2PPP/4K3 w - - 0 1', text: 'With no c-pawn and the e-pawn on e5, d5 is a hole: no Black pawn can ever guard it. Pawns cannot move backwards. Neither can regret.', marks: [ring('d5', 'bad')] },
    ],
    quiz: {
      fen: '6k1/pp4pp/2p5/3p4/3P4/2N2N2/PP3PPP/6K1 w - - 0 1',
      text: 'Quiz: tap the outpost square for White\'s knights, in Black\'s half, guarded by a White pawn and safe from Black pawns.',
      task: { kind: 'tap', property: 'outpost', squares: ['e5'], right: 'Yes, e5. Black\'s d-pawn is past it and there is no f-pawn to chase it. A knight there would sit for ever.', wrong: 'Look for a square on Black\'s side of the board that a White pawn guards and no Black pawn can ever hit.' },
    },
  },
  {
    id: 'open-files', name: 'Rooks on open files', blurb: 'Rooks want long empty corridors. As do I, away from everyone.',
    steps: [
      { fen: 'r4rk1/pp3ppp/2p5/8/8/2P5/PP3PPP/R4RK1 w - - 0 1', text: 'An open file has no pawns on it. Here the d- and e-files are open. Rooks belong there.', marks: ['d1', 'd8', 'e1', 'e8'].map((s) => fill(s, 'info')) },
      { fen: 'r4rk1/pp3ppp/2p5/8/8/2P5/PP3PPP/R4RK1 w - - 0 1', text: 'A rook on an open file can invade the seventh rank, where pawns stand undefended.', arrows: [g('f1', 'd1'), g('d1', 'd7')] },
      { fen: '6k1/pp1R1ppp/2p5/8/8/8/PP3PPP/6K1 w - - 0 1', text: 'A rook on the seventh rank eats pawns and pins the king to its back row. Very satisfying, in a grim way.', arrows: [g('d7', 'b7'), g('d7', 'f7')] },
    ],
    quiz: {
      fen: 'r4rk1/pp3ppp/2p1b3/8/8/2P1B3/PP3PPP/R4RK1 w - - 0 1',
      text: 'Quiz: put a rook on the open file.',
      task: { kind: 'move', accept: ['f1d1', 'f1e1'], right: 'Good: the rook now owns a whole file. Next, the seventh rank.', wrong: 'Find the files with no pawns (d and e), and slide a rook onto one.' },
    },
  },
  {
    id: 'pawns', name: 'Pawn structure', blurb: 'Isolated, doubled, passed. Pawns have problems too. Mostly loneliness.',
    steps: [
      { fen: '4k3/pp3ppp/4p3/8/3P4/8/PP3PPP/4K3 w - - 0 1', text: 'Isolated pawn: no friendly pawn on either neighbouring file. d4 here. No pawn can ever defend it, and the square in front (d5) is a fine home for an enemy piece.', marks: [ring('d4', 'bad'), ring('c4', 'info'), ring('e4', 'info')] },
      { fen: '4k3/pp3ppp/8/8/8/2P5/P1P2PPP/4K3 w - - 0 1', text: 'Doubled pawns: two on one file. They get in each other\'s way and are hard to defend.', marks: [ring('c2', 'bad'), ring('c3', 'bad')] },
      { fen: '4k3/5ppp/8/P7/8/8/5PPP/4K3 w - - 0 1', text: 'Passed pawn: no enemy pawn in front of it or on the neighbouring files. Only pieces can stop it. Push it.', marks: [ring('a5', 'good')], arrows: [g('a5', 'a8')] },
      { fen: '4k3/1p3ppp/8/P7/8/8/5PPP/4K3 w - - 0 1', text: 'Add a Black pawn on b7 and a5 is no longer passed: b7 could capture it on a6. Definitions matter.', marks: [ring('b7', 'bad'), ring('a6', 'bad')] },
    ],
    quiz: {
      fen: '6k1/p4ppp/1p6/3P4/8/6P1/P4P1P/6K1 w - - 0 1',
      text: 'Quiz: tap White\'s passed pawn.',
      task: { kind: 'tap', property: 'passed', squares: ['d5'], right: 'Yes. No Black pawn on the c-, d- or e-files can stop d5. It is free to run.', wrong: 'A passed pawn has no enemy pawns ahead of it on its own file or the files next door.' },
    },
  },
  {
    id: 'bishops', name: 'The bishop pair, good and bad bishops', blurb: 'Two bishops cover every square. One bad bishop covers its own pawns.',
    steps: [
      { fen: '4k3/pp3ppp/8/8/8/8/PP3PPP/2B1KB2 w - - 0 1', text: 'Two bishops work as a team: one rules the light squares, one the dark. In open positions they are worth more than a bishop and knight.', arrows: [g('c1', 'h6'), g('f1', 'a6')] },
      { fen: '4k3/pp4pp/4p3/3pPp2/3P4/2B5/PP4PP/4K3 w - - 0 1', text: 'A bad bishop is blocked by its own pawns on its colour. White\'s c3 bishop bumps into d4.', marks: [ring('c3', 'bad'), ring('d4', 'bad')] },
      { fen: '4k3/pp4pp/4p3/3pPp2/3P4/2B5/PP4PP/4K3 w - - 0 1', text: 'The cure: put your pawns on the other colour, or trade the bad bishop off.', arrows: [i('c3', 'a5')] },
    ],
    quiz: {
      fen: '4k3/1p3b2/p1p1p1p1/P1PpP1P1/3P4/1B6/5K2/8 w - - 0 1',
      text: 'Quiz: tap the bad bishop: the one hemmed in by its own pawns.',
      task: { kind: 'tap', property: 'bad-bishop', squares: ['f7'], right: 'Right: every Black pawn stands on a light square, the same colour as the f7 bishop. A tall hat, with no head.', wrong: 'Count each bishop\'s own pawns on its square colour. The bad one is buried in them.' },
    },
  },
  {
    id: 'trading', name: 'Trade when ahead', blurb: 'Ahead in material? Swap pieces. Fewer pieces, fewer accidents.',
    steps: [
      { fen: '6k1/5ppp/8/8/8/8/5PPP/3R2K1 w - - 0 1', text: 'Up a rook with nothing else on the board, winning is simple. Every trade brings you closer to this.', marks: [ring('d1', 'good')] },
      { fen: '3r2k1/5ppp/8/8/8/5N2/5PPP/3R2K1 w - - 0 1', text: 'When ahead (here a knight), offer trades of pieces. Each swap makes your extra piece count for more.', arrows: [g('d1', 'd8')] },
      { fen: '3r2k1/5ppp/8/8/8/5N2/5PPP/3R2K1 w - - 0 1', text: 'When behind, do the opposite: keep pieces on and look for trouble. Life, too, runs on this rule.' },
    ],
    quiz: {
      fen: '6k1/ppp2ppp/3q4/8/8/3Q1N2/PP3PPP/6K1 w - - 0 1',
      text: 'Quiz: you are a knight ahead. Swap off the queens.',
      task: { kind: 'move', accept: ['d3d6'], right: 'Queens off. Black\'s best piece is gone; your extra knight will win the ending.', wrong: 'The queens face each other on the d-file. Take!' },
    },
  },
  {
    id: 'king-activity', name: 'Active king in the endgame', blurb: 'In the endgame the king stops hiding and starts working. Like a butler.',
    steps: [
      { fen: '6k1/5ppp/8/8/8/8/5PPP/6K1 w - - 0 1', text: 'With queens gone, mating attacks are rare. The king becomes a strong piece: bring it to the centre.', arrows: [g('g1', 'f1'), g('f1', 'e2'), g('e2', 'd3')] },
      { fen: '8/5ppp/8/3k4/8/8/5PPP/6K1 b - - 0 1', text: 'A central king attacks pawns and supports its own. Here Black\'s king is already far ahead in the race.', marks: [ring('d5', 'good')] },
    ],
    quiz: {
      fen: '6k1/pp3ppp/8/8/8/8/PP3PPP/6K1 w - - 0 1',
      text: 'Quiz: pawns only. Make the best kind of move for this endgame.',
      task: { kind: 'move', accept: ['g1f1'], right: 'Yes. The king heads for the centre. First to arrive usually wins.', wrong: 'In a pawn ending, walk the king toward the centre.' },
    },
  },
];

export const lessonById = (id: string) => LESSONS.find((l) => l.id === id);
