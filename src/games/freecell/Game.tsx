import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'preact/hooks';
import type { GameContext } from '@/core/context';
import { useTimer } from '@/ui/useTimer';
import { fmtTime } from '@/ui/format';
import { playSound } from '@/ui/sound';
import { Modal } from '@/ui/Modal';
import { prefersReducedMotion } from '@/core/settings';
import { PlayingCard, CardSlot } from '@/cards/PlayingCard';
import { useFlip, bounceCascade, type CascadeHandle } from '@/cards/motion';
import { useCardDrag } from '@/cards/drag';
import type { Card } from '@/cards/types';
import {
  dealGame, apply, isLegal, autoMove, anyHomeMove, isFinishable, tapTarget, isWon, cardsHome, maxRun, runLength, randomDeal, posKey,
  canStack, FOUND_SUITS, IMPOSSIBLE_DEALS, MAX_DEAL, DIFFICULTY, type FState, type Loc, type Move,
} from './engine';
import { solveRobust } from './solver';
import { explainMove } from './hints';
import { tutorialState } from './tutorialDeal';
import type { FcRequest } from './worker';
import './style.css';

interface Saved { v: 1; game?: FState; history?: FState[]; timeMs?: number; hints?: number; undos?: number }
interface Placed { card: Card; x: number; y: number; z: number; loc?: Loc; n?: number }
type SolveStatus = 'solved' | 'impossible' | 'gaveup';
interface Sol { key: string; status: SolveStatus; moves: Move[] }

// ---- one shared solver worker ----
let worker: Worker | null = null;
let reqId = 0;
const pending = new Map<number, (r: { status: SolveStatus; moves: Move[] }) => void>();
type FcQuery = { type: 'verify'; deal: number } | { type: 'solve'; state: FState };
function ask(q: FcQuery): Promise<{ status: SolveStatus; moves: Move[] }> {
  return new Promise((resolve) => {
    const id = ++reqId;
    const fallback = () => {
      const r = solveRobust(q.type === 'verify' ? dealGame(q.deal) : q.state, 0.5);
      resolve({ status: r.status, moves: r.moves });
    };
    try {
      if (!worker) {
        worker = new Worker(new URL('./worker.ts', import.meta.url), { type: 'module' });
        worker.onmessage = (e: MessageEvent<{ id: number; status: SolveStatus; moves: Move[] }>) => {
          const cb = pending.get(e.data.id);
          pending.delete(e.data.id);
          cb?.(e.data);
        };
      }
      const t = setTimeout(() => { if (pending.delete(id)) resolve({ status: 'gaveup', moves: [] }); }, 12000);
      pending.set(id, (r) => { clearTimeout(t); resolve(r); });
      worker.postMessage({ ...q, id } as FcRequest);
    } catch {
      fallback();
    }
  });
}

function Clock({ running, startMs, msRef }: { running: boolean; startMs: number; msRef: { current: number } }) {
  const t = useTimer(running, startMs);
  msRef.current = t.ms;
  return <span class="fc-stat__v">{fmtTime(t.ms)}</span>;
}

const sameLoc = (a: Loc, b: Loc) => a.k === b.k && a.i === b.i;

export default function Game({ ctx }: { ctx: GameContext }) {
  const tut = ctx.inTutorial;
  const saved = useMemo(() => (tut ? undefined : ctx.restore<Saved>()), []);
  const resumable = !!saved?.game && !isWon(saved.game);
  const [game, setGame] = useState<FState | null>(() => (tut ? tutorialState() : resumable ? saved!.game! : null));
  const [history, setHistory] = useState<FState[]>(() => (resumable ? saved!.history ?? [] : []));
  const [startMs, setStartMs] = useState(resumable ? saved!.timeMs ?? 0 : 0);
  const [clockKey, setClockKey] = useState(0);
  const [busy, setBusy] = useState(false); // automatic moves are playing
  const [hint, setHintState] = useState<{ ids: string[]; to: Loc; move: Move } | null>(null);
  const [askDeal, setAskDeal] = useState(false);
  const [box, setBox] = useState({ w: 360, h: 700 });
  const msRef = useRef(0);
  const counts = useRef({ hints: saved?.hints ?? 0, undos: saved?.undos ?? 0 });
  const boardRef = useRef<HTMLDivElement>(null);
  const wrapRef = useRef<HTMLDivElement>(null);
  const cascade = useRef<CascadeHandle | null>(null);
  const gameRef = useRef(game);
  gameRef.current = game;
  const historyRef = useRef(history);
  historyRef.current = history;
  const finished = useRef(false);
  const busyRef = useRef(false);
  const autoTimer = useRef(0);
  const sol = useRef<Sol | null>(null);
  const flip = useFlip(boardRef);
  const best = useMemo(() => (tut ? undefined : ctx.getStats().bestTimes[DIFFICULTY]), [clockKey]);

  // ---- deals ----
  const dealSeq = useRef(0);
  const newDeal = async (want?: number) => {
    const g = gameRef.current;
    if (!tut && g && g.moves > 0 && !isWon(g) && !finished.current && g.deal !== want) {
      ctx.record({ outcome: 'abandon', difficulty: DIFFICULTY, timeMs: Math.round(msRef.current), counters: { abandoned: 1 } });
    }
    cascade.current?.stop();
    clearTimeout(autoTimer.current);
    busyRef.current = false;
    setBusy(false);
    finished.current = false;
    const my = ++dealSeq.current;
    setGame(null);
    setHistory([]);
    setHintState(null);
    counts.current = { hints: 0, undos: 0 };
    sol.current = null;
    let d = want ?? randomDeal(Math.random);
    // prove the deal can be won before showing it; step on if the solver can't (it practically always can)
    for (let tries = 0; tries < 6; tries++) {
      const r = await ask({ type: 'verify', deal: d });
      if (my !== dealSeq.current) return;
      if (r.status === 'solved') { sol.current = { key: posKey(settleAll(dealGame(d))), status: 'solved', moves: r.moves }; break; }
      if (want != null) { ctx.say(`Deal ${d} defeated my solver. Here it is anyway. Good luck. Truly.`, 'oops'); break; }
      d = d % MAX_DEAL + 1;
      while (IMPOSSIBLE_DEALS.includes(d)) d++;
    }
    const ng = settleAll(dealGame(d));
    flip.skipNext();
    setStartMs(0);
    setClockKey((k) => k + 1);
    setGame(ng);
    playSound('card-shuffle');
  };
  useEffect(() => {
    if (!game) void newDeal();
    return () => { cascade.current?.stop(); clearTimeout(autoTimer.current); };
  }, []);

  // ---- persistence ----
  const persist = () => {
    if (tut) return;
    const g = gameRef.current;
    if (!g || isWon(g)) { ctx.save({ v: 1 } satisfies Saved); return; }
    ctx.save({ v: 1, game: g, history: historyRef.current.slice(-60), timeMs: Math.round(msRef.current), ...counts.current } satisfies Saved);
  };
  useEffect(() => { if (!busyRef.current) persist(); }, [game, busy]);
  useEffect(() => {
    window.addEventListener('pagehide', persist);
    const id = setInterval(persist, 10000);
    return () => { window.removeEventListener('pagehide', persist); clearInterval(id); persist(); };
  }, []);

  // ---- layout ----
  useLayoutEffect(() => {
    const measure = () => {
      const el = wrapRef.current;
      if (!el) return;
      const top = el.getBoundingClientRect().top + window.scrollY;
      { const w = el.clientWidth, h = Math.max(340, window.innerHeight - top - 130); setBox((b) => (b.w === w && b.h === h ? b : { w, h })); }
    };
    measure();
    const ro = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(measure) : null;
    if (ro && wrapRef.current) ro.observe(wrapRef.current);
    window.addEventListener('resize', measure);
    return () => { ro?.disconnect(); window.removeEventListener('resize', measure); };
  }, []);
  const narrow = box.w < 520;
  const gap = narrow ? 4 : 10;
  const mid = narrow ? 6 : 22; // extra space between free cells and foundations
  const cw = Math.max(36, Math.min(96, Math.floor((box.w - 7 * gap - mid) / 8), Math.floor(box.h / 4.4 / 1.4)));
  const ch = Math.round(cw * 1.4);
  const large = cw < 64;
  const colY = ch + (narrow ? 12 : 20);
  const boardW = 8 * cw + 7 * gap + mid;
  const colX = (i: number) => i * (cw + gap) + (i >= 4 ? mid : 0);
  const avail = Math.max(ch * 3, box.h - colY);

  const placed: Placed[] = [];
  let boardH = colY + ch;
  if (game) {
    game.cells.forEach((c, i) => { if (c) placed.push({ card: c, x: colX(i), y: 0, z: 10, loc: { k: 'f', i }, n: 1 }); });
    game.found.forEach((f, fi) => f.forEach((c, j) => placed.push({ card: c, x: colX(4 + fi), y: 0, z: 20 + j })));
    game.cols.forEach((col, ci) => {
      let off = Math.round(ch * (large ? 0.42 : 0.27));
      if (col.length > 1 && ch + (col.length - 1) * off > avail) off = Math.max(Math.round(ch * 0.15), Math.floor((avail - ch) / (col.length - 1)));
      const run = runLength(col);
      col.forEach((c, j) => {
        const n = col.length - j;
        placed.push({ card: c, x: colX(ci), y: colY + j * off, z: 100 + j, loc: { k: 'c', i: ci }, n: n <= run ? n : undefined });
      });
      boardH = Math.max(boardH, colY + Math.max(0, col.length - 1) * off + ch);
    });
  }
  const byId = new Map<string, Placed>();
  placed.forEach((p) => byId.set(p.card.id, p));

  // ---- automatic moves ----
  const runAuto = (s: FState) => {
    // safe cards go home, one at a time so you can see them go; then play out a finished game
    const m = autoMove(s) ?? (isFinishable(s) && !isWon(s) ? anyHomeMove(s) : null);
    if (!m) {
      busyRef.current = false;
      setBusy(false);
      if (isWon(s)) win(s);
      return;
    }
    if (!busyRef.current) {
      busyRef.current = true;
      setBusy(true);
      if (!tut && isFinishable(s) && !autoMove(s) && cardsHome(s) < 44) ctx.say('Everything is in order. I shall put it all away. Someone has to.', 'bow');
    }
    autoTimer.current = window.setTimeout(() => {
      const card = s.cells[m.from.i] && m.from.k === 'f' ? s.cells[m.from.i]! : s.cols[m.from.i][s.cols[m.from.i].length - 1];
      const next = apply(s, m, false);
      gameRef.current = next;
      setGame(next);
      playSound('card-slide');
      if (tut) ctx.emit(`home-${card.id}`);
      runAuto(next);
    }, prefersReducedMotion() ? 30 : 150);
  };

  const running = !!game && game.moves > 0 && !isWon(game) && !tut;

  const doMove = (m: Move) => {
    const g = gameRef.current;
    if (!g || busyRef.current || finished.current || !isLegal(g, m)) return false;
    const moving = m.from.k === 'f' ? [g.cells[m.from.i]!] : g.cols[m.from.i].slice(-m.n);
    const next = apply(g, m);
    setHistory((h) => [...h.slice(-300), g]);
    gameRef.current = next;
    setGame(next);
    setHintState(null);
    // keep the solver's plan if the player followed it
    const s = sol.current;
    if (s && s.key === posKey(g) && s.status === 'solved' && s.moves[0] && sameMove(s.moves[0], m)) {
      sol.current = { key: posKey(settleAll(next)), status: 'solved', moves: s.moves.slice(1) };
    } else sol.current = null;
    playSound(m.to.k === 'h' ? 'card-slide' : 'card-deal');
    if (tut) {
      const id = moving[0].id;
      ctx.emit(m.to.k === 'f' ? `cell-${id}` : m.to.k === 'h' ? `home-${id}` : m.n > 1 ? `run-${id}` : `move-${id}`);
    }
    runAuto(next);
    return true;
  };

  const win = (g: FState) => {
    if (finished.current) return;
    finished.current = true;
    const timeMs = Math.round(msRef.current);
    playSound('win');
    const els: HTMLElement[] = [];
    let cascadeDone: Promise<void> = Promise.resolve();
    const board = boardRef.current;
    if (board) {
      const map = new Map<string, HTMLElement>();
      board.querySelectorAll<HTMLElement>('[data-flip-id]').forEach((el) => map.set(el.getAttribute('data-flip-id')!, el));
      for (let r = 12; r >= 0; r--) for (let f = 0; f < 4; f++) { const el = map.get(g.found[f][r].id); if (el) els.push(el); }
    }
    const started = new Promise<void>((res) => setTimeout(() => {
      cascade.current = bounceCascade(els.filter((e) => e.isConnected), { stagger: 75 });
      cascadeDone = cascade.current.done;
      res();
    }, 300));
    if (tut) { ctx.emit('won'); return; }
    const clean = counts.current.hints === 0 && counts.current.undos === 0;
    const summary = ctx.record({
      outcome: 'win', difficulty: DIFFICULTY, timeMs,
      counters: { moves: g.moves, hints: counts.current.hints, undos: counts.current.undos, ...(clean ? { cleanWins: 1 } : {}) },
    });
    ctx.save({ v: 1 } satisfies Saved);
    const show = () => ctx.showResult({
      title: 'FreeCell! All home.',
      body: `Deal #${g.deal} in ${fmtTime(timeMs)} and ${g.moves} moves${clean ? ', without a hint or an undo' : ''}. Order restored. Briefly.`,
      summary,
      pose: 'cheer',
      actions: [
        { label: 'Same deal again', onClick: () => void newDeal(g.deal) },
        { label: 'New deal', primary: true, onClick: () => void newDeal() },
      ],
    });
    void started.then(() => Promise.race([cascadeDone, new Promise((r) => setTimeout(r, 7000))])).then(() => setTimeout(show, 200));
  };

  const undo = () => {
    const h = historyRef.current;
    if (!h.length || busyRef.current || finished.current) return;
    const prev = h[h.length - 1];
    setHistory(h.slice(0, -1));
    gameRef.current = prev;
    setGame(prev);
    setHintState(null);
    sol.current = null;
    counts.current.undos++;
    playSound('tap');
    if (tut) ctx.emit('undo');
  };

  const restart = () => {
    const g = gameRef.current;
    if (!g || tut || busyRef.current) return;
    const first = historyRef.current[0] ?? g;
    if (first === g) return;
    setHistory([]);
    gameRef.current = first;
    setGame(first);
    setHintState(null);
    sol.current = null;
    setStartMs(0);
    setClockKey((k) => k + 1);
    ctx.say('Back to the start of the same deal. Time, sadly, does not rewind for the rest of us.', 'idle');
  };

  const shake = (el: HTMLElement | null) => {
    if (!el) return;
    el.classList.remove('pcard--shake');
    void el.offsetWidth;
    el.classList.add('pcard--shake');
    setTimeout(() => el.classList.remove('pcard--shake'), 360);
  };

  /** explain why a run won't go (the supermove limit), if that is the reason */
  const explainTooMany = (g: FState, n: number, toEmpty: boolean) => {
    const cap = maxRun(g, toEmpty);
    if (n > cap) ctx.say(`Only ${cap} card${cap === 1 ? '' : 's'} can move at once: free cells plus one, doubled for each empty column${toEmpty ? ' (not counting the one you are moving into)' : ''}.`, 'think', { important: true });
  };

  const tapCard = (id: string, el: HTMLElement | null) => {
    if (drag.justDragged() || busyRef.current) return;
    const g = gameRef.current;
    const p = byId.get(id);
    if (!g || !p?.loc) return;
    // following a hint: make exactly the suggested move
    if (hint && hint.ids.includes(id) && isLegal(g, hint.move)) { doMove(hint.move); return; }
    if (!p.n) { shake(el); playSound('oops'); ctx.say('Only an ordered run moves together: down by one, alternating colours.', 'think'); return; }
    const m = tapTarget(g, p.loc, p.n);
    if (!m) {
      shake(el);
      playSound('oops');
      // would it fit if only there were more space?
      if (p.n > 1 && g.cols.some((c, i) => i !== (p.loc as { i: number }).i && c.length && canStack(cardsHead(g, p.loc!, p.n!), c[c.length - 1]))) explainTooMany(g, p.n, false);
      return;
    }
    doMove(m);
  };

  // ---- drag ----
  const drag = useCardDrag<{ from: Loc; n: number }>(boardRef, flip, {
    pick: (el) => {
      if (busyRef.current || finished.current) return null;
      const id = el.getAttribute('data-flip-id')!;
      const p = byId.get(id);
      const g = gameRef.current;
      if (!g || !p?.loc || !p.n) return null;
      const ids = p.loc.k === 'c' ? g.cols[p.loc.i].slice(-p.n).map((c) => c.id) : [id];
      return { ids, data: { from: p.loc, n: p.n } };
    },
    drop: (_ids, { from, n }, r) => {
      const g = gameRef.current;
      const board = boardRef.current;
      if (!g || !board) return false;
      const b = board.getBoundingClientRect();
      const cx = r.left - b.left + r.width / 2;
      const cy = r.top - b.top + Math.min(r.height / 2, ch * 0.4);
      const cands: { to: Loc; d: number }[] = [];
      for (let i = 0; i < 4; i++) {
        cands.push({ to: { k: 'f', i }, d: Math.hypot(cx - (colX(i) + cw / 2), cy - ch / 2) });
        cands.push({ to: { k: 'h', i }, d: Math.hypot(cx - (colX(4 + i) + cw / 2), cy - ch / 2) });
      }
      for (let i = 0; i < 8; i++) {
        const col = g.cols[i];
        const last = col.length ? byId.get(col[col.length - 1].id) : null;
        const ty = last ? last.y + ch * 0.45 : colY + ch / 2;
        const dy = cy < ty ? Math.max(0, colY - cy) : cy - ty;
        cands.push({ to: { k: 'c', i }, d: Math.hypot(cx - (colX(i) + cw / 2), Math.max(0, dy - ch * 0.4)) });
      }
      cands.sort((a, c) => a.d - c.d);
      for (const c of cands) {
        if (c.d > cw * 1.1) break;
        if (sameLoc(c.to, from)) continue;
        // dropping a run on the foundation or a cell: send just the bottom card if that is legal
        const m: Move = { from, to: c.to, n: c.to.k === 'c' ? n : 1 };
        if (m.n !== n && n > 1) continue;
        if (isLegal(g, m)) return doMove(m);
        if (c.to.k === 'c') {
          const dest = g.cols[c.to.i];
          if (canStack(cardsHead(g, from, n), dest[dest.length - 1])) explainTooMany(g, n, !dest.length);
        }
        break;
      }
      playSound('oops');
      return false;
    },
  });

  // ---- hints (the solver's plan) ----
  const solveNow = (g: FState): Promise<Sol> => {
    const key = posKey(g);
    if (sol.current?.key === key) return Promise.resolve(sol.current);
    return ask({ type: 'solve', state: g }).then((r) => {
      const s: Sol = { key, status: r.status, moves: r.moves };
      if (gameRef.current && posKey(gameRef.current) === key) sol.current = s;
      return s;
    });
  };
  const hintText = (g: FState, s: Sol): string => {
    if (s.status === 'impossible') return 'I have checked every line. This position can no longer be won. Undo a few moves; I will wait. I always do.';
    if (s.status === 'gaveup' || !s.moves.length) return 'Even I cannot see the way out from here. Try undoing a move or two, or free up a cell.';
    const m = s.moves[0];
    const ids = m.from.k === 'f' ? [g.cells[m.from.i]!.id] : g.cols[m.from.i].slice(-m.n).map((c) => c.id);
    setHintState({ ids, to: m.to, move: m });
    return explainMove(g, m);
  };
  ctx.setHint(() => {
    if (tut) ctx.emit('hint');
    const g = gameRef.current;
    if (!g) return 'Still checking this deal can be won. Patience. It is in the name, more or less.';
    if (busyRef.current) return 'One moment. I am putting cards away.';
    counts.current.hints++;
    const key = posKey(g);
    if (sol.current?.key === key) return hintText(g, sol.current);
    void solveNow(g).then((s) => {
      const now = gameRef.current;
      if (now && posKey(now) === key) {
        const t = hintText(now, s);
        if (tut) return; // the lesson bubble shows the first answer
        ctx.say(t, 'think', { important: true });
      }
    });
    return 'Thinking. Pigeons are not built for this, but I persevere.';
  });
  // work out the plan quietly in the background so the lightbulb answers at once
  useEffect(() => {
    if (!game || busy || finished.current) return;
    const g = game;
    const t = setTimeout(() => { if (gameRef.current === g && !busyRef.current) void solveNow(g); }, 600);
    return () => clearTimeout(t);
  }, [game, busy]);

  // ---- keyboard ----
  useEffect(() => {
    const k = (e: KeyboardEvent) => {
      if ((e.target as HTMLElement)?.closest?.('input,textarea')) return;
      if ((e.key === 'z' && (e.ctrlKey || e.metaKey)) || e.key === 'u' || e.key === 'U') { e.preventDefault(); undo(); }
    };
    window.addEventListener('keydown', k);
    return () => window.removeEventListener('keydown', k);
  });

  // ---- toolbar ----
  useEffect(() => {
    ctx.setToolbar(
      <span class="fc-opts">
        <button class="btn btn--small" data-tut="undo" onClick={undo} disabled={!history.length || busy || (!!game && isWon(game))}>Undo</button>
        <button class="btn btn--small" onClick={restart} disabled={tut || !history.length || busy}>Restart</button>
        <button class="btn btn--small" data-tut="choose" onClick={() => !tut && setAskDeal(true)} disabled={tut}>Deal no.</button>
        <button class="btn btn--small btn--primary" data-tut="newdeal" onClick={() => !tut && void newDeal()} disabled={tut}>New deal</button>
      </span>,
    );
  }, [history.length, busy, tut, game && isWon(game)]);
  useEffect(() => () => { ctx.setToolbar(null); ctx.setHint(null); }, []);

  // ---- render ----
  const hl = new Set(hint?.ids ?? []);
  let hlSlot: string | null = null;
  if (hint && game) {
    const t = hint.to;
    if (t.k === 'c' && game.cols[t.i].length) hl.add(game.cols[t.i][game.cols[t.i].length - 1].id);
    else if (t.k === 'h' && game.found[t.i].length) hl.add(game.found[t.i][game.found[t.i].length - 1].id);
    else hlSlot = `${t.k}${t.i}`;
  }
  const sorted = placed.slice().sort((a, b) => (a.card.id < b.card.id ? -1 : 1));
  const cap = game ? maxRun(game, false) : 0;

  return (
    <div class="freecell" ref={wrapRef}>
      <div class="fc-status" data-tut="status">
        <span class="fc-stat"><span class="fc-stat__k">Moves</span><span class="fc-stat__v">{game?.moves ?? 0}</span></span>
        <span class="fc-stat"><span class="fc-stat__k">Time</span>{tut ? <span class="fc-stat__v">–</span> : <Clock key={clockKey} running={running} startMs={startMs} msRef={msRef} />}</span>
        <span class="fc-stat" data-tut="capacity" title="Cards you can move at once: (free cells + 1) doubled per empty column"><span class="fc-stat__k">Carry</span><span class="fc-stat__v">{cap}</span></span>
        {best != null && <span class="fc-stat fc-stat--opt"><span class="fc-stat__k">Best</span><span class="fc-stat__v">{fmtTime(best)}</span></span>}
        <span class="fc-stat fc-stat--deal"><span class="fc-stat__k">Deal</span><span class="fc-stat__v">{tut ? 'Lesson' : game ? `#${game.deal}` : '…'}</span></span>
      </div>
      <div
        class="fc-board"
        ref={boardRef}
        style={{ width: `${boardW}px`, height: `${boardH + 8}px`, ['--card-w' as string]: `${cw}px` }}
        onPointerDown={drag.onPointerDown}
      >
        <div class="fc-zone" data-tut="cells" style={{ left: '-3px', top: '-3px', width: `${4 * cw + 3 * gap + 6}px`, height: `${ch + 6}px` }} />
        <div class="fc-zone" data-tut="foundations" style={{ left: `${colX(4) - 3}px`, top: '-3px', width: `${4 * cw + 3 * gap + 6}px`, height: `${ch + 6}px` }} />
        <div class="fc-zone" data-tut="columns" style={{ left: '-3px', top: `${colY - 3}px`, width: `${boardW + 6}px`, height: `${Math.min(boardH - colY, ch * 2.4) + 6}px` }} />
        {[0, 1, 2, 3].map((i) => (
          <div class="fc-slot fc-slot--cell" style={{ left: `${colX(i)}px`, top: '0px' }}>
            <CardSlot label={narrow ? undefined : 'Free cell'} class={hlSlot === `f${i}` ? 'pcard--hl' : ''} />
          </div>
        ))}
        {FOUND_SUITS.map((s, i) => (
          <div class="fc-slot" style={{ left: `${colX(4 + i)}px`, top: '0px' }}>
            <CardSlot suit={s} class={hlSlot === `h${i}` ? 'pcard--hl' : ''} />
          </div>
        ))}
        {[0, 1, 2, 3, 4, 5, 6, 7].map((i) => (
          <div class="fc-slot" style={{ left: `${colX(i)}px`, top: `${colY}px` }}>
            <CardSlot class={hlSlot === `c${i}` ? 'pcard--hl' : ''} />
          </div>
        ))}
        {sorted.map((p) => {
          const live = !!p.loc && !!p.n;
          return (
            <PlayingCard
              key={p.card.id}
              card={p.card}
              index={large ? 'large' : 'classic'}
              highlight={hl.has(p.card.id)}
              class={`fc-card ${live ? 'fc-card--live' : ''}`}
              style={{ left: `${p.x}px`, top: `${p.y}px`, zIndex: String(p.z) }}
              onClick={p.loc ? (e: MouseEvent) => tapCard(p.card.id, e.currentTarget as HTMLElement) : undefined}
              data-tut={`card-${p.card.id}`}
            />
          );
        })}
        {!game && <div class="fc-shuffling">Podrick is dealing, and checking the deal can be won…</div>}
      </div>
      {game && !tut && (
        <p class="fc-foot">{52 - cardsHome(game)} cards to go. Tap a card to send it somewhere useful, or drag it.</p>
      )}
      {askDeal && <DealPicker onClose={() => setAskDeal(false)} onPick={(d) => { setAskDeal(false); void newDeal(d); }} />}
    </div>
  );
}

function DealPicker({ onClose, onPick }: { onClose: () => void; onPick: (d: number) => void }) {
  const [v, setV] = useState('');
  const [err, setErr] = useState('');
  const submit = (e: Event) => {
    e.preventDefault();
    const d = Number(v);
    if (!Number.isInteger(d) || d < 1 || d > MAX_DEAL) { setErr(`A whole number from 1 to ${MAX_DEAL.toLocaleString('en-GB')}, please.`); return; }
    if (IMPOSSIBLE_DEALS.includes(d)) { setErr(`Deal ${d} cannot be won by anyone. I refuse to deal it on principle.`); return; }
    onPick(d);
  };
  return (
    <Modal onClose={onClose} label="Choose a deal number">
      <h2>Choose a deal</h2>
      <form onSubmit={submit} class="fc-dealform">
        <p class="center">Every deal from 1 to 1,000,000 is numbered, the same as the old Windows game. Deal #1 is a gentle one.</p>
        <input class="fc-dealinput" type="number" inputMode="numeric" min={1} max={MAX_DEAL} value={v} onInput={(e) => { setV((e.target as HTMLInputElement).value); setErr(''); }} aria-label="Deal number" autoFocus />
        {err && <p class="fc-dealerr">{err}</p>}
        <div class="modal__actions">
          <button type="button" class="btn" onClick={onClose}>Cancel</button>
          <button type="submit" class="btn btn--primary">Deal it</button>
        </div>
      </form>
    </Modal>
  );
}

function cardsHead(g: FState, from: Loc, n: number): Card {
  return from.k === 'f' ? g.cells[from.i]! : g.cols[from.i][g.cols[from.i].length - n];
}
function sameMove(a: Move, b: Move) {
  return a.n === b.n && a.from.k === b.from.k && a.from.i === b.from.i && a.to.k === b.to.k && a.to.i === b.to.i;
}
function settleAll(s: FState): FState {
  let m: Move | null;
  while ((m = autoMove(s))) s = apply(s, m, false);
  return s;
}
