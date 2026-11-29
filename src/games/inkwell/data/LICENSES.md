# Inkwell word lists: sources and licences

Built by `build-lists.mjs` (run `node src/games/inkwell/data/build-lists.mjs`; downloads are cached in
`node_modules/.cache/parlour-words`). Output: one upper-case word per line.

| File | Words | Source | Licence |
|---|---|---|---|
| `guesses.txt` | 8,636 | every five-letter word in **ENABLE** (enable1.txt, via https://raw.githubusercontent.com/dolph/dictionary/master/enable1.txt) | Public domain |
| `answers.txt` | 1,991 | **SCOWL** 2020.12.07, `english-words.10/.20/.35/.40` (common words in all English dialects), intersected with ENABLE, minus inflections (plural/3rd-person -s, -es, -ies, past -ed), minus a family blocklist | SCOWL: MIT-like licence, below |

Filter-only inputs (not shipped):
- **LDNOOBW** "List of Dirty, Naughty, Obscene, and Otherwise Bad Words", `en` list,
  https://github.com/LDNOOBW/List-of-Dirty-Naughty-Obscene-and-Otherwise-Bad-Words, CC BY 4.0. Used only to
  remove words from the answer list.
- Hand-written `FAMILY_BLOCKLIST` and `AWKWARD` lists in `build-lists.mjs` (sad/scary/crude words and odd
  comparatives or foreign plurals that make poor answers; all are still accepted as guesses).

Changing `answers.txt` changes future daily words (the daily slot is computed from the list order), so
edit it deliberately.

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
ENABLE (Enhanced North American Benchmark LExicon) was placed in the public domain by its authors.

## Reuse
`build-lists.mjs` exports `fetchEnable()`, `fetchScowl({ levels, kinds })`, `loadBlocklist()`,
`isInflection()` and `untar()` for other games (e.g. the Word Room's larger dictionary).
