import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'preact/hooks';
import type { GameContext } from '@/core/context';
import { Segmented } from '@/ui/Segmented';
import { playSound } from '@/ui/sound';
import { PlayingCard, CardSlot } from '@/cards/PlayingCard';
import { useFlip } from '@/cards/motion';
import { useCardDrag } from '@/cards/drag';
import type { Card } from '@/cards/types';
import {
  dealGame, fromDeck, apply, isLegal, isWon, isStuck, isExposed, drawIndex, wasteIndex, wasteCards, stockCount, cardAt, samePos,
  pyramidLeft, rowOf, PYR, PASSES, type PState, type Move, type Pos,
} from './engine';
import { solve } from './solver';
import { explainMove, greedyMove } from './hints';
import { tutorialDeck } from './tutorialDeal';
import type { PyRequest } from './worker';
import './style.css';

type DealType = 'solvable' | 'random';
type Status = 'solved' | 'impossible' | 'gaveup';
interface Saved { v: 1; dealType: DealType; gameType?: DealType; game?: PState; history?: PState[]; hints?: number; undos?: number }
interface Plan { key: string; status: Status; moves: Move[] }

// ---- solver worker ----
let worker: Worker | null = null;
let reqId = 0;
const pending = new Map<number, (r: { seed?: number; status: Status; moves: Move[] }) => void>();
type PyQuery = { type: 'find'; seed: number } | { type: 'solve'; state: PState };
function ask(q: PyQuery): Promise<{ seed?: number; status: Status; moves: Move[] }> {
  return new Promise((resolve) => {
    const id = ++reqId;
    const fallback = () => {
      if (q.type === 'find') {
        for (let k = 0; k < 20; k++) {
          const r = solve(dealGame(q.seed + k), { maxNodes: 20_000 });
          if (r.status === 'solved') return resolve({ seed: q.seed + k, status: 'solved', moves: r.moves });
        }
        return resolve({ seed: q.seed, status: 'gaveup', moves: [] });
      }
      const r = solve(q.state, { maxNodes: 30_000 });
      resolve({ status: r.status, moves: r.moves });
    };
    try {
      if (!worker) {
        worker = new Worker(new URL('./worker.ts', import.meta.url), { type: 'module' });
        worker.onmessage = (e: MessageEvent<{ id: number; seed?: number; status: Status; moves: Move[] }>) => {
          const cb = pending.get(e.data.id);
          pending.delete(e.data.id);
          cb?.(e.data);
        };
      }
      const t = setTimeout(() => { if (pending.delete(id)) resolve({ seed: q.type === 'find' ? q.seed : undefined, status: 'gaveup', moves: [] }); }, 15000);
      pending.set(id, (r) => { clearTimeout(t); resolve(r); });
      worker.postMessage({ ...q, id } as PyRequest);
    } catch {
      fallback();
    }
  });
}

const posKey = (s: PState) => `${s.pyr.map((c) => (c ? 1 : 0)).join('')}|${s.tgone.map((g) => (g ? 1 : 0)).join('')}|${s.p}|${s.pass}`;
const posId = (s: PState, p: Pos): string | null => {
  if (p.k === 'p') return s.pyr[p.i]?.id ?? null;
  const i = p.k === 'd' ? drawIndex(s) : wasteIndex(s);
  return i >= 0 ? s.talon[i].id : null;
};

interface Placed { card: Card; x: number; y: number; z: number; up: boolean; pos?: Pos; free?: boolean; under?: boolean }

export default function Game({ ctx }: { ctx: GameContext }) {
  const tut = ctx.inTutorial;
  const saved = useMemo(() => (tut ? undefined : ctx.restore<Saved>()), []);
  const live = (g?: PState) => !!g && !isWon(g) && !isStuck(g);
  const [dealType, setDealType] = useState<DealType>(saved?.dealType ?? 'solvable');
  const [game, setGame] = useState<PState | null>(() => (tut ? fromDeck(tutorialDeck(), 0) : live(saved?.game) ? saved!.game! : null));
  const [history, setHistory] = useState<PState[]>(() => (live(saved?.game) ? saved!.history ?? [] : []));
  const [sel, setSel] = useState<Pos | null>(null);
  const [hint, setHintState] = useState<string[]>([]);
  const [box, setBox] = useState({ w: 360, h: 700 });
  const counts = useRef({ hints: saved?.hints ?? 0, undos: saved?.undos ?? 0 });
  const boardRef = useRef<HTMLDivElement>(null);
  const wrapRef = useRef<HTMLDivElement>(null);
  const gameRef = useRef(game);
  gameRef.current = game;
  const historyRef = useRef(history);
  historyRef.current = history;
  const finished = useRef(false);
  const plan = useRef<Plan | null>(null);
  const flip = useFlip(boardRef);

  // ---- deals ----
  const dealSeq = useRef(0);
  const newDeal = async (dt: DealType = dealType, seed?: number) => {
    const g = gameRef.current;
    if (!tut && g && g.moves > 0 && live(g) && !finished.current) {
      ctx.record({ outcome: 'abandon', difficulty: gameType.current, score: g.score, counters: { abandoned: 1 } });
    }
    finished.current = false;
    const my = ++dealSeq.current;
    setGame(null);
    setHistory([]);
    setSel(null);
    setHintState([]);
    plan.current = null;
    counts.current = { hints: 0, undos: 0 };
    let s = seed ?? 1 + Math.floor(Math.random() * 999_999);
    if (seed == null && dt === 'solvable') {
      const r = await ask({ type: 'find', seed: s });
      if (my !== dealSeq.current) return;
      s = r.seed ?? s;
      const ng = dealGame(s);
      if (r.status === 'solved') plan.current = { key: posKey(ng), status: 'solved', moves: r.moves };
    }
    flip.skipNext();
    const ng = dealGame(s);
    gameType.current = dt;
    setGame(ng);
    playSound('card-shuffle');
  };
  /** the kind of deal the current game is (the picker may already be set for the next one) */
  const gameType = useRef<DealType>(saved?.gameType ?? saved?.dealType ?? 'solvable');
  useEffect(() => { if (!game) void newDeal(); }, []);

  // ---- persistence ----
  const persist = () => {
    if (tut) return;
    const g = gameRef.current;
    if (!live(g ?? undefined)) { ctx.save({ v: 1, dealType } satisfies Saved); return; }
    ctx.save({ v: 1, dealType, gameType: gameType.current, game: g!, history: historyRef.current.slice(-80), ...counts.current } satisfies Saved);
  };
  useEffect(() => { persist(); }, [game, dealType]);
  useEffect(() => {
    window.addEventListener('pagehide', persist);
    return () => { window.removeEventListener('pagehide', persist); persist(); };
  }, [dealType]);

  // ---- layout ----
  useLayoutEffect(() => {
    const measure = () => {
      const el = wrapRef.current;
      if (!el) return;
      const top = el.getBoundingClientRect().top + window.scrollY;
      { const w = el.clientWidth, h = Math.max(320, window.innerHeight - top - 140); setBox((b) => (b.w === w && b.h === h ? b : { w, h })); }
    };
    measure();
    const ro = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(measure) : null;
    if (ro && wrapRef.current) ro.observe(wrapRef.current);
    window.addEventListener('resize', measure);
    return () => { ro?.disconnect(); window.removeEventListener('resize', measure); };
  }, []);
  const narrow = box.w < 520;
  const gap = narrow ? 4 : 10;
  const stepF = 0.52; // each row sits this many card heights below the last
  const cw = Math.max(38, Math.min(104, Math.floor((box.w - 6 * gap) / 7), Math.floor(box.h / (1 + 6 * stepF + 0.25) / 1.4)));
  const ch = Math.round(cw * 1.4);
  const large = cw < 64;
  const step = Math.round(ch * stepF);
  const unit = cw + gap;
  const boardW = 7 * cw + 6 * gap;
  const boardH = ch + 6 * step;
  const pyrXY = (i: number) => {
    const r = rowOf(i);
    const j = i - (r * (r + 1)) / 2;
    return { x: Math.round(((6 - r) * unit) / 2 + j * unit), y: r * step };
  };
  const STOCK_X = 0, DRAW_X = unit, WASTE_X = 5 * unit, OUT_X = 6 * unit;

  const placed: Placed[] = [];
  if (game) {
    game.pyr.forEach((c, i) => {
      if (!c) return;
      const { x, y } = pyrXY(i);
      const free = isExposed(game, i);
      placed.push({ card: c, x, y, z: 10 + i, up: true, pos: free ? { k: 'p', i } : undefined, free });
    });
    // stock: cards from p upward; the next one to turn (index p) on top
    for (let i = game.talon.length - 1, k = 0; i >= game.p; i--, k++) {
      const d = Math.min(3, Math.floor(k / 8));
      placed.push({ card: game.talon[i], x: STOCK_X + d, y: -d, z: 50 + k, up: false, under: i > game.p && k % 8 !== 7 });
    }
    const di = drawIndex(game);
    if (di >= 0) placed.push({ card: game.talon[di], x: DRAW_X, y: 0, z: 80, up: true, pos: { k: 'd' }, free: true });
    const w = wasteCards(game);
    w.forEach((c, k) => placed.push({ card: c, x: WASTE_X, y: 0, z: 90 + k, up: true, pos: k === w.length - 1 ? { k: 'w' } : undefined, free: k === w.length - 1, under: k < w.length - 1 }));
    game.out.forEach((c, k) => placed.push({ card: c, x: OUT_X + Math.min(4, Math.floor(k / 10)), y: Math.min(4, Math.floor(k / 10)), z: 120 + k, up: true, under: k < game.out.length - 1 }));
  }
  const byId = new Map<string, Placed>();
  placed.forEach((p) => byId.set(p.card.id, p));

  // ---- moves ----
  const doMove = (m: Move) => {
    const g = gameRef.current;
    if (!g || finished.current || !isLegal(g, m)) return false;
    const next = apply(g, m);
    setHistory((h) => [...h.slice(-400), g]);
    gameRef.current = next;
    setGame(next);
    setSel(null);
    setHintState([]);
    const p = plan.current;
    if (p && p.status === 'solved' && p.key === posKey(g) && p.moves[0] && sameMove(p.moves[0], m)) plan.current = { key: posKey(next), status: 'solved', moves: p.moves.slice(1) };
    else plan.current = null;
    if (m.t === 'pair') {
      playSound(isWon(next) ? 'win' : 'chime');
      if (tut) ctx.emit(!m.b ? 'king' : m.a.k !== 'p' || m.b.k !== 'p' ? 'pair-talon' : 'pair');
    } else {
      playSound('card-flip');
      if (tut) ctx.emit(m.t);
    }
    if (isWon(next)) end(next, true);
    else if (isStuck(next)) end(next, false);
    else if (!tut && m.t === 'recycle') ctx.say(next.pass === PASSES ? 'The last pass. After this, the stock is closed for good.' : `Pass ${next.pass} of ${PASSES}. Round we go again.`, 'idle');
    return true;
  };

  const end = (g: PState, won: boolean) => {
    if (finished.current) return;
    finished.current = true;
    if (tut) { if (won) ctx.emit('won'); return; }
    const dt = gameType.current;
    const summary = ctx.record({
      outcome: won ? 'win' : 'loss', difficulty: dt, score: g.score,
      counters: { pyramidCleared: won ? 1 : 0, cardsLeft: pyramidLeft(g), hints: counts.current.hints, undos: counts.current.undos },
    });
    ctx.save({ v: 1, dealType } satisfies Saved);
    setTimeout(() => ctx.showResult(won ? {
      title: 'The pyramid is down.',
      body: `Score ${g.score}, with ${PASSES - g.pass} redeal${PASSES - g.pass === 1 ? '' : 's'} to spare. Rather like the real ones, it took a while and nobody thanks you.`,
      summary, pose: 'cheer',
      actions: [
        { label: 'Same deal again', onClick: () => void newDeal(dt, g.seed) },
        { label: 'New deal', primary: true, onClick: () => void newDeal() },
      ],
    } : {
      title: 'No more moves.',
      body: `${pyramidLeft(g)} card${pyramidLeft(g) === 1 ? '' : 's'} left in the pyramid. Score ${g.score}. Try the same deal again, or let fate deal anew. It usually does.`,
      summary, pose: 'oops',
      actions: [
        { label: 'Same deal again', onClick: () => void newDeal(dt, g.seed) },
        { label: 'New deal', primary: true, onClick: () => void newDeal() },
      ],
    }), won ? 700 : 400);
  };

  const undo = () => {
    const h = historyRef.current;
    if (!h.length || finished.current) return;
    const prev = h[h.length - 1];
    setHistory(h.slice(0, -1));
    gameRef.current = prev;
    setGame(prev);
    setSel(null);
    setHintState([]);
    plan.current = null;
    counts.current.undos++;
    playSound('tap');
    if (tut) ctx.emit('undo');
  };

  const shake = (id: string) => {
    const el = boardRef.current?.querySelector<HTMLElement>(`[data-flip-id="${id}"]`);
    if (!el) return;
    el.classList.remove('pcard--shake');
    void el.offsetWidth;
    el.classList.add('pcard--shake');
    setTimeout(() => el.classList.remove('pcard--shake'), 360);
  };

  const tapPos = (pos: Pos) => {
    if (drag.justDragged() || finished.current) return;
    const g = gameRef.current;
    if (!g) return;
    const c = cardAt(g, pos);
    if (!c) return;
    if (c.rank === 13) { doMove({ t: 'pair', a: pos }); return; }
    if (!sel) { setSel(pos); playSound('card-flick'); return; }
    if (samePos(sel, pos)) { setSel(null); return; }
    const other = cardAt(g, sel);
    if (other && other.rank + c.rank === 13) { doMove({ t: 'pair', a: sel, b: pos }); return; }
    // not a pair: say why, and select the new card instead
    if (other) {
      shake(c.id);
      playSound('oops');
      ctx.say(`${rankWord(other)} and ${rankWord(c)} make ${other.rank + c.rank}, not 13.`, 'think');
    }
    setSel(pos);
  };
  const tapCovered = (id: string) => {
    if (drag.justDragged()) return;
    shake(id);
    playSound('oops');
    ctx.say('That card is still covered. Clear both cards sitting on it first.', 'think');
  };
  const tapStock = () => {
    if (drag.justDragged() || finished.current) return;
    const g = gameRef.current;
    if (!g) return;
    if (g.p < g.talon.length) doMove({ t: 'draw' });
    else if (isLegal(g, { t: 'recycle' })) doMove({ t: 'recycle' });
    else { playSound('oops'); ctx.say(`No redeals left. ${PASSES} passes is the limit. Rules are rules, sadly.`, 'oops'); }
  };

  // ---- drag one card onto its partner ----
  const drag = useCardDrag<{ pos: Pos }>(boardRef, flip, {
    pick: (el) => {
      if (finished.current) return null;
      const p = byId.get(el.getAttribute('data-flip-id')!);
      return p?.pos ? { ids: [p.card.id], data: { pos: p.pos } } : null;
    },
    drop: (_ids, { pos }, r) => {
      const g = gameRef.current;
      const board = boardRef.current;
      if (!g || !board) return false;
      const b = board.getBoundingClientRect();
      const cx = r.left - b.left + r.width / 2, cy = r.top - b.top + r.height / 2;
      let bestP: Placed | null = null, bestD = Infinity;
      for (const p of placed) {
        if (!p.pos || samePos(p.pos, pos)) continue;
        const d = Math.hypot(cx - (p.x + cw / 2), cy - (p.y + ch / 2));
        if (d < bestD) { bestD = d; bestP = p; }
      }
      const a = cardAt(g, pos);
      if (bestP && bestD < cw * 0.9 && a) {
        const m: Move = { t: 'pair', a: pos, b: bestP.pos };
        if (isLegal(g, m)) return doMove(m);
        ctx.say(`${rankWord(a)} and ${rankWord(bestP.card)} make ${a.rank + bestP.card.rank}, not 13.`, 'think');
      }
      playSound('oops');
      return false;
    },
  });

  // ---- hints ----
  const planFor = (g: PState): Promise<Plan> => {
    const key = posKey(g);
    if (plan.current?.key === key) return Promise.resolve(plan.current);
    return ask({ type: 'solve', state: g }).then((r) => {
      const p: Plan = { key, status: r.status, moves: r.moves };
      if (gameRef.current && posKey(gameRef.current) === key) plan.current = p;
      return p;
    });
  };
  const showMove = (g: PState, m: Move) => {
    if (m.t === 'pair') setHintState([m.a, ...(m.b ? [m.b] : [])].map((p) => posId(g, p)!).filter(Boolean));
    else setHintState(['stock']);
  };
  const hintText = (g: PState, p: Plan): string => {
    if (p.status === 'solved' && p.moves[0]) { showMove(g, p.moves[0]); return explainMove(g, p.moves[0]); }
    const m = greedyMove(g);
    if (m) showMove(g, m);
    const lead = p.status === 'impossible' ? 'I have checked: this pyramid can no longer be cleared. Undo, or carry on for points. ' : '';
    return lead + (m ? explainMove(g, m) : 'Nothing left to do. A familiar feeling.');
  };
  ctx.setHint(() => {
    if (tut) ctx.emit('hint');
    const g = gameRef.current;
    if (!g) return 'Still shuffling. One moment.';
    counts.current.hints++;
    const key = posKey(g);
    if (plan.current?.key === key) return hintText(g, plan.current);
    if (tut) { const m = greedyMove(g); if (m) { showMove(g, m); return explainMove(g, m); } }
    void planFor(g).then((p) => {
      const now = gameRef.current;
      if (now && posKey(now) === key) ctx.say(hintText(now, p), 'think', { important: true });
    });
    return 'Let me look. Pyramids were not built in a day, and neither are hints.';
  });
  useEffect(() => {
    if (!game || finished.current || tut) return;
    const g = game;
    const t = setTimeout(() => { if (gameRef.current === g) void planFor(g); }, 500);
    return () => clearTimeout(t);
  }, [game]);

  // ---- keyboard: D / space turns the stock, U undoes ----
  useEffect(() => {
    const k = (e: KeyboardEvent) => {
      if ((e.target as HTMLElement)?.closest?.('input,textarea')) return;
      if ((e.key === 'z' && (e.ctrlKey || e.metaKey)) || e.key === 'u' || e.key === 'U') { e.preventDefault(); undo(); }
      else if (e.key === 'd' || e.key === 'D') tapStock();
      else if (e.key === 'Escape') setSel(null);
    };
    window.addEventListener('keydown', k);
    return () => window.removeEventListener('keydown', k);
  });

  // ---- toolbar ----
  const changeDealType = (dt: DealType) => {
    setDealType(dt);
    const g = gameRef.current;
    if (!g || g.moves === 0) void newDeal(dt);
    else ctx.say(dt === 'solvable' ? 'Your next deal will be one I have proven can be cleared.' : 'Your next deal will be purely random. Many cannot be cleared. Like gutters.', 'idle');
  };
  useEffect(() => {
    ctx.setToolbar(
      <>
        <span class="py-opts" data-tut="options">
          <Segmented label="Kind of deal" options={[{ id: 'solvable', label: 'Solvable' }, { id: 'random', label: 'Random' }]} value={dealType} onChange={(v) => !tut && changeDealType(v as DealType)} />
        </span>
        <span class="py-opts">
          <button class="btn btn--small" data-tut="undo" onClick={() => undo()} disabled={!history.length || (!!game && !live(game))}>Undo</button>
          <button class="btn btn--small btn--primary" data-tut="newdeal" onClick={() => !tut && void newDeal()} disabled={tut}>New deal</button>
        </span>
      </>,
    );
  }, [dealType, history.length, tut, game && live(game)]);
  useEffect(() => () => { ctx.setToolbar(null); ctx.setHint(null); }, []);

  // ---- render ----
  const hl = new Set(hint);
  const selId = game && sel ? posId(game, sel) : null;
  const sorted = placed.slice().sort((a, b) => (a.card.id < b.card.id ? -1 : 1));
  const stockLeft = game ? stockCount(game) : 0;
  const redealsLeft = game ? PASSES - game.pass : 0;
  const canRecycle = !!game && stockLeft === 0 && isLegal(game, { t: 'recycle' });

  return (
    <div class="pyramid" ref={wrapRef}>
      <div class="py-status" data-tut="status">
        <span class="py-stat"><span class="py-stat__k">Score</span><span class="py-stat__v">{game?.score ?? 0}</span></span>
        <span class="py-stat"><span class="py-stat__k">Left</span><span class="py-stat__v">{game ? pyramidLeft(game) : PYR}</span></span>
        <span class="py-stat" data-tut="passes"><span class="py-stat__k">Pass</span><span class="py-stat__v">{game?.pass ?? 1} of {PASSES}</span></span>
        <span class="py-stat py-stat--deal"><span class="py-stat__k">Deal</span><span class="py-stat__v">{tut ? 'Lesson' : game ? `#${game.seed}` : '…'}</span></span>
      </div>
      <div
        class="py-board"
        ref={boardRef}
        style={{ width: `${boardW}px`, height: `${boardH + 26}px`, ['--card-w' as string]: `${cw}px` }}
        onPointerDown={drag.onPointerDown}
      >
        <div class="py-zone" data-tut="pyramid" style={{ left: `${unit * 1.5 - 4}px`, top: '-4px', width: `${4 * unit - gap + 8}px`, height: `${boardH + 8}px` }} />
        <div class="py-zone" data-tut="bottom" style={{ left: '-4px', top: `${6 * step - 4}px`, width: `${boardW + 8}px`, height: `${ch + 8}px` }} />
        <div class="py-slot" style={{ left: `${STOCK_X}px`, top: '0px' }} data-tut="stock">
          <CardSlot label={canRecycle ? 'Turn the waste back over' : 'Stock'} onClick={tapStock} class={hint.includes('stock') ? 'pcard--hl' : ''} />
          {canRecycle && (
            <svg class="py-recycle" viewBox="0 0 24 24" aria-hidden="true"><path d="M12 5a7 7 0 1 1-6.6 4.7" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" /><path d="M3.5 5.5l2 4.4 4.2-2" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" /></svg>
          )}
          <span class="py-cap">{stockLeft ? `${stockLeft} left` : canRecycle ? `${redealsLeft} redeal${redealsLeft === 1 ? '' : 's'}` : 'empty'}</span>
        </div>
        <div class="py-slot" style={{ left: `${DRAW_X}px`, top: '0px' }} data-tut="draw"><CardSlot /><span class="py-cap">Draw</span></div>
        <div class="py-slot" style={{ left: `${WASTE_X}px`, top: '0px' }} data-tut="waste"><CardSlot /><span class="py-cap">Waste</span></div>
        <div class="py-slot" style={{ left: `${OUT_X}px`, top: '0px' }} data-tut="out"><CardSlot /><span class="py-cap">Pairs</span></div>
        {sorted.map((p) => {
          const isStockTop = !p.up && game && game.p < game.talon.length && p.card.id === game.talon[game.p].id;
          const inPyr = game?.pyr.some((c) => c?.id === p.card.id);
          return (
            <PlayingCard
              key={p.card.id}
              card={p.card}
              faceUp={p.up}
              index={large ? 'large' : 'classic'}
              selected={selId === p.card.id}
              highlight={hl.has(p.card.id)}
              disabled={inPyr && !p.free}
              class={`py-card ${p.pos ? 'py-card--live' : ''} ${p.under ? 'py-card--under' : ''} ${isStockTop && hl.has('stock') ? 'pcard--hl' : ''}`}
              style={{ left: `${p.x}px`, top: `${p.y}px`, zIndex: String(p.z) }}
              onClick={p.pos ? () => tapPos(p.pos!) : isStockTop ? tapStock : inPyr ? () => tapCovered(p.card.id) : undefined}
              label={isStockTop ? `Stock, ${stockLeft} cards. Tap to turn one` : undefined}
              data-tut={`card-${p.card.id}`}
            />
          );
        })}
        {!game && <div class="py-shuffling">{dealType === 'solvable' ? 'Podrick is dealing one he has proven can be cleared…' : 'Podrick is shuffling…'}</div>}
      </div>
      {game && !tut && (
        <p class="py-foot">Tap two uncovered cards that add up to 13. Kings go alone. A=1, J=11, Q=12.</p>
      )}
    </div>
  );
}

function rankWord(c: Card) {
  return c.rank === 1 ? 'An Ace (1)' : c.rank === 11 ? 'A Jack (11)' : c.rank === 12 ? 'A Queen (12)' : `A ${c.rank}`;
}
function sameMove(a: Move, b: Move) {
  if (a.t !== b.t) return false;
  if (a.t !== 'pair' || b.t !== 'pair') return true;
  const eq = (x?: Pos, y?: Pos) => (!x && !y) || (!!x && !!y && samePos(x, y));
  return (eq(a.a, b.a) && eq(a.b, b.b)) || (eq(a.a, b.b) && eq(a.b, b.a));
}
