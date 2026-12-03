import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'preact/hooks';
import type { GameContext } from '@/core/context';
import { randomSeed } from '@/core/rng';
import { Segmented } from '@/ui/Segmented';
import { useTimer } from '@/ui/useTimer';
import { fmtTime } from '@/ui/format';
import { playSound } from '@/ui/sound';
import { prefersReducedMotion } from '@/core/settings';
import { PlayingCard, CardSlot } from '@/cards/PlayingCard';
import { useFlip, bounceCascade, type CascadeHandle } from '@/cards/motion';
import { useCardDrag } from '@/cards/drag';
import type { Card } from '@/cards/types';
import {
  dealGame, dealFromDeck, apply, isLegal, autoTarget, greedyFinish, findHint, isWon, allFaceUp, cardsLeft, timedScore, timeBonus,
  type KState, type Loc, type Move, type DrawMode,
} from './engine';
import { findWinnableSeed } from './solver';
import { TUTORIAL_DECK } from './tutorialDeal';
import './style.css';

type DealType = 'winnable' | 'random';
interface Saved {
  v: 1;
  draw: DrawMode;
  dealType: DealType;
  game?: KState;
  history?: KState[];
  timeMs?: number;
  hints?: number;
  undos?: number;
}
const HISTORY_MAX = 200;

let worker: Worker | null = null;
function winnableSeed(start: number): Promise<number> {
  return new Promise((resolve) => {
    try {
      worker ??= new Worker(new URL('./worker.ts', import.meta.url), { type: 'module' });
      const w = worker;
      const t = setTimeout(() => { w.onmessage = null; resolve(findWinnableSeed(start, { maxNodes: 20000, maxTries: 30 }).seed); }, 8000);
      w.onmessage = (e: MessageEvent<{ seed: number }>) => { clearTimeout(t); resolve(e.data.seed); };
      w.postMessage({ seed: start });
    } catch {
      resolve(findWinnableSeed(start, { maxNodes: 20000, maxTries: 30 }).seed);
    }
  });
}

/** Stopwatch kept in its own component so the board doesn't re-render four times a second. */
function Clock({ running, startMs, msRef }: { running: boolean; startMs: number; msRef: { current: number } }) {
  const t = useTimer(running, startMs);
  msRef.current = t.ms;
  return <span class="kl-stat__v">{fmtTime(t.ms)}</span>;
}

const sameLoc = (a: Loc, b: Loc) => a.k === b.k && (a as { i?: number }).i === (b as { i?: number }).i;
const locStr = (l: Loc) => (l.k === 'w' ? 'w' : `${l.k}${l.i}`);
const parseLoc = (s: string): Loc => (s === 'w' ? { k: 'w' } : { k: s[0] as 'f' | 't', i: Number(s.slice(1)) });

interface Placed { card: Card; x: number; y: number; z: number; up: boolean; loc?: Loc; n?: number; under?: boolean }

export default function Game({ ctx }: { ctx: GameContext }) {
  const tut = ctx.inTutorial;
  const saved = useMemo(() => (tut ? undefined : ctx.restore<Saved>()), []);
  const [draw, setDraw] = useState<DrawMode>(saved?.draw ?? 1);
  const [dealType, setDealType] = useState<DealType>(saved?.dealType ?? 'winnable');
  const [game, setGame] = useState<KState | null>(() => {
    if (tut) return dealFromDeck(TUTORIAL_DECK, 0, 1);
    return saved?.game && !isWon(saved.game) ? saved.game : null;
  });
  const [history, setHistory] = useState<KState[]>(() => (saved?.game && !isWon(saved.game) ? saved.history ?? [] : []));
  const [clockKey, setClockKey] = useState(0);
  const [startMs, setStartMs] = useState(saved?.game && !isWon(saved.game) ? saved.timeMs ?? 0 : 0);
  const [hint, setHintState] = useState<{ ids: string[]; target: string } | null>(null);
  const [auto, setAuto] = useState(false);
  const [box, setBox] = useState({ w: 360, h: 700 });
  const msRef = useRef(0);
  const counts = useRef({ hints: saved?.hints ?? 0, undos: saved?.undos ?? 0 });
  const boardRef = useRef<HTMLDivElement>(null);
  const wrapRef = useRef<HTMLDivElement>(null);
  const cascade = useRef<CascadeHandle | null>(null);
  const gameRef = useRef(game);
  gameRef.current = game;
  const finished = useRef(false);
  const flip = useFlip(boardRef);

  // ---- new deals ----
  const dealSeq = useRef(0);
  const newDeal = async (d: DrawMode = draw, dt: DealType = dealType, seed?: number) => {
    const g = gameRef.current;
    if (!tut && g && g.moves > 0 && !isWon(g) && !finished.current) {
      ctx.record({ outcome: 'abandon', difficulty: `draw${g.draw}`, timeMs: Math.round(msRef.current), counters: { abandoned: 1 } });
    }
    cascade.current?.stop();
    finished.current = false;
    const my = ++dealSeq.current;
    setGame(null);
    setHistory([]);
    setHintState(null);
    setAuto(false);
    counts.current = { hints: 0, undos: 0 };
    let s = seed ?? randomSeed();
    if (seed == null && dt === 'winnable' && d === 1) s = await winnableSeed(s);
    if (my !== dealSeq.current) return;
    const ng = dealGame(s, d);
    flip.skipNext();
    setStartMs(0);
    setClockKey((k) => k + 1);
    setGame(ng);
    playSound('card-shuffle');
  };
  useEffect(() => {
    if (!game) void newDeal();
    return () => cascade.current?.stop();
  }, []);

  // ---- persistence ----
  const persist = (g: KState | null, h: KState[]) => {
    if (tut) return;
    if (!g || isWon(g)) { ctx.save({ v: 1, draw, dealType } satisfies Saved); return; }
    ctx.save({ v: 1, draw, dealType, game: g, history: h.slice(-40), timeMs: Math.round(msRef.current), ...counts.current } satisfies Saved);
  };
  useEffect(() => { persist(game, history); }, [game, draw, dealType]);
  useEffect(() => {
    const save = () => persist(gameRef.current, historyRef.current);
    window.addEventListener('pagehide', save);
    const id = setInterval(save, 10000);
    return () => { window.removeEventListener('pagehide', save); clearInterval(id); save(); };
  }, [draw, dealType]);
  const historyRef = useRef(history);
  historyRef.current = history;

  // ---- layout ----
  useLayoutEffect(() => {
    const measure = () => {
      const el = wrapRef.current;
      if (!el) return;
      const top = el.getBoundingClientRect().top + window.scrollY;
      { const w = el.clientWidth, h = Math.max(320, window.innerHeight - top - 130); setBox((b) => (b.w === w && b.h === h ? b : { w, h })); }
    };
    measure();
    const ro = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(measure) : null;
    if (ro && wrapRef.current) ro.observe(wrapRef.current);
    window.addEventListener('resize', measure);
    return () => { ro?.disconnect(); window.removeEventListener('resize', measure); };
  }, []);
  const gap = box.w < 520 ? 4 : 10;
  const cw = Math.max(38, Math.min(100, Math.floor((box.w - 6 * gap) / 7), Math.floor((box.h / 4.2) / 1.4)));
  const ch = Math.round(cw * 1.4);
  const large = cw < 64;
  const tabY = ch + (box.w < 520 ? 10 : 18);
  const boardW = 7 * cw + 6 * gap;
  const colX = (i: number) => i * (cw + gap);

  const placed: Placed[] = [];
  let boardH = tabY + ch;
  if (game) {
    game.stock.forEach((c, i) => placed.push({ card: c, x: colX(0) + Math.min(3, Math.floor(i / 8)), y: -Math.min(3, Math.floor(i / 8)), z: i + 1, up: false, under: i < game.stock.length - 1 && i % 8 !== 7 }));
    const fanN = game.draw === 3 ? Math.min(3, game.waste.length) : 1;
    const fanX = Math.round(cw * (large ? 0.48 : 0.3));
    game.waste.forEach((c, i) => {
      const k = i - (game.waste.length - fanN);
      const isTop = i === game.waste.length - 1;
      placed.push({ card: c, x: colX(1) + Math.max(0, k) * fanX, y: 0, z: 30 + i, up: true, loc: isTop ? { k: 'w' } : undefined, n: 1, under: k < 0 });
    });
    game.found.forEach((f, fi) => f.forEach((c, i) => placed.push({ card: c, x: colX(3 + fi), y: 0, z: 100 + i, up: true, loc: i === f.length - 1 ? { k: 'f', i: fi } : undefined, n: 1, under: i < f.length - 1 })));
    const avail = Math.max(ch * 2.5, box.h - tabY);
    game.tab.forEach((p, ti) => {
      let dOff = Math.max(4, Math.round(ch * 0.1));
      let uOff = Math.round(ch * (large ? 0.3 : 0.26));
      const need = () => p.down.length * dOff + Math.max(0, p.up.length - 1) * uOff + ch;
      if (need() > avail && p.up.length > 1) uOff = Math.max(Math.round(ch * 0.17), Math.floor((avail - ch - p.down.length * dOff) / (p.up.length - 1)));
      if (need() > avail) dOff = 3;
      let y = tabY;
      p.down.forEach((c, i) => { placed.push({ card: c, x: colX(ti), y, z: 200 + i, up: false }); y += dOff; });
      p.up.forEach((c, i) => {
        placed.push({ card: c, x: colX(ti), y, z: 200 + p.down.length + i, up: true, loc: { k: 't', i: ti }, n: p.up.length - i });
        if (i < p.up.length - 1) y += uOff;
      });
      boardH = Math.max(boardH, y + ch);
    });
  }
  const byId = useMemo(() => new Map<string, Placed>(), []);
  byId.clear();
  placed.forEach((p) => byId.set(p.card.id, p));

  // ---- moves ----
  const running = !!game && game.moves > 0 && !isWon(game) && !tut;
  const doMove = (m: Move, opts: { fromAuto?: boolean } = {}) => {
    const g = gameRef.current;
    if (!g || !isLegal(g, m)) return false;
    const next = apply(g, m);
    if (!opts.fromAuto) setHistory((h) => [...h.slice(-HISTORY_MAX), g]);
    gameRef.current = next;
    setGame(next);
    setHintState(null);
    if (m.t === 'draw') {
      playSound('card-flip');
      if (tut) ctx.emit('draw');
    } else {
      const card = (m.from.k === 'w' ? g.waste[g.waste.length - 1] : m.from.k === 'f' ? g.found[m.from.i][g.found[m.from.i].length - 1] : g.tab[m.from.i].up[g.tab[m.from.i].up.length - m.n]);
      const flipped = m.from.k === 't' && g.tab[m.from.i].up.length === m.n && g.tab[m.from.i].down.length > 0;
      playSound(m.to.k === 'f' ? 'card-slide' : flipped ? 'card-flip' : 'card-deal');
      if (tut) {
        ctx.emit(m.to.k === 'f' ? `found-${card.id}` : `move-${card.id}`);
        if (m.to.k === 't' && !g.tab[m.to.i].up.length && !g.tab[m.to.i].down.length && card.rank === 13) ctx.emit('king-empty');
      }
    }
    if (isWon(next)) win(next);
    return true;
  };

  const win = (g: KState) => {
    if (finished.current) return;
    finished.current = true;
    const timeMs = Math.round(msRef.current);
    const base = timedScore(g, timeMs);
    const bonus = timeBonus(timeMs);
    const score = base + bonus;
    playSound('win');
    const els: HTMLElement[] = [];
    let cascadeDone: Promise<void> = Promise.resolve();
    const board = boardRef.current;
    if (board) {
      const map = new Map<string, HTMLElement>();
      board.querySelectorAll<HTMLElement>('[data-flip-id]').forEach((el) => map.set(el.getAttribute('data-flip-id')!, el));
      for (let r = 12; r >= 0; r--) for (let f = 0; f < 4; f++) { const c = g.found[f][r]; const el = c && map.get(c.id); if (el) els.push(el); }
    }
    const started = new Promise<void>((res) => setTimeout(() => {
      // the last card has just landed on its foundation; re-collect in case of re-render
      cascade.current = bounceCascade(els.filter((e) => e.isConnected), { stagger: 75 });
      cascadeDone = cascade.current.done;
      res();
    }, 300));
    if (tut) {
      ctx.emit('won');
      return;
    }
    const summary = ctx.record({
      outcome: 'win', difficulty: `draw${g.draw}`, timeMs, score,
      counters: { hints: counts.current.hints, undos: counts.current.undos, ...(counts.current.hints === 0 && counts.current.undos === 0 ? { cleanWins: 1 } : {}) },
    });
    ctx.save({ v: 1, draw, dealType } satisfies Saved);
    const show = () => {
      ctx.showResult({
        title: 'Solitaire! All home.',
        body: `Draw ${g.draw === 1 ? 'one' : 'three'} in ${fmtTime(timeMs)}, ${g.moves} moves. Score ${score}${bonus ? ` (with a ${bonus} time bonus)` : ''}. The cards are tidy. Nothing else is.`,
        summary,
        pose: 'cheer',
        actions: [
          { label: 'Same deal again', onClick: () => void newDeal(g.draw, dealType, g.seed) },
          { label: 'New deal', primary: true, onClick: () => void newDeal() },
        ],
      });
    };
    // show the result once the cards have finished bouncing (or after 7 s at most)
    void started.then(() => Promise.race([cascadeDone, new Promise((r) => setTimeout(r, 7000))])).then(() => setTimeout(show, 200));
  };

  const undo = () => {
    const h = historyRef.current;
    if (!h.length || auto || finished.current) return;
    const prev = h[h.length - 1];
    setHistory(h.slice(0, -1));
    gameRef.current = prev;
    setGame(prev);
    setHintState(null);
    counts.current.undos++;
    playSound('tap');
    if (tut) ctx.emit('undo');
  };

  const shake = (el: HTMLElement | null) => {
    if (!el) return;
    el.classList.remove('pcard--shake');
    void el.offsetWidth;
    el.classList.add('pcard--shake');
    setTimeout(() => el.classList.remove('pcard--shake'), 360);
  };

  const tapCard = (id: string, el: HTMLElement | null) => {
    if (drag.justDragged() || auto) return;
    const g = gameRef.current;
    const p = byId.get(id);
    if (!g || !p?.loc || !p.n) return;
    const to = autoTarget(g, p.loc, p.n);
    if (!to) {
      shake(el);
      playSound('oops');
      return;
    }
    doMove({ t: 'move', from: p.loc, to, n: p.n });
  };
  const tapStock = () => {
    if (auto || drag.justDragged()) return;
    const g = gameRef.current;
    if (!g) return;
    if (!g.stock.length && !g.waste.length) return;
    doMove({ t: 'draw' });
  };

  // ---- drag ----
  const drag = useCardDrag<{ from: Loc; n: number }>(boardRef, flip, {
    pick: (el) => {
      if (auto || finished.current) return null;
      const id = el.getAttribute('data-flip-id')!;
      const p = byId.get(id);
      const g = gameRef.current;
      if (!g || !p?.loc || !p.n) return null;
      let ids = [id];
      if (p.loc.k === 't') { const up = g.tab[p.loc.i].up; ids = up.slice(up.length - p.n).map((c) => c.id); }
      return { ids, data: { from: p.loc, n: p.n } };
    },
    drop: (_ids, { from, n }, r) => {
      const g = gameRef.current;
      const board = boardRef.current;
      if (!g || !board) return false;
      const b = board.getBoundingClientRect();
      const cx = r.left - b.left + r.width / 2;
      const cy = r.top - b.top + Math.min(r.height / 2, ch * 0.4);
      // candidate targets, nearest first
      const cands: { to: Loc; d: number }[] = [];
      for (let i = 0; i < 4; i++) cands.push({ to: { k: 'f', i }, d: Math.hypot(cx - (colX(3 + i) + cw / 2), cy - ch / 2) });
      for (let i = 0; i < 7; i++) {
        const p = g.tab[i];
        const last = p.up.length ? byId.get(p.up[p.up.length - 1].id) : p.down.length ? byId.get(p.down[p.down.length - 1].id) : null;
        const ty = last ? last.y + ch * 0.45 : tabY + ch / 2;
        const dy = cy < ty ? Math.max(0, (tabY - cy) - 0) : cy - ty;
        cands.push({ to: { k: 't', i }, d: Math.hypot(cx - (colX(i) + cw / 2), Math.max(0, dy - ch * 0.4)) });
      }
      cands.sort((a, c) => a.d - c.d);
      for (const c of cands) {
        if (c.d > cw * 1.1) break;
        if (sameLoc(c.to, from)) continue;
        const m: Move = { t: 'move', from, to: c.to, n };
        if (isLegal(g, m)) return doMove(m);
      }
      playSound('oops');
      return false;
    },
  });

  // ---- auto-complete once every card is face up ----
  useEffect(() => {
    if (!game || auto || finished.current || isWon(game) || !allFaceUp(game)) return;
    const moves = greedyFinish(game);
    if (!moves) return;
    setAuto(true);
    setHistory((h) => [...h, game]);
    if (!tut) ctx.say('Every card is face up. I shall put them away myself. Someone has to.', 'bow');
    let k = 0;
    const step = () => {
      if (k >= moves.length || finished.current) { setAuto(false); return; }
      doMove(moves[k++], { fromAuto: true });
      timer.current = window.setTimeout(step, prefersReducedMotion() ? 20 : 95);
    };
    const timer = { current: window.setTimeout(step, 500) };
    return () => clearTimeout(timer.current);
  }, [game && allFaceUp(game)]);

  // ---- hint ----
  ctx.setHint(() => {
    if (tut) ctx.emit('hint');
    const g = gameRef.current;
    if (!g) return 'Still shuffling. Patience. It is the name of the game, after all.';
    counts.current.hints++;
    const h = findHint(g);
    if (h.move) {
      if (h.move.t === 'draw') setHintState({ ids: [], target: 'stock' });
      else {
        const m = h.move;
        const src = m.from.k === 'w' ? [g.waste[g.waste.length - 1]] : m.from.k === 'f' ? [g.found[m.from.i][g.found[m.from.i].length - 1]] : g.tab[m.from.i].up.slice(-m.n);
        setHintState({ ids: src.map((c) => c.id), target: locStr(m.to) });
      }
    }
    return h.text;
  });

  // ---- keyboard: U / Ctrl+Z undo, D or space draw ----
  useEffect(() => {
    const k = (e: KeyboardEvent) => {
      if ((e.target as HTMLElement)?.closest?.('input,textarea')) return;
      if ((e.key === 'z' && (e.ctrlKey || e.metaKey)) || e.key === 'u' || e.key === 'U') { e.preventDefault(); undo(); }
      else if (e.key === 'd' || e.key === 'D') tapStock();
    };
    window.addEventListener('keydown', k);
    return () => window.removeEventListener('keydown', k);
  });

  // ---- toolbar ----
  const changeDraw = (d: DrawMode) => {
    setDraw(d);
    const g = gameRef.current;
    if (!g || g.moves === 0) void newDeal(d, dealType);
    else ctx.say(`Draw ${d === 1 ? 'one' : 'three'} starts with your next deal. Tap New deal when you are ready.`, 'idle');
  };
  const changeDealType = (dt: DealType) => {
    setDealType(dt);
    const g = gameRef.current;
    if (!g || g.moves === 0) void newDeal(draw, dt);
    else ctx.say(dt === 'winnable' ? 'Your next deal will be one I have checked can be won. Fate, tamed.' : 'Your next deal will be purely random. Some cannot be won. Like most things.', 'idle');
  };
  useEffect(() => {
    ctx.setToolbar(
      <>
        <span class="kl-opts" data-tut="options">
          <Segmented label="Cards turned from the stock" options={[{ id: '1', label: 'Draw 1' }, { id: '3', label: 'Draw 3' }]} value={String(draw) as '1' | '3'} onChange={(v) => changeDraw(Number(v) as DrawMode)} />
          {draw === 1 && <Segmented label="Kind of deal" options={[{ id: 'winnable', label: 'Winnable' }, { id: 'random', label: 'Random' }]} value={dealType} onChange={(v) => changeDealType(v as DealType)} />}
        </span>
        <span class="kl-opts">
          <button class="btn btn--small" data-tut="undo" onClick={undo} disabled={!history.length || auto || (!!game && isWon(game))}>Undo</button>
          <button class="btn btn--small btn--primary" data-tut="newdeal" onClick={() => !tut && void newDeal()} disabled={tut}>New deal</button>
        </span>
      </>,
    );
  }, [draw, dealType, history.length, auto, tut, game && isWon(game)]);
  useEffect(() => () => { ctx.setToolbar(null); ctx.setHint(null); }, []);

  // ---- render ----
  const hl = new Set(hint?.ids ?? []);
  const targetIsTop = (loc: string): string | null => {
    if (!game) return null;
    const l = parseLoc(loc);
    if (l.k === 'f') return game.found[l.i].length ? game.found[l.i][game.found[l.i].length - 1].id : null;
    if (l.k === 't') { const p = game.tab[l.i]; return p.up.length ? p.up[p.up.length - 1].id : null; }
    return null;
  };
  const hintTarget = hint && hint.target !== 'stock' ? targetIsTop(hint.target) : null;
  if (hintTarget) hl.add(hintTarget);
  const sorted = placed.slice().sort((a, b) => (a.card.id < b.card.id ? -1 : 1));

  return (
    <div class="klondike" ref={wrapRef}>
      <div class="kl-status" data-tut="status">
        <span class="kl-stat"><span class="kl-stat__k">Score</span><span class="kl-stat__v">{game?.score ?? 0}</span></span>
        <span class="kl-stat"><span class="kl-stat__k">Moves</span><span class="kl-stat__v">{game?.moves ?? 0}</span></span>
        <span class="kl-stat"><span class="kl-stat__k">Time</span>{tut ? <span class="kl-stat__v">–</span> : <Clock key={clockKey} running={running} startMs={startMs} msRef={msRef} />}</span>
        <span class="kl-stat kl-stat--deal"><span class="kl-stat__k">Deal</span><span class="kl-stat__v">{tut ? 'Lesson' : game ? `#${game.seed}` : '…'}</span></span>
      </div>
      <div
        class="kl-board"
        ref={boardRef}
        style={{ width: `${boardW}px`, height: `${boardH + 8}px`, ['--card-w' as string]: `${cw}px` }}
        onPointerDown={drag.onPointerDown}
      >
        <div class="kl-zone" data-tut="foundations" style={{ left: `${colX(3) - 3}px`, top: '-3px', width: `${4 * cw + 3 * gap + 6}px`, height: `${ch + 6}px` }} />
        <div class="kl-zone" data-tut="tableau" style={{ left: '-3px', top: `${tabY - 3}px`, width: `${boardW + 6}px`, height: `${Math.min(boardH - tabY, ch * 2.2) + 6}px` }} />
        <div class="kl-slot" style={{ left: `${colX(0)}px`, top: '0px' }} data-tut="stock">
          <CardSlot label={game && !game.stock.length && game.waste.length ? 'Turn the waste back over' : 'Stock'} onClick={tapStock} class={hint?.target === 'stock' ? 'pcard--hl' : ''} />
          {game && !game.stock.length && game.waste.length > 0 && (
            <svg class="kl-recycle" viewBox="0 0 24 24" aria-hidden="true"><path d="M12 5a7 7 0 1 1-6.6 4.7" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" /><path d="M3.5 5.5l2 4.4 4.2-2" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" /></svg>
          )}
        </div>
        <div class="kl-slot" style={{ left: `${colX(1)}px`, top: '0px' }} data-tut="waste"><CardSlot /></div>
        {[0, 1, 2, 3].map((i) => (
          <div class="kl-slot" style={{ left: `${colX(3 + i)}px`, top: '0px' }}>
            <CardSlot label="A" class={hint?.target === `f${i}` && !hintTarget ? 'pcard--hl' : ''} />
          </div>
        ))}
        {[0, 1, 2, 3, 4, 5, 6].map((i) => (
          <div class="kl-slot" style={{ left: `${colX(i)}px`, top: `${tabY}px` }}>
            <CardSlot label="K" class={hint?.target === `t${i}` && !hintTarget ? 'pcard--hl' : ''} />
          </div>
        ))}
        {sorted.map((p) => {
          const isStockTop = !p.up && game && game.stock.length && p.card.id === game.stock[game.stock.length - 1].id;
          const interactive = p.up && !!p.loc;
          return (
            <PlayingCard
              key={p.card.id}
              card={p.card}
              faceUp={p.up}
              index={large ? 'large' : 'classic'}
              highlight={hl.has(p.card.id)}
              class={`kl-card ${interactive ? 'kl-card--live' : ''} ${p.under ? 'kl-card--under' : ''}`}
              style={{ left: `${p.x}px`, top: `${p.y}px`, zIndex: String(p.z) }}
              onClick={interactive ? (e: MouseEvent) => tapCard(p.card.id, e.currentTarget as HTMLElement) : isStockTop ? tapStock : undefined}
              label={isStockTop ? `Stock, ${game!.stock.length} cards. Tap to turn ${game!.draw === 1 ? 'one' : 'three'}` : undefined}
              data-tut={`card-${p.card.id}`}
            />
          );
        })}
        {!game && <div class="kl-shuffling">{dealType === 'winnable' && draw === 1 ? 'Podrick is shuffling a deal he has checked can be won…' : 'Podrick is shuffling…'}</div>}
      </div>
      {game && !tut && (
        <p class="kl-foot">{cardsLeft(game)} cards to go. Tap a card to send it to its best place, or drag it.</p>
      )}
    </div>
  );
}
