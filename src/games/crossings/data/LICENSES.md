# Crossings dictionary: sources and licences

`lexicon.b64.txt` (the 448,609-byte packed graph, base64-encoded so any static host serves it as text; about 350 KB gzipped) is built by `build-lexicon.mjs`:

    node src/games/crossings/data/build-lexicon.mjs          # rebuild lexicon.b64.txt
    node src/games/crossings/data/build-lexicon.mjs --stats  # counts only

Downloads are cached in `node_modules/.cache/parlour-words` (shared with Inkwell's `build-lists.mjs`, whose
`fetchEnable`, `fetchScowl` and `loadBlocklist` helpers it reuses).

| What | Source | Licence | Shipped? |
|---|---|---|---|
| Every valid word: 168,551 words of 2 to 15 letters | **ENABLE** (enable1.txt), https://raw.githubusercontent.com/dolph/dictionary/master/enable1.txt | Public domain | Yes, as a packed DAWG |
| Commonness tier per word (4 bits each), used only to limit weaker bots' vocabulary | **SCOWL** 2020.12.07 size levels 10-70 (english, american and british words), http://wordlist.aspell.net/ | MIT-like (notice below) | Yes, tier numbers only |
| Words bots and hints never play (371; people may still play them) | **LDNOOBW** `en` list (CC BY 4.0) plus Inkwell's hand-written family blocklist | CC BY 4.0 | Only as a tier flag |

Tiers: 0 = SCOWL 10-20 (11,025 words), 1 = 35 (28,522), 2 = 40-50 (21,891), 3 = 55-70 (41,083),
4 = only in ENABLE (65,659), 7 = blocked for bots (371).

## Format

A DAWG (minimised trie) of 119,109 edges, 3 bytes each (letter, end-of-word bit, last-sibling bit,
17-bit child index), then one nibble per word in alphabetical order for its tier. Words are numbered
by counting paths through the graph, so no word list is shipped as text. The game fetches it lazily
inside its Web Worker and the PWA precaches it for offline play.

ENABLE is an older list: it lacks some later additions to tournament lists, such as QI and ZA, and
includes a few words some players would not accept. The dictionary decides; there are no challenges.

## SCOWL copyright notice

Copyright 2000-2018 by Kevin Atkinson

Permission to use, copy, modify, distribute and sell these word lists, the associated scripts, the output
created from the scripts, and its documentation for any purpose is hereby granted without fee, provided that
the above copyright notice appears in all copies and that both that copyright notice and this permission
notice appear in supporting documentation. Kevin Atkinson makes no representations about the suitability of
this array for any purpose. It is provided "as is" without express or implied warranty.

SCOWL is derived from sources including Moby Words II (public domain), Brian Kelk's UK English Wordlist
with Frequency Classification (public domain), 12Dicts (public domain) and WordNet (Princeton licence);
see the full Copyright file in the SCOWL distribution (http://wordlist.aspell.net/).

## ENABLE
ENABLE (Enhanced North American Benchmark LExicon, Alan Beale and others) was placed in the public domain by its authors.

## LDNOOBW
"List of Dirty, Naughty, Obscene, and Otherwise Bad Words",
https://github.com/LDNOOBW/List-of-Dirty-Naughty-Obscene-and-Otherwise-Bad-Words, CC BY 4.0. Used only
to stop the bots and hints from playing those words.
