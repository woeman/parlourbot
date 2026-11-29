/**
 * Move generator: Appel and Jacobson's anchor-and-cross-check method (Communications of the ACM 31(5),
 * 1988) over the packed DAWG. Every legal placement for a rack is produced exactly once.
 *
 * Across moves are generated on the board itself; down moves on its transpose. For each empty square
 * we precompute a cross-check (letters that make a valid word with the tiles above and below) and the
 * cross-word score of the tiles already there. Words then grow from each anchor (an empty square
 * next to a tile): a left part made of rack tiles on free squares, or the tiles already on its left,
 * and then extend right through the anchor.
 */
import { LAST, L_MASK, TERM, type Lexicon } from './lexicon';
import { BINGO, CENTER, LETTER_MULT, N, RACK, VALUES, WORD_MULT, isBlankTile, type Placement } from './engine';

const ALL = (1 << 26) - 1;
const VAL = new Int8Array(26);
for (let i = 0; i < 26; i++) VAL[i] = VALUES[String.fromCharCode(65 + i)];

/** compact move as produced by the generator */
export interface RawMove {
  /** real board squares */
  sq: number[];
  /** letters 0..25 */
  l: number[];
  /** 1 where a blank stands for the letter */
  b: number[];
  score: number;
  across: boolean;
}
export const toPlacements = (m: RawMove): Placement[] => m.sq.map((sq, i) => ({ sq, letter: String.fromCharCode(65 + m.l[i]), ...(m.b[i] ? { blank: true } : {}) }));

/**
 * Calls `emit` for every legal placement of `rack` (letters and '?') on `board`.
 * `emit` receives a scratch RawMove: copy it if you keep it.
 */
export function generate(board: string[], rack: string[], lex: Lexicon, emit: (m: RawMove) => void): void {
  const counts = new Int8Array(27);
  for (const t of rack) counts[t === '?' ? 26 : t.charCodeAt(0) - 65]++;
  const empty = board.every((x) => !x);
  for (const across of [true, false]) {
    const lt = new Int8Array(N * N).fill(-1);
    const val = new Int8Array(N * N);
    const real = new Int16Array(N * N);
    for (let i = 0; i < N * N; i++) {
      const r = Math.floor(i / N), c = i % N;
      const sq = across ? i : c * N + r;
      real[i] = sq;
      const t = board[sq];
      if (t) { lt[i] = t.toUpperCase().charCodeAt(0) - 65; val[i] = isBlankTile(t) ? 0 : VAL[lt[i]]; }
    }
    passGen(lt, val, real, across, empty, counts, lex, emit);
  }
}

function passGen(lt: Int8Array, val: Int8Array, real: Int16Array, across: boolean, empty: boolean, counts: Int8Array, lex: Lexicon, emit: (m: RawMove) => void) {
  const e = lex.e;
  const mask = new Int32Array(N * N);
  const crossSum = new Int16Array(N * N);
  const anchor = new Uint8Array(N * N);
  // ---- cross-checks (vertical words in local coordinates) ----
  for (let i = 0; i < N * N; i++) {
    if (lt[i] >= 0) { mask[i] = 0; crossSum[i] = -1; continue; }
    const r = Math.floor(i / N), c = i % N;
    let top = r;
    while (top > 0 && lt[(top - 1) * N + c] >= 0) top--;
    let bot = r;
    while (bot < N - 1 && lt[(bot + 1) * N + c] >= 0) bot++;
    if (top === r && bot === r) { mask[i] = ALL; crossSum[i] = -1; continue; }
    let sum = 0;
    for (let k = top; k <= bot; k++) if (k !== r) sum += val[k * N + c];
    crossSum[i] = sum;
    // walk the prefix (tiles above)
    let node = lex.root, ok = true;
    for (let k = top; k < r; k++) {
      const ed = lex.edge(node, lt[k * N + c]);
      if (ed < 0) { ok = false; break; }
      node = e[ed] >>> 7;
    }
    let m = 0;
    if (ok && node) {
      for (let j = node; ; j++) {
        const x = e[j];
        // then the suffix (tiles below)
        let term = (x & TERM) !== 0, n2 = x >>> 7, good = true;
        for (let k = r + 1; k <= bot; k++) {
          const ed = lex.edge(n2, lt[k * N + c]);
          if (ed < 0) { good = false; break; }
          term = (e[ed] & TERM) !== 0;
          n2 = e[ed] >>> 7;
        }
        if (good && term) m |= 1 << (x & L_MASK);
        if (x & LAST) break;
      }
    }
    mask[i] = m;
  }
  // ---- anchors ----
  for (let i = 0; i < N * N; i++) {
    if (lt[i] >= 0) continue;
    if (empty) { anchor[i] = real[i] === CENTER ? 1 : 0; continue; }
    const r = Math.floor(i / N), c = i % N;
    if ((r > 0 && lt[i - N] >= 0) || (r < N - 1 && lt[i + N] >= 0) || (c > 0 && lt[i - 1] >= 0) || (c < N - 1 && lt[i + 1] >= 0)) anchor[i] = 1;
  }

  // ---- search ----
  const pos: number[] = [], let_: number[] = [], blk: number[] = [];
  const leftL: number[] = [], leftB: number[] = [];
  let leftLen = 0;
  let curAnchor = 0;
  const out: RawMove = { sq: [], l: [], b: [], score: 0, across };

  const record = (end: number) => {
    const np = leftLen + pos.length;
    // dedupe: a lone tile that also makes an across word was already found by the across pass
    if (!across && np === 1 && crossSum[leftLen ? curAnchor - 1 : pos[0]] >= 0) return;
    const rowStart = curAnchor - (curAnchor % N);
    let start = curAnchor - leftLen;
    if (!leftLen) while (start > rowStart && lt[start - 1] >= 0) start--;
    let sum = 0, mult = 1, cross = 0;
    out.sq.length = 0; out.l.length = 0; out.b.length = 0;
    const add = (p: number, l: number, b: number) => {
      const sq = real[p];
      const v = b ? 0 : VAL[l];
      const lm = LETTER_MULT[sq], wm = WORD_MULT[sq];
      sum += v * lm;
      mult *= wm;
      if (crossSum[p] >= 0) cross += (crossSum[p] + v * lm) * wm;
      out.sq.push(sq); out.l.push(l); out.b.push(b);
    };
    for (let k = 0; k < leftLen; k++) add(curAnchor - leftLen + k, leftL[k], leftB[k]);
    for (let k = 0; k < pos.length; k++) add(pos[k], let_[k], blk[k]);
    for (let p = start; p < end; p++) if (lt[p] >= 0) sum += val[p];
    out.score = sum * mult + cross + (np === RACK ? BINGO : 0);
    emit(out);
  };

  const extendRight = (node: number, i: number, term: boolean, past: boolean) => {
    const atEnd = i % N === 0 && i !== curAnchor - (curAnchor % N); // walked off the row
    if (atEnd || lt[i] < 0) {
      if (term && past) record(i);
      if (atEnd || !node) return;
      const m = mask[i];
      if (!m) return;
      for (let j = node; ; j++) {
        const x = e[j];
        const l = x & L_MASK;
        if (m & (1 << l)) {
          if (counts[l] > 0) {
            counts[l]--;
            pos.push(i); let_.push(l); blk.push(0);
            extendRight(x >>> 7, i + 1, (x & TERM) !== 0, true);
            pos.pop(); let_.pop(); blk.pop();
            counts[l]++;
          }
          if (counts[26] > 0) {
            counts[26]--;
            pos.push(i); let_.push(l); blk.push(1);
            extendRight(x >>> 7, i + 1, (x & TERM) !== 0, true);
            pos.pop(); let_.pop(); blk.pop();
            counts[26]++;
          }
        }
        if (x & LAST) break;
      }
    } else {
      const ed = lex.edge(node, lt[i]);
      if (ed < 0) return;
      extendRight(e[ed] >>> 7, i + 1, (e[ed] & TERM) !== 0, past);
    }
  };

  const leftPart = (node: number, limit: number) => {
    extendRight(node, curAnchor, false, false);
    if (limit <= 0 || !node) return;
    for (let j = node; ; j++) {
      const x = e[j];
      const l = x & L_MASK;
      const child = x >>> 7;
      if (child) {
        if (counts[l] > 0) {
          counts[l]--; leftL[leftLen] = l; leftB[leftLen] = 0; leftLen++;
          leftPart(child, limit - 1);
          leftLen--; counts[l]++;
        }
        if (counts[26] > 0) {
          counts[26]--; leftL[leftLen] = l; leftB[leftLen] = 1; leftLen++;
          leftPart(child, limit - 1);
          leftLen--; counts[26]++;
        }
      }
      if (x & LAST) break;
    }
  };

  const rackSize = counts.reduce((a, b) => a + b, 0);
  for (let i = 0; i < N * N; i++) {
    if (!anchor[i]) continue;
    curAnchor = i;
    leftLen = 0;
    const c = i % N;
    if (c > 0 && lt[i - 1] >= 0) {
      // the left part is the tiles already there
      let s = i - 1;
      while (s % N > 0 && lt[s - 1] >= 0) s--;
      let node = lex.root, ed = -1;
      for (let p = s; p < i; p++) {
        ed = lex.edge(node, lt[p]);
        if (ed < 0) break;
        node = e[ed] >>> 7;
      }
      if (ed < 0) continue;
      extendRight(node, i, false, false);
    } else {
      let limit = 0;
      for (let p = i - 1; p >= i - c && lt[p] < 0 && !anchor[p]; p--) limit++;
      leftPart(lex.root, Math.min(limit, rackSize - 1));
    }
  }
}

export const copyRaw = (m: RawMove): RawMove => ({ sq: m.sq.slice(), l: m.l.slice(), b: m.b.slice(), score: m.score, across: m.across });

/** Every legal placement, materialised (tests, MatchEngine.legalMoves). */
export function allPlacements(board: string[], rack: string[], lex: Lexicon): RawMove[] {
  const out: RawMove[] = [];
  generate(board, rack, lex, (m) => out.push(copyRaw(m)));
  return out;
}
