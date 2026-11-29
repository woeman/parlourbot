import { describe, it, expect } from 'vitest';
import {
  scoreGuess, keyStatuses, dailyAnswer, loadWordLists, strictViolation, candidates, suggestGuess,
  shareText, revealLetter, dayNumber, type Mark,
} from './engine';
import { mulberry32 } from '@/core/rng';

const code = (m: Mark[]) => m.map((x) => (x === 'correct' ? 'G' : x === 'present' ? 'Y' : '.')).join('');

describe('scoreGuess', () => {
  // Each expectation was worked out by hand with the two-pass rule (greens first, then
  // yellows left to right while unused copies remain). G = right place, Y = elsewhere, . = absent.
  const cases: [string, string, string][] = [
    ['CRANE', 'CRANE', 'GGGGG'],
    ['CRANE', 'ABOUT', '..Y..'],
    ['SPEED', 'ABIDE', '..Y.Y'], // one E in answer: first E yellow, second E grey
    ['SPEED', 'ERASE', 'Y.YY.'], // two Es in answer: both Es yellow
    ['SPEED', 'STEAL', 'G.G..'], // green E uses the only E: the other E is grey
    ['SPEED', 'CREPE', '.YGY.'], // E3 green, E4 takes the answer's other E
    ['ALLEY', 'LLAMA', 'YGY..'],
    ['LLAMA', 'ALLEY', 'YGY..'], // answer has one A: the second A is grey
    ['EERIE', 'THEME', 'Y...G'], // E5 green first, then E1 yellow, E2 grey
    ['ROBOT', 'FLOOR', 'YY.G.'],
    ['MAMMA', 'MAXIM', 'GGY..'], // answer has two Ms: one green, one yellow, the rest grey
    ['ABBEY', 'BABES', 'YYGG.'],
    ['TOTAL', 'STATE', 'Y.YY.'],
    ['EEEEE', 'THEME', '..G.G'],
    ['LOLLY', 'PILLS', '..GG.'], // greens use both Ls: the first L is grey
    ['ALOFT', 'SKILL', '.Y...'],
    ['LLAMA', 'SKILL', 'YY...'],
    ['LEVEL', 'SKILL', 'Y...G'],
  ];
  for (const [g, a, want] of cases) {
    it(`${g} vs ${a} -> ${want}`, () => expect(code(scoreGuess(g, a))).toBe(want));
  }
});

describe('keyStatuses', () => {
  it('keeps the best status for each letter', () => {
    const rows = [
      { word: 'SPEED', marks: scoreGuess('SPEED', 'STEAL') },
      { word: 'STEAD', marks: scoreGuess('STEAD', 'STEAL') },
    ];
    const k = keyStatuses(rows);
    expect(k.S).toBe('correct');
    expect(k.E).toBe('correct');
    expect(k.D).toBe('absent');
    expect(k.P).toBe('absent');
  });
});

describe('word lists and daily selection', async () => {
  const lists = await loadWordLists();
  it('has about two thousand five-letter answers, all valid guesses', () => {
    expect(lists.answers.length).toBeGreaterThan(1800);
    expect(lists.answers.length).toBeLessThan(2300);
    for (const a of lists.answers) {
      expect(a).toMatch(/^[A-Z]{5}$/);
      expect(lists.guesses.has(a)).toBe(true);
    }
    expect(lists.guesses.size).toBeGreaterThan(8000);
    expect(new Set(lists.answers).size).toBe(lists.answers.length);
  });
  it('is deterministic for a date', () => {
    expect(dailyAnswer(lists.answers, '2026-11-29')).toBe(dailyAnswer(lists.answers, '2026-11-29'));
    expect(dailyAnswer([...lists.answers], '2027-03-01')).toBe(dailyAnswer(lists.answers, '2027-03-01'));
  });
  it('differs between days and never repeats within a cycle', () => {
    const seen = new Set<string>();
    const start = new Date(2026, 0, 1);
    for (let i = 0; i < 730; i++) {
      const d = new Date(start.getFullYear(), start.getMonth(), start.getDate() + i);
      const key = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
      seen.add(dailyAnswer(lists.answers, key));
    }
    expect(seen.size).toBe(730);
  });
  it('day numbers are calendar days', () => {
    expect(dayNumber('2026-01-01')).toBe(0);
    expect(dayNumber('2026-03-29')).toBe(87); // across a DST change
    expect(dayNumber('2027-01-01')).toBe(365);
  });
  it('excludes simple plurals and blocked words', () => {
    const set = new Set(lists.answers);
    for (const w of ['BOOKS', 'TREES', 'CARDS', 'BIRDS', 'IDIOT', 'NAZIS']) expect(set.has(w)).toBe(false);
    for (const w of ['APPLE', 'HOUSE', 'TABLE', 'SMILE']) expect(set.has(w)).toBe(true);
  });
});

describe('strict mode', () => {
  const rows = [{ word: 'CRANE', marks: scoreGuess('CRANE', 'CHART') }]; // C correct, R present, A correct
  it('requires greens in place', () => {
    expect(strictViolation('SHARP', rows)).toBe('The first letter must be C.');
  });
  it('requires yellows to be used', () => {
    expect(strictViolation('CHAMP', rows)).toBe('The word must contain R.');
    expect(strictViolation('CHART', rows)).toBeNull();
  });
  it('counts repeated revealed letters', () => {
    const r2 = [{ word: 'EERIE', marks: scoreGuess('EERIE', 'GEESE') }];
    expect(strictViolation('GEESE', r2)).toBeNull();
    expect(strictViolation('BEIGE', r2)).toBe('The word must contain 3 Es.');
  });
});

describe('hints', async () => {
  const { answers } = await loadWordLists();
  it('candidates are consistent and include the answer', () => {
    const ans = 'PLANT';
    const rows = ['CRANE', 'SLATE'].map((w) => ({ word: w, marks: scoreGuess(w, ans) }));
    const c = candidates(answers, rows);
    expect(c).toContain(ans);
    for (const w of c) for (const r of rows) expect(scoreGuess(r.word, w)).toEqual(r.marks);
  });
  it('suggests a candidate word quickly', () => {
    const t = performance.now();
    const s = suggestGuess(answers, mulberry32(3));
    expect(answers).toContain(s.word);
    expect(performance.now() - t).toBeLessThan(3000);
  });
  it('reveals a new fact', () => {
    const rows = [{ word: 'TRAIN', marks: scoreGuess('TRAIN', 'PLANT') }];
    const r = revealLetter('PLANT', rows, mulberry32(1))!;
    expect(r.kind).toBe('position');
    expect(r.letter).toBe('T');
    expect(r.index).toBe(4);
  });
});

describe('shareText', () => {
  it('builds a coloured grid', () => {
    const t = shareText({ title: 'Inkwell #5', rows: [scoreGuess('CRANE', 'CRATE'), scoreGuess('CRATE', 'CRATE')], won: true, strict: true, hints: 0 });
    expect(t.split('\n')[0]).toBe('Inkwell #5 2/6*');
    expect(t.split('\n')).toHaveLength(4);
  });
});
