#!/usr/bin/env node
/**
 * Builds Inkwell's word lists from openly licensed sources.
 *
 *   node src/games/inkwell/data/build-lists.mjs            # writes answers.txt + guesses.txt
 *   node src/games/inkwell/data/build-lists.mjs --stats    # print counts only
 *
 * Sources (see LICENSES.md):
 *   - ENABLE (enable1.txt), public domain              -> every valid guess
 *   - SCOWL 2020.12.07, english-words.{10,20,35}        -> "common" words for answers
 *     (MIT-like licence, Kevin Atkinson et al.)
 *   - LDNOOBW "en" list, CC BY 4.0                       -> offensive-word filter (not shipped)
 *   - a hand-written blocklist below                     -> extra family-friendly filter (not shipped)
 *
 * The helpers (fetchEnable, fetchScowl, loadBlocklist) are exported so other games
 * (e.g. the Word Room) can reuse them for bigger dictionaries:
 *
 *   import { fetchEnable, fetchScowl } from '../../inkwell/data/build-lists.mjs';
 *   const all = await fetchEnable();                       // Set of lower-case words
 *   const common = await fetchScowl({ levels: [10, 20, 35, 50], kinds: ['english-words', 'american-words'] });
 *
 * Downloads are cached in node_modules/.cache/parlour-words so re-runs are offline.
 *
 * Output format: one upper-case word per line, sorted. Answers keep a stable order;
 * the game shuffles them with a fixed seed. Changing answers.txt changes future daily words,
 * so only append-or-remove deliberately.
 */
import { gunzipSync } from 'node:zlib';
import { mkdir, readFile, writeFile, stat } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = dirname(fileURLToPath(import.meta.url));
const ROOT = join(HERE, '../../../..');
const CACHE = join(ROOT, 'node_modules/.cache/parlour-words');

export const SOURCES = {
  enable: 'https://raw.githubusercontent.com/dolph/dictionary/master/enable1.txt',
  scowl: 'https://downloads.sourceforge.net/wordlist/scowl-2020.12.07.tar.gz',
  ldnoobw: 'https://raw.githubusercontent.com/LDNOOBW/List-of-Dirty-Naughty-Obscene-and-Otherwise-Bad-Words/master/en',
};

async function exists(p) {
  try {
    await stat(p);
    return true;
  } catch {
    return false;
  }
}

/** Download a URL once into the cache; returns a Buffer. */
export async function cachedFetch(url, name) {
  await mkdir(CACHE, { recursive: true });
  const file = join(CACHE, name);
  if (await exists(file)) return readFile(file);
  process.stderr.write(`fetching ${url}\n`);
  const res = await fetch(url, { redirect: 'follow' });
  if (!res.ok) throw new Error(`${url}: HTTP ${res.status}`);
  const buf = Buffer.from(await res.arrayBuffer());
  await writeFile(file, buf);
  return buf;
}

/** Minimal ustar reader: returns Map<path, Buffer> for entries whose path passes `want`. */
export function untar(buf, want = () => true) {
  const out = new Map();
  let off = 0;
  while (off + 512 <= buf.length) {
    const header = buf.subarray(off, off + 512);
    if (header.every((b) => b === 0)) break;
    const str = (a, b) => header.subarray(a, b).toString('latin1').replace(/\0.*$/s, '');
    const name = str(0, 100);
    const prefix = str(345, 500);
    const size = parseInt(str(124, 136).trim() || '0', 8);
    const type = String.fromCharCode(header[156] || 48);
    const path = prefix ? `${prefix}/${name}` : name;
    const body = off + 512;
    if ((type === '0' || type === '\0') && want(path)) out.set(path, buf.subarray(body, body + size));
    off = body + Math.ceil(size / 512) * 512;
  }
  return out;
}

const lines = (text) => text.split(/\r?\n/).map((w) => w.trim()).filter(Boolean);

/** ENABLE word list (public domain) as a Set of lower-case words. */
export async function fetchEnable() {
  const buf = await cachedFetch(SOURCES.enable, 'enable1.txt');
  return new Set(lines(buf.toString('utf8')).map((w) => w.toLowerCase()));
}

/**
 * SCOWL final lists. `kinds` are file prefixes in scowl/final (english-words, american-words,
 * british-words, english-upper, ...). Levels: 10, 20, 35, 40, 50, 55, 60, 70, 80, 95.
 * Returns a Set of words exactly as listed (case kept; latin-1 decoded).
 */
export async function fetchScowl({ levels = [10, 20, 35], kinds = ['english-words'] } = {}) {
  const tgz = await cachedFetch(SOURCES.scowl, 'scowl-2020.12.07.tar.gz');
  const files = untar(gunzipSync(tgz), (p) => /\/final\//.test(p));
  const set = new Set();
  for (const kind of kinds) {
    for (const lvl of levels) {
      const entry = [...files.entries()].find(([p]) => p.endsWith(`/final/${kind}.${lvl}`));
      if (!entry) continue;
      for (const w of lines(entry[1].toString('latin1'))) set.add(w);
    }
  }
  return set;
}

/**
 * Words we never want as an answer in a family game. Offensive words come from LDNOOBW;
 * this list adds sad, scary, crude or awkward words that are fine to *guess* but not to be
 * handed as the puzzle of the day.
 */
export const FAMILY_BLOCKLIST = `
abort aids arson bitch bloke boozy bosom bribe bully booze butch crack crass crude curse
death demon devil drunk dummy dying execs fatal fatty gipsy gypsy hooch idiot jihad kills
knife lynch moron naked nazis opium porno pubic rapes raped rapid? sadly semen sexes sexed
slave sleaze slime slurs smack sodom spank strip toxic tramp urine vomit whore wimpy wench
widow yobbo yucky nudes nudie loser weird? queer homos lesbo dicky dykes pansy prick screw
skank sluts titty turds booty boobs balls bimbo hussy horny randy pervy perve drugs vodka
whisk? gored gores organ? penis bowel bulge colon? satan cocks virgin lusty lusts thong
tryst sinful spike? stoned glock rifle sword? bombs guns gun torso corpse grave? coffin
mafia thugs thief? slain slash? stabs stab shoot? lethal leper cripple spast retard`;

/**
 * Real, inoffensive words that still make poor puzzle answers: odd comparatives, foreign plurals,
 * plurals the inflection heuristic missed, and obscure or awkward forms. Still valid guesses.
 */
export const AWKWARD = `
abler apter barer coyer cuter direr haler lamer laxer liker muter nuder rawer rifer sager sorer
weest wryer odder icier huger viler surer purer rarer saner truer freer bluer shyer gayer
paler riper tamer
genii radii fungi cacti uteri oases thous delis pends kiwis saris gurus menus taxis maria
awing axing aping eking cuing ruing suing redid undid unman unsay homey pokey gimme mamma
booby enema fetus sperm chink bigot harem sissy nappy octal modal papal circa roman peter
corps unset sunup letup inter infix dully nobly hotly slyly gaily dimly oddly aptly amply
fiche filet franc karat tonne snide spasm phyla dicky lymph psych
fanny maxes minis stats snafu welsh pygmy homer mecca kaput pinup synod crick tromp spiel hertz
elfin wryly
`;

export async function loadBlocklist() {
  const buf = await cachedFetch(SOURCES.ldnoobw, 'ldnoobw-en.txt');
  const set = new Set();
  for (const w of lines(buf.toString('utf8'))) set.add(w.toLowerCase());
  for (const w of (FAMILY_BLOCKLIST + AWKWARD).split(/\s+/)) {
    // a trailing ? marks a word we considered and decided to keep
    if (w && !w.endsWith('?')) set.add(w);
  }
  return set;
}

/** Heuristic: is `w` an inflected form (plural -s/-es, past -ed, 3rd person -s) of a word in `base`? */
export function isInflection(w, base) {
  if (w.endsWith('ss') || w.endsWith('us') || w.endsWith('is')) return false; // glass, bonus, oasis
  if (w.endsWith('s')) {
    const stem = w.slice(0, -1);
    if (base.has(stem)) return true; // cats, makes
    if (w.endsWith('es') && base.has(w.slice(0, -2))) return true; // boxes
    if (w.endsWith('ies') && base.has(w.slice(0, -3) + 'y')) return true; // cries
  }
  if (w.endsWith('ed')) {
    const s = w.slice(0, -2);
    if (base.has(s) || base.has(s + 'e') || base.has(w.slice(0, -1))) return true; // asked, baked
    if (s.length >= 2 && s[s.length - 1] === s[s.length - 2] && base.has(s.slice(0, -1))) return true; // hopped
    if (w.endsWith('ied') && base.has(w.slice(0, -3) + 'y')) return true; // cried
  }
  return false;
}

export async function buildInkwellLists() {
  const enable = await fetchEnable();
  const common = await fetchScowl({ levels: [10, 20, 35, 40], kinds: ['english-words'] });
  // a wider "is this a real word" net to detect inflections against
  const wide = await fetchScowl({ levels: [10, 20, 35, 40, 50], kinds: ['english-words', 'american-words', 'british-words'] });
  const block = await loadBlocklist();
  const isFive = (w) => /^[a-z]{5}$/.test(w);

  const guesses = [...enable].filter(isFive).sort();
  const guessSet = new Set(guesses);
  const lowerWide = new Set([...wide].filter((w) => /^[a-z]+$/.test(w)));
  const stats = { enableFive: guesses.length, commonFive: 0, notInEnable: 0, inflections: 0, blocked: 0 };

  const answers = [];
  for (const w of [...common].sort()) {
    if (!isFive(w)) continue; // also drops capitalised proper nouns and accented forms
    stats.commonFive++;
    if (!guessSet.has(w)) { stats.notInEnable++; continue; }
    if (isInflection(w, lowerWide)) { stats.inflections++; continue; }
    if (block.has(w)) { stats.blocked++; continue; }
    answers.push(w);
  }
  return { answers, guesses, stats };
}

const isMain = process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1];
if (isMain) {
  const { answers, guesses, stats } = await buildInkwellLists();
  console.log({ ...stats, answers: answers.length, guesses: guesses.length });
  if (!process.argv.includes('--stats')) {
    await writeFile(join(HERE, 'answers.txt'), answers.map((w) => w.toUpperCase()).join('\n') + '\n');
    await writeFile(join(HERE, 'guesses.txt'), guesses.map((w) => w.toUpperCase()).join('\n') + '\n');
    console.log('wrote answers.txt and guesses.txt');
  }
}
