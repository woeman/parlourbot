/**
 * Every Academy challenge set. Mates, tactics and endings come from data/ (generated offline, re-proven in
 * the tests); drills and hidden-queen puzzles are generated here from fixed seeds (deterministic, and the
 * tests re-solve every one).
 */
import type { ChallengeSet, Level } from './types';
import { MATE_IN_1, MATE_IN_2, MATE_IN_3 } from './data/mates';
import { TACTICS } from './data/tactics';
import { KPK_DATA } from './data/kpk';
import { makeDrill, type DrillRecipe } from './drills';
import { makeHiddenQueen, type HiddenRecipe } from './hiddenQueen';
import type { Theme } from './motifs';

const lv = (prefix: string, specs: Level['spec'][]): Level[] => specs.map((spec, i) => ({ id: `${prefix}-${i + 1}`, spec }));

/** generated levels are built on first use (a set takes ~50-150 ms to generate on a phone) */
type Lazy = { prefix: string; count: number; build: () => Level['spec'][] };
const lazy = (prefix: string, count: number, build: () => Level['spec'][]): Lazy => ({ prefix, count, build });
type SetInput = Omit<ChallengeSet, 'levels' | 'ids'> & { levels: Level[] | Lazy };

function finish(x: SetInput): ChallengeSet {
  const src = x.levels;
  const ids = Array.isArray(src) ? src.map((l) => l.id) : Array.from({ length: src.count }, (_, i) => `${src.prefix}-${i + 1}`);
  let built: Level[] | null = Array.isArray(src) ? src : null;
  const out = { ...x, ids } as ChallengeSet;
  Object.defineProperty(out, 'levels', { get: () => (built ??= lv((src as Lazy).prefix, (src as Lazy).build())), enumerable: true });
  return out;
}

function drills(prefix: string, recipes: DrillRecipe[], seed: number): Lazy {
  return lazy(prefix, recipes.length, () => recipes.map((r, i) => ({ kind: 'drill' as const, drill: makeDrill(r, seed + i) })));
}

const knight = (stars: number, guards: number, par: [number, number]): DrillRecipe => ({ mode: 'collect', piece: 'n', targets: stars, guards, guardTypes: ['p'], par });
const collect = (piece: DrillRecipe['piece'], stars: number, guards: number, par: [number, number], guardTypes: DrillRecipe['guardTypes'] = ['p', 'n', 'b']): DrillRecipe => ({ mode: 'collect', piece, targets: stars, guards, guardTypes, par });
const sweep = (piece: DrillRecipe['piece'], n: number, par: [number, number], foeTypes: DrillRecipe['foeTypes'] = ['p']): DrillRecipe => ({ mode: 'sweep', piece, targets: n, guards: 0, foeTypes, par });

const tactic = (theme: Theme) => TACTICS.filter((t) => t.theme === theme);
const hidden = (rs: HiddenRecipe[], seed: number): Lazy => lazy('hq', rs.length, () => rs.map((r, i) => ({ kind: 'hidden' as const, spec: makeHiddenQueen(r, seed + i) })));

let cache: ChallengeSet[] | null = null;

export function allSets(): ChallengeSet[] {
  if (cache) return cache;
  cache = ([
    {
      id: 'mate1', name: 'Mate in one', group: 'mates', icon: 'q',
      blurb: 'One move. One king. No mercy.',
      intro: 'Find the move that checkmates at once. One move, which is about my attention span.',
      levels: lv('m1', MATE_IN_1.map((m) => ({ kind: 'mate', n: 1, fen: m.fen, solutions: m.solutions, line: m.line }))),
    },
    {
      id: 'mate2', name: 'Mate in two', group: 'mates', icon: 'r',
      blurb: 'Your move, their best defence, then mate.',
      intro: 'Mate in two moves. The other side defends as well as it can. It will not be enough.',
      levels: lv('m2', MATE_IN_2.map((m) => ({ kind: 'mate', n: 2, fen: m.fen, solutions: m.solutions, line: m.line }))),
    },
    {
      id: 'mate3', name: 'Mate in three', group: 'mates', icon: 'n',
      blurb: 'Three moves deep. Think first, like a chess player or a burglar.',
      intro: 'Mate in three. Checks first, then captures, then quiet moves that tighten the net.',
      levels: lv('m3', MATE_IN_3.map((m) => ({ kind: 'mate', n: 3, fen: m.fen, solutions: m.solutions, line: m.line }))),
    },
    {
      id: 'backrank', name: 'Back-rank mates', group: 'tactics', icon: 'r',
      blurb: 'The king hides behind his pawns. The pawns become his coffin.',
      intro: 'The enemy king is stuck on its back row behind its own pawns. Mate it there.',
      levels: lv('br', tactic('backrank').map((t) => ({ kind: 'mate', n: Math.ceil(t.line.length / 2), fen: t.fen, solutions: [t.line[0]], line: t.line, theme: 'backrank' }))),
    },
    {
      id: 'forks', name: 'Forks', group: 'tactics', icon: 'n',
      blurb: 'Attack two things at once. Usually with a knight. Usually smugly.',
      intro: 'A fork attacks two pieces with one. Find the move, then collect what they leave behind.',
      levels: lv('fk', tactic('fork').map((t) => ({ kind: 'tactic', ...t }))),
    },
    {
      id: 'pins', name: 'Pins', group: 'tactics', icon: 'b',
      blurb: 'Pin a piece to something precious behind it.',
      intro: 'A pin: the piece in front cannot move without exposing something worth more. Find it.',
      levels: lv('pn', tactic('pin').map((t) => ({ kind: 'tactic', ...t }))),
    },
    {
      id: 'skewers', name: 'Skewers', group: 'tactics', icon: 'q',
      blurb: 'A pin in reverse: the big piece must move, the small one dies.',
      intro: 'A skewer attacks a valuable piece; when it steps aside, take what was behind it.',
      levels: lv('sk', tactic('skewer').map((t) => ({ kind: 'tactic', ...t }))),
    },
    {
      id: 'discovered', name: 'Discovered attacks', group: 'tactics', icon: 'b',
      blurb: 'Move one piece, unveil another. Two threats, one reply.',
      intro: 'Move a piece out of the way so another one attacks. The moving piece makes a threat too.',
      levels: lv('da', tactic('discovered').map((t) => ({ kind: 'tactic', ...t }))),
    },
    {
      id: 'opposition', name: 'King and pawn: win it', group: 'endings', icon: 'k',
      blurb: 'Take the opposition and escort the pawn home.',
      intro: 'King and pawn against king. Promote safely. Only one first move wins. The rest are draws, like most of life.',
      levels: lv('kw', KPK_DATA.opp.map((fen) => ({ kind: 'kpk', fen, goal: 'win', note: 'Keep your king in front of the pawn and take the opposition: kings facing, one square apart, the other side to move.' }))),
    },
    {
      id: 'hold', name: 'King and pawn: hold it', group: 'endings', icon: 'k',
      blurb: 'Defend with the lone king. Draw against perfect play.',
      intro: 'You are the lone king. Stop the pawn or force stalemate. A draw is a win, today.',
      levels: lv('kh', KPK_DATA.hold.map((fen) => ({ kind: 'kpk', fen, goal: 'draw', note: 'Stay in front of the pawn. When the kings face each other, take the opposition, or step straight back.' }))),
    },
    {
      id: 'square', name: 'The square of the pawn', group: 'endings', icon: 'p',
      blurb: 'Can the king catch the runaway pawn? Draw the box and see.',
      intro: 'Catch the pawn before it queens. Imagine a square from the pawn to its queening row: step inside it.',
      levels: lv('sq', KPK_DATA.square.map((fen) => ({ kind: 'kpk', fen, goal: 'draw', note: 'Draw a square from the pawn to the far edge. If your king can step into it, you catch the pawn.' }))),
    },
    {
      id: 'knight-route', name: 'The knight\'s errand', group: 'drills', icon: 'n',
      blurb: 'Reach the star in the fewest hops. Avoid the pawns\' bayonets.',
      intro: 'Move the knight to every star in as few moves as you can. Never land where a pawn could take you.',
      levels: drills('kr', [knight(1, 0, [2, 2]), knight(1, 0, [3, 3]), knight(1, 2, [3, 4]), knight(1, 3, [4, 4]), knight(2, 3, [4, 5]), knight(2, 4, [5, 6]), knight(1, 6, [5, 6]), knight(3, 4, [6, 7]), knight(3, 6, [7, 8]), knight(4, 6, [8, 10])], 100),
    },
    {
      id: 'rook-bishop', name: 'Rook and bishop rounds', group: 'drills', icon: 'r',
      blurb: 'Collect the stars. Do not land where the guards are looking.',
      intro: 'Collect every star with the fewest moves. Squares the black pieces attack are out of bounds.',
      levels: drills('rb', [collect('r', 2, 1, [2, 3], ['p']), collect('r', 3, 2, [3, 4], ['p']), collect('b', 2, 1, [2, 3], ['p']), collect('b', 3, 2, [3, 5], ['p']), collect('r', 4, 3, [4, 6]), collect('b', 4, 3, [4, 6]), collect('r', 5, 4, [6, 8]), collect('b', 5, 4, [6, 8]), collect('r', 6, 5, [7, 9]), collect('b', 5, 5, [7, 10])], 200),
    },
    {
      id: 'queen-king', name: 'Queen and king tours', group: 'drills', icon: 'q',
      blurb: 'The queen roams, the king plods. Both must stay safe.',
      intro: 'Collect every star. The queen moves any distance; the king one square. Avoid attacked squares.',
      levels: drills('qk', [collect('q', 3, 2, [3, 3]), collect('k', 2, 1, [4, 6], ['p']), collect('q', 4, 4, [4, 5]), collect('k', 3, 2, [6, 8], ['p', 'n']), collect('q', 5, 5, [5, 7], ['n', 'b', 'r', 'p']), collect('k', 4, 3, [8, 11], ['p', 'n']), collect('q', 6, 6, [6, 8], ['n', 'b', 'r', 'p']), collect('q', 7, 7, [7, 10], ['n', 'b', 'r', 'p'])], 300),
    },
    {
      id: 'sweep', name: 'Pawn sweep', group: 'drills', icon: 'p',
      blurb: 'One piece. Many pawns. Pawns defend each other, so mind the order.',
      intro: 'Capture every black piece with your one piece. You may not take one that another is guarding.',
      levels: drills('sw', [sweep('r', 3, [3, 4]), sweep('q', 4, [4, 5]), sweep('n', 3, [3, 6]), sweep('b', 3, [3, 5]), sweep('r', 5, [5, 7]), sweep('k', 4, [5, 8]), sweep('q', 6, [6, 8]), sweep('n', 5, [6, 10]), sweep('b', 5, [5, 8]), sweep('r', 6, [6, 9], ['p', 'p', 'n']), sweep('q', 7, [7, 10], ['p', 'p', 'b', 'n']), sweep('n', 6, [8, 13], ['p', 'p', 'b'])], 400),
    },
    {
      id: 'hidden-queen', name: 'Find the hidden queen', group: 'fun', icon: 'q',
      blurb: 'She is somewhere in the fog. The clues say where.',
      intro: 'A black queen hides on an empty square. Claret squares are ones she attacks; grey dots are ones she does not. Tap her square.',
      levels: hidden([
        { blockers: 0, maxClues: 6 }, { blockers: 2, maxClues: 6 }, { blockers: 3, maxClues: 6 }, { blockers: 4, maxClues: 7 }, { blockers: 5, maxClues: 7 },
        { blockers: 6, maxClues: 7 }, { blockers: 7, maxClues: 8 }, { blockers: 8, maxClues: 8 }, { blockers: 9, maxClues: 9, minClues: 4 }, { blockers: 10, maxClues: 9, minClues: 4 },
      ], 500),
    },
    {
      id: 'pawn-wars', name: 'Pawn Wars', group: 'fun', icon: 'p',
      blurb: 'Only pawns. First to the far side wins.',
      intro: 'Pawns only, no kings. Reach the far row first, take every enemy pawn, or leave them with no move. You move first.',
      levels: lv('pw', [
        { kind: 'pawnwar', white: ['b2'], black: ['g7'], depth: 4, noise: 60, provenWin: true, note: 'A pure race. Use the double step.' },
        { kind: 'pawnwar', white: ['e2', 'f2'], black: ['e7'], depth: 6, noise: 40, provenWin: true, note: 'Two against one. Do not let it slip past.' },
        { kind: 'pawnwar', white: ['c4', 'd4'], black: ['d6'], depth: 6, noise: 30, provenWin: true, note: 'Push one pawn so the other cannot be stopped.' },
        { kind: 'pawnwar', white: ['a2', 'b2'], black: ['g7', 'h7'], depth: 8, noise: 20, provenWin: true, note: 'A race on opposite wings. Count the moves.' },
        { kind: 'pawnwar', white: ['d4', 'e4'], black: ['c7', 'e5'], depth: 8, noise: 10, provenWin: true, note: 'Make a passed pawn.' },
        { kind: 'pawnwar', white: ['a5', 'b5', 'c5'], black: ['a7', 'b7', 'c7'], depth: 10, noise: 0, provenWin: true, note: 'The famous breakthrough. Sacrifice to get one pawn through.' },
        { kind: 'pawnwar', white: ['f5', 'g5', 'h5'], black: ['f7', 'g7', 'h7'], depth: 10, noise: 0, provenWin: true, note: 'The same idea on the other wing.' },
        { kind: 'pawnwar', white: ['a2', 'b2', 'c2', 'd2'], black: ['a7', 'b7', 'c7', 'd7'], depth: 8, noise: 0, provenWin: true, note: 'Four each. Move first and use it.' },
        { kind: 'pawnwar', white: ['a2', 'b2', 'c2', 'd2', 'e2', 'f2', 'g2', 'h2'], black: ['a7', 'b7', 'c7', 'd7', 'e7', 'f7', 'g7', 'h7'], depth: 5, noise: 0, note: 'The full war, eight a side. Not proven either way. Nor is anything.' },
      ]),
    },
  ] as SetInput[]).map(finish);
  return cache;
}

export const setById = (id: string) => allSets().find((s) => s.id === id);
export const GROUP_NAMES: Record<ChallengeSet['group'], string> = {
  mates: 'Checkmates', tactics: 'Tactics', endings: 'Endgames', drills: 'Piece drills', fun: 'Curiosities',
};
