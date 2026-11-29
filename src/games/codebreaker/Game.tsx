import { useEffect, useMemo, useRef, useState } from 'preact/hooks';
import type { GameContext } from '@/core/context';
import { dailySeed, mulberry32, randomSeed, todayKey } from '@/core/rng';
import { Segmented } from '@/ui/Segmented';
import { playSound } from '@/ui/sound';
import { COLOURS, LEVELS, levelById, score, randomCode, dailyCode, hint, codeName, type LevelId, type Row } from './engine';
import { Peg, KeyPegs } from './Peg';
import './style.css';

type Mode = 'daily' | LevelId;
type Status = 'playing' | 'won' | 'lost';

interface Play {
  mode: Mode;
  level: LevelId;
  date?: string;
  secret: number[];
  rows: Row[];
  current: (number | null)[];
  status: Status;
  hints: number;
  timeMs: number;
}
interface Saved {
  v: 1;
  mode: Mode;
  practiceLevel: LevelId;
  game?: Play;
  /** the finished daily, so the board can be shown again */
  lastDaily?: Play;
  /** fewest guesses per mode */
  best: Record<string, number>;
}

export const TUTORIAL_SECRET = [2, 0, 3, 3];

const WIN_LINES = [
  'Cracked. The code had it coming.',
  'Solved. I had a feeling of joy once. This was close.',
  'Well deduced. Sherlock would be mildly irritated.',
  'There it is. The secret was not worth the fuss. They rarely are.',
];
const LOSE_LINES = [
  'Out of tries. The code keeps its secret, like the cellar.',
  'No more rows. The code wins. It shows no pleasure in it.',
];

function newPlay(mode: Mode, practiceLevel: LevelId): Play {
  if (mode === 'daily') {
    const date = todayKey();
    const secret = dailyCode(dailySeed('codebreaker', date));
    return { mode, level: 'classic', date, secret, rows: [], current: [null, null, null, null], status: 'playing', hints: 0, timeMs: 0 };
  }
  const L = levelById(mode);
  void practiceLevel;
  return { mode, level: L.id, secret: randomCode(L, mulberry32(randomSeed())), rows: [], current: Array(L.pegs).fill(null), status: 'playing', hints: 0, timeMs: 0 };
}

export default function Game({ ctx }: { ctx: GameContext }) {
  const tut = ctx.inTutorial;
  const saved = useMemo<Saved>(() => {
    const s = tut ? undefined : ctx.restore<Saved>();
    return s?.v === 1 ? s : { v: 1, mode: 'daily', practiceLevel: 'classic', best: {} };
  }, []);
  const store = useRef<Saved>(saved);
  const [play, setPlay] = useState<Play>(() => {
    if (tut) return { mode: 'classic', level: 'classic', secret: TUTORIAL_SECRET, rows: [], current: [null, null, null, null], status: 'playing', hints: 0, timeMs: 0 };
    const g = saved.game;
    if (g && g.status === 'playing' && (g.mode !== 'daily' || g.date === todayKey())) return g;
    return openMode(saved.mode);
  });
  const [sel, setSelState] = useState(0);
  const selRef = useRef(0);
  const setSel = (v: number) => {
    selRef.current = v;
    setSelState(v);
  };
  const [hintGhost, setHintGhost] = useState(false);
  const [shake, setShake] = useState(0);
  const playRef = useRef(play);
  playRef.current = play;
  const update = (p: Play) => {
    playRef.current = p;
    setPlay(p);
  };
  const startRef = useRef(performance.now());
  const boardRef = useRef<HTMLDivElement>(null);
  const L = levelById(play.level);

  function openMode(mode: Mode): Play {
    if (mode === 'daily') {
      const today = todayKey();
      const s = store.current;
      if (s.game?.mode === 'daily' && s.game.date === today && s.game.status === 'playing') return s.game;
      if (ctx.getDaily().history[today] && s.lastDaily?.date === today) return s.lastDaily;
      if (ctx.getDaily().history[today]) {
        // finished on another device or before boards were kept: show the solution
        const p = newPlay('daily', 'classic');
        return { ...p, status: ctx.getDaily().history[today].outcome === 'win' ? 'won' : 'lost' };
      }
    }
    return newPlay(mode, store.current.practiceLevel);
  }

  const persist = (p: Play, extra: Partial<Saved> = {}) => {
    if (tut) return;
    store.current = { ...store.current, ...extra, mode: p.mode, game: p.status === 'playing' ? { ...p, timeMs: p.timeMs + elapsed() } : undefined };
    ctx.save(store.current);
  };
  const elapsed = () => Math.round(performance.now() - startRef.current);

  useEffect(() => {
    const save = () => playRef.current.status === 'playing' && persist(playRef.current);
    window.addEventListener('pagehide', save);
    return () => {
      window.removeEventListener('pagehide', save);
      save();
    };
  }, []);

  const switchMode = (m: Mode) => {
    if (tut) return;
    if (playRef.current.status === 'playing' && playRef.current.rows.length) persist(playRef.current);
    const p = openMode(m);
    startRef.current = performance.now();
    update(p);
    setSel(0);
    setHintGhost(false);
    persist(p, { mode: m, practiceLevel: m === 'daily' ? store.current.practiceLevel : m });
    if (m === 'daily' && p.status !== 'playing') ctx.say("Today's code is already cracked. Tomorrow brings another. It always does.", 'idle');
    else ctx.say(m === 'daily' ? "Today's code. Same for everyone. Misery loves company." : levelById(m).blurb, 'idle');
  };

  const newCode = () => {
    if (tut) return;
    const m = playRef.current.mode === 'daily' ? store.current.practiceLevel : playRef.current.mode;
    const p = newPlay(m, m);
    startRef.current = performance.now();
    update(p);
    setSel(0);
    setHintGhost(false);
    persist(p, { mode: m, practiceLevel: m });
  };

  // ---- input ----
  const nextEmpty = (cur: (number | null)[], from: number) => {
    for (let k = 1; k <= cur.length; k++) {
      const i = (from + k) % cur.length;
      if (cur[i] == null) return i;
    }
    return from;
  };
  const setCurrent = (cur: (number | null)[], s: number) => {
    const p = { ...playRef.current, current: cur };
    update(p);
    setSel(s);
    setHintGhost(false);
    if (tut && cur.every((c) => c != null)) ctx.emit('row-full');
  };
  const putColour = (c: number) => {
    const p = playRef.current;
    if (p.status !== 'playing' || c >= L.colours) return;
    const cur = p.current.slice();
    if (!L.repeats) {
      const at = cur.indexOf(c);
      if (at >= 0 && at !== selRef.current) cur[at] = null;
    }
    const s = selRef.current;
    cur[s] = c;
    playSound('piece-place');
    setCurrent(cur, nextEmpty(cur, s));
  };
  const tapSlot = (i: number) => {
    const p = playRef.current;
    if (p.status !== 'playing') return;
    if (i === selRef.current && p.current[i] != null) {
      const cur = p.current.slice();
      cur[i] = null;
      playSound('click');
      setCurrent(cur, i);
    } else setSel(i);
  };
  const backspace = () => {
    const p = playRef.current;
    if (p.status !== 'playing') return;
    const cur = p.current.slice();
    const s = selRef.current;
    let i = cur[s] != null ? s : -1;
    if (i < 0) for (let k = cur.length - 1; k >= 0; k--) if (cur[k] != null) { i = k; break; }
    if (i < 0) return;
    cur[i] = null;
    setCurrent(cur, i);
  };

  const check = () => {
    const p = playRef.current;
    if (p.status !== 'playing') return;
    if (p.current.some((c) => c == null)) {
      setShake(1);
      setTimeout(() => setShake(0), 350);
      playSound('puzzle-error');
      ctx.say(`Fill all ${L.pegs} holes first. Half a guess is just a hope.`, 'oops');
      return;
    }
    const guess = p.current as number[];
    const fb = score(p.secret, guess);
    const rows = [...p.rows, { guess, fb }];
    let status: Status = 'playing';
    if (fb.exact === L.pegs) status = 'won';
    else if (rows.length >= L.guesses) status = tut ? 'playing' : 'lost';
    const next: Play = { ...p, rows: tut && rows.length >= L.guesses && status === 'playing' ? [] : rows, current: Array(L.pegs).fill(null), status };
    update(next);
    setSel(0);
    setHintGhost(false);
    playSound(status === 'won' ? 'win' : fb.exact + fb.misplaced > 0 ? 'chime' : 'tap');
    if (tut) {
      ctx.emit('guessed');
      if (status === 'won') ctx.emit('won');
      return;
    }
    if (status === 'playing') {
      persist(next);
      if (rows.length === L.guesses - 1) ctx.say('Last row. No pressure. Well, some.', 'think');
      return;
    }
    finish(next);
  };

  const finish = (p: Play) => {
    const timeMs = p.timeMs + elapsed();
    const n = p.rows.length;
    const won = p.status === 'won';
    const key = p.mode;
    const best = { ...store.current.best };
    const prevBest = best[key];
    if (won && (prevBest == null || n < prevBest)) best[key] = n;
    const summary = ctx.record({
      outcome: won ? 'win' : 'loss',
      difficulty: p.mode === 'daily' ? 'daily' : p.level,
      counters: { guesses: won ? n : 0, hints: p.hints, ...(won ? { [`solvedIn${n}`]: 1 } : {}) },
      ...(p.mode === 'daily' ? { daily: p.date, dailyDetail: won ? `${n}/${L.guesses}` : 'X' } : {}),
    });
    const done = { ...p, timeMs };
    persist(done, { best, ...(p.mode === 'daily' ? { lastDaily: done } : {}) });
    setTimeout(() => {
      const line = won ? WIN_LINES[n % WIN_LINES.length] : LOSE_LINES[n % LOSE_LINES.length];
      const bestTxt = won ? (prevBest == null || n < prevBest ? ' Your fewest yet.' : ` Your best is ${prevBest}.`) : '';
      ctx.showResult({
        title: won ? `Cracked in ${n}` : 'The code holds',
        body: won ? `${line}${bestTxt}` : `${line} It was ${codeName(p.secret)}.`,
        summary,
        pose: won ? 'cheer' : 'oops',
        actions: p.mode === 'daily'
          ? [{ label: 'Close', onClick: () => {} }, { label: 'Practise', primary: true, onClick: () => switchMode(store.current.practiceLevel) }]
          : [{ label: 'Close', onClick: () => {} }, { label: 'New code', primary: true, onClick: () => newCode() }],
      });
    }, 650);
  };

  // ---- hint ----
  const hintFn = useRef<() => string | null>(() => null);
  hintFn.current = () => {
    const p = playRef.current;
    if (tut) ctx.emit('hint');
    if (p.status !== 'playing') return p.status === 'won' ? 'Already cracked. Nothing left to deduce but the meaning of it all.' : 'This one is over. Start a new code and I shall advise.';
    const h = hint(L, p.rows, mulberry32(p.rows.length * 977 + p.secret.length));
    if (!h.guess.length) return h.text;
    const next = { ...p, current: h.guess.slice(), hints: p.hints + 1 };
    update(next);
    setSel(nextEmpty(next.current, L.pegs - 1));
    setHintGhost(true);
    persist(next);
    return `${h.text} Press Check.`;
  };
  useEffect(() => {
    ctx.setHint(() => hintFn.current());
    return () => ctx.setHint(null);
  }, []);

  // ---- toolbar ----
  useEffect(() => {
    ctx.setToolbar(
      <div class="cb-bar" data-tut="modes">
        <Segmented
          label="Mode"
          options={[{ id: 'daily', label: 'Daily' }, ...LEVELS.map((l) => ({ id: l.id, label: l.label }))]}
          value={play.mode}
          onChange={(v) => switchMode(v as Mode)}
        />
        {play.mode !== 'daily' && <button class="btn btn--small" data-tut="new" onClick={newCode}>New code</button>}
      </div>,
    );
  }, [play.mode]);

  // ---- keyboard ----
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.target instanceof HTMLInputElement || e.metaKey || e.ctrlKey || e.altKey) return;
      const n = Number(e.key);
      if (n >= 1 && n <= 8) putColour(n - 1);
      else if (e.key === 'Backspace' || e.key === 'Delete') backspace();
      else if (e.key === 'Enter') check();
      else if (e.key === 'ArrowLeft') setSel((selRef.current + L.pegs - 1) % L.pegs);
      else if (e.key === 'ArrowRight') setSel((selRef.current + 1) % L.pegs);
      else return;
      e.preventDefault();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  });

  // keep the active row in view
  useEffect(() => {
    const el = boardRef.current?.querySelector('.cb-row.is-current') as HTMLElement | null;
    el?.scrollIntoView?.({ block: 'nearest', behavior: 'smooth' });
  }, [play.rows.length]);

  // ---- render ----
  const p = play;
  const over = p.status !== 'playing';
  const rowsLeft = L.guesses - p.rows.length;
  const best = store.current.best[p.mode];
  const pegSize = L.pegs === 5 ? 'var(--cb-peg5)' : 'var(--cb-peg)';
  const rows = [];
  for (let r = 0; r < L.guesses; r++) {
    const done = p.rows[r];
    const isCur = !over && r === p.rows.length;
    rows.push(
      <div class={`cb-row ${isCur ? 'is-current' : ''} ${done ? 'is-done' : ''} ${!done && !isCur ? 'is-future' : ''} ${isCur && hintGhost ? 'is-hinted' : ''} ${isCur && shake ? 'is-shake' : ''}`} key={r} data-tut={isCur ? 'row' : r === 0 && done ? 'first-row' : undefined}>
        <span class="cb-rownum">{r + 1}</span>
        <div class="cb-slots">
          {done
            ? done.guess.map((c) => <span class="cb-slot"><Peg colour={c} size={pegSize} /></span>)
            : isCur
              ? p.current.map((c, i) => (
                  <button
                    type="button"
                    class={`cb-slot cb-slot--btn ${i === sel ? 'is-sel' : ''}`}
                    aria-label={`Slot ${i + 1}: ${c == null ? 'empty' : COLOURS[c].name}${i === sel ? ', selected' : ''}`}
                    onClick={() => tapSlot(i)}
                  >
                    <Peg colour={c} size={pegSize} />
                  </button>
                ))
              : Array.from({ length: L.pegs }, () => <span class="cb-slot"><Peg colour={null} /></span>)}
        </div>
        <div class="cb-fb" data-tut={done && r === p.rows.length - 1 ? 'feedback' : undefined}>
          {done ? <KeyPegs exact={done.fb.exact} misplaced={done.fb.misplaced} pegs={L.pegs} /> : isCur ? <KeyPegs exact={0} misplaced={0} pegs={L.pegs} /> : null}
        </div>
      </div>,
    );
  }

  return (
    <div class={`cb ${L.pegs === 5 ? 'cb--five' : ''}`} data-status={p.status}>
      <div class="cb-status" data-tut="status">
        <span class="cb-chip">{p.mode === 'daily' ? `Daily ${p.date ?? ''}` : `${L.label}: ${L.pegs} pegs, ${L.colours} colours${L.repeats ? '' : ', no repeats'}`}</span>
        <span class="cb-chip">{over ? (p.status === 'won' ? `Solved in ${p.rows.length}` : 'Unsolved') : `${rowsLeft} ${rowsLeft === 1 ? 'try' : 'tries'} left`}{best != null && !tut ? ` · best ${best}` : ''}</span>
      </div>

      <div class="cb-main">
      <div class="cb-board" ref={boardRef} data-tut="board">
        <div class={`cb-row cb-secret ${over ? 'is-open' : ''}`} aria-label={over ? `Secret code: ${codeName(p.secret)}` : 'Secret code, hidden'}>
          <span class="cb-rownum" aria-hidden="true">
            <svg viewBox="0 0 24 24" width="18" height="18"><path d="M7 11V8a5 5 0 0 1 10 0v3" fill="none" stroke="currentColor" stroke-width="2" /><rect x="5" y="11" width="14" height="10" rx="2" fill="currentColor" /></svg>
          </span>
          <div class="cb-slots">
            {p.secret.map((c) => (
              <span class="cb-slot">
                {over ? <Peg colour={c} size={pegSize} /> : <span class="cb-shroud" style={{ width: pegSize, height: pegSize }}>?</span>}
              </span>
            ))}
          </div>
          <div class="cb-fb cb-fb--label">{over ? 'the code' : 'secret'}</div>
        </div>
        {rows}
      </div>

      <div class="cb-side">
      {!over && (
        <div class="cb-controls">
          <div class="cb-palette" data-tut="palette" role="group" aria-label="Colours">
            {COLOURS.slice(0, L.colours).map((c, i) => (
              <button type="button" class="cb-colour" aria-label={`${c.name} (key ${i + 1})`} title={`${c.name} (${i + 1})`} onClick={() => putColour(i)}>
                <Peg colour={i} />
              </button>
            ))}
          </div>
          <div class="cb-actions">
            <button type="button" class="btn btn--small" onClick={backspace} aria-label="Remove a peg">
              <svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true"><path d="M9 5h11v14H9l-6-7z" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round" /><path d="M12 9l5 6M17 9l-5 6" stroke="currentColor" stroke-width="2" stroke-linecap="round" /></svg>
              Remove
            </button>
            <button type="button" class="btn btn--primary" data-tut="check" onClick={check} disabled={p.current.some((c) => c == null)}>Check</button>
          </div>
        </div>
      )}
      {over && !tut && (
        <div class="cb-actions">
          {p.mode === 'daily'
            ? <button class="btn btn--primary" onClick={() => switchMode(store.current.practiceLevel)}>Practise a code</button>
            : <button class="btn btn--primary" onClick={newCode}>New code</button>}
        </div>
      )}
      <p class="cb-legend muted" data-tut="legend">
        <span class="cb-legend__item"><span class="cb-key is-exact" /> right colour, right place</span>
        <span class="cb-legend__item"><span class="cb-key is-mis" /> right colour, wrong place</span>
      </p>
      </div>
      </div>
    </div>
  );
}
