import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'preact/hooks';
import type { GameContext } from '@/core/context';
import { randomSeed } from '@/core/rng';
import { Segmented } from '@/ui/Segmented';
import { useTimer } from '@/ui/useTimer';
import { fmtTime } from '@/ui/format';
import { playSound } from '@/ui/sound';
import { PlayingCard, CardSlot } from '@/cards/PlayingCard';
import { useFlip, bounceCascade, type CascadeHandle } from '@/cards/motion';
import { useCardDrag } from '@/cards/drag';
import type { Card } from '@/cards/types';
import {
  dealGame, dealFromDeck, applyMove, isLegal, autoTarget, findHint, isWon, canDeal, runLength, undoTo, stateKey,
  type SState, type Move, type SuitCount,
} from './engine';
import { TUTORIAL_DECK } from './tutorialDeal';
import './style.css';

interface Saved { v: 1; suits: SuitCount; game?: SState; history?: SState[]; timeMs?: number; hints?: number }
const HISTORY_MAX = 300;
const SUIT_DIFF: Record<SuitCount, string> = { 1: 'one', 2: 'two', 4: 'four' };

function Clock({ running, startMs, msRef }: { running: boolean; startMs: number; msRef: { current: number } }) {
  const t = useTimer(running, startMs);
  msRef.current = t.ms;
  return <span class="sp-stat__v">{fmtTime(t.ms)}</span>;
}

interface Placed { card: Card; x: number; y: number; z: number; up: boolean; pile?: number; n?: number; under?: boolean }

export default function Game({ ctx }: { ctx: GameContext }) {
  const tut = ctx.inTutorial;
  const saved = useMemo(() => (tut ? undefined : ctx.restore<Saved>()), []);
  const resume = saved?.game && !isWon(saved.game) ? saved : undefined;
  const [suits, setSuits] = useState<SuitCount>(tut ? 1 : saved?.suits ?? 1);
  const [game, setGame] = useState<SState>(() => (tut ? dealFromDeck(TUTORIAL_DECK, 0, 1) : resume?.game ?? dealGame(randomSeed(), saved?.suits ?? 1)));
  const [history, setHistory] = useState<SState[]>(resume?.history ?? []);
  const [clockKey, setClockKey] = useState(0);
  const [startMs, setStartMs] = useState(resume?.timeMs ?? 0);
  const [hint, setHintState] = useState<{ ids: string[]; target: number | 'stock' } | null>(null);
  const [box, setBox] = useState({ w: 360, h: 700 });
  const msRef = useRef(0);
  const hints = useRef(resume?.hints ?? 0);
  const boardRef = useRef<HTMLDivElement>(null);
  const wrapRef = useRef<HTMLDivElement>(null);
  const cascade = useRef<CascadeHandle | null>(null);
  const gameRef = useRef(game);
  gameRef.current = game;
  const historyRef = useRef(history);
  historyRef.current = history;
  const finished = useRef(false);
  const flip = useFlip(boardRef);

  const newDeal = (n: SuitCount = suits, seed?: number) => {
    const g = gameRef.current;
    if (!tut && g.moves > 0 && !isWon(g) && !finished.current) {
      ctx.record({ outcome: 'abandon', difficulty: SUIT_DIFF[g.suits], timeMs: Math.round(msRef.current), counters: { abandoned: 1 } });
    }
    cascade.current?.stop();
    finished.current = false;
    const ng = dealGame(seed ?? randomSeed(), n);
    flip.skipNext();
    gameRef.current = ng;
    setGame(ng);
    setHistory([]);
    setHintState(null);
    hints.current = 0;
    setStartMs(0);
    setClockKey((k) => k + 1);
    playSound('card-shuffle');
  };
  useEffect(() => () => cascade.current?.stop(), []);

  // ---- persistence ----
  const persist = (g: SState, h: SState[]) => {
    if (tut) return;
    if (isWon(g)) { ctx.save({ v: 1, suits } satisfies Saved); return; }
    ctx.save({ v: 1, suits, game: g, history: h.slice(-30), timeMs: Math.round(msRef.current), hints: hints.current } satisfies Saved);
  };
  useEffect(() => { persist(game, history); }, [game, suits]);
  useEffect(() => {
    const save = () => persist(gameRef.current, historyRef.current);
    window.addEventListener('pagehide', save);
    const id = setInterval(save, 10000);
    return () => { window.removeEventListener('pagehide', save); clearInterval(id); save(); };
  }, [suits]);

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
  const gap = box.w < 520 ? 3 : 8;
  const cw = Math.max(28, Math.min(92, Math.floor((box.w - 9 * gap) / 10), Math.floor(box.h / 5 / 1.4)));
  const ch = Math.round(cw * 1.4);
  const large = cw < 64;
  const tabY = ch + (box.w < 520 ? 10 : 16);
  const boardW = 10 * cw + 9 * gap;
  const colX = (i: number) => i * (cw + gap);

  const placed: Placed[] = [];
  let boardH = tabY + ch;
  // stock: one little stack per remaining deal, at the right
  const deals = Math.ceil(game.stock.length / 10);
  const dealOff = Math.round(cw * 0.32);
  game.stock.forEach((c, i) => {
    const b = Math.floor(i / 10);
    placed.push({ card: c, x: colX(9) - (deals - 1 - b) * dealOff, y: 0, z: 10 + i, up: false, under: i % 10 !== 9 });
  });
  // completed suits: each run stacked with its King on top, fanned along the left
  const runOff = Math.min(Math.round(cw * 0.55), Math.floor((colX(9) - (deals - 1) * dealOff - cw - gap * 2) / 8));
  game.done.forEach((run, r) => run.forEach((c, k) => placed.push({ card: c, x: r * runOff, y: 0, z: 100 + r * 13 + (12 - k), up: true, under: k !== 0 })));
  const avail = Math.max(ch * 2.5, box.h - tabY);
  game.tab.forEach((p, ti) => {
    let dOff = Math.max(3, Math.round(ch * 0.09));
    let uOff = Math.round(ch * (large ? 0.3 : 0.25));
    const need = () => p.down.length * dOff + Math.max(0, p.up.length - 1) * uOff + ch;
    if (need() > avail && p.up.length > 1) uOff = Math.max(Math.round(ch * 0.15), Math.floor((avail - ch - p.down.length * dOff) / (p.up.length - 1)));
    if (need() > avail) dOff = 2;
    const L = runLength(p);
    let y = tabY;
    p.down.forEach((c, i) => { placed.push({ card: c, x: colX(ti), y, z: 300 + i, up: false }); y += dOff; });
    p.up.forEach((c, i) => {
      const n = p.up.length - i;
      placed.push({ card: c, x: colX(ti), y, z: 300 + p.down.length + i, up: true, pile: ti, n: n <= L ? n : undefined });
      if (i < p.up.length - 1) y += uOff;
    });
    boardH = Math.max(boardH, y + ch);
  });
  const byId = new Map<string, Placed>();
  placed.forEach((p) => byId.set(p.card.id, p));

  // ---- moves ----
  const running = game.moves > 0 && !isWon(game) && !tut;
  const doMove = (m: Move) => {
    const g = gameRef.current;
    if (!isLegal(g, m)) return false;
    const { state: next, completed } = applyMove(g, m);
    setHistory((h) => [...h.slice(-HISTORY_MAX), g]);
    gameRef.current = next;
    setGame(next);
    setHintState(null);
    if (m.t === 'deal') {
      playSound('card-deal');
      if (tut) ctx.emit('deal');
    } else {
      const card = g.tab[m.from].up[g.tab[m.from].up.length - m.n];
      playSound('card-deal');
      if (tut) ctx.emit(`move-${card.rank}`);
    }
    if (completed.length) {
      setTimeout(() => playSound('chime'), 180);
      if (tut) ctx.emit('run');
      else if (!isWon(next)) ctx.say(next.done.length === 1 ? 'A whole suit, King to Ace, gone home. One down, seven to go.' : `${next.done.length} suits home. ${8 - next.done.length} to go. Not that anyone is counting. I am.`, 'cheer');
    }
    if (isWon(next)) win(next);
    return true;
  };

  const win = (g: SState) => {
    if (finished.current) return;
    finished.current = true;
    const timeMs = Math.round(msRef.current);
    playSound('win');
    let cascadeDone: Promise<void> = Promise.resolve();
    const started = new Promise<void>((res) => setTimeout(() => {
      const board = boardRef.current;
      const els: HTMLElement[] = [];
      if (board) {
        const map = new Map<string, HTMLElement>();
        board.querySelectorAll<HTMLElement>('[data-flip-id]').forEach((el) => map.set(el.getAttribute('data-flip-id')!, el));
        for (let k = 0; k < 13; k++) for (const run of g.done) { const el = map.get(run[k].id); if (el) els.push(el); }
      }
      cascade.current = bounceCascade(els, { stagger: 38, trail: 2 });
      cascadeDone = cascade.current.done;
      res();
    }, 450));
    if (tut) { ctx.emit('won'); return; }
    const summary = ctx.record({ outcome: 'win', difficulty: SUIT_DIFF[g.suits], timeMs, score: g.score, counters: { hints: hints.current, undos: g.undos } });
    ctx.save({ v: 1, suits } satisfies Saved);
    const show = () => ctx.showResult({
      title: 'All eight suits home',
      body: `${g.suits} suit${g.suits === 1 ? '' : 's'} in ${fmtTime(timeMs)}. Score ${g.score}. The spider is defeated. It will be back. They always are.`,
      summary,
      pose: 'cheer',
      actions: [
        { label: 'Same deal again', onClick: () => newDeal(g.suits, g.seed) },
        { label: 'New deal', primary: true, onClick: () => newDeal() },
      ],
    });
    void started.then(() => Promise.race([cascadeDone, new Promise((r) => setTimeout(r, 7000))])).then(() => setTimeout(show, 200));
  };

  const undo = () => {
    const h = historyRef.current;
    if (!h.length || finished.current) return;
    const prev = undoTo(h[h.length - 1], gameRef.current);
    setHistory(h.slice(0, -1));
    gameRef.current = prev;
    setGame(prev);
    setHintState(null);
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
  const nope = (el: HTMLElement | null) => { shake(el); playSound('oops'); };

  const tapCard = (id: string, el: HTMLElement | null) => {
    if (drag.justDragged() || finished.current) return;
    const p = byId.get(id);
    if (!p || p.pile == null) return;
    if (!p.n) {
      nope(el);
      if (!tut) ctx.say('Only a run of one suit, in order, moves together. That one is mixed. Like my feelings.', 'think');
      return;
    }
    const to = autoTarget(gameRef.current, p.pile, p.n);
    if (to < 0) return nope(el);
    doMove({ t: 'move', from: p.pile, n: p.n, to });
  };
  const tapStock = () => {
    if (drag.justDragged() || finished.current) return;
    const g = gameRef.current;
    if (!g.stock.length) return;
    if (!canDeal(g)) {
      playSound('oops');
      ctx.say('Every pile needs at least one card before I deal. Rules. I did not make them.', 'think', { important: true });
      return;
    }
    doMove({ t: 'deal' });
  };

  const drag = useCardDrag<{ from: number; n: number }>(boardRef, flip, {
    pick: (el) => {
      if (finished.current) return null;
      const p = byId.get(el.getAttribute('data-flip-id')!);
      if (!p || p.pile == null || !p.n) return null;
      const up = gameRef.current.tab[p.pile].up;
      return { ids: up.slice(up.length - p.n).map((c) => c.id), data: { from: p.pile, n: p.n } };
    },
    drop: (_ids, { from, n }, r) => {
      const g = gameRef.current;
      const board = boardRef.current;
      if (!board) return false;
      const b = board.getBoundingClientRect();
      const cx = r.left - b.left + r.width / 2;
      const cy = r.top - b.top + Math.min(r.height / 2, ch * 0.4);
      const cands = g.tab.map((p, i) => {
        const last = p.up.length ? byId.get(p.up[p.up.length - 1].id) : p.down.length ? byId.get(p.down[p.down.length - 1].id) : null;
        const ty = last ? last.y + ch * 0.45 : tabY + ch / 2;
        const dy = cy > ty ? cy - ty : 0;
        return { i, d: Math.hypot(cx - (colX(i) + cw / 2), Math.max(0, dy - ch * 0.4)) };
      }).sort((a, c) => a.d - c.d);
      for (const c of cands) {
        if (c.d > cw * 1.2) break;
        if (c.i === from) continue;
        const m: Move = { t: 'move', from, n, to: c.i };
        if (isLegal(g, m)) return doMove(m);
      }
      playSound('oops');
      return false;
    },
  });

  // ---- hint ----
  ctx.setHint(() => {
    if (tut) ctx.emit('hint');
    hints.current++;
    const g = gameRef.current;
    const seen = new Set(historyRef.current.map(stateKey));
    const h = findHint(g, seen);
    if (h.move?.t === 'deal') setHintState({ ids: [], target: 'stock' });
    else if (h.move) {
      const up = g.tab[h.move.from].up;
      setHintState({ ids: up.slice(up.length - h.move.n).map((c) => c.id), target: h.move.to });
    }
    return h.text;
  });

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
  const changeSuits = (n: SuitCount) => {
    setSuits(n);
    if (gameRef.current.moves === 0) newDeal(n);
    else ctx.say(`${n} suit${n === 1 ? '' : 's'} from your next deal. Tap New deal when you are ready.`, 'idle');
  };
  useEffect(() => {
    ctx.setToolbar(
      <>
        <span class="sp-opts" data-tut="options">
          <Segmented label="Number of suits" options={[{ id: '1', label: '1 suit' }, { id: '2', label: '2 suits' }, { id: '4', label: '4 suits' }]} value={String(suits) as '1' | '2' | '4'} onChange={(v) => !tut && changeSuits(Number(v) as SuitCount)} />
        </span>
        <span class="sp-opts">
          <button class="btn btn--small" data-tut="undo" onClick={undo} disabled={!history.length || isWon(game)}>Undo</button>
          <button class="btn btn--small btn--primary" onClick={() => !tut && newDeal()} disabled={tut}>New deal</button>
        </span>
      </>,
    );
  }, [suits, history.length, tut, isWon(game)]);
  useEffect(() => () => { ctx.setToolbar(null); ctx.setHint(null); }, []);

  // ---- render ----
  const hl = new Set(hint?.ids ?? []);
  if (hint && typeof hint.target === 'number') {
    const t = game.tab[hint.target].up;
    if (t.length) hl.add(t[t.length - 1].id);
  }
  const sorted = placed.slice().sort((a, b) => (a.card.id < b.card.id ? -1 : 1));
  const stockTop = game.stock[game.stock.length - 1];

  return (
    <div class="spider" ref={wrapRef}>
      <div class="sp-status" data-tut="status">
        <span class="sp-stat"><span class="sp-stat__k">Score</span><span class="sp-stat__v">{game.score}</span></span>
        <span class="sp-stat"><span class="sp-stat__k">Moves</span><span class="sp-stat__v">{game.moves}</span></span>
        <span class="sp-stat"><span class="sp-stat__k">Time</span>{tut ? <span class="sp-stat__v">–</span> : <Clock key={clockKey} running={running} startMs={startMs} msRef={msRef} />}</span>
        <span class="sp-stat"><span class="sp-stat__k">Suits</span><span class="sp-stat__v">{game.done.length}/8</span></span>
      </div>
      <div
        class="sp-board"
        ref={boardRef}
        style={{ width: `${boardW}px`, height: `${boardH + 8}px`, ['--card-w' as string]: `${cw}px` }}
        onPointerDown={drag.onPointerDown}
      >
        <div class="sp-zone" data-tut="foundation" style={{ left: '-3px', top: '-3px', width: `${7 * runOff + cw + 6}px`, height: `${ch + 6}px` }} />
        <div class="sp-zone" data-tut="tableau" style={{ left: '-3px', top: `${tabY - 3}px`, width: `${boardW + 6}px`, height: `${Math.min(boardH - tabY, ch * 2.4) + 6}px` }} />
        {game.done.length === 0 && (
          <div class="sp-slot" style={{ left: '0px', top: '0px' }}><CardSlot label="K" /></div>
        )}
        <div class="sp-slot" style={{ left: `${colX(9)}px`, top: '0px' }} data-tut="stock">
          <CardSlot label="Stock: empty" class={hint?.target === 'stock' ? 'pcard--hl' : ''} />
        </div>
        {game.tab.map((_, i) => (
          <div class="sp-slot" style={{ left: `${colX(i)}px`, top: `${tabY}px` }}><CardSlot /></div>
        ))}
        {sorted.map((p) => {
          const isStockTop = stockTop && p.card.id === stockTop.id;
          const live = p.up && p.pile != null;
          return (
            <PlayingCard
              key={p.card.id}
              card={p.card}
              faceUp={p.up}
              index={large ? 'large' : 'classic'}
              highlight={hl.has(p.card.id) || (!!isStockTop && hint?.target === 'stock')}
              class={`sp-card ${live && p.n ? 'sp-card--live' : ''} ${p.under ? 'sp-card--under' : ''}`}
              style={{ left: `${p.x}px`, top: `${p.y}px`, zIndex: String(p.z) }}
              onClick={live ? (e: MouseEvent) => tapCard(p.card.id, e.currentTarget as HTMLElement) : isStockTop ? tapStock : undefined}
              label={isStockTop ? `Stock: ${deals} deal${deals === 1 ? '' : 's'} left. Tap to deal a row` : undefined}
              data-tut={live ? `card-${p.pile}-${p.card.rank}` : undefined}
            />
          );
        })}
      </div>
      {!tut && <p class="sp-foot">{deals} deal{deals === 1 ? '' : 's'} left. Tap a card to move it and the cards on it, or drag.</p>}
    </div>
  );
}
