import { useEffect, useMemo, useRef, useState } from 'preact/hooks';
import type { GameContext } from '@/core/context';
import { Segmented } from '@/ui/Segmented';
import { useTimer } from '@/ui/useTimer';
import { fmtTime } from '@/ui/format';
import { layoutFrom, hintFor, COMBOS, digitsOf, bit, type DifficultyId, type KakuroPuzzle, type Layout, type Run } from './engine';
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
  p: KakuroPuzzle;
  values: number[];
  notes: number[];
  elapsed: number;
  mistakes: boolean;
  hints: number;
}
type Change = { cell: number; value: number; notes: number };

export default function Game({ ctx: shell }: { ctx: GameContext }) {
  // the daily puzzle has its own save slot, so an everyday save never stands in for it
  const ctx = useMemo(() => withDailySlot(shell), [shell]);
  const tut = ctx.inTutorial;
  const daily = ctx.daily;
  const doneToday = useMemo(() => todaysDaily(ctx), []);
  const dailyDiff = (dailyDifficulty(DIFFS.map((d) => d.id)) ?? 'medium') as DifficultyId;
  const saved = useMemo(() => (tut || doneToday ? undefined : ctx.restore<Saved>()), []);
  const first = tut ? TUTORIAL_PUZZLE : saved?.v === 1 ? saved.p : null;
  const [puzzle, setPuzzle] = useState<KakuroPuzzle | null>(first);
  const [difficulty, setDifficulty] = useState<DifficultyId>(daily ? dailyDiff : saved?.p.difficulty ?? 'easy');
  const [values, setValues] = useState<number[]>(() => saved?.values ?? (first ? new Array(first.size * first.size).fill(0) : []));
  const [notes, setNotes] = useState<number[]>(() => saved?.notes ?? (first ? new Array(first.size * first.size).fill(0) : []));
  const [sel, setSel] = useState(-1);
  const [notesMode, setNotesMode] = useState(false);
  const [mistakes, setMistakes] = useState<boolean>(saved?.mistakes ?? true);
  const [hint, setHintState] = useState<{ cells: number[]; runs: number[]; bad?: boolean } | null>(null);
  const [flash, setFlash] = useState<{ cells: Map<number, number>; key: number } | null>(null);
  const [done, setDone] = useState(false);
  const [loading, setLoading] = useState(false);
  const hints = useRef(saved?.hints ?? 0);
  const history = useRef<Change[][]>([]);
  const timer = useTimer(!!puzzle && !done && !loading && !tut, saved?.elapsed ?? 0);
  const msRef = useRef(0);
  msRef.current = timer.ms;

  const L: Layout | null = useMemo(() => (puzzle ? layoutFrom(puzzle.size, puzzle.solution) : null), [puzzle]);
  const N = puzzle?.size ?? 0;

  const newGame = (d: DifficultyId) => {
    setDifficulty(d);
    setLoading(true);
    setDone(false);
    setHintState(null);
    if (daily) d = dailyDiff;
    (daily ? seededPuzzle(d, dailyPuzzleSeed(ctx.game.id)) : freshPuzzle(d)).then((p) => {
      setPuzzle(p);
      setValues(daily && doneToday ? Array.from(p.solution) : new Array(p.size * p.size).fill(0));
      setNotes(new Array(p.size * p.size).fill(0));
      setSel(-1);
      setNotesMode(false);
      setMistakes(d === 'easy');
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
    if (tut || !puzzle || done || loading) return;
    ctx.save({ v: 1, p: puzzle, values, notes, elapsed: msRef.current, mistakes, hints: hints.current } satisfies Saved);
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
        <Segmented label="Difficulty" options={DIFFS} value={difficulty} onChange={(d) => newGame(d)} />
        <button class="btn btn--small" onClick={() => newGame(difficulty)}>New puzzle</button>
      </>,
    );
  }, [difficulty, tut]);
  useEffect(() => () => ctx.setToolbar(null), []);

  // ----- moves -----
  const isWhite = (c: number) => !!L && L.white[c];
  const rc = (c: number) => [(c / N) | 0, c % N] as const;

  const commit = (changes: Change[], v: number[], n: number[]) => {
    if (!changes.length) return;
    history.current.push(changes);
    if (history.current.length > 500) history.current.shift();
    setValues(v);
    setNotes(n);
    setHintState(null);
  };

  const input = (d: number) => {
    if (!puzzle || !L || done || sel < 0 || !isWhite(sel)) return;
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
    for (const k of [L.acrossOf[sel], L.downOf[sel]]) for (const c of L.runs[k].cells) if (n[c] & bit(d)) { touch(c); n[c] &= ~bit(d); }
    commit(changes, v, n);
    const [r, k] = rc(sel);
    ctx.emit(`placed-${r}-${k}-${d}`);
    celebrate(sel, v);
  };

  const erase = () => {
    if (!puzzle || done || sel < 0 || !isWhite(sel)) return;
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
    setHintState(null);
    ctx.emit('undo');
  };

  const toggleNotes = () => setNotesMode((m) => { ctx.emit(m ? 'notes-off' : 'notes-on'); return !m; });

  const select = (c: number) => {
    if (!isWhite(c)) return;
    setSel(c);
    const [r, k] = rc(c);
    ctx.emit(`select-${r}-${k}`);
  };

  const celebrate = (c: number, v: number[]) => {
    if (!puzzle || !L) return;
    const m = new Map<number, number>();
    for (const k of [L.acrossOf[c], L.downOf[c]]) {
      const cells = L.runs[k].cells;
      if (!cells.every((x) => v[x] === puzzle.solution[x])) continue;
      const at = cells.indexOf(c);
      cells.forEach((x, i) => m.set(x, Math.min(m.get(x) ?? 9999, Math.abs(i - at) * 55)));
      m.set(L.runs[k].clue, Math.min(m.get(L.runs[k].clue) ?? 9999, (at + 1) * 55));
    }
    if (m.size) setFlash({ cells: m, key: Date.now() });
  };

  // ----- win -----
  useEffect(() => {
    if (!puzzle || !L || done || values.length !== N * N) return;
    for (let c = 0; c < N * N; c++) if (L.white[c] && values[c] !== puzzle.solution[c]) return;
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
        body: `${pick(WIN_LINES, puzzle.seed)} Kakuro (${LABEL[puzzle.difficulty]}) in ${fmtTime(timeMs)}${hints.current ? `, with ${hints.current} hint${hints.current === 1 ? '' : 's'}` : ''}.`,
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
    if (!puzzle || !L) return 'One moment. The puzzle is still being drawn, by hand, gloomily.';
    if (done) return 'It is finished. Nothing left to hint at. I know the feeling.';
    const h = hintFor(L, values, puzzle.solution);
    hints.current++;
    if (h.kind === 'mistake') {
      setHintState({ cells: h.cells, runs: [], bad: true });
      if (h.cells.length === 1) setSel(h.cells[0]);
      return `${h.text} ${MISTAKE_ASIDE}`;
    }
    if (h.kind === 'reveal' && h.place) {
      const { cell, digit } = h.place;
      const v = values.slice(), n = notes.slice();
      const ch = [{ cell, value: v[cell], notes: n[cell] }];
      v[cell] = digit;
      n[cell] = 0;
      commit(ch, v, n);
    }
    setHintState({ cells: h.cells, runs: h.runs });
    if (h.place) setSel(h.place.cell);
    return hints.current % 2 ? `${h.text} ${pick(HINT_ASIDES, hints.current >> 1)}` : h.text;
  };
  useEffect(() => {
    ctx.setHint(() => hintRef.current());
    return () => ctx.setHint(null);
  }, []);

  // ----- keyboard -----
  const keyRef = useRef<(e: KeyboardEvent) => void>(() => {});
  keyRef.current = (e: KeyboardEvent) => {
    if (!puzzle || !L || e.altKey || e.metaKey) return;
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
    if (k === 'Escape') { setSel(-1); return; }
    const mv: Record<string, [number, number]> = { ArrowUp: [-1, 0], ArrowDown: [1, 0], ArrowLeft: [0, -1], ArrowRight: [0, 1] };
    if (!mv[k]) return;
    e.preventDefault();
    if (sel < 0) { select(L.white.indexOf(true)); return; }
    let [r, c] = rc(sel);
    for (let i = 0; i < N; i++) {
      r = (r + mv[k][0] + N) % N;
      c = (c + mv[k][1] + N) % N;
      if (L.white[r * N + c]) { select(r * N + c); return; }
    }
  };
  useEffect(() => {
    const h = (e: KeyboardEvent) => keyRef.current(e);
    window.addEventListener('keydown', h);
    return () => window.removeEventListener('keydown', h);
  }, []);

  if (!puzzle || !L || loading || values.length !== N * N) {
    return (
      <div class="kakuro">
        <div class="kakuro-loading">
          <svg viewBox="0 0 64 64" class="kakuro-loading__pen" aria-hidden="true">
            <path d="M14 50l4-12 26-26 8 8-26 26z" fill="none" stroke="currentColor" stroke-width="3" stroke-linejoin="round" />
            <path d="M18 38l8 8" stroke="currentColor" stroke-width="3" />
          </svg>
          <p>Podrick is drawing up a fresh puzzle…</p>
          <p class="kakuro-loading__sub">With a heavy heart and a sharp pencil.</p>
        </div>
      </div>
    );
  }

  // ----- render -----
  const selRuns = sel >= 0 ? [L.acrossOf[sel], L.downOf[sel]] : [];
  const active = new Set<number>();
  selRuns.forEach((k) => L.runs[k].cells.forEach((c) => active.add(c)));
  const hintCells = new Set(hint?.cells ?? []);
  const hintRunCells = new Set<number>();
  (hint?.runs ?? []).forEach((k) => k >= 0 && L.runs[k].cells.forEach((c) => hintRunCells.add(c)));
  const activeClues = new Map<number, Set<'a' | 'd'>>();
  const markClue = (k: number, cls: Map<number, Set<'a' | 'd'>>) => {
    const r = L.runs[k];
    if (!cls.has(r.clue)) cls.set(r.clue, new Set());
    cls.get(r.clue)!.add(r.dir === 'across' ? 'a' : 'd');
  };
  selRuns.forEach((k) => markClue(k, activeClues));
  const hintClues = new Map<number, Set<'a' | 'd'>>();
  (hint?.runs ?? []).forEach((k) => k >= 0 && markClue(k, hintClues));
  const selVal = sel >= 0 ? values[sel] : 0;

  /** a run is "over" when its digits repeat or are already too big */
  const runTrouble = (k: number) => {
    const r = L.runs[k];
    let s = 0, seen = 0, full = true;
    for (const c of r.cells) {
      const d = values[c];
      if (!d) { full = false; continue; }
      if (seen & bit(d)) return true;
      seen |= bit(d);
      s += d;
    }
    return full ? s !== r.sum : s >= r.sum;
  };

  const cells = [];
  for (let c = 0; c < N * N; c++) {
    const [r, k] = rc(c);
    const fl = flash?.cells.get(c);
    const style = fl != null ? { animationDelay: `${fl}ms` } : undefined;
    const fkey = fl != null ? `${c}-${flash!.key}` : `${c}`;
    if (!L.white[c]) {
      const a = L.acrossClue[c], d = L.downClue[c];
      const act = activeClues.get(c), hc = hintClues.get(c);
      cells.push(
        <div key={fkey} class={`kakuro-block ${a || d ? 'kakuro-block--clue' : ''} ${fl != null ? 'kakuro-block--flash' : ''}`} style={style} data-tut={a || d ? `clue-${r}-${k}` : undefined} aria-label={a || d ? `Clue${a ? `, across ${a}` : ''}${d ? `, down ${d}` : ''}` : undefined}>
          {(a || d) ? (
            <svg viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true">
              <line x1="0" y1="0" x2="100" y2="100" class="kakuro-diag" />
              {a ? <text x="72" y="41" class={`kakuro-sum ${act?.has('a') ? 'kakuro-sum--on' : ''} ${hc?.has('a') ? 'kakuro-sum--hint' : ''}`}>{a}</text> : null}
              {d ? <text x="30" y="88" class={`kakuro-sum ${act?.has('d') ? 'kakuro-sum--on' : ''} ${hc?.has('d') ? 'kakuro-sum--hint' : ''}`}>{d}</text> : null}
            </svg>
          ) : null}
        </div>,
      );
      continue;
    }
    const v = values[c], n = notes[c];
    const cls = ['kakuro-cell'];
    if (v) cls.push('kakuro-cell--player');
    if (c === sel) cls.push('kakuro-cell--sel');
    else if (active.has(c)) cls.push('kakuro-cell--run');
    if (selVal && v === selVal && c !== sel) cls.push('kakuro-cell--same');
    if (v && v !== puzzle.solution[c] && (mistakes || (hint?.bad && hintCells.has(c)))) cls.push('kakuro-cell--wrong');
    else if (v && mistakes === false && (runTrouble(L.acrossOf[c]) || runTrouble(L.downOf[c]))) cls.push('kakuro-cell--clash');
    if (hintCells.has(c)) cls.push(hint?.bad ? 'kakuro-cell--hintbad' : 'kakuro-cell--hint');
    else if (hintRunCells.has(c)) cls.push('kakuro-cell--hintrun');
    if (fl != null) cls.push('kakuro-cell--flash');
    cells.push(
      <button key={fkey} type="button" class={cls.join(' ')} style={style} data-tut={`cell-${r}-${k}`} onClick={() => select(c)} aria-label={`Row ${r}, column ${k}${v ? `, ${v}` : ', empty'}`}>
        {v ? (
          <span class="kakuro-digit">{v}</span>
        ) : n ? (
          <span class="kakuro-notes">
            {Array.from({ length: 9 }, (_, i) => <span class="kakuro-note">{n & bit(i + 1) ? i + 1 : ''}</span>)}
          </span>
        ) : null}
      </button>,
    );
  }

  return (
    <div class={`kakuro ${done ? 'kakuro--done' : ''}`} style={{ '--kk-n': String(N) } as any}>
      <div class="kakuro-main">
        <div class="kakuro-status">
          <span class="kakuro-status__level">{tut ? 'Lesson' : daily ? `Daily · ${LABEL[puzzle.difficulty]}` : LABEL[puzzle.difficulty]}</span>
          {!tut && <span class="kakuro-status__no">No. {String(puzzle.seed % 100000).padStart(5, '0')}</span>}
          <span class="kakuro-status__time" aria-label="Time">{tut ? '' : fmtTime(timer.ms)}</span>
        </div>
        <div class="kakuro-board" data-tut="board" role="grid" aria-label="Kakuro grid" style={{ gridTemplateColumns: `repeat(${N}, minmax(0, 1fr))`, gridTemplateRows: `repeat(${N}, minmax(0, 1fr))` }}>
          {cells}
        </div>
      </div>
      <div class="kakuro-side">
        <Helper L={L} sel={sel} values={values} />
        <div class="kakuro-tools" data-tut="tools">
          <button type="button" class="kakuro-tool" onClick={undo} aria-label="Undo">
            <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M9 7L4 12l5 5M4.5 12H15a5 5 0 010 10h-3" /></svg>
            <span>Undo</span>
          </button>
          <button type="button" class="kakuro-tool" onClick={erase} aria-label="Erase">
            <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M8 20h12M5.5 14.5l8-8a2 2 0 012.8 0l2.2 2.2a2 2 0 010 2.8L12 18H9z" /></svg>
            <span>Erase</span>
          </button>
          <button type="button" class={`kakuro-tool ${notesMode ? 'kakuro-tool--on' : ''}`} aria-pressed={notesMode} onClick={toggleNotes} data-tut="notes" aria-label="Pencil marks">
            <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 20l1.5-5L16 4.5l3.5 3.5L9 18.5zM14 6.5l3.5 3.5" /></svg>
            <span>Notes</span>
          </button>
          <button type="button" class={`kakuro-tool ${mistakes ? 'kakuro-tool--on' : ''}`} aria-pressed={mistakes} onClick={() => setMistakes((m) => !m)} aria-label="Show mistakes">
            <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 12.5l4.5 4.5L19 7.5" /></svg>
            <span>Mistakes</span>
          </button>
        </div>
        <div class={`kakuro-pad ${notesMode ? 'kakuro-pad--notes' : ''}`} data-tut="pad">
          {Array.from({ length: 9 }, (_, i) => (
            <button type="button" class="kakuro-key" data-tut={`pad-${i + 1}`} onClick={() => input(i + 1)} aria-label={`${notesMode ? 'Pencil ' : ''}${i + 1}`}>
              {i + 1}
            </button>
          ))}
        </div>
      </div>
    </div>
  );
}

/** The combination helper: every way to make the selected runs, with impossible ones struck through. */
function Helper({ L, sel, values }: { L: Layout; sel: number; values: number[] }) {
  if (sel < 0) {
    return (
      <div class="kakuro-helper" data-tut="helper">
        <p class="kakuro-helper__empty">Tap a square to see every way its runs can add up.</p>
      </div>
    );
  }
  const row = (run: Run) => {
    let placed = 0, placedSum = 0, filled = 0;
    for (const c of run.cells) if (values[c]) { placed |= bit(values[c]); placedSum += values[c]; filled++; }
    const combos = COMBOS[run.cells.length]?.[run.sum] ?? [];
    const left = run.sum - placedSum;
    return (
      <div class="kakuro-helper__row">
        <div class="kakuro-helper__head">
          <span class="kakuro-helper__dir">{run.dir === 'across' ? 'Across' : 'Down'}</span>
          <span class="kakuro-helper__sum">{run.sum}</span>
          <span class="kakuro-helper__len">in {run.cells.length}</span>
          {filled > 0 && filled < run.cells.length && (left > 0
            ? <span class="kakuro-helper__left">{left} left in {run.cells.length - filled}</span>
            : <span class="kakuro-helper__left kakuro-helper__left--over">already over</span>)}
        </div>
        <div class="kakuro-helper__combos">
          {combos.map((m) => {
            const ok = (m & placed) === placed;
            return (
              <span class={`kakuro-combo ${ok ? '' : 'kakuro-combo--out'}`}>
                {digitsOf(m).map((d) => <span class={placed & bit(d) ? 'kakuro-combo__d kakuro-combo__d--in' : 'kakuro-combo__d'}>{d}</span>)}
              </span>
            );
          })}
        </div>
      </div>
    );
  };
  return (
    <div class="kakuro-helper" data-tut="helper" aria-live="polite">
      {row(L.runs[L.acrossOf[sel]])}
      {row(L.runs[L.downOf[sel]])}
    </div>
  );
}
