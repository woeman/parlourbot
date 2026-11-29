import { useEffect, useMemo, useRef, useState } from 'preact/hooks';
import type { GameContext } from '@/core/context';
import { Segmented } from '@/ui/Segmented';
import { useTimer } from '@/ui/useTimer';
import { fmtTime } from '@/ui/format';
import { boxOf, colOf, rowOf, hintFor, UNITS, PEERS, type DifficultyId, type Puzzle } from './engine';
import { freshPuzzle, seededPuzzle } from './gen';
import { dailyDifficulty, dailyPuzzleSeed } from '@/core/daily';
import { todayKey } from '@/core/rng';
import { withDailySlot, todaysDaily, dailyDoneBody } from './dailySlot';
import { TUTORIAL_PUZZLE } from './tutorial';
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

export default function Game({ ctx: shell }: { ctx: GameContext }) {
  // the daily puzzle has its own save slot, so an everyday save never stands in for it
  const ctx = useMemo(() => withDailySlot(shell), [shell]);
  const tut = ctx.inTutorial;
  const daily = ctx.daily;
  const doneToday = useMemo(() => todaysDaily(ctx), []);
  const dailyDiff = (dailyDifficulty(DIFFS.map((d) => d.id)) ?? 'medium') as DifficultyId;
  const saved = useMemo(() => (tut || doneToday ? undefined : ctx.restore<Saved>()), []);
  const [puzzle, setPuzzle] = useState<Puzzle | null>(tut ? TUTORIAL_PUZZLE : saved?.v === 1 ? saved.p : null);
  const [difficulty, setDifficulty] = useState<DifficultyId>(daily ? dailyDiff : saved?.p.difficulty ?? 'easy');
  const [values, setValues] = useState<number[]>(() => (tut ? TUTORIAL_PUZZLE.givens.slice() : saved?.values ?? []));
  const [notes, setNotes] = useState<number[]>(() => saved?.notes ?? new Array(81).fill(0));
  const [sel, setSel] = useState<number>(-1);
  const [notesMode, setNotesMode] = useState(false);
  const [mistakes, setMistakes] = useState<boolean>(saved?.mistakes ?? true);
  const [hint, setHintCells] = useState<{ cells: number[]; units: number[]; bad?: boolean } | null>(null);
  const [flash, setFlash] = useState<{ cells: Map<number, number>; key: number } | null>(null);
  const [done, setDone] = useState(false);
  const [loading, setLoading] = useState(false);
  const elims = useRef<{ cell: number; digit: number }[]>(saved?.elims ?? []);
  const hints = useRef(saved?.hints ?? 0);
  const history = useRef<Change[][]>([]);
  const timer = useTimer(!!puzzle && !done && !loading && !tut, saved?.elapsed ?? 0);
  const msRef = useRef(0);
  msRef.current = timer.ms;

  const givens = puzzle?.givens;
  const isGiven = (c: number) => !!givens && givens[c] !== 0;

  // ----- new game -----
  const newGame = (d: DifficultyId) => {
    setDifficulty(d);
    setLoading(true);
    setDone(false);
    setHintCells(null);
    if (daily) d = dailyDiff;
    (daily ? seededPuzzle(d, dailyPuzzleSeed(ctx.game.id)) : freshPuzzle(d)).then((p) => {
      setPuzzle(p);
      setValues((daily && doneToday ? p.solution : p.givens).slice());
      setNotes(new Array(81).fill(0));
      setSel(-1);
      setNotesMode(false);
      setMistakes(d === 'easy' ? true : false);
      elims.current = [];
      hints.current = 0;
      history.current = [];
      timer.reset(daily && doneToday ? doneToday.timeMs ?? 0 : 0);
      setLoading(false);
      if (daily && doneToday) {
        // today's daily is already done: show the finished grid, not a fresh one
        setDone(true);
        ctx.showResult({ title: 'Today’s paper is done', body: dailyDoneBody(doneToday), pose: 'bow', actions: [
          { label: 'Admire it', onClick: () => {} },
          { label: 'Everyday puzzles', primary: true, onClick: () => { location.hash = `#/play/${ctx.game.id}`; } },
        ] });
      }
    });
  };
  useEffect(() => {
    if (!puzzle && !tut) newGame(difficulty);
  }, []);

  // ----- persistence -----
  const persist = () => {
    if (tut || !puzzle || done) return;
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
    if (tut) {
      ctx.setToolbar(null);
      return;
    }
    if (daily) {
      ctx.setToolbar(
        <>
          <span class="muted small">Daily paper · {LABEL[dailyDiff]} · the same for the whole house</span>
          <a class="btn btn--small" href={`#/play/${ctx.game.id}`}>Everyday puzzles</a>
        </>,
      );
      return;
    }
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
      return;
    }
    if (v[sel] === d) return;
    touch(sel);
    v[sel] = d;
    n[sel] = 0;
    for (const p of PEERS[sel]) if (n[p] & bit(d)) { touch(p); n[p] &= ~bit(d); }
    commit(changes, v, n);
    ctx.emit(`placed-${rowOf(sel)}-${colOf(sel)}-${d}`);
    if (d === puzzle.solution[sel]) celebrate(sel, v);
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

  /** ripple across any row, column or box that this move completed */
  const celebrate = (c: number, v: number[]) => {
    if (!puzzle) return;
    const m = new Map<number, number>();
    for (const u of [rowOf(c), 9 + colOf(c), 18 + boxOf(c)]) {
      const cells = UNITS[u];
      if (!cells.every((x) => v[x] === puzzle.solution[x])) continue;
      cells.forEach((x, i) => {
        const d = Math.abs(i - cells.indexOf(c)) * 45;
        m.set(x, Math.min(m.get(x) ?? 9999, d));
      });
    }
    if (m.size) setFlash({ cells: m, key: Date.now() });
  };

  // ----- win -----
  useEffect(() => {
    if (!puzzle || done || values.length !== 81) return;
    for (let c = 0; c < 81; c++) if (values[c] !== puzzle.solution[c]) return;
    setDone(true);
    setSel(-1);
    ctx.emit('won');
    if (tut) return;
    const timeMs = Math.round(msRef.current);
    ctx.save(undefined);
    const summary = ctx.record({ outcome: 'win', difficulty: puzzle.difficulty, timeMs, daily: daily ? todayKey() : undefined, counters: { hints: hints.current } });
    setTimeout(() => {
      ctx.showResult({
        title: pick(WIN_TITLES, timeMs),
        body: `${pick(WIN_LINES, puzzle.seed)} Sudoku (${LABEL[puzzle.difficulty]}) in ${fmtTime(timeMs)}${hints.current ? `, with ${hints.current} hint${hints.current === 1 ? '' : 's'}` : ''}.`,
        summary,
        pose: 'cheer',
        actions: [
          { label: 'Admire it', onClick: () => {} },
          daily
            ? { label: 'Everyday puzzles', primary: true, onClick: () => { location.hash = `#/play/${ctx.game.id}`; } }
            : { label: 'New puzzle', primary: true, onClick: () => newGame(puzzle.difficulty) },
        ],
      });
    }, 900);
  }, [values]);

  // ----- hint -----
  const hintRef = useRef<() => string | null>(() => null);
  hintRef.current = () => {
    if (!puzzle) return 'One moment. The puzzle is still being drawn, by hand, gloomily.';
    if (done) return 'It is finished. Nothing left to hint at. I know the feeling.';
    const h = hintFor(values, puzzle.solution, elims.current);
    hints.current++;
    if (h.kind === 'mistake') {
      setHintCells({ cells: h.cells, units: [], bad: true });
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
      setHintCells({ cells: [cell], units: [] });
      return h.text;
    }
    const st = h.step;
    if (st?.elim) {
      elims.current.push(...st.elim);
      // tidy the player's pencil marks to match
      const n = notes.slice();
      let changed = false;
      for (const e of st.elim) if (n[e.cell] & bit(e.digit)) { n[e.cell] &= ~bit(e.digit); changed = true; }
      if (changed) setNotes(n);
    }
    setHintCells({ cells: h.cells, units: st?.units ?? [] });
    if (st?.place) setSel(st.place.cell);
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
  const counts = useMemo(() => {
    const k = new Array(10).fill(0);
    if (puzzle) values.forEach((v, c) => { if (v && v === puzzle.solution[c]) k[v]++; });
    return k;
  }, [values, puzzle]);

  if (!puzzle || loading || values.length !== 81) {
    return (
      <div class="sudoku">
        <div class="sudoku-loading">
          <svg viewBox="0 0 64 64" class="sudoku-loading__pen" aria-hidden="true">
            <path d="M14 50l4-12 26-26 8 8-26 26z" fill="none" stroke="currentColor" stroke-width="3" stroke-linejoin="round" />
            <path d="M18 38l8 8" stroke="currentColor" stroke-width="3" />
          </svg>
          <p>Podrick is drawing up a fresh puzzle…</p>
          <p class="sudoku-loading__sub">With a heavy heart and a sharp pencil.</p>
        </div>
      </div>
    );
  }

  const selVal = sel >= 0 ? values[sel] : 0;
  const hintCells = new Set(hint?.cells ?? []);
  const hintUnits = hint?.units ?? [];

  const cellClass = (c: number) => {
    const cls = ['sudoku-cell'];
    const v = values[c];
    if (isGiven(c)) cls.push('sudoku-cell--given');
    else if (v) cls.push('sudoku-cell--player');
    if (sel >= 0) {
      if (c === sel) cls.push('sudoku-cell--sel');
      else if (rowOf(c) === rowOf(sel) || colOf(c) === colOf(sel) || boxOf(c) === boxOf(sel)) cls.push('sudoku-cell--peer');
      if (selVal && v === selVal && c !== sel) cls.push('sudoku-cell--same');
    }
    if (v && !isGiven(c) && v !== puzzle.solution[c] && (mistakes || (hint?.bad && hintCells.has(c)))) cls.push('sudoku-cell--wrong');
    if (hintCells.has(c)) cls.push(hint?.bad ? 'sudoku-cell--hintbad' : 'sudoku-cell--hint');
    else if (hintUnits.some((u) => (u < 9 ? rowOf(c) === u : u < 18 ? colOf(c) === u - 9 : boxOf(c) === u - 18))) cls.push('sudoku-cell--hintunit');
    if (flash?.cells.has(c)) cls.push('sudoku-cell--flash');
    return cls.join(' ');
  };

  const renderCell = (c: number) => {
    const v = values[c];
    const n = notes[c];
    const r = rowOf(c), k = colOf(c);
    const fl = flash?.cells.get(c);
    return (
      <button
        key={flash?.cells.has(c) ? `${c}-${flash.key}` : c}
        type="button"
        class={cellClass(c)}
        data-tut={`cell-${r}-${k}`}
        aria-label={`Row ${r + 1}, column ${k + 1}${v ? `, ${v}` : ', empty'}`}
        style={fl != null ? { animationDelay: `${fl}ms` } : undefined}
        onClick={() => select(c)}
      >
        {v ? (
          <span class="sudoku-digit">{v}</span>
        ) : n ? (
          <span class="sudoku-notes">
            {Array.from({ length: 9 }, (_, i) => (
              <span class={selVal === i + 1 && n & bit(i + 1) ? 'sudoku-note sudoku-note--same' : 'sudoku-note'}>{n & bit(i + 1) ? i + 1 : ''}</span>
            ))}
          </span>
        ) : null}
      </button>
    );
  };

  return (
    <div class={`sudoku ${done ? 'sudoku--done' : ''}`}>
      <div class="sudoku-main">
        <div class="sudoku-status">
          <span class="sudoku-status__level">{tut ? 'Lesson' : daily ? `Daily · ${LABEL[puzzle.difficulty]}` : LABEL[puzzle.difficulty]}</span>
          {!tut && <span class="sudoku-status__no">No. {String(puzzle.seed % 100000).padStart(5, '0')}</span>}
          <span class="sudoku-status__time" data-tut="timer" role="timer" aria-label="Time">{tut ? '' : fmtTime(timer.ms)}</span>
        </div>
        <div class="sudoku-board" data-tut="board" role="group" aria-label="Sudoku grid">
          {Array.from({ length: 9 }, (_, b) => (
            <div class="sudoku-box" data-tut={`box-${b}`}>
              {Array.from({ length: 9 }, (_, i) => {
                const r = ((b / 3) | 0) * 3 + ((i / 3) | 0);
                const k = (b % 3) * 3 + (i % 3);
                return renderCell(r * 9 + k);
              })}
            </div>
          ))}
        </div>
      </div>
      <div class="sudoku-side">
        <div class="sudoku-tools">
          <button type="button" class="sudoku-tool" onClick={undo} data-tut="undo" aria-label="Undo">
            <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M9 7L4 12l5 5M4.5 12H15a5 5 0 010 10h-3" /></svg>
            <span>Undo</span>
          </button>
          <button type="button" class="sudoku-tool" onClick={erase} data-tut="erase" aria-label="Erase">
            <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M8 20h12M5.5 14.5l8-8a2 2 0 012.8 0l2.2 2.2a2 2 0 010 2.8L12 18H9z" /></svg>
            <span>Erase</span>
          </button>
          <button type="button" class={`sudoku-tool ${notesMode ? 'sudoku-tool--on' : ''}`} aria-pressed={notesMode} onClick={toggleNotes} data-tut="notes" aria-label="Pencil marks">
            <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 20l1.5-5L16 4.5l3.5 3.5L9 18.5zM14 6.5l3.5 3.5" /></svg>
            <span>Notes</span>
          </button>
          <button type="button" class={`sudoku-tool ${mistakes ? 'sudoku-tool--on' : ''}`} aria-pressed={mistakes} onClick={() => setMistakes((m) => !m)} data-tut="check" aria-label="Show mistakes">
            <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 12.5l4.5 4.5L19 7.5" /></svg>
            <span>Mistakes</span>
          </button>
        </div>
        <div class={`sudoku-pad ${notesMode ? 'sudoku-pad--notes' : ''}`} data-tut="pad">
          {Array.from({ length: 9 }, (_, i) => {
            const d = i + 1;
            const full = counts[d] >= 9;
            return (
              <button type="button" class={`sudoku-key ${full ? 'sudoku-key--full' : ''}`} data-tut={`pad-${d}`} onClick={() => input(d)} aria-label={`${notesMode ? 'Pencil ' : ''}${d}`}>
                <span class="sudoku-key__d">{d}</span>
                <span class="sudoku-key__left">{full ? '' : 9 - counts[d]}</span>
              </button>
            );
          })}
        </div>
        <p class="sudoku-keys-help">Keys: 1–9 to write, N for notes, arrows to move, Backspace to erase, U to undo.</p>
      </div>
    </div>
  );
}
