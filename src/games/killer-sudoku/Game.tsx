import { useEffect, useMemo, useRef, useState } from 'preact/hooks';
import type { GameContext } from '@/core/context';
import { Segmented } from '@/ui/Segmented';
import { useTimer } from '@/ui/useTimer';
import { fmtTime } from '@/ui/format';
import { boxOf, colOf, rowOf, hintFor, isSolved, cageIndex, COMBOS, digitsOf, UNITS, PEERS, type DifficultyId, type Puzzle, type Cage } from './engine';
import { freshPuzzle } from './gen';
import { TUTORIAL_PUZZLE } from './tutorial';
import { cagePath } from './outline';
import { WIN_LINES, WIN_TITLES, HINT_ASIDES, MISTAKE_ASIDE, pick } from './voice';
import './style.css';

const DIFFS: { id: DifficultyId; label: string }[] = [
  { id: 'easy', label: 'Easy' },
  { id: 'medium', label: 'Medium' },
  { id: 'hard', label: 'Hard' },
  { id: 'expert', label: 'Expert' },
];
const LABEL: Record<DifficultyId, string> = { easy: 'Easy', medium: 'Medium', hard: 'Hard', expert: 'Expert' };

interface Saved {
  v: 1;
  p: Puzzle;
  values: number[];
  notes: number[];
  elapsed: number;
  mistakes: boolean;
  elims: { cell: number; digit: number }[];
  hints: number;
}
type Change = { cell: number; value: number; notes: number };

const bit = (d: number) => 1 << (d - 1);

export default function Game({ ctx }: { ctx: GameContext }) {
  const tut = ctx.inTutorial;
  const saved = useMemo(() => (tut ? undefined : ctx.restore<Saved>()), []);
  const [puzzle, setPuzzle] = useState<Puzzle | null>(tut ? TUTORIAL_PUZZLE : saved?.v === 1 ? saved.p : null);
  const [difficulty, setDifficulty] = useState<DifficultyId>(saved?.p.difficulty ?? 'easy');
  const [values, setValues] = useState<number[]>(() => (tut ? TUTORIAL_PUZZLE.givens.slice() : saved?.values ?? []));
  const [notes, setNotes] = useState<number[]>(() => saved?.notes ?? new Array(81).fill(0));
  const [sel, setSel] = useState<number>(-1);
  const [notesMode, setNotesMode] = useState(false);
  const [mistakes, setMistakes] = useState<boolean>(saved?.mistakes ?? true);
  const [hint, setHintCells] = useState<{ cells: number[]; cages: number[]; bad?: boolean } | null>(null);
  const [done, setDone] = useState(false);
  const [loading, setLoading] = useState(false);
  const elims = useRef<{ cell: number; digit: number }[]>(saved?.elims ?? []);
  const hints = useRef(saved?.hints ?? 0);
  const history = useRef<Change[][]>([]);
  const timer = useTimer(!!puzzle && !done && !loading && !tut, saved?.elapsed ?? 0);
  const msRef = useRef(0);
  msRef.current = timer.ms;

  const cageOf = useMemo(() => (puzzle ? cageIndex(puzzle.cages) : new Int8Array(81)), [puzzle]);
  const givens = puzzle?.givens;
  const isGiven = (c: number) => !!givens && givens[c] !== 0;

  // ----- new game -----
  const newGame = (d: DifficultyId) => {
    setDifficulty(d);
    setLoading(true);
    setDone(false);
    setHintCells(null);
    freshPuzzle(d).then((p) => {
      setPuzzle(p);
      setValues(p.givens.slice());
      setNotes(new Array(81).fill(0));
      setSel(-1);
      setNotesMode(false);
      setMistakes(d === 'easy');
      elims.current = [];
      hints.current = 0;
      history.current = [];
      timer.reset(0);
      setLoading(false);
    });
  };
  useEffect(() => {
    if (!puzzle && !tut) newGame(difficulty);
  }, []);

  // ----- persistence -----
  const persist = () => {
    if (tut || !puzzle || done || loading) return;
    ctx.save({ v: 1, p: puzzle, values, notes, elapsed: msRef.current, mistakes, elims: elims.current, hints: hints.current } satisfies Saved);
  };
  useEffect(persist, [values, notes, mistakes, puzzle]);
  const persistRef = useRef(persist);
  persistRef.current = persist;
  useEffect(() => {
    const id = setInterval(() => persistRef.current(), 5000);
    const vis = () => document.hidden && persistRef.current();
    document.addEventListener('visibilitychange', vis);
    return () => {
      clearInterval(id);
      document.removeEventListener('visibilitychange', vis);
      persistRef.current();
    };
  }, []);

  // ----- toolbar -----
  useEffect(() => {
    if (tut) { ctx.setToolbar(null); return; }
    ctx.setToolbar(
      <>
        <span data-tut="difficulty"><Segmented label="Difficulty" options={DIFFS} value={difficulty} onChange={(d) => newGame(d)} /></span>
        <button class="btn btn--small" onClick={() => newGame(difficulty)}>New puzzle</button>
      </>,
    );
  }, [difficulty, tut]);
  useEffect(() => () => ctx.setToolbar(null), []);

  // ----- moves -----
  const commit = (changes: Change[], nextValues: number[], nextNotes: number[]) => {
    if (!changes.length) return;
    history.current.push(changes);
    if (history.current.length > 500) history.current.shift();
    setValues(nextValues);
    setNotes(nextNotes);
    setHintCells(null);
  };

  const input = (d: number) => {
    if (!puzzle || done || sel < 0 || isGiven(sel)) return;
    const v = values.slice(), n = notes.slice();
    const changes: Change[] = [];
    const touch = (c: number) => { if (!changes.some((x) => x.cell === c)) changes.push({ cell: c, value: v[c], notes: n[c] }); };
    if (notesMode) {
      if (v[sel]) return;
      touch(sel);
      n[sel] ^= bit(d);
      commit(changes, v, n);
      ctx.emit(`note-${rowOf(sel)}-${colOf(sel)}-${d}`);
      return;
    }
    if (v[sel] === d) return;
    touch(sel);
    v[sel] = d;
    n[sel] = 0;
    // tidy pencil marks in the row, column, box and cage
    const mates = new Set([...PEERS[sel], ...puzzle.cages[cageOf[sel]].cells]);
    mates.delete(sel);
    for (const p of mates) if (n[p] & bit(d)) { touch(p); n[p] &= ~bit(d); }
    commit(changes, v, n);
    ctx.emit(`placed-${rowOf(sel)}-${colOf(sel)}-${d}`);
  };

  const erase = () => {
    if (!puzzle || done || sel < 0 || isGiven(sel)) return;
    if (!values[sel] && !notes[sel]) return;
    const v = values.slice(), n = notes.slice();
    const ch = [{ cell: sel, value: v[sel], notes: n[sel] }];
    if (v[sel]) v[sel] = 0;
    else n[sel] = 0;
    commit(ch, v, n);
    ctx.emit('erase');
  };

  const undo = () => {
    const last = history.current.pop();
    if (!last || done) return;
    const v = values.slice(), n = notes.slice();
    for (const c of last) { v[c.cell] = c.value; n[c.cell] = c.notes; }
    setValues(v);
    setNotes(n);
    setHintCells(null);
    ctx.emit('undo');
  };

  const toggleNotes = () => {
    setNotesMode((m) => {
      ctx.emit(m ? 'notes-off' : 'notes-on');
      return !m;
    });
  };

  const select = (c: number) => {
    setSel(c);
    ctx.emit(`select-${rowOf(c)}-${colOf(c)}`);
  };

  // ----- win -----
  useEffect(() => {
    if (!puzzle || done || values.length !== 81) return;
    if (!isSolved(puzzle.cages, values)) return;
    setDone(true);
    setSel(-1);
    ctx.emit('won');
    if (tut) return;
    const timeMs = Math.round(msRef.current);
    ctx.save(undefined);
    const summary = ctx.record({ outcome: 'win', difficulty: puzzle.difficulty, timeMs, counters: { hints: hints.current } });
    setTimeout(() => {
      ctx.showResult({
        title: pick(WIN_TITLES, timeMs),
        body: `${pick(WIN_LINES, puzzle.seed)} Killer Sudoku (${LABEL[puzzle.difficulty]}) in ${fmtTime(timeMs)}${hints.current ? `, with ${hints.current} hint${hints.current === 1 ? '' : 's'}` : ''}.`,
        summary,
        pose: 'cheer',
        actions: [
          { label: 'Admire it', onClick: () => {} },
          { label: 'New puzzle', primary: true, onClick: () => newGame(puzzle.difficulty) },
        ],
      });
    }, 900);
  }, [values]);

  // ----- hint -----
  const hintRef = useRef<() => string | null>(() => null);
  hintRef.current = () => {
    if (!puzzle) return 'One moment. The puzzle is still being drawn, by hand, gloomily.';
    if (done) return 'It is finished. Nothing left to hint at. I know the feeling.';
    const h = hintFor(puzzle.cages, values, puzzle.solution, elims.current);
    hints.current++;
    if (h.kind === 'mistake') {
      setHintCells({ cells: h.cells, cages: [], bad: true });
      if (h.cells.length === 1) setSel(h.cells[0]);
      return `${h.text} ${MISTAKE_ASIDE}`;
    }
    if (h.kind === 'reveal' && h.step?.place) {
      const { cell, digit } = h.step.place;
      const v = values.slice(), n = notes.slice();
      const ch = [{ cell, value: v[cell], notes: n[cell] }];
      v[cell] = digit;
      n[cell] = 0;
      commit(ch, v, n);
      setHintCells({ cells: [cell], cages: [] });
      return h.text;
    }
    const st = h.step;
    if (st?.elim) {
      elims.current.push(...st.elim);
      const n = notes.slice();
      let changed = false;
      for (const e of st.elim) if (n[e.cell] & bit(e.digit)) { n[e.cell] &= ~bit(e.digit); changed = true; }
      if (changed) setNotes(n);
    }
    setHintCells({ cells: h.cells, cages: h.cages ?? [] });
    if (st?.place) setSel(st.place.cell);
    else if (h.cells.length) setSel(h.cells[0]);
    return hints.current % 2 ? `${h.text} ${pick(HINT_ASIDES, hints.current >> 1)}` : h.text;
  };
  useEffect(() => {
    ctx.setHint(() => hintRef.current());
    return () => ctx.setHint(null);
  }, []);

  // ----- keyboard -----
  const keyRef = useRef<(e: KeyboardEvent) => void>(() => {});
  keyRef.current = (e: KeyboardEvent) => {
    if (!puzzle || e.altKey || e.metaKey) return;
    if (document.querySelector('.modal-backdrop')) return;
    const t = e.target as HTMLElement | null;
    if (t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA')) return;
    if (e.ctrlKey) {
      if (e.key === 'z' || e.key === 'Z') { e.preventDefault(); undo(); }
      return;
    }
    const k = e.key;
    if (/^[1-9]$/.test(k)) { e.preventDefault(); input(+k); return; }
    if (k === 'Backspace' || k === 'Delete' || k === '0') { e.preventDefault(); erase(); return; }
    if (k === 'n' || k === 'N' || k === 'p' || k === 'P') { e.preventDefault(); toggleNotes(); return; }
    if (k === 'u' || k === 'U') { e.preventDefault(); undo(); return; }
    const mv: Record<string, [number, number]> = { ArrowUp: [-1, 0], ArrowDown: [1, 0], ArrowLeft: [0, -1], ArrowRight: [0, 1] };
    if (mv[k]) {
      e.preventDefault();
      const s = sel < 0 ? 40 : sel;
      const r = (rowOf(s) + mv[k][0] + 9) % 9, c = (colOf(s) + mv[k][1] + 9) % 9;
      select(r * 9 + c);
    }
    if (k === 'Escape') setSel(-1);
  };
  useEffect(() => {
    const h = (e: KeyboardEvent) => keyRef.current(e);
    window.addEventListener('keydown', h);
    return () => window.removeEventListener('keydown', h);
  }, []);

  // ----- render -----
  const paths = useMemo(() => (puzzle ? puzzle.cages.map((k) => cagePath(k.cells)) : []), [puzzle]);
  const counts = useMemo(() => {
    const k = new Array(10).fill(0);
    values.forEach((v) => { if (v) k[v]++; });
    return k;
  }, [values]);

  if (!puzzle || loading || values.length !== 81) {
    return (
      <div class="killer">
        <div class="killer-loading">
          <svg viewBox="0 0 64 64" class="killer-loading__pen" aria-hidden="true">
            <path d="M14 50l4-12 26-26 8 8-26 26z" fill="none" stroke="currentColor" stroke-width="3" stroke-linejoin="round" />
            <path d="M18 38l8 8" stroke="currentColor" stroke-width="3" />
          </svg>
          <p>Podrick is drawing up a fresh puzzle…</p>
          <p class="killer-loading__sub">Adding up the cages twice, to be sure. Then a third time, out of dread.</p>
        </div>
      </div>
    );
  }

  const selVal = sel >= 0 ? values[sel] : 0;
  const selCage = sel >= 0 ? cageOf[sel] : -1;
  const hintCells = new Set(hint?.cells ?? []);
  const hintCages = new Set(hint?.cages ?? []);

  const cellClass = (c: number) => {
    const cls = ['killer-cell'];
    const v = values[c];
    if (isGiven(c)) cls.push('killer-cell--given');
    else if (v) cls.push('killer-cell--player');
    if (sel >= 0) {
      if (c === sel) cls.push('killer-cell--sel');
      else if (cageOf[c] === selCage) cls.push('killer-cell--cage');
      else if (rowOf(c) === rowOf(sel) || colOf(c) === colOf(sel) || boxOf(c) === boxOf(sel)) cls.push('killer-cell--peer');
      if (selVal && v === selVal && c !== sel) cls.push('killer-cell--same');
    }
    if (v && !isGiven(c) && v !== puzzle.solution[c] && (mistakes || (hint?.bad && hintCells.has(c)))) cls.push('killer-cell--wrong');
    if (hintCells.has(c)) cls.push(hint?.bad ? 'killer-cell--hintbad' : 'killer-cell--hint');
    else if (hintCages.has(cageOf[c])) cls.push('killer-cell--hintcage');
    return cls.join(' ');
  };

  // the square that carries each cage's sum: its top-left one
  const sumAt = new Map<number, number>();
  puzzle.cages.forEach((k) => sumAt.set(Math.min(...k.cells), k.sum));

  const renderCell = (c: number) => {
    const v = values[c];
    const n = notes[c];
    const r = rowOf(c), k = colOf(c);
    const sum = sumAt.get(c);
    return (
      <button
        key={c}
        type="button"
        class={cellClass(c)}
        data-tut={`cell-${r}-${k}`}
        aria-label={`Row ${r + 1}, column ${k + 1}${v ? `, ${v}` : ', empty'}${sum != null ? `, cage total ${sum}` : ''}`}
        onClick={() => select(c)}
      >
        {sum != null && <span class="killer-sum">{sum}</span>}
        {v ? (
          <span class="killer-digit">{v}</span>
        ) : n ? (
          <span class="killer-notes">
            {Array.from({ length: 9 }, (_, i) => (
              <span class={selVal === i + 1 && n & bit(i + 1) ? 'killer-note killer-note--same' : 'killer-note'}>{n & bit(i + 1) ? i + 1 : ''}</span>
            ))}
          </span>
        ) : null}
      </button>
    );
  };

  return (
    <div class={`killer ${done ? 'killer--done' : ''}`}>
      <div class="killer-main">
        <div class="killer-status">
          <span class="killer-status__level">{tut ? 'Lesson' : LABEL[puzzle.difficulty]}</span>
          {!tut && <span class="killer-status__no">No. {String(puzzle.seed % 100000).padStart(5, '0')}</span>}
          <span class="killer-status__time" aria-label="Time">{tut ? '' : fmtTime(timer.ms)}</span>
        </div>
        <div class="killer-board" data-tut="board" role="grid" aria-label="Killer sudoku grid">
          <div class="killer-cells">{Array.from({ length: 81 }, (_, c) => renderCell(c))}</div>
          <svg class="killer-lines" viewBox="-0.02 -0.02 9.04 9.04" preserveAspectRatio="none" aria-hidden="true">
            <g class="killer-cages">
              {paths.map((d, i) => (
                <path d={d} class={i === selCage ? 'killer-cage killer-cage--sel' : hintCages.has(i) ? 'killer-cage killer-cage--hint' : 'killer-cage'} />
              ))}
            </g>
            <path class="killer-thin" d={Array.from({ length: 8 }, (_, i) => i + 1).filter((i) => i % 3).map((i) => `M${i} 0V9M0 ${i}H9`).join('')} />
            <path class="killer-thick" d="M3 0V9M6 0V9M0 3H9M0 6H9" />
            <rect class="killer-frame" x="0" y="0" width="9" height="9" />
          </svg>
        </div>
      </div>
      <div class="killer-side">
        <Helper cage={selCage >= 0 ? puzzle.cages[selCage] : null} values={values} />
        <div class="killer-tools">
          <button type="button" class="killer-tool" onClick={undo} data-tut="undo" aria-label="Undo">
            <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M9 7L4 12l5 5M4.5 12H15a5 5 0 010 10h-3" /></svg>
            <span>Undo</span>
          </button>
          <button type="button" class="killer-tool" onClick={erase} data-tut="erase" aria-label="Erase">
            <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M8 20h12M5.5 14.5l8-8a2 2 0 012.8 0l2.2 2.2a2 2 0 010 2.8L12 18H9z" /></svg>
            <span>Erase</span>
          </button>
          <button type="button" class={`killer-tool ${notesMode ? 'killer-tool--on' : ''}`} aria-pressed={notesMode} onClick={toggleNotes} data-tut="notes" aria-label="Pencil marks">
            <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 20l1.5-5L16 4.5l3.5 3.5L9 18.5zM14 6.5l3.5 3.5" /></svg>
            <span>Notes</span>
          </button>
          <button type="button" class={`killer-tool ${mistakes ? 'killer-tool--on' : ''}`} aria-pressed={mistakes} onClick={() => setMistakes((m) => !m)} data-tut="check" aria-label="Show mistakes">
            <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 12.5l4.5 4.5L19 7.5" /></svg>
            <span>Mistakes</span>
          </button>
        </div>
        <div class={`killer-pad ${notesMode ? 'killer-pad--notes' : ''}`} data-tut="pad">
          {Array.from({ length: 9 }, (_, i) => {
            const d = i + 1;
            const full = counts[d] >= 9;
            return (
              <button type="button" class={`killer-key ${full ? 'killer-key--full' : ''}`} data-tut={`pad-${d}`} onClick={() => input(d)} aria-label={`${notesMode ? 'Pencil ' : ''}${d}`}>
                <span class="killer-key__d">{d}</span>
              </button>
            );
          })}
        </div>
        <p class="killer-keys-help">Keys: 1–9 to write, N for notes, arrows to move, Backspace to erase, U to undo.</p>
      </div>
    </div>
  );
}

/** Combination helper: every set of different digits that makes the selected cage, struck through if impossible. */
function Helper({ cage, values }: { cage: Cage | null; values: number[] }) {
  if (!cage) {
    return (
      <div class="killer-helper" data-tut="helper">
        <p class="killer-helper__empty">Tap a square to see every way its cage can add up.</p>
      </div>
    );
  }
  let placed = 0, placedSum = 0, filled = 0;
  for (const c of cage.cells) if (values[c]) { placed |= bit(values[c]); placedSum += values[c]; filled++; }
  const n = cage.cells.length;
  const combos = COMBOS[n]?.[cage.sum] ?? [];
  const left = cage.sum - placedSum;
  // digits already used elsewhere don't rule a combo out, but repeats inside the cage do
  const dup = new Set(cage.cells.map((c) => values[c]).filter(Boolean)).size !== filled;
  return (
    <div class="killer-helper" data-tut="helper" aria-live="polite">
      <div class="killer-helper__head">
        <span class="killer-helper__sum">{cage.sum}</span>
        <span class="killer-helper__len">in {n} square{n > 1 ? 's' : ''}</span>
        {filled > 0 && filled < n && (left > 0 && !dup
          ? <span class="killer-helper__left">{left} left in {n - filled}</span>
          : <span class="killer-helper__left killer-helper__left--over">{dup ? 'a digit repeats' : 'already over'}</span>)}
        <span class="killer-helper__count">{combos.length === 1 ? 'only one way' : `${combos.length} ways`}</span>
      </div>
      <div class="killer-helper__combos">
        {combos.length > 18 ? (
          <span class="killer-helper__many">Too many ways to list. Try the 45 rule.</span>
        ) : combos.map((m) => {
          const ok = (m & placed) === placed;
          return (
            <span class={`killer-combo ${ok ? '' : 'killer-combo--out'}`}>
              {digitsOf(m).map((d) => <span class={placed & bit(d) ? 'killer-combo__d killer-combo__d--in' : 'killer-combo__d'}>{d}</span>)}
            </span>
          );
        })}
      </div>
    </div>
  );
}

void UNITS;
