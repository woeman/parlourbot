import { useEffect, useMemo, useRef, useState } from 'preact/hooks';
import type { GameContext } from '@/core/context';
import { getDaily, getStats, type ResultSummary } from '@/core/profiles';
import { mulberry32, randomSeed, todayKey } from '@/core/rng';
import { Segmented } from '@/ui/Segmented';
import { Modal } from '@/ui/Modal';
import { Podrick } from '@/podrick/Podrick';
import {
  MAX_GUESSES, WORD_LEN, candidates, dailyAnswer, keyStatuses, loadWordLists, practiceAnswer, puzzleNumber,
  revealLetter, scoreGuess, shareText, strictViolation, suggestGuess, OPENERS, type Mark, type WordLists,
} from './engine';
import './style.css';

type Mode = 'daily' | 'practice';
type Status = 'playing' | 'won' | 'lost';

interface Board {
  answer: string;
  words: string[];
  hints: number;
  notes: string[];
  /** hints used since the last guess (alternates letter reveal / word suggestion) */
  rowHints: number;
  timeMs: number;
  recorded: boolean;
}
interface Saved {
  v: 1;
  mode: Mode;
  strict: boolean;
  daily?: Board & { date: string };
  practice?: Board;
}

const TUTORIAL_ANSWER = 'BREAD';
const TUTORIAL_WORDS = ['HEART', 'BEARD', 'BREAD'];
const FLIP_MS = 280; // per-tile stagger
const ROWS_KB = ['QWERTYUIOP', 'ASDFGHJKL', '+ZXCVBNM-'];
const WIN_LINES = [
  'In one. I shall need to lie down. For a week.',
  'Two. Disgracefully good. I am very nearly cheered.',
  'Three. Respectable, in an unrespectable world.',
  'Four. Solid. Like porridge, or the rain.',
  'Five. Close-run, but wins are rare. Take it.',
  'Six. Squeaked in on the last row. I have aged.',
];
const NOT_A_WORD: ((w: string) => string)[] = [
  (w) => `Podrick reads the dictionary. No ${w}. Try a real word.`,
  (w) => `${w} is not in the dictionary. I have read it twice. My evenings are like that.`,
  (w) => `${w}? Not a word, I am afraid. Few things are any more. Try another.`,
  (w) => `No ${w} in the dictionary. Just cobwebs. Another word, perhaps?`,
];
const MARK_WORD: Record<Mark, string> = { correct: 'right place', present: 'in the word, wrong place', absent: 'not in the word' };

function emptyBoard(answer: string): Board {
  return { answer, words: [], hints: 0, notes: [], rowHints: 0, timeMs: 0, recorded: false };
}

function statusOf(b: Board | undefined): Status {
  if (!b) return 'playing';
  if (b.words.includes(b.answer)) return 'won';
  return b.words.length >= MAX_GUESSES ? 'lost' : 'playing';
}

export default function Game({ ctx }: { ctx: GameContext }) {
  const tut = ctx.inTutorial;
  const [lists, setLists] = useState<WordLists | null>(null);
  const saved = useMemo(() => (tut ? undefined : ctx.restore<Saved>()), []);
  const [mode, setMode] = useState<Mode>(tut || ctx.daily ? 'daily' : saved?.mode ?? 'daily'); // ?daily=1 always opens today's word
  const [strict, setStrict] = useState<boolean>(saved?.strict ?? false);
  const [board, setBoard] = useState<Board | null>(null);
  const [current, setCurrent] = useState('');
  const [shakeRow, setShakeRow] = useState(-1);
  const [revealed, setRevealed] = useState(0); // rows whose flip has finished (keyboard colours)
  const [flipRow, setFlipRow] = useState(-1);
  const [toast, setToast] = useState<string | null>(null);
  const [showResults, setShowResults] = useState(false);
  const [summary, setSummary] = useState<ResultSummary | null>(null);
  const [copied, setCopied] = useState<string | null>(null);
  const [lockedToday, setLockedToday] = useState(false);
  const store = useRef<Saved>(saved ?? { v: 1, mode: 'daily', strict: false });
  const startRef = useRef(performance.now());
  const dateKey = useMemo(() => todayKey(), []);
  const badWords = useRef(-1);

  useEffect(() => {
    loadWordLists().then(setLists);
  }, []);

  // ---- choose / restore the board for the current mode ----
  useEffect(() => {
    if (!lists) return;
    let b: Board;
    setLockedToday(false);
    if (tut) b = emptyBoard(TUTORIAL_ANSWER);
    else if (mode === 'daily') {
      const s = store.current.daily;
      if (s && s.date === dateKey) b = s;
      else {
        b = emptyBoard(dailyAnswer(lists.answers, dateKey));
        // finished on this profile already, but the board was lost (e.g. cleared save)
        if (getDaily('inkwell').history[dateKey]) {
          b.recorded = true;
          setLockedToday(true);
        }
        store.current.daily = { ...b, date: dateKey };
      }
    } else {
      const s = store.current.practice;
      if (s && statusOf(s) === 'playing') b = s;
      else {
        b = emptyBoard(practiceAnswer(lists.answers, mulberry32(randomSeed())));
        store.current.practice = b;
      }
    }
    setBoard(b);
    setCurrent('');
    setRevealed(b.words.length);
    setFlipRow(-1);
    startRef.current = performance.now() - b.timeMs;
    if (!tut && mode === 'daily' && statusOf(b) !== 'playing') setTimeout(() => setShowResults(true), 300);
  }, [lists, mode]);

  const status = statusOf(board ?? undefined);
  const rows = useMemo(() => (board ? board.words.map((w) => ({ word: w, marks: scoreGuess(w, board.answer) })) : []), [board]);
  const keys = useMemo(() => keyStatuses(rows.slice(0, revealed)), [rows, revealed]);

  const persist = (b: Board) => {
    if (tut) return;
    const s = store.current;
    s.mode = mode;
    s.strict = strict;
    if (mode === 'daily') s.daily = { ...b, date: dateKey };
    else s.practice = b;
    ctx.save(s);
  };

  useEffect(() => {
    store.current.mode = mode;
    store.current.strict = strict;
    if (!tut && board) ctx.save(store.current);
  }, [mode, strict]);

  const flash = (msg: string) => {
    setToast(msg);
    setTimeout(() => setToast((t) => (t === msg ? null : t)), 2200);
  };
  const shake = () => {
    const r = board?.words.length ?? 0;
    setShakeRow(r);
    setTimeout(() => setShakeRow(-1), 520);
  };

  const finish = (b: Board) => {
    const won = b.words.includes(b.answer);
    if (tut) {
      if (won) ctx.emit('won');
      return;
    }
    if (b.recorded) return;
    b.recorded = true;
    const n = b.words.length;
    const prefix = mode === 'daily' ? 'daily' : 'practice';
    const s = ctx.record({
      outcome: won ? 'win' : 'loss',
      difficulty: mode === 'daily' ? (strict ? 'daily-strict' : 'daily') : strict ? 'practice-strict' : 'practice',
      timeMs: b.timeMs,
      score: won ? MAX_GUESSES + 1 - n : 0,
      daily: mode === 'daily' ? dateKey : undefined,
      dailyDetail: mode === 'daily' ? `${won ? n : 'X'}/${MAX_GUESSES}` : undefined,
      counters: { [`${prefix}${won ? n : 'X'}`]: 1, hints: b.hints, ...(strict ? { strictGames: 1 } : {}) },
    });
    setSummary(s);
    persist(b);
    if (won) ctx.say(WIN_LINES[n - 1], 'cheer');
    else ctx.say(`The word was ${b.answer}. Tomorrow brings a new word. And rain.`, 'oops');
  };

  const submit = () => {
    if (!board || !lists || status !== 'playing' || lockedToday || flipRow >= 0) return;
    const w = current;
    if (w.length < WORD_LEN) {
      shake();
      flash('Not enough letters');
      return;
    }
    if (tut) {
      const want = TUTORIAL_WORDS[board.words.length];
      if (w !== want) {
        shake();
        flash(`For this lesson, please type ${want}`);
        return;
      }
    } else if (!lists.guesses.has(w)) {
      shake();
      flash('Not in the dictionary');
      badWords.current++;
      ctx.say(NOT_A_WORD[badWords.current % NOT_A_WORD.length](w), 'think');
      return;
    }
    if (strict && !tut) {
      const why = strictViolation(w, rows);
      if (why) {
        shake();
        flash(why);
        ctx.say(`Strict mode. ${why} Rules are rules, even in this damp.`, 'think');
        return;
      }
    }
    const b: Board = { ...board, words: [...board.words, w], rowHints: 0, timeMs: Math.round(performance.now() - startRef.current) };
    const rowIdx = board.words.length;
    setBoard(b);
    setCurrent('');
    setFlipRow(rowIdx);
    persist(b);
    const done = FLIP_MS * (WORD_LEN - 1) + 520;
    setTimeout(() => {
      setFlipRow(-1);
      setRevealed(rowIdx + 1);
      if (tut) ctx.emit(`guess-${rowIdx + 1}`);
      if (statusOf(b) !== 'playing') {
        finish(b);
        if (!tut) setTimeout(() => setShowResults(true), statusOf(b) === 'won' ? 900 : 400);
      }
    }, done);
  };

  const press = (k: string) => {
    if (!board || status !== 'playing' || lockedToday) return;
    if (k === 'ENTER') return submit();
    if (k === 'DEL') return setCurrent((c) => c.slice(0, -1));
    if (/^[A-Z]$/.test(k)) setCurrent((c) => (c.length < WORD_LEN ? c + k : c));
  };
  const pressRef = useRef(press);
  pressRef.current = press;

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.ctrlKey || e.metaKey || e.altKey) return;
      if (document.querySelector('.modal')) return;
      const t = e.target as HTMLElement | null;
      if (t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA')) return;
      if (e.key === 'Enter') {
        // let focused buttons other than our keys act normally
        // buttons in Podrick's bubble, dialogs and our toolbar keep their normal Enter;
        // the top bar (e.g. a just-clicked lightbulb) must not swallow the guess
        if (t && t.tagName === 'BUTTON' && !t.classList.contains('inkwell-key')) {
          if (!t.closest('.topbar')) return;
          t.blur();
        }
        e.preventDefault();
        pressRef.current('ENTER');
      } else if (e.key === 'Backspace') {
        e.preventDefault();
        pressRef.current('DEL');
      } else if (/^[a-zA-Z]$/.test(e.key)) pressRef.current(e.key.toUpperCase());
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  // ---- hints ----
  const hintRef = useRef<() => string | null>(() => null);
  hintRef.current = () => {
    if (!board || !lists) return 'One moment, I am still fetching the dictionary.';
    if (tut) ctx.emit('hint');
    if (status !== 'playing') return 'This puzzle is finished. Like summer. Try a Practice word.';
    if (lockedToday) return 'Today\u2019s puzzle is done. One a day; rations are strict. Practice is open.';
    const b: Board = { ...board, hints: board.hints + 1, rowHints: board.rowHints + 1 };
    let text: string;
    if (!rows.length && board.rowHints === 0 && !tut) {
      const w = OPENERS[Math.floor(Math.random() * OPENERS.length)];
      text = `Start with common letters. Try ${w}. Not thrilling, but then nothing is.`;
      b.notes = [...board.notes, `Opening idea: ${w}`];
    } else if (board.rowHints % 2 === 0) {
      const r = revealLetter(board.answer, rows, mulberry32(board.hints + 7));
      const ord = ['first', 'second', 'third', 'fourth', 'fifth'];
      if (!r) text = 'You know every letter already. Arrange them carefully!';
      else if (r.kind === 'position') {
        const wasGold = keys[r.letter] === 'present';
        text = wasGold
          ? `Your gold ${r.letter} belongs in the ${ord[r.index!]} square. Right word, wrong place. Like me at parties.`
          : `The ${ord[r.index!]} letter is ${r.letter}. Build around it. I have built a life on less.`;
        b.notes = [...board.notes, `${ord[r.index!][0].toUpperCase() + ord[r.index!].slice(1)} letter: ${r.letter}`];
      } else {
        text = `The word has ${'AEIOU'.includes(r.letter) ? 'an' : 'a'} ${r.letter} in it. I shan\u2019t say where. A butler keeps some mystery.`;
        b.notes = [...board.notes, `Has ${r.letter}`];
      }
      if (board.rowHints === 0) text += ' Ask again for a whole word.';
    } else {
      const pool = candidates(lists.answers, rows);
      if (pool.length === 0) text = 'No word I know fits. Trust your instincts; mine gave up years ago.';
      else if (pool.length === 1) text = `Only one word fits: ${pool[0]}. I shall pretend I never said it.`;
      else {
        const s = suggestGuess(pool, mulberry32(board.hints));
        const left = Math.max(1, Math.round(s.expected));
        text = `${pool.length} words still fit. Try ${s.word}: it fits, and should leave about ${left === 1 ? 'one' : left}. Hope remains optional.`;
        b.notes = [...board.notes, `Try ${s.word}`];
      }
    }
    setBoard(b);
    persist(b);
    return text;
  };
  useEffect(() => {
    ctx.setHint(() => hintRef.current());
    return () => ctx.setHint(null);
  }, []);

  // ---- toolbar ----
  const newPractice = () => {
    if (!lists) return;
    const b = emptyBoard(practiceAnswer(lists.answers, mulberry32(randomSeed())));
    store.current.practice = b;
    if (mode !== 'practice') setMode('practice');
    else {
      setBoard(b);
      setCurrent('');
      setRevealed(0);
      startRef.current = performance.now();
      persist(b);
    }
  };
  const canToggleStrict = !board || board.words.length === 0 || status !== 'playing';
  useEffect(() => {
    ctx.setToolbar(
      <div class="inkwell-bar" data-tut="modes">
        <Segmented
          label="Puzzle"
          options={[{ id: 'daily', label: 'Daily' }, { id: 'practice', label: 'Practice' }]}
          value={mode}
          onChange={(m) => !tut && setMode(m)}
        />
        <button
          class="btn btn--small inkwell-strict"
          aria-pressed={strict}
          data-tut="strict"
          title="Strict mode: every revealed hint must be used in later guesses"
          onClick={() => {
            if (tut) return;
            if (!canToggleStrict) {
              flash('Strict mode can only be changed before the first guess');
              return;
            }
            setStrict((s) => !s);
          }}
        >
          <span class="inkwell-check" aria-hidden="true">{strict ? '✓' : ''}</span> Strict
        </button>
        {mode === 'practice' && !tut && <button class="btn btn--small" onClick={newPractice}>New word</button>}
        {!tut && status !== 'playing' && <button class="btn btn--small btn--primary" onClick={() => setShowResults(true)}>Results</button>}
      </div>,
    );
  }, [mode, strict, status, canToggleStrict, lists]);

  if (!board || !lists) {
    return <p class="center inkwell-loading">Podrick is fetching the dictionary…</p>;
  }

  // ---- render ----
  const title = tut ? 'Lesson' : mode === 'daily' ? `Daily No. ${puzzleNumber(dateKey)}` : 'Practice';
  // the lesson needs only three rows; a shorter board keeps the keyboard clear of Podrick's bubble
  const gridRows = Array.from({ length: tut ? 4 : MAX_GUESSES }, (_, r) => {
    if (r < board.words.length) return { word: board.words[r], marks: rows[r].marks, done: true };
    if (r === board.words.length) return { word: current, marks: null, done: false };
    return { word: '', marks: null, done: false };
  });

  return (
    <div class={`inkwell ${tut ? 'is-tut' : ''}`} data-strict={strict}>
      <div class="inkwell-head">
        <span class="inkwell-title">{title}</span>
        {strict && <span class="inkwell-badge">Strict</span>}
      </div>
      <div class="inkwell-toastwrap" aria-live="polite">{toast && <div class="inkwell-toast">{toast}</div>}</div>
      <div class="inkwell-grid" data-tut="board" role="grid" aria-label="Guesses">
        {gridRows.map((row, r) => (
          <div class={`inkwell-row ${shakeRow === r ? 'is-shake' : ''}`} role="row" data-tut={`row-${r}`} key={r}>
            {Array.from({ length: WORD_LEN }, (_, i) => {
              const ch = row.word[i] ?? '';
              const m = row.marks?.[i];
              const flipping = flipRow === r;
              const cls = ['inkwell-tile', ch ? 'is-filled' : '', m ? `is-${m}` : '', flipping ? 'is-flip' : '', row.done && !flipping && r >= revealed ? 'is-pending' : '']
                .filter(Boolean).join(' ');
              return (
                <div
                  class={cls}
                  role="gridcell"
                  style={flipping ? { animationDelay: `${i * FLIP_MS}ms` } : undefined}
                  aria-label={ch ? `${ch}${m ? ', ' + MARK_WORD[m] : ''}` : 'empty'}
                  key={i}
                >
                  {ch}
                </div>
              );
            })}
          </div>
        ))}
      </div>
      {board.notes.length > 0 && (
        <div class="inkwell-notes" aria-label="Podrick's notes">
          {board.notes.slice(-3).map((n) => <span>{n}</span>)}
        </div>
      )}
      {lockedToday && <p class="center inkwell-msg">You have played today’s puzzle on this profile. A new word arrives at midnight, like most bad news. Practice is always open.</p>}
      <div class="inkwell-kb" data-tut="keyboard" aria-label="Keyboard">
        {ROWS_KB.map((r) => (
          <div class="inkwell-kbrow">
            {[...r].map((k) => {
              const id = k === '+' ? 'ENTER' : k === '-' ? 'DEL' : k;
              const st = keys[id];
              return (
                <button
                  type="button"
                  class={`inkwell-key ${id.length > 1 ? 'is-wide' : ''} ${st ? `is-${st}` : ''}`}
                  data-key={id}
                  aria-label={id === 'DEL' ? 'Delete' : id === 'ENTER' ? 'Enter' : `${id}${st ? ', ' + MARK_WORD[st] : ''}`}
                  onClick={(e) => {
                    (e.currentTarget as HTMLButtonElement).blur();
                    press(id);
                  }}
                >
                  {id === 'DEL' ? <DelIcon /> : id === 'ENTER' ? 'Enter' : id}
                </button>
              );
            })}
          </div>
        ))}
      </div>
      {showResults && !tut && (
        <Results
          mode={mode}
          board={board}
          rows={rows.map((r) => r.marks)}
          strict={strict}
          summary={summary}
          dateKey={dateKey}
          copied={copied}
          onCopy={(t) => copyText(t).then((ok) => setCopied(ok ? 'Copied. Paste it wherever people go to be impressed.' : 'Could not copy, sorry. The machinery has let us down again.'))}
          onClose={() => {
            setShowResults(false);
            setCopied(null);
          }}
          onPractice={() => {
            setShowResults(false);
            newPractice();
          }}
        />
      )}
    </div>
  );
}

function DelIcon() {
  return (
    <svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round" aria-hidden="true">
      <path d="M21 5H9l-6 7 6 7h12z" />
      <path d="M12 9l6 6M18 9l-6 6" stroke-linecap="round" />
    </svg>
  );
}

async function copyText(text: string): Promise<boolean> {
  try {
    if (navigator.clipboard?.writeText) {
      await navigator.clipboard.writeText(text);
      return true;
    }
  } catch {
    /* fall through */
  }
  try {
    const ta = document.createElement('textarea');
    ta.value = text;
    ta.setAttribute('readonly', '');
    ta.style.position = 'fixed';
    ta.style.opacity = '0';
    document.body.appendChild(ta);
    ta.select();
    const ok = document.execCommand('copy');
    ta.remove();
    return ok;
  } catch {
    return false;
  }
}

function Results(props: {
  mode: Mode; board: Board; rows: Mark[][]; strict: boolean; summary: ResultSummary | null; dateKey: string;
  copied: string | null; onCopy: (t: string) => void; onClose: () => void; onPractice: () => void;
}) {
  const { mode, board, rows, strict, summary } = props;
  const won = board.words.includes(board.answer);
  const stats = getStats('inkwell');
  const prefix = mode === 'daily' ? 'daily' : 'practice';
  const dist = Array.from({ length: MAX_GUESSES }, (_, i) => stats.counters[`${prefix}${i + 1}`] ?? 0);
  const fails = stats.counters[`${prefix}X`] ?? 0;
  const played = dist.reduce((a, b) => a + b, 0) + fails;
  const max = Math.max(1, ...dist);
  const daily = getDaily('inkwell');
  const n = board.words.length;
  const titleText = mode === 'daily' ? `Inkwell No. ${puzzleNumber(props.dateKey)}` : 'Inkwell practice';
  const text = shareText({ title: titleText, rows, won, strict, hints: board.hints });
  const lines: string[] = [];
  if (summary?.newBestScore && won) lines.push('Your best score yet!');
  return (
    <Modal onClose={props.onClose} label="Results">
      <div class="modal__podrick"><Podrick pose={won ? 'cheer' : 'oops'} size={96} /></div>
      <h2>{won ? (n <= 2 ? 'Unsettlingly good' : n <= 4 ? 'Well done' : 'Phew. Just about.') : 'Alas'}</h2>
      <p class="center">
        {won ? `You found ${board.answer} in ${n} ${n === 1 ? 'guess' : 'guesses'}.` : `The word was ${board.answer}.`}
        {board.hints ? ` Hints used: ${board.hints}.` : ''}
      </p>
      <div class="inkwell-stats">
        <div><b>{played}</b><span>Played</span></div>
        <div><b>{played ? Math.round((100 * (played - fails)) / played) : 0}%</b><span>Won</span></div>
        {mode === 'daily' ? (
          <>
            <div><b>{daily.streak}</b><span>Day streak</span></div>
            <div><b>{daily.bestStreak}</b><span>Best streak</span></div>
          </>
        ) : (
          <div><b>{stats.currentStreak}</b><span>Win streak</span></div>
        )}
      </div>
      <h3 class="inkwell-disthead">{mode === 'daily' ? 'Daily' : 'Practice'} guesses</h3>
      <div class="inkwell-dist" role="img" aria-label={`Guess distribution: ${dist.map((d, i) => `${i + 1}: ${d}`).join(', ')}`}>
        {dist.map((d, i) => (
          <div class="inkwell-distrow">
            <span class="inkwell-distn">{i + 1}</span>
            <span class="inkwell-distbar-wrap">
              <span class={`inkwell-distbar ${won && n === i + 1 ? 'is-now' : ''}`} style={{ width: `${Math.max(7, (100 * d) / max)}%` }}>{d}</span>
            </span>
          </div>
        ))}
      </div>
      {lines.map((l) => <p class="center">{l}</p>)}
      <div class="modal__actions">
        <button class="btn btn--primary" onClick={() => props.onCopy(text)}>Copy result</button>
        {mode === 'daily' ? <button class="btn" onClick={props.onPractice}>Practice word</button> : <button class="btn" onClick={props.onPractice}>Next word</button>}
        <button class="btn btn--ghost" onClick={props.onClose}>Close</button>
      </div>
      {props.copied && <p class="center inkwell-copied" aria-live="polite">{props.copied}</p>}
      {mode === 'daily' && <p class="center muted inkwell-next">A new word arrives at midnight, whether we like it or not.</p>}
    </Modal>
  );
}
