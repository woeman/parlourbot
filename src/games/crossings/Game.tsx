import { useEffect, useMemo, useRef, useState } from 'preact/hooks';
import type { GameContext } from '@/core/context';
import { activeIdStore, profilesStore } from '@/core/profiles';
import { randomSeed } from '@/core/rng';
import { prefersReducedMotion } from '@/core/settings';
import { BotPicker } from '@/cards/BotPicker';
import { Modal } from '@/ui/Modal';
import { PickPlayers, defaultSeats } from '@/ui/PickPlayers';
import { Segmented } from '@/ui/Segmented';
import { playSound } from '@/ui/sound';
import def from './def';
import {
  BLANK, N, RACK, analysePlay, apply, newGame, sqName, viewFor, winners,
  type CrMove, type CrState, type Placement,
} from './engine';
import type { CrLevel } from './bot';
import { handle, type CrReq, type CrRes } from './brain';
import { Board, BOARD_W, CELL, MARGIN, RackTile } from './Board';
import { TUTORIAL } from './tutorialData';
import './style.css';

// ---------- worker ----------
function makeAsker() {
  let w: Worker | null | undefined;
  let seq = 0;
  const pending = new Map<number, { req: CrReq; res: (r: CrRes) => void; rej: (e: Error) => void }>();
  const local = (req: CrReq) => handle(req);
  return (req: CrReq): Promise<CrRes> =>
    new Promise((res, rej) => {
      if (w === undefined) {
        try {
          w = typeof Worker !== 'undefined' ? new Worker(new URL('./worker.ts', import.meta.url), { type: 'module' }) : null;
          if (w) {
            w.onmessage = (e: MessageEvent<{ id: number; out?: CrRes; error?: string }>) => {
              const p = pending.get(e.data.id);
              pending.delete(e.data.id);
              if (!p) return;
              if (e.data.error) p.rej(new Error(e.data.error));
              else p.res(e.data.out!);
            };
            w.onerror = () => {
              w = null;
              for (const [k, p] of pending) { pending.delete(k); local(p.req).then(p.res, p.rej); }
            };
          }
        } catch {
          w = null;
        }
      }
      if (!w) { local(req).then(res, rej); return; }
      const id = ++seq;
      pending.set(id, { req, res, rej });
      w.postMessage({ id, req });
    });
}
const ask = makeAsker();

// ---------- setup ----------
type Mode = 'bot' | 'local';
interface Setup {
  mode: Mode;
  level: CrLevel;
  /** number of bot opponents, 1..3 */
  opponents: number;
  /** pass and play: 2..4 players */
  players: number;
  seats: (string | null)[];
  names: string[];
  /** hints allowed; the game is then not rated */
  practice: boolean;
  first: 'me' | 'random';
}
const DEFAULT_SETUP: Setup = { mode: 'bot', level: 'lugg', opponents: 1, players: 2, seats: [], names: ['Player 1', 'Player 2'], practice: false, first: 'me' };

interface Saved {
  v: 1;
  setup: Setup;
  /** per seat: a person (true) or a bot (false) */
  human: boolean[];
  names: string[];
  /** profile id per seat in pass and play */
  seats: (string | null)[];
  game: CrState;
  recorded: boolean;
}

const pick = <T,>(a: T[]) => a[Math.floor(Math.random() * a.length)];
const profileName = (id: string | null) => (id ? profilesStore.get().find((p) => p.id === id)?.name : undefined);
const plural = (n: number, w: string) => `${n} ${w}${n === 1 ? '' : 's'}`;

interface Seating { human: boolean[]; names: string[]; seats: (string | null)[] }
function seatFor(su: Setup): Seating {
  if (su.mode === 'local') {
    const n = su.players;
    return { human: Array(n).fill(true), names: Array.from({ length: n }, (_, i) => su.names[i] ?? `Player ${i + 1}`), seats: Array.from({ length: n }, (_, i) => su.seats[i] ?? null) };
  }
  const n = su.opponents + 1;
  const me = su.first === 'me' ? 0 : Math.floor(Math.random() * n);
  const bot = def.bots!.find((b) => b.id === su.level)!;
  const short = bot.name.split(' the ')[0];
  const extra = ['', ' (II)', ' (III)'];
  let k = 0;
  const names = Array.from({ length: n }, (_, i) => (i === me ? 'You' : `${su.opponents > 1 ? short : bot.name}${su.opponents > 1 ? extra[k++] : ''}`));
  return { human: Array.from({ length: n }, (_, i) => i === me), names, seats: Array(n).fill(null) };
}

/** rack drag/selection: index into the current player's rack */
interface Pend extends Placement { idx: number }
interface Drag { from: 'rack' | 'board'; idx: number; sq?: number; x: number; y: number; moved: boolean; letter: string }

export default function Game({ ctx }: { ctx: GameContext }) {
  const tut = ctx.inTutorial;
  const saved = useMemo(() => (tut ? undefined : ctx.restore<Saved>()), []);
  const ok = !!saved && saved.v === 1 && saved.game?.v === 1;
  const [setup, setSetup] = useState<Setup>(ok ? { ...DEFAULT_SETUP, ...saved!.setup } : DEFAULT_SETUP);
  const [seating, setSeating] = useState<Seating>(() => (ok ? { human: saved!.human, names: saved!.names, seats: saved!.seats } : tut ? { human: [true, false], names: ['You', 'Mr Lugg the Coachman'], seats: [null, null] } : seatFor(DEFAULT_SETUP)));
  const [game, setGame] = useState<CrState>(() => {
    if (ok) return saved!.game;
    if (tut) return { ...newGame({ players: 2, bag: TUTORIAL.bag, racks: TUTORIAL.racks, board: TUTORIAL.board }, 1), scores: [0, TUTORIAL.openingScore], last: [], log: [{ seat: 1, kind: 'place', score: TUTORIAL.openingScore, words: ['RAIN'] }] };
    return newGame({ players: seating.human.length }, randomSeed());
  });
  const [pending, setPending] = useState<Pend[]>([]);
  const [sel, setSel] = useState<number | null>(null);
  const [thinking, setThinking] = useState(false);
  const [bad, setBad] = useState<string[]>([]);
  const [checking, setChecking] = useState(false);
  const [ghost, setGhost] = useState<Placement[]>([]);
  const [zoom, setZoom] = useState(false);
  const [cursor, setCursor] = useState<{ sq: number; across: boolean } | null>(null);
  const [blankFor, setBlankFor] = useState<{ idx: number; sq: number } | null>(null);
  const [modal, setModal] = useState<'' | 'setup' | 'exchange' | 'pass' | 'check'>(ok || tut ? '' : 'setup');
  const [handover, setHandover] = useState<number | null>(ok && saved!.setup.mode === 'local' && !saved!.game.over ? saved!.game.turn : null);
  const [drag, setDrag] = useState<Drag | null>(null);
  const [dictReady, setDictReady] = useState(false);
  const recorded = useRef(ok ? saved!.recorded : false);
  const summary = useRef<ReturnType<GameContext['record']> | undefined>(undefined);
  const gameRef = useRef(game);
  gameRef.current = game;
  const token = useRef(0);
  const wrapRef = useRef<HTMLDivElement>(null);
  const still = prefersReducedMotion();

  const { human, names } = seating;
  const local = setup.mode === 'local' && !tut;
  const botLevel = def.bots!.find((b) => b.id === (tut ? 'lugg' : setup.level))!;
  const rated = !tut && !local && !setup.practice;
  const seat = game.turn;
  const humanTurn = !game.over && human[seat];
  /** whose rack is on show: the person to move, or (vs bots) you */
  const viewer = local ? seat : Math.max(0, human.indexOf(true));
  const rack = game.racks[viewer] ?? [];
  const canAct = humanTurn && viewer === seat && !thinking && handover === null;

  const persist = (g: CrState, extra: Partial<Saved> = {}) => {
    if (tut) return;
    ctx.save({ v: 1, setup, human, names, seats: seating.seats, game: g, recorded: recorded.current, ...extra } satisfies Saved);
  };

  // warm the dictionary after the first paint
  useEffect(() => {
    const t = setTimeout(() => ask({ kind: 'load' }).then(() => setDictReady(true), () => ctx.say('The dictionary would not open. Reload the page, if you can bear to.', 'oops', { important: true })), 30);
    return () => clearTimeout(t);
  }, []);

  // ---------- preview ----------
  const placements: Placement[] = pending.map(({ sq, letter, blank }) => ({ sq, letter, ...(blank ? { blank } : {}) }));
  const analysis = useMemo(() => (pending.length ? analysePlay(game.board, placements) : null), [pending, game.board]);
  const pendKey = pending.map((p) => `${p.sq}${p.letter}${p.blank ? '*' : ''}`).join(',');
  useEffect(() => {
    setBad([]);
    if (!analysis?.ok) { setChecking(false); return; }
    setChecking(true);
    let live = true;
    ask({ kind: 'validate', board: game.board, tiles: placements }).then((r) => { if (live) { setBad(r.bad ?? []); setChecking(false); } });
    return () => { live = false; };
  }, [pendKey, game.board]);
  const badSquares = useMemo(() => {
    const s = new Set<number>();
    if (analysis?.ok) for (const w of analysis.words) if (bad.includes(w.word)) for (const q of w.squares) s.add(q);
    return s;
  }, [analysis, bad]);

  // tutorial: tell the script when SOAK is laid out
  useEffect(() => {
    if (!tut) return;
    const want = TUTORIAL.soak.map((t) => `${t.sq}${t.letter}`).sort().join(',');
    if (pending.map((p) => `${p.sq}${p.letter}`).sort().join(',') === want) ctx.emit('soak-ready');
  }, [pendKey]);

  // ---------- placing tiles ----------
  const usedIdx = new Set(pending.map((p) => p.idx));
  const tutAllowed = (idx: number, sq: number): string | null => {
    if (!tut) return null;
    const letter = rack[idx];
    if (game.log.length > 3) return null;
    if (game.log.length === 1) return sq === TUTORIAL.sS && letter === 'S' ? null : 'Put the S on the glowing square just after RAIN.';
    const want = TUTORIAL.soak.find((t) => t.sq === sq);
    if (want && want.letter === letter) return null;
    return 'Spell SOAK downwards: O, then A, then K, under your S.';
  };
  const placeAt = (idx: number, sq: number, letter?: string) => {
    if (!canAct || game.board[sq] || pending.some((p) => p.sq === sq) || usedIdx.has(idx)) return;
    const t = rack[idx];
    const msg = tutAllowed(idx, sq);
    if (msg) { ctx.emit('__tutorial-hint', msg); playSound('oops'); return; }
    if (t === BLANK && !letter) { setBlankFor({ idx, sq }); return; }
    const p: Pend = { idx, sq, letter: t === BLANK ? letter! : t, ...(t === BLANK ? { blank: true } : {}) };
    setPending((ps) => [...ps, p]);
    setSel(null);
    setGhost([]);
    playSound('place');
    ctx.emit(`drop-${sqName(sq)}`);
    if (cursor) setCursor({ ...cursor, sq: nextFree(sq, cursor.across, [...pending, p]) });
  };
  const nextFree = (sq: number, across: boolean, ps: Pend[]) => {
    const step = across ? 1 : N;
    let s = sq + step;
    while (s < N * N && (across ? Math.floor(s / N) === Math.floor(sq / N) : true) && (game.board[s] || ps.some((p) => p.sq === s))) s += step;
    if (s >= N * N || (across && Math.floor(s / N) !== Math.floor(sq / N))) return sq;
    return s;
  };
  const recallOne = (sq: number) => {
    setPending((ps) => ps.filter((p) => p.sq !== sq));
    playSound('tap');
  };
  const recallAll = () => {
    if (!pending.length) return;
    setPending([]);
    setSel(null);
    playSound('tap');
  };
  const shuffleRack = () => {
    if (!canAct) return;
    const g = gameRef.current;
    const r = g.racks[viewer].slice();
    // keep tiles on the board attached to their rack slots: shuffle only free slots
    const free = r.map((_, i) => i).filter((i) => !usedIdx.has(i));
    const letters = free.map((i) => r[i]);
    for (let i = letters.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [letters[i], letters[j]] = [letters[j], letters[i]]; }
    free.forEach((i, k) => { r[i] = letters[k]; });
    setGame({ ...g, racks: g.racks.map((x, i) => (i === viewer ? r : x)) });
    setSel(null);
    playSound('flip');
    ctx.emit('shuffle');
  };
  const moveInRack = (from: number, to: number) => {
    const g = gameRef.current;
    if (from === to) return;
    const r = g.racks[viewer].slice();
    const [t] = r.splice(from, 1);
    r.splice(to, 0, t);
    // remap pending indexes
    const map = (i: number) => { if (i === from) return to; let j = i; if (i > from) j--; if (j >= to) j++; return j; };
    setPending((ps) => ps.map((p) => ({ ...p, idx: map(p.idx) })));
    setGame({ ...g, racks: g.racks.map((x, i) => (i === viewer ? r : x)) });
  };

  // ---------- zoom (phones) ----------
  const cellPx = () => (wrapRef.current ? wrapRef.current.clientWidth / BOARD_W * CELL : 40);
  const small = () => cellPx() < 34;
  const zoomTo = (sq: number) => {
    setZoom(true);
    requestAnimationFrame(() => {
      const w = wrapRef.current;
      if (!w) return;
      const scale = (w.clientWidth * 2) / BOARD_W;
      const cx = (MARGIN + (sq % N) * CELL + CELL / 2) * scale, cy = (MARGIN + Math.floor(sq / N) * CELL + CELL / 2) * scale;
      w.scrollTo({ left: cx - w.clientWidth / 2, top: cy - w.clientHeight / 2, behavior: still ? 'auto' : 'smooth' });
    });
  };

  const onCell = (sq: number, e: PointerEvent) => {
    if (dragRef.current || drag) return;
    if (!zoom && small() && e.pointerType !== 'mouse' && !tut) { zoomTo(sq); return; }
    if (sel !== null) { placeAt(sel, sq); return; }
    if (!canAct || e.pointerType !== 'mouse') return;
    setCursor((c) => (c && c.sq === sq ? { sq, across: !c.across } : { sq, across: c?.across ?? true }));
  };

  // ---------- drag ----------
  // listeners go on synchronously at pointerdown (a quick tap can end before any effect runs);
  // they call into `dropRef`, refreshed every render, so they always see the current state
  const dragRef = useRef<(Drag & { sx: number; sy: number }) | null>(null);
  const dropRef = useRef<(d: Drag & { sx: number; sy: number }, e: PointerEvent) => void>(() => {});
  dropRef.current = (d, e) => {
    const moved = d.moved || Math.hypot(e.clientX - d.sx, e.clientY - d.sy) > 8;
    if (!moved) {
      // a tap
      if (d.from === 'board' && d.sq != null) recallOne(d.sq);
      else if (d.from === 'rack') {
        const pickUp = sel !== d.idx;
        setSel(pickUp ? d.idx : null);
        if (pickUp && rack[d.idx]) ctx.emit(`pick-${rack[d.idx]}`);
        playSound('tap');
      }
      return;
    }
    const el = document.elementFromPoint(e.clientX, e.clientY) as Element | null;
    const cellEl = el?.closest('[data-sq]');
    const slotEl = el?.closest('[data-slot]');
    if (cellEl && !cellEl.getAttribute('data-pending')) {
      const sq = Number(cellEl.getAttribute('data-sq'));
      if (d.from === 'board' && d.sq != null) {
        const p = pending.find((x) => x.sq === d.sq);
        if (p && !game.board[sq]) {
          setPending((ps) => ps.map((x) => (x.sq === d.sq ? { ...x, sq } : x)));
          playSound('place');
          ctx.emit(`drop-${sqName(sq)}`);
        }
      } else placeAt(d.idx, sq);
    } else if (slotEl) {
      const to = Number(slotEl.getAttribute('data-slot'));
      if (d.from === 'board' && d.sq != null) recallOne(d.sq);
      else moveInRack(d.idx, to);
    } else if (d.from === 'board' && d.sq != null) recallOne(d.sq);
  };
  const startDrag = (d: Omit<Drag, 'moved'>, e: PointerEvent) => {
    if (!canAct || dragRef.current) return;
    e.preventDefault();
    const cur = { ...d, moved: false, sx: d.x, sy: d.y };
    dragRef.current = cur;
    setDrag(cur);
    const move = (ev: PointerEvent) => {
      const c = dragRef.current;
      if (!c) return;
      c.x = ev.clientX; c.y = ev.clientY;
      if (!c.moved && Math.hypot(ev.clientX - c.sx, ev.clientY - c.sy) > 8) c.moved = true;
      setDrag({ ...c });
    };
    const stop = () => {
      window.removeEventListener('pointermove', move);
      window.removeEventListener('pointerup', up);
      window.removeEventListener('pointercancel', cancel);
      dragRef.current = null;
      setDrag(null);
    };
    const up = (ev: PointerEvent) => { const c = dragRef.current; stop(); if (c) dropRef.current(c, ev); };
    const cancel = () => stop();
    window.addEventListener('pointermove', move);
    window.addEventListener('pointerup', up);
    window.addEventListener('pointercancel', cancel);
  };
  // ---------- keyboard (desktop typing) ----------
  useEffect(() => {
    const k = (e: KeyboardEvent) => {
      if (modal || blankFor || handover !== null || !canAct) return;
      const tag = (e.target as HTMLElement)?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || e.ctrlKey || e.metaKey || e.altKey) return;
      if (e.key === 'Enter') { e.preventDefault(); submit(); return; }
      if (e.key === 'Escape') { recallAll(); setCursor(null); return; }
      if (!cursor) return;
      const arrows: Record<string, [number, number]> = { ArrowUp: [-1, 0], ArrowDown: [1, 0], ArrowLeft: [0, -1], ArrowRight: [0, 1] };
      if (arrows[e.key]) {
        e.preventDefault();
        const [dr, dc] = arrows[e.key];
        const r = Math.min(N - 1, Math.max(0, Math.floor(cursor.sq / N) + dr)), c = Math.min(N - 1, Math.max(0, (cursor.sq % N) + dc));
        setCursor({ sq: r * N + c, across: dc !== 0 ? true : dr !== 0 ? false : cursor.across });
        return;
      }
      if (e.key === 'Backspace') {
        e.preventDefault();
        const last = pending[pending.length - 1];
        if (last) { recallOne(last.sq); setCursor({ ...cursor, sq: last.sq }); }
        return;
      }
      if (e.key === ' ') { e.preventDefault(); setCursor({ ...cursor, across: !cursor.across }); return; }
      if (/^[a-zA-Z]$/.test(e.key)) {
        const L = e.key.toUpperCase();
        if (game.board[cursor.sq] || pending.some((p) => p.sq === cursor.sq)) return;
        let idx = rack.findIndex((t, i) => t === L && !usedIdx.has(i));
        if (idx >= 0) { placeAt(idx, cursor.sq); return; }
        idx = rack.findIndex((t, i) => t === BLANK && !usedIdx.has(i));
        if (idx >= 0) { placeAt(idx, cursor.sq, L); return; }
        ctx.say(`You have no ${L}. Wishing, sadly, does not make it so.`, 'oops');
      }
    };
    window.addEventListener('keydown', k);
    return () => window.removeEventListener('keydown', k);
  });

  // ---------- turns ----------
  const after = (next: CrState, prev: CrState) => {
    const rec = next.log[next.log.length - 1];
    gameRef.current = next;
    setGame(next);
    setPending([]);
    setSel(null);
    setBad([]);
    setGhost([]);
    persist(next);
    if (rec.kind === 'place') playSound(rec.bingo ? 'chime' : 'place');
    // pass and play: hide the next rack until the next person is ready
    if (local && !next.over && next.turn !== prev.turn) setHandover(next.turn);
  };

  const submit = async () => {
    if (!canAct || !pending.length) return;
    const a = analysePlay(game.board, placements);
    if (!a.ok) { say(a.error!, 'oops'); playSound('oops'); return; }
    const g = gameRef.current;
    const r = await ask({ kind: 'validate', board: g.board, tiles: placements });
    if (gameRef.current !== g) return;
    if (r.bad?.length) {
      setBad(r.bad);
      say(r.bad.length === 1 ? `${r.bad[0]} is not in the dictionary. Nor, I suspect, in any other. Try again.` : `${r.bad.join(' and ')} are not in the dictionary. Try again.`, 'oops');
      playSound('oops');
      return;
    }
    const next = apply(g, { kind: 'place', tiles: placements });
    after(next, g);
    if (a.bingo) say(`All seven tiles: ${a.score} points with the bonus. Somewhere, faintly, a bell rings.`, 'cheer');
    else if (a.score >= 40 && !tut) say(pick([`${a.score} points. Remarkable. I shall make a note nobody will read.`, `${a.score}. Even the dictionary looks impressed.`]), 'cheer');
    ctx.emit('played');
  };

  const say = (t: string, pose: Parameters<GameContext['say']>[1] = 'idle') => {
    if (tut) ctx.emit('__tutorial-hint', t);
    else ctx.say(t, pose, { important: true });
  };

  const doExchange = (tiles: string[]) => {
    const g = gameRef.current;
    if (!canAct || !tiles.length) return;
    const next = apply(g, { kind: 'exchange', tiles });
    after(next, g);
    setModal('');
    playSound('flip');
    say(`${plural(tiles.length, 'tile')} back in the bag. New letters, same weather.`);
  };
  const doPass = () => {
    const g = gameRef.current;
    if (!canAct) return;
    setPending([]);
    const next = apply(g, { kind: 'pass' });
    after(next, g);
    setModal('');
    if (!next.over && next.scoreless >= 4) say(`${plural(next.scoreless, 'scoreless turn')} in a row. At six, the game ends.`, 'think');
  };

  // bots
  useEffect(() => {
    if (game.over || human[game.turn]) { setThinking(false); return; }
    const my = ++token.current;
    setThinking(true);
    const started = Date.now();
    const go = async () => {
      let move: CrMove;
      if (tut && game.log.length === 2) move = { kind: 'place', tiles: TUTORIAL.script[1] };
      else {
        try {
          const res = await ask({ kind: 'move', state: viewFor(game, game.turn), level: tut ? 'lugg' : setup.level, seed: tut ? 7 : randomSeed() });
          move = res.move!;
        } catch {
          move = { kind: 'pass' };
        }
      }
      const wait = Math.max(0, (still ? 300 : 900) - (Date.now() - started));
      setTimeout(() => {
        if (my !== token.current || gameRef.current !== game) return;
        setThinking(false);
        let next: CrState;
        try { next = apply(game, move); } catch { next = apply(game, { kind: 'pass' }); }
        after(next, game);
        const rec = next.log[next.log.length - 1];
        if (rec.bingo && !tut) ctx.say(`${names[rec.seat]} used all seven tiles. ${rec.score} points. I did warn you about the staff.`, 'oops');
        if (tut) ctx.emit('reply');
      }, wait);
    };
    go();
  }, [game, human.join()]);

  // ---------- finished ----------
  useEffect(() => {
    if (!game.over || recorded.current) return;
    recorded.current = true;
    if (!tut) {
      const w = winners(game);
      const outcomeFor = (s: number) => (w.includes(s) ? (w.length > 1 ? 'draw' : 'win') : 'loss') as 'win' | 'draw' | 'loss';
      const stats = ctx.getStats();
      const prevWord = stats.counters?.bestWord ?? 0, prevGame = stats.counters?.bestGame ?? 0;
      const countersFor = (s: number) => {
        const mine = game.log.filter((r) => r.seat === s && r.kind === 'place');
        const bestWord = mine.reduce((a, r) => Math.max(a, r.score), 0);
        const bingos = mine.filter((r) => r.bingo).length;
        // counters only add up, so "best" counters store the improvement
        return { words: mine.length, bingos, bestWord: Math.max(0, bestWord - prevWord), bestGame: Math.max(0, game.scores[s] - prevGame) };
      };
      if (local) {
        const active = activeIdStore.get();
        const mySeat = active ? seating.seats.indexOf(active) : -1;
        if (mySeat >= 0) summary.current = ctx.record({ outcome: outcomeFor(mySeat), difficulty: 'local', score: game.scores[mySeat], counters: countersFor(mySeat) });
        const sc = game.scores;
        for (let i = 0; i < sc.length; i++) for (let j = i + 1; j < sc.length; j++) {
          const a = seating.seats[i], b = seating.seats[j];
          if (a && b && a !== b) ctx.recordHeadToHead({ players: [a, b], winner: sc[i] > sc[j] ? a : sc[j] > sc[i] ? b : 'draw' });
        }
      } else {
        const me = human.indexOf(true);
        const outcome = outcomeFor(me);
        summary.current = ctx.record({
          outcome, difficulty: setup.practice ? 'practice' : setup.level, score: game.scores[me],
          ...(setup.practice ? {} : { opponent: { rating: botLevel.rating, rd: 60 } }),
          counters: { ...countersFor(me), ...(outcome === 'win' ? { wins: 1 } : {}) },
        });
      }
      persist(game, { recorded: true });
    }
    const t = setTimeout(showEnd, still ? 200 : 1000);
    return () => clearTimeout(t);
  }, [game.over]);

  const showEnd = () => {
    const g = gameRef.current;
    if (tut) { ctx.emit('over'); return; }
    const w = winners(g);
    const order = g.scores.map((s, i) => [s, i]).sort((a, b) => b[0] - a[0]);
    const table = order.map(([s, i]) => `${names[i]} ${s}`).join(', ');
    const fin = g.final!;
    const how = fin.out >= 0 ? `${names[fin.out]} went out and collected ${fin.adj[fin.out]} from the other racks.` : 'Six scoreless turns in a row ended it; everyone lost the value of their rack.';
    const me = human.indexOf(true);
    let title: string, body: string, pose: 'cheer' | 'oops' | 'bow';
    if (w.length > 1) { title = 'A shared first place'; body = `${table}. ${how} A tie. Everyone sulks equally.`; pose = 'bow'; }
    else if (local) { title = `${names[w[0]]} wins`; body = `${table}. ${how} Shake hands. Firmly, but not warmly.`; pose = 'cheer'; }
    else if (w[0] === me) { title = `You win, ${g.scores[me]} points`; body = `${table}. ${how} ${pick(['The staff will be unbearable at supper.', 'A triumph. I shall tell the portraits.'])}`; pose = 'cheer'; }
    else { title = `${names[w[0]]} wins`; body = `${table}. ${how} ${pick(['Words failed you. They often do.', 'Defeated by the household staff. Again.'])}`; pose = 'oops'; }
    ctx.showResult({ title, body, summary: summary.current, pose, actions: [{ label: 'Close', onClick: () => {} }, { label: 'Play again', primary: true, onClick: () => setModal('setup') }] });
    playSound(pose === 'cheer' ? 'win' : 'chime');
  };

  // ---------- hint ----------
  useEffect(() => {
    ctx.setHint(() => {
      const g = gameRef.current;
      if (tut) ctx.emit('hint');
      if (g.over) return 'The game is over. New game, if you can face it.';
      if (!human[g.turn]) return `It is ${names[g.turn]}'s turn. We wait. I am very good at waiting.`;
      if (rated) return 'Hints are off in rated games. Tick "Practice" in New game to have them. Honour, and so on.';
      ask({ kind: 'hint', state: viewFor(g, g.turn) }).then((r) => {
        if (gameRef.current !== g || !r.hint) return;
        const h = r.hint;
        if (h.move.kind === 'place') setGhost(h.move.tiles);
        if (tut) ctx.emit('__tutorial-hint', h.text);
        else ctx.say(h.text, 'point', { important: true, timeoutMs: 10000 });
      });
      return null;
    });
    return () => ctx.setHint(null);
  }, [human.join(), names.join(), rated, tut]);

  // ---------- new game ----------
  const start = (su: Setup) => {
    const g0 = gameRef.current;
    if (!recorded.current && !tut && !g0.over && setup.mode === 'bot' && !setup.practice && g0.log.length >= 2) {
      ctx.record({ outcome: 'abandon', difficulty: setup.level, opponent: { rating: botLevel.rating, rd: 60 } });
    }
    token.current++;
    const st = seatFor(su);
    const g = newGame({ players: st.human.length }, randomSeed());
    recorded.current = false;
    summary.current = undefined;
    setSetup(su);
    setSeating(st);
    setGame(g);
    gameRef.current = g;
    setPending([]);
    setSel(null);
    setGhost([]);
    setThinking(false);
    setModal('');
    setCursor(null);
    setHandover(su.mode === 'local' ? 0 : null);
    if (!tut) ctx.save({ v: 1, setup: su, human: st.human, names: st.names, seats: st.seats, game: g, recorded: false } satisfies Saved);
    const bl = def.bots!.find((b) => b.id === su.level)!;
    ctx.say(su.mode === 'local' ? `${st.names[0]} goes first. Pass the device after each turn, racks face down.` : st.human[0] ? `You go first. ${su.opponents > 1 ? `${su.opponents} of the staff sit` : `${bl.name} sits`} opposite, sighing.` : `${st.names[0]} goes first. Do try to look interested.`, 'wave');
  };

  useEffect(() => {
    ctx.setToolbar(
      <div class="crossings-bar">
        <span class="crossings-bar__what">{tut ? 'Lesson' : local ? 'Pass and play' : `vs ${botLevel.name.split(' the ')[0]} (~${botLevel.rating})${setup.practice ? ', practice' : ''}`}</span>
        <button class="btn btn--small" data-tut="check" onClick={() => setModal('check')}>Check word</button>
        <button class="btn btn--small" data-tut="newgame" onClick={() => setModal('setup')}>New game</button>
      </div>,
    );
  }, [setup, tut, local]);

  // ---------- render ----------
  const last = game.log[game.log.length - 1];
  const lastLine = !last ? '' : last.kind === 'pass' ? `${names[last.seat]} passed.` : last.kind === 'exchange' ? `${names[last.seat]} exchanged ${plural(last.count ?? 0, 'tile')}.`
    : `${names[last.seat]} played ${last.words!.join(', ')} for ${last.score}${last.bingo ? ', with the 50 bonus' : ''}.`;
  const status = game.over ? 'Game over.' : thinking ? `${names[seat]} is thinking…` : handover !== null ? `Pass the device to ${names[handover]}.` : humanTurn ? (local ? `${names[seat]} to play.` : 'Your turn.') : '';
  const preview = !pending.length ? null : !analysis!.ok ? <span class="crossings-preview__err">{analysis!.error}</span> : (
    <>
      {analysis!.words.map((w) => <span class={`crossings-word ${bad.includes(w.word) ? 'is-bad' : ''}`}>{w.word} <small>{w.score}</small></span>)}
      {analysis!.bingo && <span class="crossings-word is-bonus">all seven <small>+50</small></span>}
      <strong class="crossings-preview__total">{checking ? '…' : bad.length ? 'not a word' : `${analysis!.score} points`}</strong>
    </>
  );
  const exchangeOk = game.bag.length >= RACK;
  const dragLetter = drag?.moved ? drag.letter : null;

  return (
    <div class={`crossings ${zoom ? 'is-zoomed' : ''}`}>
      <div class="crossings-main">
        <div class="crossings-boardbox">
          <div class="crossings-boardwrap" ref={wrapRef} data-tut="board">
            <div class="crossings-boardinner">
              <Board board={game.board} pending={placements} last={game.last} ghost={ghost} cursor={canAct ? cursor : null} badSquares={badSquares}
                onCell={onCell} still={still} moveNo={game.log.length}
                onPendingDown={(sq, e) => { const p = pending.find((x) => x.sq === sq); if (p) startDrag({ from: 'board', idx: p.idx, sq, x: e.clientX, y: e.clientY, letter: p.letter }, e); }} />
            </div>
          </div>
        </div>
      </div>
      <div class="crossings-side">
        <div class="crossings-plates" data-tut="plates">
          {game.scores.map((s, i) => (
            <div class={`crossings-plate ${!game.over && game.turn === i ? 'is-active' : ''}`} aria-current={!game.over && game.turn === i ? 'true' : undefined}>
              <strong>{names[i]}</strong>
              <span class="crossings-plate__score">{s}</span>
              {game.final && <small>{game.final.adj[i] >= 0 ? '+' : ''}{game.final.adj[i]} at the end</small>}
            </div>
          ))}
          <div class="crossings-bag" data-tut="bag" title="Tiles left in the bag">
            <svg viewBox="0 0 32 32" aria-hidden="true"><path d="M9 11c-3 4-4 9-2 13 2 4 16 4 18 0 2-4 1-9-2-13z" fill="#5c4630" stroke="#2a1d12" stroke-width="1.2" /><path d="M10 11c2-2 10-2 12 0M12 8l2 3M20 8l-2 3" fill="none" stroke="#bba066" stroke-width="1.3" /></svg>
            <span><strong>{game.bag.length}</strong> in the bag</span>
          </div>
          {/* lives beside the bag, never over the board, so it cannot hide a square or a tile */}
          <button class="crossings-zoom btn btn--small" data-tut="zoom" aria-pressed={zoom} onClick={() => (zoom ? setZoom(false) : zoomTo(cursor?.sq ?? pending[0]?.sq ?? 112))}
            aria-label={zoom ? 'Zoom out' : 'Zoom in'}>
            <svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="10" cy="10" r="6.2" fill="none" stroke="currentColor" stroke-width="2.2" /><path d="M14.6 14.6 20 20" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" /><path d={zoom ? 'M7 10h6' : 'M7 10h6M10 7v6'} stroke="currentColor" stroke-width="2" stroke-linecap="round" /></svg>
            <span class="crossings-zoom__t">{zoom ? 'Whole board' : 'Zoom in'}</span>
          </button>
        </div>
        <p class="crossings-status" aria-live="polite" data-tut="status">{status} {lastLine && <span class="crossings-status__last">{lastLine}</span>}</p>
        <div class="crossings-preview" data-tut="preview" aria-live="polite">{preview ?? <span class="crossings-preview__idle">{canAct ? (small() && !zoom ? 'Tap a tile, then tap the board to zoom in and place it.' : 'Tap a tile, then a square. Or drag it.') : dictReady ? '' : 'Opening the dictionary…'}</span>}</div>
        {handover !== null && !game.over ? (
          <div class="crossings-handover">
            <p>Pass the device to <strong>{names[handover]}</strong>. Everyone else, avert your eyes.</p>
            <button class="btn btn--primary" onClick={() => setHandover(null)}>I am {names[handover]}: show my tiles</button>
          </div>
        ) : (
          <div class="crossings-rack" data-tut="rack" role="group" aria-label="Your tiles">
            {Array.from({ length: RACK }, (_, i) => {
              const t = rack[i];
              const used = usedIdx.has(i);
              return (
                <div class="crossings-slot" data-slot={i}>
                  {t && !used && (
                    <button type="button" class={`crossings-rbtn ${sel === i ? 'is-sel' : ''} ${drag?.moved && drag.from === 'rack' && drag.idx === i ? 'is-dragging' : ''}`}
                      data-tut={`rack-${t}`} aria-label={t === BLANK ? 'Blank tile' : `${t}, ${t}`} aria-pressed={sel === i} disabled={!canAct}
                      onPointerDown={(e) => startDrag({ from: 'rack', idx: i, x: e.clientX, y: e.clientY, letter: t === BLANK ? '' : t }, e as unknown as PointerEvent)}
                      onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); e.stopPropagation(); setSel((s) => (s === i ? null : i)); } }}>
                      <RackTile t={t} />
                    </button>
                  )}
                </div>
              );
            })}
          </div>
        )}
        <div class="crossings-actions" data-tut="actions">
          <button class="btn btn--small" data-tut="shuffle" onClick={shuffleRack} disabled={!canAct}>Shuffle</button>
          <button class="btn btn--small" data-tut="recall" onClick={recallAll} disabled={!canAct || !pending.length}>Recall</button>
          <button class="btn btn--small" data-tut="exchange" onClick={() => setModal('exchange')} disabled={!canAct || !exchangeOk || tut} title={exchangeOk ? 'Swap tiles with the bag' : 'Needs seven or more tiles in the bag'}>Exchange</button>
          <button class="btn btn--small" data-tut="pass" onClick={() => setModal('pass')} disabled={!canAct || tut}>Pass</button>
          <button class="btn btn--small btn--primary crossings-play" data-tut="play" onClick={submit} disabled={!canAct || !pending.length || !analysis?.ok || bad.length > 0}>Play</button>
        </div>
        <details class="crossings-log">
          <summary>Moves so far ({game.log.length})</summary>
          <ol>{game.log.slice().reverse().slice(0, 40).map((r) => <li>{names[r.seat]}: {r.kind === 'place' ? `${r.words!.join(', ')} ${r.score}${r.bingo ? ' (all seven)' : ''}` : r.kind === 'exchange' ? `exchanged ${r.count}` : 'passed'}</li>)}</ol>
        </details>
      </div>

      {dragLetter !== null && drag && (
        <div class="crossings-dragghost" style={{ left: `${drag.x}px`, top: `${drag.y}px` }} aria-hidden="true"><RackTile t={dragLetter || BLANK} /></div>
      )}

      {blankFor && (
        <Modal onClose={() => setBlankFor(null)} label="Choose a letter for the blank">
          <h2>The blank tile</h2>
          <p class="muted">Choose the letter it stands for. It scores nothing, but keeps that letter for the rest of the game.</p>
          <div class="crossings-letters">
            {[...'ABCDEFGHIJKLMNOPQRSTUVWXYZ'].map((L) => (
              <button class="crossings-letterbtn" onClick={() => { const b = blankFor; setBlankFor(null); placeAt(b.idx, b.sq, L); }}>{L}</button>
            ))}
          </div>
          <div class="modal__actions"><button class="btn" onClick={() => setBlankFor(null)}>Cancel</button></div>
        </Modal>
      )}
      {modal === 'exchange' && <ExchangeDialog rack={rack} onClose={() => setModal('')} onExchange={doExchange} />}
      {modal === 'pass' && (
        <Modal onClose={() => setModal('')} label="Pass">
          <h2>Pass this turn?</h2>
          <p>You score nothing this turn and keep your tiles. Six scoreless turns in a row end the game.</p>
          <div class="modal__actions"><button class="btn" onClick={() => setModal('')}>Cancel</button><button class="btn btn--primary" onClick={doPass}>Pass</button></div>
        </Modal>
      )}
      {modal === 'check' && <CheckDialog onClose={() => setModal('')} />}
      {modal === 'setup' && (
        <SetupDialog initial={setup} inProgress={!game.over && rated && game.log.length >= 2} onClose={() => setModal('')} onStart={start} />
      )}
    </div>
  );
}

function ExchangeDialog({ rack, onClose, onExchange }: { rack: string[]; onClose: () => void; onExchange: (t: string[]) => void }) {
  const [on, setOn] = useState<boolean[]>(rack.map(() => false));
  const chosen = rack.filter((_, i) => on[i]);
  return (
    <Modal onClose={onClose} label="Exchange tiles">
      <h2>Exchange tiles</h2>
      <p class="muted">Pick the tiles to put back. You draw the same number, and score nothing this turn.</p>
      <div class="crossings-exrack">
        {rack.map((t, i) => (
          <button type="button" class={`crossings-rbtn ${on[i] ? 'is-sel' : ''}`} aria-pressed={on[i]} aria-label={t === BLANK ? 'Blank' : t}
            onClick={() => setOn((o) => o.map((x, j) => (j === i ? !x : x)))}><RackTile t={t} /></button>
        ))}
      </div>
      <div class="modal__actions">
        <button class="btn" onClick={() => setOn(rack.map(() => true))}>All</button>
        <button class="btn" onClick={onClose}>Cancel</button>
        <button class="btn btn--primary" disabled={!chosen.length} onClick={() => onExchange(chosen)}>Exchange {chosen.length || ''}</button>
      </div>
    </Modal>
  );
}

function CheckDialog({ onClose }: { onClose: () => void }) {
  const [word, setWord] = useState('');
  const [res, setRes] = useState<{ word: string; ok: boolean } | null>(null);
  const check = async (e?: Event) => {
    e?.preventDefault();
    const w = word.trim().toUpperCase().replace(/[^A-Z]/g, '');
    if (!w) return;
    const r = await ask({ kind: 'check', words: [w] });
    setRes({ word: w, ok: !!r.valid?.[0] });
  };
  return (
    <Modal onClose={onClose} label="Check a word">
      <h2>Check a word</h2>
      <p class="muted">Is it in the dictionary? Two to fifteen letters.</p>
      <form class="crossings-checkform" onSubmit={check}>
        <input class="crossings-input" value={word} maxLength={15} autoFocus autoCapitalize="characters" autoComplete="off" spellcheck={false}
          aria-label="Word to check" onInput={(e) => { setWord((e.target as HTMLInputElement).value); setRes(null); }} />
        <button class="btn btn--primary" type="submit">Check</button>
      </form>
      {res && (
        <p class={`crossings-checkres ${res.ok ? 'is-ok' : 'is-bad'}`} aria-live="polite">
          {res.ok ? `Yes: ${res.word} is a word. Use it wisely, or at all.` : `No: ${res.word} is not in the dictionary. A pity. It sounded so sure of itself.`}
        </p>
      )}
      <div class="modal__actions"><button class="btn" onClick={onClose}>Close</button></div>
    </Modal>
  );
}

function SetupDialog({ initial, onStart, onClose, inProgress }: { initial: Setup; onStart: (s: Setup) => void; onClose: () => void; inProgress: boolean }) {
  const [d, setD] = useState<Setup>(() => ({ ...initial, seats: initial.seats.length ? initial.seats : defaultSeats(initial.players) }));
  const set = (p: Partial<Setup>) => setD((o) => ({ ...o, ...p }));
  const setPlayers = (n: number) => {
    const seats = Array.from({ length: n }, (_, i) => d.seats[i] ?? defaultSeats(n)[i] ?? null);
    set({ players: n, seats, names: seats.map((s, i) => profileName(s) ?? d.names[i] ?? `Player ${i + 1}`) });
  };
  return (
    <Modal onClose={onClose} label="New game of Crossings">
      <h2>New game of Crossings</h2>
      <div class="crossings-setup">
        <div class="crossings-setup__row">
          <span class="crossings-setup__label">Opponents</span>
          <Segmented label="Opponents" value={d.mode} onChange={(mode) => set({ mode })} options={[{ id: 'bot', label: 'The household staff' }, { id: 'local', label: 'Pass and play' }]} />
        </div>
        {d.mode === 'bot' ? (
          <>
            <BotPicker bots={def.bots!} value={d.level} onChange={(level) => set({ level: level as CrLevel })} />
            <div class="crossings-setup__row">
              <span class="crossings-setup__label">How many</span>
              <Segmented label="How many opponents" value={String(d.opponents)} onChange={(v) => set({ opponents: Number(v) })} options={[{ id: '1', label: 'One' }, { id: '2', label: 'Two' }, { id: '3', label: 'Three' }]} />
            </div>
            <div class="crossings-setup__row">
              <span class="crossings-setup__label">First turn</span>
              <Segmented label="First turn" value={d.first} onChange={(first) => set({ first })} options={[{ id: 'me', label: 'Me' }, { id: 'random', label: 'Draw lots' }]} />
            </div>
            <label class="crossings-check">
              <input type="checkbox" checked={d.practice} onChange={(e) => set({ practice: (e.target as HTMLInputElement).checked })} />
              Practice: allow hints (the game is not rated)
            </label>
            {inProgress && <p class="crossings-setup__note">Leaving a rated game unfinished counts as a loss.</p>}
          </>
        ) : (
          <>
            <div class="crossings-setup__row">
              <span class="crossings-setup__label">Players</span>
              <Segmented label="Players" value={String(d.players)} onChange={(v) => setPlayers(Number(v))} options={[{ id: '2', label: 'Two' }, { id: '3', label: 'Three' }, { id: '4', label: 'Four' }]} />
            </div>
            <PickPlayers seats={d.seats.slice(0, d.players)} labels={Array.from({ length: d.players }, (_, i) => `Player ${i + 1}`)} label="Who is playing? (for the family ledger)"
              onChange={(next) => set({ seats: next, names: next.map((s, i) => profileName(s) ?? `Player ${i + 1}`) })} />
            <p class="crossings-setup__note">One device, passed round. Racks are hidden between turns. Hints are allowed; results go in the family ledger.</p>
          </>
        )}
      </div>
      <div class="modal__actions">
        <button class="btn" onClick={onClose}>Cancel</button>
        <button class="btn btn--primary" onClick={() => onStart({ ...d, names: d.mode === 'local' ? Array.from({ length: d.players }, (_, i) => profileName(d.seats[i] ?? null) ?? `Player ${i + 1}`) : d.names })}>Start</button>
      </div>
    </Modal>
  );
}

