/**
 * The packed dictionary: a DAWG (directed acyclic word graph) built by data/build-lexicon.mjs.
 * No DOM. Loaded once per worker; lookups walk 3-byte edges without decoding words.
 *
 * Edge layout (after unpacking to a Uint32Array): bits 0-4 letter (A=0), bit 5 "a word ends here",
 * bit 6 "last edge of this node", bits 7-23 first edge of the child node (0 = no children).
 */
export const MAGIC = 0x31585243;
export const L_MASK = 31;
export const TERM = 32;
export const LAST = 64;
/** tier value for words that people may play but bots and hints never do */
export const TIER_BLOCKED = 7;

export class Lexicon {
  readonly e: Uint32Array;
  readonly root: number;
  readonly words: number;
  private tiers: Uint8Array;
  /** words reachable through each edge, counting the edge's own word end (for alphabetical indexes) */
  private cnt: Uint32Array;

  constructor(buf: ArrayBuffer | Uint8Array) {
    const bytes = buf instanceof Uint8Array ? buf : new Uint8Array(buf);
    const dv = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
    if (dv.getUint32(0, true) !== MAGIC) throw new Error('not a Crossings lexicon');
    const n = dv.getUint32(4, true);
    this.words = dv.getUint32(8, true);
    this.root = dv.getUint32(12, true);
    const e = new Uint32Array(n);
    let p = 16;
    for (let i = 0; i < n; i++, p += 3) e[i] = bytes[p] | (bytes[p + 1] << 8) | (bytes[p + 2] << 16);
    this.e = e;
    this.tiers = bytes.slice(p, p + Math.ceil(this.words / 2));
    this.cnt = new Uint32Array(n);
    const memo = new Map<number, number>();
    const wordsBelow = (node: number): number => {
      if (node === 0) return 0;
      const m = memo.get(node);
      if (m !== undefined) return m;
      let sum = 0;
      for (let i = node; ; i++) {
        const x = e[i];
        const c = ((x & TERM) ? 1 : 0) + wordsBelow(x >>> 7);
        this.cnt[i] = c;
        sum += c;
        if (x & LAST) break;
      }
      memo.set(node, sum);
      return sum;
    };
    wordsBelow(this.root);
  }

  /** Edge index for letter `l` (0..25) out of `node`, or -1. */
  edge(node: number, l: number): number {
    if (node === 0) return -1;
    const e = this.e;
    for (let i = node; ; i++) {
      const x = e[i];
      if ((x & L_MASK) === l) return i;
      if (x & LAST) return -1;
    }
  }

  /** Walk `word` (letters A-Z, any case) from `node`; returns the last edge, or -1. */
  walk(word: string, node = this.root): number {
    let ed = -1;
    for (let i = 0; i < word.length; i++) {
      if (i > 0) node = this.e[ed] >>> 7;
      ed = this.edge(node, (word.charCodeAt(i) | 32) - 97);
      if (ed < 0) return -1;
    }
    return ed;
  }

  has(word: string): boolean {
    if (word.length < 2) return false;
    const ed = this.walk(word);
    return ed >= 0 && (this.e[ed] & TERM) !== 0;
  }

  /** Alphabetical index of a valid word, or -1. */
  indexOf(word: string): number {
    if (word.length < 2) return -1;
    let node = this.root, idx = 0, ed = -1;
    const e = this.e;
    for (let k = 0; k < word.length; k++) {
      const l = (word.charCodeAt(k) | 32) - 97;
      if (k > 0) {
        if (e[ed] & TERM) idx++; // the shorter word ending here sorts first
        node = e[ed] >>> 7;
      }
      if (node === 0) return -1;
      ed = -1;
      for (let i = node; ; i++) {
        const x = e[i];
        if ((x & L_MASK) === l) { ed = i; break; }
        idx += this.cnt[i];
        if (x & LAST) break;
      }
      if (ed < 0) return -1;
    }
    return e[ed] & TERM ? idx : -1;
  }

  /** Commonness tier: 0 commonest .. 4 rare, 7 never played by bots, -1 not a word. */
  tier(word: string): number {
    const i = this.indexOf(word);
    if (i < 0) return -1;
    return (this.tiers[i >> 1] >> ((i & 1) * 4)) & 15;
  }

  /** Every word in alphabetical order (tests and tools). */
  *all(): Generator<string> {
    const e = this.e;
    const stack: string[] = [];
    function* go(node: number): Generator<string> {
      for (let i = node; ; i++) {
        const x = e[i];
        stack.push(String.fromCharCode(65 + (x & L_MASK)));
        if (x & TERM) yield stack.join('');
        if (x >>> 7) yield* go(x >>> 7);
        stack.pop();
        if (x & LAST) break;
      }
    }
    yield* go(this.root);
  }
}
