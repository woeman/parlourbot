/**
 * Worker-side handler. The dictionary loads lazily on the first request (so the board paints first)
 * and stays in memory for the rest of the session.
 */
import { mulberry32 } from '@/core/rng';
import { analysePlay, badWords, type CrMove, type CrState, type Placement } from './engine';
import { Lexicon } from './lexicon';
import { chooseMove, suggest, type CrHint, type CrLevel } from './bot';

export type CrReq =
  | { kind: 'load' }
  | { kind: 'move'; state: CrState; level: CrLevel; seed: number }
  | { kind: 'hint'; state: CrState }
  | { kind: 'check'; words: string[] }
  | { kind: 'validate'; board: string[]; tiles: Placement[] };
export interface CrRes {
  move?: CrMove;
  hint?: CrHint;
  /** per requested word: is it in the dictionary */
  valid?: boolean[];
  /** words of a placement not in the dictionary */
  bad?: string[];
  words?: number;
  ms?: number;
}

let lexP: Promise<Lexicon> | null = null;
/** where the packed dictionary lives; overridable for tests. Binary despite the .txt name, which is only so
 *  that strict static hosts will serve it; it is always read as an ArrayBuffer. */
export let lexiconSource: () => Promise<ArrayBuffer> = () =>
  fetch(new URL('./data/lexicon.bin.txt', import.meta.url)).then((r) => {
    if (!r.ok) throw new Error(`dictionary: HTTP ${r.status}`);
    return r.arrayBuffer();
  });
export function setLexiconSource(f: () => Promise<ArrayBuffer>) { lexiconSource = f; lexP = null; }
export function getLexicon(): Promise<Lexicon> {
  if (!lexP) lexP = lexiconSource().then((b) => new Lexicon(b)).catch((e) => { lexP = null; throw e; });
  return lexP;
}

export async function handle(r: CrReq): Promise<CrRes> {
  const lex = await getLexicon();
  const t0 = Date.now();
  switch (r.kind) {
    case 'load': return { words: lex.words };
    case 'move': return { move: chooseMove(r.state, r.level, lex, mulberry32(r.seed)), ms: Date.now() - t0 };
    case 'hint': return { hint: suggest(r.state, lex) };
    case 'check': return { valid: r.words.map((w) => lex.has(w)) };
    case 'validate': {
      const a = analysePlay(r.board, r.tiles);
      return { bad: a.ok ? badWords(a, lex) : [] };
    }
  }
}
