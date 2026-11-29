#!/usr/bin/env node
/**
 * Builds Crossings' packed dictionary from openly licensed word lists.
 *
 *   node src/games/crossings/data/build-lexicon.mjs           # writes lexicon.b64.txt
 *   node src/games/crossings/data/build-lexicon.mjs --stats   # print counts only
 *
 * Sources (see LICENSES.md):
 *   - ENABLE (enable1.txt), public domain: every valid word (2 to 15 letters)
 *   - SCOWL 2020.12.07 size levels: commonness tiers, used only to limit the vocabulary of weaker bots
 *   - LDNOOBW "en" + Inkwell's family blocklist: words bots and hints never play (still valid for people)
 *
 * Downloads are cached by Inkwell's helpers in node_modules/.cache/parlour-words.
 *
 * File format (little-endian):
 *   u32 magic 'CRX1' (0x31585243), u32 edgeCount, u32 wordCount, u32 rootEdge
 *   u24[edgeCount] edges: bits 0-4 letter (a=0), bit 5 word ends here, bit 6 last edge of its node,
 *                         bits 7-23 index of the child node's first edge (0 = no children)
 *   u8[ceil(wordCount/2)] tiers, one nibble per word in alphabetical order (low nibble first):
 *                         0..4 commonness tier (0 commonest), 7 = never played by bots
 * Edge 0 is a dummy so that 0 can mean "no child".
 */
import { writeFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { fetchEnable, fetchScowl, loadBlocklist } from '../../inkwell/data/build-lists.mjs';

const HERE = dirname(fileURLToPath(import.meta.url));

/** SCOWL size level -> tier. Words not in SCOWL up to 70 get tier 4. */
const TIER_LEVELS = [[10, 20], [35], [40, 50], [55, 60, 70]];
const KINDS = ['english-words', 'american-words', 'british-words'];

export async function buildLexicon() {
  const enable = [...(await fetchEnable())].filter((w) => /^[a-z]{2,15}$/.test(w)).sort();
  const tierOf = new Map();
  for (let t = TIER_LEVELS.length - 1; t >= 0; t--) {
    const set = await fetchScowl({ levels: TIER_LEVELS[t], kinds: KINDS });
    for (const w of set) if (/^[a-z]+$/.test(w)) tierOf.set(w, t);
  }
  // lower tiers overwrite higher ones (loop runs high to low)
  const block = await loadBlocklist();
  const tiers = enable.map((w) => (block.has(w) ? 7 : tierOf.get(w) ?? 4));

  // ---- trie, then minimise bottom-up into a DAWG ----
  // node: { kids: Map<letter, node>, end: bool }
  const root = { kids: new Map(), end: false };
  for (const w of enable) {
    let n = root;
    for (const ch of w) {
      let k = n.kids.get(ch);
      if (!k) n.kids.set(ch, (k = { kids: new Map(), end: false }));
      n = k;
    }
    n.end = true;
  }
  const registry = new Map();
  let ids = 0;
  const canon = (n) => {
    const parts = [];
    for (const [ch, k] of [...n.kids.entries()].sort()) {
      const c = canon(k);
      n.kids.set(ch, c);
      parts.push(ch + (c.end ? '!' : '') + c.id);
    }
    const sig = (n.end ? '1|' : '0|') + parts.join(',');
    const hit = registry.get(sig);
    if (hit) return hit;
    n.id = ++ids;
    registry.set(sig, n);
    return n;
  };
  // the root's own `end` flag is irrelevant; canonicalise its children
  for (const [ch, k] of [...root.kids.entries()]) root.kids.set(ch, canon(k));

  // ---- emit: each distinct node with children becomes a run of edges ----
  const edges = [0];
  const start = new Map(); // node -> first edge index
  const queue = [];
  const place = (n) => {
    if (!n.kids.size) return 0;
    if (start.has(n)) return start.get(n);
    start.set(n, edges.length);
    const kids = [...n.kids.entries()].sort();
    for (let i = 0; i < kids.length; i++) edges.push(0);
    queue.push(n);
    return start.get(n);
  };
  const rootEdge = place(root);
  while (queue.length) {
    const n = queue.shift();
    const kids = [...n.kids.entries()].sort();
    const s = start.get(n);
    kids.forEach(([ch, k], i) => {
      const child = place(k);
      if (child >= 1 << 17) throw new Error('too many edges');
      edges[s + i] = (ch.charCodeAt(0) - 97) | (k.end ? 32 : 0) | (i === kids.length - 1 ? 64 : 0) | (child << 7);
    });
  }

  const head = new Uint32Array([0x31585243, edges.length, enable.length, rootEdge]);
  const body = new Uint8Array(edges.length * 3);
  edges.forEach((e, i) => { body[i * 3] = e & 255; body[i * 3 + 1] = (e >> 8) & 255; body[i * 3 + 2] = (e >> 16) & 255; });
  const tierBytes = new Uint8Array(Math.ceil(enable.length / 2));
  tiers.forEach((t, i) => { tierBytes[i >> 1] |= t << ((i & 1) * 4); });
  const buf = Buffer.concat([Buffer.from(head.buffer), Buffer.from(body.buffer), Buffer.from(tierBytes)]);
  const tierCounts = [0, 0, 0, 0, 0, 0, 0, 0];
  for (const t of tiers) tierCounts[t]++;
  return { buf, stats: { words: enable.length, nodes: start.size, edges: edges.length, bytes: buf.length, tierCounts } };
}

const isMain = process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1];
if (isMain) {
  const { buf, stats } = await buildLexicon();
  console.log(stats);
  if (!process.argv.includes('--stats')) {
    await writeFile(join(HERE, 'lexicon.b64.txt'), Buffer.from(buf).toString('base64'));
    console.log('wrote lexicon.b64.txt');
  }
}
