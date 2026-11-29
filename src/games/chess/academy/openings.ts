/**
 * Opening courses. Every move list is SAN from the starting position and is replayed by the tests.
 * Lines and names checked against Wikipedia's opening articles and the Lichess opening explorer names
 * (see academy/SOURCES.md).
 */
import type { Arrow, Mark } from '../Board';
import type { Color } from '../engine';

export interface IdeaStep {
  /** moves (SAN) from the start to reach the position shown */
  moves: string[];
  text: string;
  arrows?: Arrow[];
  marks?: Mark[];
}
export interface Line {
  name: string;
  moves: string[];
  /** comment after the move at this index (0 = first move) */
  notes: Record<number, string>;
  /** one-line moral shown at the end */
  moral?: string;
}
export interface Course {
  id: string;
  name: string;
  /** the side the student plays */
  side: Color;
  /** Lichess / ECO style name of the main line */
  official: string;
  blurb: string;
  ideas: IdeaStep[];
  main: Line;
  traps: Line[];
}

const g = (from: string, to: string): Arrow => ({ from, to, color: 'good' });
const b = (from: string, to: string): Arrow => ({ from, to, color: 'bad' });
const i = (from: string, to: string): Arrow => ({ from, to, color: 'info' });
const ring = (square: string, color: Mark['color'] = 'warn'): Mark => ({ square, kind: 'ring', color });

const ITALIAN_START = ['e4', 'e5', 'Nf3', 'Nc6', 'Bc4'];
const RUY_START = ['e4', 'e5', 'Nf3', 'Nc6', 'Bb5'];

export const COURSES: Course[] = [
  {
    id: 'italian', name: 'Italian Game', side: 'w', official: 'Italian Game: Giuoco Pianissimo',
    blurb: 'Bishop to c4, aim at f7, build slowly. Like a damp cellar, it gets you in the end.',
    ideas: [
      { moves: ['e4', 'e5'], text: 'Both sides grab a share of the centre with a pawn. White moves first, so White gets to bully first.', marks: [ring('e4', 'good'), ring('e5', 'bad')] },
      { moves: ['e4', 'e5', 'Nf3'], text: 'Nf3 develops a knight and attacks the e5 pawn at once. Every move should do something.', arrows: [g('f3', 'e5')] },
      { moves: ITALIAN_START, text: 'Bc4 aims at f7, the weakest square near Black\'s king: only the king guards it.', arrows: [g('c4', 'f7')], marks: [ring('f7', 'bad')] },
      { moves: [...ITALIAN_START, 'Bc5', 'c3'], text: 'c3 prepares d4, to build a big centre. It also gives the bishop a bolt-hole on b3 or c2.', arrows: [i('d2', 'd4'), i('c4', 'b3')] },
      { moves: [...ITALIAN_START, 'Bc5', 'c3', 'Nf6', 'd3', 'd6', 'O-O', 'O-O', 'Re1'], text: 'The plan: castle, rook to e1 behind e4, then the knight tours b1-d2-f1-g3 toward the king.', arrows: [i('b1', 'd2'), i('d2', 'f1'), i('f1', 'g3')] },
    ],
    main: {
      name: 'Giuoco Pianissimo', moves: [...ITALIAN_START, 'Bc5', 'c3', 'Nf6', 'd3', 'd6', 'O-O', 'O-O', 'Re1', 'a6', 'Bb3', 'Ba7', 'h3'],
      notes: {
        0: 'Take the centre and open lines for the queen and the bishop.',
        2: 'Develop with a threat: the e5 pawn is attacked.',
        3: 'Black defends e5 and develops. Polite.',
        4: 'The Italian bishop, staring at f7.',
        5: 'Black copies, aiming at f2. Nobody is original any more.',
        6: 'Prepare d4 one day; give the bishop a retreat.',
        7: 'Black attacks your e4 pawn.',
        8: 'Defend e4 calmly. Pianissimo means "very quietly". Fitting.',
        10: 'King to safety. Always a sound investment.',
        12: 'The rook supports e4 and the e-file.',
        13: 'Black prepares ...b5 or ...Ba7 so the bishop cannot be swapped off by Na4.',
        14: 'Step back before ...b5 or ...d5 hits the bishop.',
        16: 'A little air for the king, and no ...Bg4 pin. Now the slow plan: Nbd2, Nf1, Ng3.',
      },
    },
    traps: [
      {
        name: 'The shilling trap: do not grab e5', moves: [...ITALIAN_START, 'Nd4', 'Nxe5', 'Qg5', 'Nxf7', 'Qxg2', 'Rf1', 'Qxe4+', 'Be2', 'Nf3#'],
        notes: {
          5: 'An odd knight move. It leaves e5 hanging, on purpose.',
          6: 'Greed. The pawn is free, but the trap is sprung.',
          7: 'Black\'s queen forks your knight and the g2 pawn.',
          8: 'More greed: knight takes f7, forking queen and rook.',
          9: 'The queen crashes in on g2 and eyes the rook.',
          11: 'Check, and your king is boxed in.',
          13: 'Smothered mate: the king is buried by its own pieces.',
        },
        moral: 'Against 3...Nd4 just castle, or play Nxd4. Free pawns are rarely free.',
      },
      {
        name: 'Legal\'s Mate: the pin that was not', moves: ['e4', 'e5', 'Nf3', 'd6', 'Bc4', 'Bg4', 'Nc3', 'g6', 'Nxe5', 'Bxd1', 'Bxf7+', 'Ke7', 'Nd5#'],
        notes: {
          3: 'Black defends e5 with a pawn instead (a cousin of the Italian, same bishop).',
          5: 'The bishop pins the f3 knight to the queen. Or seems to.',
          7: 'A slow move. White strikes at once.',
          8: 'Knight takes e5, leaving the queen to be taken!',
          9: 'Black takes the queen. The trap is sprung.',
          10: 'Check: the king must step forward.',
          12: 'Checkmate by three minor pieces, a queen down. Very rude.',
        },
        moral: 'A pin to the queen is not absolute: the pinned piece may still move. Here Black should play 5...dxe5.',
      },
    ],
  },
  {
    id: 'ruy', name: 'Ruy Lopez', side: 'w', official: 'Ruy Lopez: Closed',
    blurb: 'The Spanish torture. Pressure on e5, slowly, for decades. Rather like a pension.',
    ideas: [
      { moves: RUY_START, text: 'Bb5 attacks the knight that defends e5. Pressure, not an immediate threat.', arrows: [g('b5', 'c6'), i('c6', 'e5')], marks: [ring('e5', 'bad')] },
      { moves: [...RUY_START, 'a6', 'Ba4'], text: 'After ...a6 the bishop keeps the pin by stepping back. Taking on c6 is fine too, but gives up the bishop.', arrows: [g('a4', 'e8')] },
      { moves: [...RUY_START, 'a6', 'Ba4', 'Nf6', 'O-O'], text: 'Castle early. The e4 pawn looks loose, but ...Nxe4 runs into Re1 and d4.', arrows: [i('f1', 'e1')], marks: [ring('e4')] },
      { moves: [...RUY_START, 'a6', 'Ba4', 'Nf6', 'O-O', 'Be7', 'Re1', 'b5', 'Bb3', 'd6', 'c3'], text: 'c3 and later d4: a broad centre. The bishop on b3 stares at f7 from afar.', arrows: [i('d2', 'd4'), g('b3', 'f7')] },
    ],
    main: {
      name: 'Closed Ruy Lopez', moves: [...RUY_START, 'a6', 'Ba4', 'Nf6', 'O-O', 'Be7', 'Re1', 'b5', 'Bb3', 'd6', 'c3', 'O-O', 'h3'],
      notes: {
        2: 'Knight out, hitting e5.',
        4: 'The Spanish bishop: it attacks e5\'s defender.',
        5: 'Black asks the bishop what it wants.',
        6: 'Keep the pin. Bxc6 is the Exchange Variation, a different story.',
        7: 'Black develops and hits e4.',
        8: 'Castle. e4 is "hanging", but taking it is risky for Black.',
        10: 'Now e4 is properly defended.',
        11: 'Black kicks the bishop away from the knight.',
        12: 'Back to b3, on the long diagonal to f7.',
        14: 'Prepare d4 and keep a retreat for the bishop on c2.',
        16: 'Stop ...Bg4 before playing d4. Patience is the whole opening.',
      },
    },
    traps: [
      {
        name: 'Noah\'s Ark Trap', moves: [...RUY_START, 'a6', 'Ba4', 'd6', 'd4', 'b5', 'Bb3', 'Nxd4', 'Nxd4', 'exd4', 'Qxd4', 'c5', 'Qd5', 'Be6', 'Qc6+', 'Bd7', 'Qd5', 'c4'],
        notes: {
          9: 'Black swaps on d4.',
          12: 'The mistake: the queen recaptures. 8.Bd5 or 8.c3 were the moves.',
          13: '...c5 hits the queen and plans ...c4.',
          15: 'Again with tempo.',
          19: 'The bishop on b3 is trapped behind a wall of pawns. Two by two, like the Ark.',
        },
        moral: 'Watch for ...a6, ...b5 and ...c4 caging the Spanish bishop.',
      },
      {
        name: 'Exchange line: the pawn comes back', moves: [...RUY_START, 'a6', 'Bxc6', 'dxc6', 'Nxe5', 'Qd4', 'Nf3', 'Qxe4+', 'Qe2', 'Qxe2+', 'Kxe2'],
        notes: {
          6: 'Trade bishop for knight: e5 has lost its defender. Or has it?',
          8: 'It looks like a free pawn.',
          9: 'The queen forks the knight and the e4 pawn.',
          11: 'Black takes back the pawn with check. Material is level again.',
        },
        moral: 'After Bxc6 dxc6, castle first. e5 is not really hanging yet.',
      },
    ],
  },
  {
    id: 'qgd', name: 'Queen\'s Gambit', side: 'w', official: 'Queen\'s Gambit Declined: Orthodox Defence',
    blurb: 'Offer a pawn to win the centre. Not truly a gambit. Very little in life truly is.',
    ideas: [
      { moves: ['d4', 'd5', 'c4'], text: 'c4 attacks d5. If Black takes, White gets the centre with e4 and usually wins the pawn back.', arrows: [g('c4', 'd5'), i('e2', 'e4')] },
      { moves: ['d4', 'd5', 'c4', 'e6'], text: 'The Declined: ...e6 holds d5 firmly. The cost is the c8 bishop, now shut in.', arrows: [g('e6', 'd5')], marks: [ring('c8', 'bad')] },
      { moves: ['d4', 'd5', 'c4', 'e6', 'Nc3', 'Nf6', 'Bg5'], text: 'Bg5 pins the knight that defends d5. More pressure on the centre.', arrows: [g('g5', 'f6'), i('f6', 'd5')] },
      { moves: ['d4', 'd5', 'c4', 'e6', 'Nc3', 'Nf6', 'Bg5', 'Be7', 'e3', 'O-O', 'Nf3', 'Nbd7', 'Rc1'], text: 'Rc1: the rook goes where the files will open. The c-file is White\'s highway.', arrows: [g('c1', 'c7')] },
    ],
    main: {
      name: 'Orthodox Defence', moves: ['d4', 'd5', 'c4', 'e6', 'Nc3', 'Nf6', 'Bg5', 'Be7', 'e3', 'O-O', 'Nf3', 'Nbd7', 'Rc1', 'c6', 'Bd3', 'dxc4', 'Bxc4', 'Nd5'],
      notes: {
        0: 'Queen\'s pawn: the centre, and a safe one.',
        2: 'The "gambit": the c-pawn is offered.',
        3: 'Declined. d5 is held by a pawn.',
        4: 'Another attacker on d5.',
        6: 'Pin the defender of d5.',
        7: 'Unpin calmly.',
        8: 'Open the light-squared bishop.',
        10: 'Develop and guard d4 and e5.',
        12: 'The rook to the half-open c-file.',
        15: 'Black finally takes c4, after White has spent a move on Bd3.',
        16: 'The bishop has moved twice to reach c4. Black waited for exactly that.',
        17: 'Black swaps pieces to ease the cramp. A classic freeing idea.',
      },
    },
    traps: [
      {
        name: 'The Elephant Trap', moves: ['d4', 'd5', 'c4', 'e6', 'Nc3', 'Nf6', 'Bg5', 'Nbd7', 'cxd5', 'exd5', 'Nxd5', 'Nxd5', 'Bxd8', 'Bb4+', 'Qd2', 'Bxd2+', 'Kxd2', 'Kxd8'],
        notes: {
          7: 'The knight on d7 looks like it leaves d5 weak.',
          10: 'White grabs d5, expecting the pinned knight to stay put.',
          11: 'But it is not really pinned: Black gives up the queen.',
          12: 'White takes the queen. Hurrah. Briefly.',
          13: 'Check! The bishop hits the king.',
          15: 'Black takes White\'s queen back.',
          17: 'Black has won a whole piece. The elephant never forgets.',
        },
        moral: 'A pin on a knight is not absolute while the king is not behind it.',
      },
      {
        name: 'Accepted: do not cling to c4', moves: ['d4', 'd5', 'c4', 'dxc4', 'e3', 'b5', 'a4', 'c6', 'axb5', 'cxb5', 'Qf3'],
        notes: {
          3: 'Black takes the pawn: the Queen\'s Gambit Accepted.',
          5: 'Black tries to keep it with ...b5.',
          6: 'Attack the chain from the side.',
          9: 'Now the long diagonal is wide open.',
          10: 'The queen hits the rook on a8 through b7 and c6. Black loses a piece.',
        },
        moral: 'In the Accepted, Black should develop instead of hoarding the pawn.',
      },
    ],
  },
  {
    id: 'sicilian', name: 'Sicilian Defence', side: 'b', official: 'Sicilian Defence: Najdorf Variation, Opocensky Variation (6.Be2)',
    blurb: 'Answer e4 with c5 and fight lopsided. The most popular reply. Also the most argumentative.',
    ideas: [
      { moves: ['e4', 'c5'], text: '...c5 controls d4 from the side. Black wants to swap a wing pawn for White\'s centre pawn.', arrows: [g('c5', 'd4')] },
      { moves: ['e4', 'c5', 'Nf3', 'd6', 'd4', 'cxd4', 'Nxd4'], text: 'The trade happened. Black has two centre pawns to White\'s one, and the half-open c-file.', marks: [ring('d6', 'good'), ring('e7', 'good')], arrows: [g('c8', 'c2')] },
      { moves: ['e4', 'c5', 'Nf3', 'd6', 'd4', 'cxd4', 'Nxd4', 'Nf6', 'Nc3', 'a6'], text: '...a6, the Najdorf: it keeps knights and bishops off b5 and prepares ...e5 or ...b5.', marks: [ring('b5', 'bad')] },
      { moves: ['e4', 'c5', 'Nf3', 'd6', 'd4', 'cxd4', 'Nxd4', 'Nf6', 'Nc3', 'a6', 'Be2', 'e5'], text: '...e5 kicks the knight and grabs space. The hole on d5 is the price: guard it.', arrows: [g('e5', 'd4')], marks: [ring('d5', 'bad')] },
    ],
    main: {
      name: 'Najdorf, 6.Be2 e5', moves: ['e4', 'c5', 'Nf3', 'd6', 'd4', 'cxd4', 'Nxd4', 'Nf6', 'Nc3', 'a6', 'Be2', 'e5', 'Nb3', 'Be7', 'O-O', 'O-O'],
      notes: {
        1: 'The Sicilian. A wing pawn fights for the centre.',
        3: 'Guard e5 and open the c8 bishop.',
        5: 'Swap a wing pawn for a centre pawn. A good trade.',
        7: 'Develop with a threat on e4.',
        9: 'The Najdorf move. Flexible and slightly smug.',
        11: 'Kick the knight, claim space.',
        13: 'Develop, ready to castle.',
        15: 'King to safety. Later: ...Be6, ...Nbd7, and ...b5 on the queenside.',
      },
    },
    traps: [
      {
        name: 'The Siberian Trap', moves: ['e4', 'c5', 'd4', 'cxd4', 'c3', 'dxc3', 'Nxc3', 'Nc6', 'Nf3', 'e6', 'Bc4', 'Qc7', 'O-O', 'Nf6', 'Qe2', 'Ng4', 'h3', 'Nd4', 'Nxd4', 'Qh2#'],
        notes: {
          4: 'White offers a pawn: the Smith-Morra Gambit.',
          11: 'The queen eyes h2 along the diagonal.',
          15: 'The knight joins the attack on h2.',
          16: 'Natural, and a blunder. Now h2 is guarded only by the f3 knight.',
          17: 'The other knight hits the queen on e2 and the f3 knight, the only guard of h2.',
          19: 'Checkmate. The f3 knight was the only guard of h2, and it took the bait.',
        },
        moral: 'Against the Smith-Morra, a queen on c7 and knight on g4 make h2 a target.',
      },
    ],
  },
  {
    id: 'french', name: 'French Defence', side: 'b', official: 'French Defence: Advance Variation',
    blurb: 'Build a pawn wall and chip at White\'s chain. Grim, solid, and quietly furious.',
    ideas: [
      { moves: ['e4', 'e6', 'd4', 'd5'], text: '...e6 then ...d5: Black challenges e4 at once, backed by a pawn.', arrows: [g('d5', 'e4')] },
      { moves: ['e4', 'e6', 'd4', 'd5', 'e5'], text: 'The Advance: White locks the centre. Now there are two pawn chains pointing at each other.', marks: [ring('d4', 'bad'), ring('e5', 'bad')] },
      { moves: ['e4', 'e6', 'd4', 'd5', 'e5', 'c5'], text: 'Attack a chain at its base. White\'s base is d4: hit it with ...c5, ...Nc6 and ...Qb6.', arrows: [g('c5', 'd4')], marks: [ring('d4', 'bad')] },
      { moves: ['e4', 'e6', 'd4', 'd5', 'e5', 'c5', 'c3', 'Nc6', 'Nf3', 'Qb6'], text: 'Three pieces now eye d4, and the queen also hits b2. White is starting to sweat.', arrows: [g('c6', 'd4'), g('b6', 'd4'), i('b6', 'b2')] },
    ],
    main: {
      name: 'Advance Variation, 6.Be2', moves: ['e4', 'e6', 'd4', 'd5', 'e5', 'c5', 'c3', 'Nc6', 'Nf3', 'Qb6', 'Be2', 'cxd4', 'cxd4', 'Nh6'],
      notes: {
        1: 'The French. Modest, then ambitious.',
        3: 'Challenge e4 straight away.',
        5: 'Hit the base of White\'s chain.',
        7: 'Another attacker on d4.',
        9: 'The queen joins in, and hits b2.',
        11: 'Swap pawns to open the c-file.',
        13: 'The knight is heading for f5, where it hits d4 once more.',
      },
    },
    traps: [
      {
        name: 'Do not grab d4 too soon', moves: ['e4', 'e6', 'd4', 'd5', 'e5', 'c5', 'c3', 'Nc6', 'Nf3', 'Qb6', 'Bd3', 'cxd4', 'cxd4', 'Nxd4', 'Nxd4', 'Qxd4', 'Bb5+'],
        notes: {
          10: 'White leaves d4 apparently short of defenders.',
          13: 'Black wins a pawn. Or so it seems.',
          15: 'The queen takes on d4...',
          16: 'Check from the bishop, and the d1 queen now sees d4. A discovered attack: the black queen is lost.',
        },
        moral: 'In this line play 7...Bd7 first, so Bb5+ is no longer possible.',
      },
    ],
  },
  {
    id: 'caro', name: 'Caro-Kann Defence', side: 'b', official: 'Caro-Kann Defence: Classical Variation',
    blurb: 'Rock-solid: ...c6 and ...d5, and the bishop gets out first. Dull? Only to those who lose to it.',
    ideas: [
      { moves: ['e4', 'c6', 'd4', 'd5'], text: '...c6 supports ...d5. Unlike the French, the c8 bishop is not shut in.', arrows: [g('c6', 'd5'), g('d5', 'e4')] },
      { moves: ['e4', 'c6', 'd4', 'd5', 'Nc3', 'dxe4', 'Nxe4', 'Bf5'], text: 'The bishop comes out to f5 before ...e6 locks it in, and attacks the knight.', arrows: [g('f5', 'e4')] },
      { moves: ['e4', 'c6', 'd4', 'd5', 'Nc3', 'dxe4', 'Nxe4', 'Bf5', 'Ng3', 'Bg6', 'h4', 'h6'], text: 'White pushes h4 to bother the bishop. ...h6 gives it the h7 square to hide on.', marks: [ring('h7', 'good')] },
      { moves: ['e4', 'c6', 'd4', 'd5', 'Nc3', 'dxe4', 'Nxe4', 'Bf5', 'Ng3', 'Bg6', 'h4', 'h6', 'Nf3', 'Nd7', 'h5', 'Bh7', 'Bd3', 'Bxd3', 'Qxd3', 'e6'], text: 'Now ...e6, ...Ngf6, ...Be7 or ...Bd6, and castle. A small, sturdy house.', arrows: [i('g8', 'f6'), i('f8', 'e7')] },
    ],
    main: {
      name: 'Classical Variation', moves: ['e4', 'c6', 'd4', 'd5', 'Nc3', 'dxe4', 'Nxe4', 'Bf5', 'Ng3', 'Bg6', 'h4', 'h6', 'Nf3', 'Nd7', 'h5', 'Bh7', 'Bd3', 'Bxd3', 'Qxd3', 'e6'],
      notes: {
        1: 'The Caro-Kann. Prepare ...d5.',
        3: 'Challenge the centre.',
        5: 'Give up the centre pawn to free the bishop.',
        7: 'The good bishop is out, hitting e4.',
        9: 'Keep the bishop on the b1-h7 diagonal.',
        11: 'A hiding place on h7 for the bishop.',
        13: 'Stop Ne5 and prepare ...Ngf6.',
        15: 'Out of the pawn\'s way.',
        17: 'Trade the bishops: the most active White piece goes.',
        19: 'Now the house is built: ...Ngf6, ...Be7, castle.',
      },
    },
    traps: [
      {
        name: 'The smothered mate on d6', moves: ['e4', 'c6', 'd4', 'd5', 'Nc3', 'dxe4', 'Nxe4', 'Nd7', 'Qe2', 'Ngf6', 'Nd6#'],
        notes: {
          7: 'A sound move order (the Smyslov line).',
          8: 'A sneaky queen move: it stands behind the knight on the e-file.',
          9: 'Natural... and fatal. 5...Ndf6 was correct.',
          10: 'Checkmate! The e7 pawn is pinned, and the king is smothered by his own pieces.',
        },
        moral: 'After 5.Qe2, play 5...Ndf6: never block your own king\'s escape squares.',
      },
    ],
  },
  {
    id: 'london', name: 'London System', side: 'w', official: 'Queen\'s Pawn Game: London System',
    blurb: 'The same setup against everything. Reliable, like rain in London.',
    ideas: [
      { moves: ['d4', 'd5', 'Bf4'], text: 'The bishop comes out before e3, so it is not shut in. That is the whole trick.', arrows: [g('c1', 'f4')] },
      { moves: ['d4', 'd5', 'Bf4', 'Nf6', 'e3', 'e6', 'Nf3', 'c5', 'c3'], text: 'Pawns on c3, d4, e3: a triangle. Very solid. b2, though, has lost its bishop guard.', marks: [ring('c3', 'good'), ring('d4', 'good'), ring('e3', 'good'), ring('b2', 'bad')] },
      { moves: ['d4', 'd5', 'Bf4', 'Nf6', 'e3', 'e6', 'Nf3', 'c5', 'c3', 'Nc6', 'Nbd2', 'Bd6', 'Bg3'], text: 'Meet ...Bd6 with Bg3: keep the strong bishop. Then Bd3, castle, and Ne5 or a kingside attack.', arrows: [i('f3', 'e5'), i('f1', 'd3')] },
    ],
    main: {
      name: 'London System', moves: ['d4', 'd5', 'Bf4', 'Nf6', 'e3', 'e6', 'Nf3', 'c5', 'c3', 'Nc6', 'Nbd2', 'Bd6', 'Bg3', 'O-O', 'Bd3'],
      notes: {
        0: 'Queen\'s pawn.',
        2: 'The London bishop, out early.',
        4: 'Now the light bishop can come out too.',
        6: 'Develop. Same as ever.',
        8: 'Support d4 and close the long diagonal.',
        10: 'The knight goes to d2, keeping c3 for the pawn.',
        12: 'Keep the strong bishop. If ...Bxg3, recapture hxg3 and enjoy the open h-file.',
        14: 'Bishop to d3, eyeing h7. Castle next.',
      },
    },
    traps: [
      {
        name: 'The c7 fork (Jobava-style London)', moves: ['d4', 'd5', 'Bf4', 'Nf6', 'Nc3', 'Bf5', 'Nb5', 'Nc6', 'Nxc7+'],
        notes: {
          4: 'A livelier London: the knight goes to c3 instead of the pawn.',
          6: 'The knight jumps to b5. With the bishop on f4, it eyes c7.',
          7: 'Natural development, and a blunder: c7 is attacked twice and defended once.',
          8: 'Check, forking the king and the rook on a8. White wins the exchange.',
        },
        moral: 'With a bishop on f4, Nb5 hits c7. As Black, cover it with ...Na6 or ...c6.',
      },
    ],
  },
];

export const courseById = (id: string) => COURSES.find((c) => c.id === id);
