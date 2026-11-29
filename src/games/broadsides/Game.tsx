import { useEffect, useMemo, useRef, useState } from 'preact/hooks';
import type { GameContext } from '@/core/context';
import { BotPicker } from '@/cards/BotPicker';
import { mulberry32, randomSeed } from '@/core/rng';
import { prefersReducedMotion } from '@/core/settings';
import { playSound } from '@/ui/sound';
import { Modal } from '@/ui/Modal';
import { Segmented } from '@/ui/Segmented';
import def from './def';
import {
  FLEET, SIZE, apply, cellName, check, fits, fleetError, init, parseCell, placementError, randomFleet, shipAt, toMove, viewFor,
  type BsState, type Dir, type ShipPlace,
} from './engine';
import { chooseMove, density, type BsLevel } from './bot';
import { Chart, ShipGlyph, cellFromPoint, type DrawShip } from './Chart';
import { TUT_DRAFT, TUT_ENEMY } from './tutorial';
import './style.css';

interface Setup {
  mode: 'bot' | 'local';
  level: BsLevel;
  noTouch: boolean;
  fireAgain: boolean;
}
const DEFAULT_SETUP: Setup = { mode: 'bot', level: 'beginner', noTouch: false, fireAgain: false };

interface Saved {
  v: 1;
  setup: Setup;
  game: BsState;
  recorded: boolean;
  draft: (ShipPlace | null)[];
  viewer: number;
  curtain: number | null;
}

type TutStage = 'place' | 'miss' | 'hit' | 'free';
const pick = <T,>(a: T[]) => a[Math.floor(Math.random() * a.length)];
const emptyDraft = () => FLEET.map(() => null) as (ShipPlace | null)[];

export default function Game({ ctx }: { ctx: GameContext }) {
  const tut = ctx.inTutorial;
  const saved = useMemo(() => (tut ? undefined : ctx.restore<Saved>()), []);
  const [setup, setSetup] = useState<Setup>(saved?.setup ?? DEFAULT_SETUP);
  const [game, setGame] = useState<BsState>(() => (saved?.game?.v === 1 ? saved.game : init({ noTouch: DEFAULT_SETUP.noTouch, fireAgain: DEFAULT_SETUP.fireAgain })));
  const [draft, setDraft] = useState<(ShipPlace | null)[]>(() => (tut ? TUT_DRAFT.slice() : saved?.draft ?? emptyDraft()));
  const [sel, setSel] = useState<number | null>(null);
  const [orient, setOrient] = useState<Dir>('h');
  const [preview, setPreview] = useState<{ place: ShipPlace; len: number; ok: boolean } | null>(null);
  const [viewer, setViewer] = useState(saved?.viewer ?? 0);
  const [curtain, setCurtain] = useState<number | null>(() => {
    if (!saved) return null;
    // never reopen on the wrong player's charts: if the app closed mid-handover, show the hand-over card again
    if (saved.setup.mode === 'local' && saved.curtain == null && saved.game.phase === 'play' && saved.game.turn !== saved.viewer) return saved.game.turn;
    return saved.curtain ?? null;
  });
  const [busy, setBusy] = useState(false);
  const [fresh, setFresh] = useState<{ seat: number; cell: number } | null>(null);
  const [signal, setSignal] = useState('');
  const [glow, setGlow] = useState<number[]>([]);
  const [heat, setHeat] = useState<number[] | null>(null);
  const [showSetup, setShowSetup] = useState(false);
  const [draftSetup, setDraftSetup] = useState<Setup>(setup);
  const [confirmNew, setConfirmNew] = useState(false);
  const [tutStage, setTutStage] = useState<TutStage>('place');
  const recorded = useRef(saved?.recorded ?? false);
  const summary = useRef<ReturnType<GameContext['record']> | undefined>(undefined);
  const botRng = useRef(mulberry32(tut ? 77 : randomSeed()));
  const gameRef = useRef(game);
  gameRef.current = game;
  const ownWrap = useRef<HTMLDivElement>(null);
  const still = prefersReducedMotion();
  const local = setup.mode === 'local' && !tut;
  const bot = def.bots!.find((b) => b.id === setup.level)!;
  const names = local ? ['Player 1', 'Player 2'] : ['You', bot.name];
  const me = local ? viewer : 0;
  const foe = 1 - me;
  const view = viewFor(game, me);
  const placing = game.phase === 'place' && toMove(game) === me && curtain === null;

  // ---------- persistence ----------
  const persist = (g: BsState, extra: Partial<Saved> = {}) => {
    if (tut) return;
    ctx.save({ v: 1, setup, game: g, recorded: recorded.current, draft, viewer, curtain, ...extra } satisfies Saved);
  };
  useEffect(() => { if (game.phase === 'place') persist(game); }, [draft]);

  // ---------- result, once ----------
  useEffect(() => {
    if (game.phase !== 'over' || recorded.current || tut) return;
    recorded.current = true;
    const shots0 = game.shots[0].filter(Boolean).length;
    const hits0 = game.shots[0].filter((v) => v === 2).length;
    summary.current = ctx.record({
      outcome: game.winner === 0 ? 'win' : 'loss',
      difficulty: local ? 'local' : setup.level,
      opponent: local ? undefined : { rating: bot.rating, rd: 60 },
      score: game.winner === 0 ? 100 - shots0 : undefined,
      counters: { shots: shots0, hits: hits0, shipsSunk: game.sunk[1].length },
    });
    persist(game, { recorded: true, curtain: null });
    setCurtain(null);
    const won = local ? true : game.winner === 0;
    setTimeout(() => {
      playSound(won ? 'win' : 'oops');
      ctx.showResult({
        title: local ? `${names[game.winner]} wins` : won ? 'Victory at sea' : `${bot.name} sinks your fleet`,
        body: local
          ? `${names[game.winner]} sank the whole enemy fleet in ${game.shots[game.winner].filter(Boolean).length} shots. The other admiral may weep now.`
          : won ? `Their whole fleet sunk in ${shots0} shots, ${Math.round((hits0 / Math.max(1, shots0)) * 100)}% on target. I shall ring for a modest cake.` : `All five of your ships are at the bottom. Their hidden ships are now shown. Small comfort.`,
        summary: summary.current,
        pose: won ? 'cheer' : 'oops',
        actions: [{ label: 'Look at the charts', onClick: () => {} }, { label: 'New battle', primary: true, onClick: () => { setDraftSetup(setup); setShowSetup(true); } }],
      });
    }, still ? 200 : 900);
  }, [game.phase]);

  // ---------- firing ----------
  const fire = (seat: number, cell: number): BsState | null => {
    const g = gameRef.current;
    if (check(g, { t: 'fire', cell })) return null;
    const next = apply(g, { t: 'fire', cell });
    const e = next.log[next.log.length - 1];
    setGame(next);
    gameRef.current = next;
    setFresh({ seat: 1 - seat, cell });
    setGlow([]);
    setHeat(null);
    playSound(e.res === 'miss' ? 'flip' : e.res === 'sunk' ? 'chime' : 'piece-capture');
    const shipName = e.ship != null ? FLEET[e.ship].name : '';
    const mine = local ? true : seat === 0;
    let line: string;
    if (mine) {
      line = e.res === 'miss' ? `${cellName(cell)}: a miss. Only fish.` : e.res === 'hit' ? `${cellName(cell)}: a hit!` : `${cellName(cell)}: you sank the ${shipName}!`;
    } else {
      line = e.res === 'miss' ? `${names[seat]} fires at ${cellName(cell)}: a miss.` : e.res === 'hit' ? `${names[seat]} fires at ${cellName(cell)}: a hit on your ${shipName}.` : `${names[seat]} sinks your ${shipName}.`;
    }
    setSignal(line);
    if (!tut && e.res === 'sunk' && next.phase !== 'over') {
      ctx.say(mine ? pick([`The ${shipName} goes down. Hats off. Briefly.`, `Sunk! The ${shipName} joins the fish.`, `The ${shipName} is no more. I shall write to its owners.`]) : pick([`Your ${shipName} has sunk. I have lowered the flag.`, `Down goes your ${shipName}. The sea is unsentimental.`]), mine ? 'cheer' : 'oops');
    }
    if (!tut && e.res === 'hit' && mine && Math.random() < 0.25) ctx.say(pick(['A hit. Ships are straight; follow the line.', 'Hit! Now try the squares beside it.']), 'point');
    persist(next);
    return next;
  };

  // ---------- the bot ----------
  useEffect(() => {
    if (local || game.phase !== 'play' || game.turn !== 1) return;
    const id = setTimeout(() => {
      const g = gameRef.current;
      if (g.phase !== 'play' || g.turn !== 1) return;
      const m = chooseMove(viewFor(g, 1), 1, tut ? 'beginner' : setup.level, botRng.current);
      if (m.t === 'fire') fire(1, m.cell);
    }, still ? 350 : 850);
    return () => clearTimeout(id);
  }, [game, local]);

  // ---------- human shot ----------
  const onFire = (cell: number) => {
    const g = gameRef.current;
    if (g.phase !== 'play' || busy || curtain !== null || g.turn !== me) return;
    if (tut && tutStage !== 'free') {
      const want = tutStage === 'miss' ? 'B2' : 'E5';
      if (cellName(cell) !== want) { ctx.emit('__tutorial-hint', `Fire at the glowing square, ${want}.`); playSound('oops'); return; }
    }
    if (g.shots[me][cell]) { setSignal('Already fired there. The sea does not forget.'); playSound('oops'); return; }
    const next = fire(me, cell);
    if (!next) return;
    const e = next.log[next.log.length - 1];
    if (tut) {
      if (tutStage === 'miss') { setTutStage('hit'); ctx.emit('bs-miss'); }
      else if (tutStage === 'hit') { setTutStage('free'); ctx.emit('bs-hit'); }
      if (e.res === 'sunk') ctx.emit('bs-sunk');
    }
    if (local && next.phase === 'play' && next.turn !== me) {
      setBusy(true);
      setTimeout(() => {
        setBusy(false);
        setCurtain(next.turn);
        persist(gameRef.current, { curtain: next.turn });
      }, still ? 700 : 1500);
    }
  };

  // ---------- placement ----------
  const placeShip = (idx: number, place: ShipPlace): boolean => {
    const err = placementError(draft, idx, place, game.opts.noTouch);
    if (err) {
      setSignal(err);
      if (tut) ctx.emit('__tutorial-hint', err);
      playSound('oops');
      return false;
    }
    const d = draft.slice();
    d[idx] = place;
    setDraft(d);
    setSignal('');
    playSound('place');
    if (tut && idx === 4) ctx.emit('bs-placed');
    return true;
  };
  const clampTo = (r: number, c: number, dir: Dir, len: number): ShipPlace => ({
    dir, r: Math.max(0, Math.min(r, dir === 'v' ? SIZE - len : SIZE - 1)), c: Math.max(0, Math.min(c, dir === 'h' ? SIZE - len : SIZE - 1)),
  });
  const rotate = () => {
    if (sel == null) { setOrient((o) => (o === 'h' ? 'v' : 'h')); setSignal('Ships will now go ' + (orient === 'h' ? 'down.' : 'across.')); return; }
    const cur = draft[sel];
    const len = FLEET[sel].len;
    const dir: Dir = (cur?.dir ?? orient) === 'h' ? 'v' : 'h';
    setOrient(dir);
    if (!cur) { setSignal(`The ${FLEET[sel].name} will go ${dir === 'h' ? 'across' : 'down'}.`); if (tut) ctx.emit('bs-rotate'); return; }
    // try in place, then nudged, so a turn near the edge still works
    const tries = [clampTo(cur.r, cur.c, dir, len)];
    for (let k = 1; k < len; k++) tries.push(clampTo(cur.r - (dir === 'v' ? k : 0), cur.c - (dir === 'h' ? k : 0), dir, len));
    const ok = tries.find((t) => fits(t, len) && !placementError(draft, sel, t, game.opts.noTouch));
    if (!ok) { setSignal('No room to turn it there. Move it first.'); playSound('oops'); return; }
    const d = draft.slice();
    d[sel] = ok;
    setDraft(d);
    playSound('tap');
    if (tut) ctx.emit('bs-rotate');
  };
  const autoPlace = () => {
    if (tut) { ctx.emit('__tutorial-hint', 'Not in the lesson: place the Cutter yourself.'); return; }
    setDraft(randomFleet(mulberry32(randomSeed()), game.opts.noTouch));
    setSel(null);
    playSound('flip');
    setSignal('A random fleet. The hardest kind to guess.');
  };
  const ready = () => {
    const err = fleetError(draft, game.opts.noTouch);
    if (err) { setSignal(err); playSound('oops'); return; }
    let g = apply(gameRef.current, { t: 'place', ships: draft as ShipPlace[] });
    const placedBy = me;
    if (!local) g = apply(g, { t: 'place', ships: tut ? TUT_ENEMY : randomFleet(botRng.current, g.opts.noTouch, setup.level === 'expert') });
    setGame(g);
    gameRef.current = g;
    setSel(null);
    setPreview(null);
    playSound('chime');
    if (tut) { setTutStage('miss'); ctx.emit('bs-ready'); setSignal('Fire when ready.'); return; }
    if (local) {
      const nextSeat = g.phase === 'play' ? 0 : 1 - placedBy;
      setDraft(emptyDraft());
      setCurtain(nextSeat);
      setSignal('');
      persist(g, { draft: emptyDraft(), curtain: nextSeat });
    } else {
      setSignal('Fire when ready.');
      ctx.say(pick([`${bot.name} has hidden a fleet. Tap their waters to fire.`, 'Both fleets at sea. Tap a square in enemy waters to fire.']), 'point');
      persist(g);
    }
  };

  // drag and tap on the placement chart
  const drag = useRef<{ idx: number; off: number; dir: Dir; x0: number; y0: number; moved: boolean; from: 'tray' | 'board' | 'cell'; cell: number } | null>(null);
  const ownSvg = () => ownWrap.current?.querySelector('svg') ?? null;
  const anchorFor = (cell: number, d: NonNullable<typeof drag.current>): ShipPlace => {
    const len = FLEET[d.idx].len;
    const r = Math.floor(cell / SIZE) - (d.dir === 'v' ? d.off : 0);
    const c = (cell % SIZE) - (d.dir === 'h' ? d.off : 0);
    return clampTo(r, c, d.dir, len);
  };
  const startDrag = (e: PointerEvent, d: NonNullable<typeof drag.current>) => {
    drag.current = d;
    const move = (ev: PointerEvent) => {
      const dd = drag.current;
      if (!dd || dd.from === 'cell') return;
      if (!dd.moved && Math.hypot(ev.clientX - dd.x0, ev.clientY - dd.y0) < 7) return;
      dd.moved = true;
      const cell = cellFromPoint(ownSvg(), ev.clientX, ev.clientY);
      if (cell < 0) { setPreview(null); return; }
      const place = anchorFor(cell, dd);
      setPreview({ place, len: FLEET[dd.idx].len, ok: !placementError(draftRef.current, dd.idx, place, gameRef.current.opts.noTouch) });
    };
    const up = (ev: PointerEvent) => {
      window.removeEventListener('pointermove', move);
      window.removeEventListener('pointerup', up);
      window.removeEventListener('pointercancel', up);
      const dd = drag.current;
      drag.current = null;
      setPreview(null);
      if (!dd) return;
      if (dd.moved) {
        const cell = cellFromPoint(ownSvg(), ev.clientX, ev.clientY);
        if (cell >= 0) { placeShip(dd.idx, anchorFor(cell, dd)); setSel(dd.idx); }
        return;
      }
      // a tap
      if (dd.from === 'tray') { setSel(dd.idx); if (tut && dd.idx === 4) ctx.emit('bs-select'); playSound('tap'); return; }
      if (dd.from === 'board') {
        if (selRef.current === dd.idx) rotate();
        else { setSel(dd.idx); playSound('tap'); }
        return;
      }
      const s = selRef.current;
      if (s == null) { setSignal('Pick a ship first: tap one in the dock below, or a ship on the chart.'); return; }
      const len = FLEET[s].len;
      const dir = draftRef.current[s]?.dir ?? orientRef.current;
      placeShip(s, clampTo(Math.floor(dd.cell / SIZE), dd.cell % SIZE, dir, len));
    };
    window.addEventListener('pointermove', move);
    window.addEventListener('pointerup', up);
    window.addEventListener('pointercancel', up);
    e.preventDefault();
  };
  const draftRef = useRef(draft);
  draftRef.current = draft;
  const selRef = useRef(sel);
  selRef.current = sel;
  const orientRef = useRef(orient);
  orientRef.current = orient;
  const rotateRef = useRef(rotate);
  rotateRef.current = rotate;

  const onOwnDown = (cell: number, e: PointerEvent) => {
    if (!placing) return;
    const idx = shipAt(draft, cell);
    if (idx >= 0) {
      const sh = draft[idx]!;
      const off = sh.dir === 'h' ? (cell % SIZE) - sh.c : Math.floor(cell / SIZE) - sh.r;
      startDrag(e, { idx, off, dir: sh.dir, x0: e.clientX, y0: e.clientY, moved: false, from: 'board', cell });
    } else startDrag(e, { idx: sel ?? 0, off: 0, dir: orient, x0: e.clientX, y0: e.clientY, moved: false, from: 'cell', cell });
  };
  const onTrayDown = (idx: number, e: PointerEvent) => {
    startDrag(e, { idx, off: 0, dir: orient, x0: e.clientX, y0: e.clientY, moved: false, from: 'tray', cell: -1 });
  };

  useEffect(() => {
    if (!placing) return;
    const k = (e: KeyboardEvent) => { if (e.key === 'r' || e.key === 'R') rotateRef.current(); };
    window.addEventListener('keydown', k);
    return () => window.removeEventListener('keydown', k);
  }, [placing]);

  // ---------- hints ----------
  useEffect(() => {
    ctx.setHint(() => {
      const g = gameRef.current;
      if (g.phase === 'place') return 'Spread your ships out. Clumps give themselves away: one hit leads to the next. Auto-place makes a fair random fleet.';
      if (g.phase === 'over') return 'The battle is over. New battle starts another. The sea is patient.';
      if (g.turn !== me || curtain !== null) return 'Not your turn. Brace for incoming fire. Or make tea.';
      const v = viewFor(g, me);
      const d = density(v, me);
      const max = Math.max(...d.w);
      setGlow([d.best]);
      setHeat(max > 0 ? d.w.map((x) => x / max) : null);
      if (tut) ctx.emit('hint');
      const nm = cellName(d.best);
      if (d.target) return `You have a hit that has not sunk yet. Ships are straight lines, so the rest lies beside it. ${nm} is where the surviving ships fit best. The shading shows the odds.`;
      const ways = Math.round(d.w[d.best]);
      return `Hunting. I counted every way the surviving ships could still lie: ${ways} of them pass through ${nm}, more than anywhere else. Darker shading, likelier ship.`;
    });
    return () => ctx.setHint(null);
  }, [me, curtain, tut]);

  // ---------- toolbar ----------
  useEffect(() => {
    const rules = [game.opts.noTouch ? 'no touching' : null, game.opts.fireAgain ? 'fire again on a hit' : null].filter(Boolean).join(', ');
    ctx.setToolbar(
      <div class="bs-bar">
        <span class="bs-bar__what">{tut ? 'Lesson' : local ? 'Two admirals, one device' : `vs ${bot.name}`}{rules ? ` · ${rules}` : ''}</span>
        <button class="btn btn--small" data-tut="newgame" onClick={() => { if (tut) return; setDraftSetup(setup); setShowSetup(true); }}>New battle</button>
      </div>,
    );
  }, [setup, game.opts, tut]);

  const startNew = (su: Setup) => {
    if (!tut && !recorded.current && game.phase === 'play' && game.log.length > 6 && su) {
      ctx.record({ outcome: 'abandon', difficulty: setup.mode === 'local' ? 'local' : setup.level, opponent: setup.mode === 'local' ? undefined : { rating: bot.rating, rd: 60 } });
    }
    const g = init({ noTouch: su.noTouch, fireAgain: su.fireAgain });
    recorded.current = false;
    summary.current = undefined;
    setSetup(su);
    setGame(g);
    gameRef.current = g;
    setDraft(emptyDraft());
    setSel(null);
    setViewer(0);
    const cur = su.mode === 'local' ? 0 : null;
    setCurtain(cur);
    setFresh(null);
    setGlow([]);
    setHeat(null);
    setSignal('');
    ctx.save({ v: 1, setup: su, game: g, recorded: false, draft: emptyDraft(), viewer: 0, curtain: cur } satisfies Saved);
    playSound('flip');
    if (su.mode === 'bot') ctx.say(pick(['Hide your fleet. Drag ships onto the chart, or tap Auto-place.', 'A fresh chart. Place your five ships, then tap Ready.']), 'wave');
  };

  const dismissCurtain = () => {
    const seat = curtain!;
    setCurtain(null);
    setViewer(seat);
    const g = gameRef.current;
    const lastFoe = [...g.log].reverse().find((e) => e.seat !== seat);
    setSignal(g.phase === 'place' ? '' : lastFoe ? `${names[lastFoe.seat]} fired at ${cellName(lastFoe.cell)}: ${lastFoe.res === 'miss' ? 'a miss' : lastFoe.res === 'hit' ? 'a hit on you' : 'and sank your ' + FLEET[lastFoe.ship!].name}. Your turn.` : 'Your turn. Fire when ready.');
    setFresh(lastFoe ? { seat, cell: lastFoe.cell } : null);
    persist(g, { curtain: null, viewer: seat });
  };

  // ---------- derived ----------
  const ownShips: DrawShip[] = (game.phase === 'place' ? draft : game.fleets[me]).map((p, idx) => (p ? { idx, place: p, sunk: game.sunk[me].includes(idx), selected: placing && sel === idx } : null)).filter(Boolean) as DrawShip[];
  const enemyShips: DrawShip[] = view.fleets[foe].map((p, idx) => (p ? { idx, place: p, sunk: game.sunk[foe].includes(idx) } : null)).filter(Boolean) as DrawShip[];
  const tutGlow = tut && game.phase === 'play' && tutStage !== 'free' ? [parseCell(tutStage === 'miss' ? 'B2' : 'E5')] : [];
  const myTurn = game.phase === 'play' && game.turn === me && !busy && curtain === null;
  const prompt = game.phase === 'over'
    ? (game.winner === me || local ? `${names[game.winner]} won. All ships are shown.` : 'Your fleet is sunk. Their ships are shown.')
    : game.phase === 'play' ? (myTurn ? 'Your shot: tap a square in enemy waters.' : busy ? 'Hand over in a moment…' : `${names[game.turn]} is taking aim…`) : '';

  if (curtain !== null && local) {
    const placingNext = game.phase === 'place';
    return (
      <div class="bs">
        <div class="bs-curtain" role="dialog" aria-label="Hand the device over">
          <svg class="bs-curtain__flag" viewBox="0 0 64 64" aria-hidden="true">
            <path d="M14 58V6" stroke="#2a2420" stroke-width="3" />
            <path d="M16 8h34l-8 10 8 10H16z" fill="#7b3940" stroke="#2a2420" stroke-width="2" />
          </svg>
          <h2>Hand the device to {names[curtain]}</h2>
          <p>{placingNext ? `${names[curtain]}: hide your fleet where ${names[1 - curtain]} cannot see.` : `${names[1 - curtain]}, look away now. No peeking at the charts.`}</p>
          <button class="btn btn--primary" onClick={dismissCurtain}>I am {names[curtain]}: show my {placingNext ? 'chart' : 'waters'}</button>
          {setup.mode === 'local' && <p class="bs-curtain__small">Ships hidden. Even from me. I try not to look.</p>}
        </div>
      </div>
    );
  }

  return (
    <div class={`bs ${still ? 'bs--still' : ''}`}>
      {game.phase === 'place' ? (
        <div class="bs-place">
          <h2 class="bs-title">{local ? `${names[me]}: place your fleet` : 'Place your fleet'}</h2>
          <p class="bs-sub">Drag ships onto the chart, or tap a ship then a square. Tap a placed ship twice to turn it.{game.opts.noTouch ? ' Ships may not touch, even at corners.' : ''}</p>
          <div class="bs-place__grid">
            <div class={`bs-chartwrap bs-chartwrap--place ${preview ? 'is-dragging' : ''}`} ref={ownWrap}>
              <Chart id="own" shots={Array(SIZE * SIZE).fill(0)} ships={ownShips} preview={preview} interactive={placing} onCellDown={onOwnDown} label="Your chart: place your ships" tut="own" />
            </div>
            <div class="bs-place__side">
              <div class="bs-actions">
                <button class="btn btn--small" data-tut="rotate" onClick={rotate}>Rotate{sel == null ? ` (${orient === 'h' ? 'across' : 'down'})` : ''}</button>
                <button class="btn btn--small" data-tut="auto" onClick={autoPlace}>Auto-place</button>
                <button class="btn btn--small btn--ghost" onClick={() => { if (!tut) { setDraft(emptyDraft()); setSel(null); } }}>Clear</button>
                <button class="btn btn--small btn--primary" data-tut="ready" disabled={draft.some((d) => !d)} onClick={ready}>Ready</button>
              </div>
              <div class="bs-tray" data-tut="tray" aria-label="Ships to place">
                {FLEET.map((f, idx) => {
                  const placed = !!draft[idx];
                  return (
                    <button type="button" class={`bs-tray__ship ${sel === idx ? 'is-on' : ''} ${placed ? 'is-placed' : ''}`}
                      onPointerDown={(e) => onTrayDown(idx, e as unknown as PointerEvent)}
                      onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); setSel(idx); } }}
                      aria-pressed={sel === idx} data-tut={`tray-${idx}`}>
                      <ShipGlyph len={f.len} />
                      <span class="bs-tray__name">{f.name} <small>({f.len})</small></span>
                      <span class="bs-tray__state">{placed ? 'on chart' : 'in dock'}</span>
                    </button>
                  );
                })}
              </div>
              <p class="bs-signal" aria-live="polite">{signal || ' '}</p>
            </div>
          </div>
        </div>
      ) : (
        <div class="bs-battle">
          <p class="bs-signal bs-signal--big" aria-live="polite">{signal || prompt}</p>
          {signal && <p class="bs-prompt">{prompt}</p>}
          <div class="bs-battle__grid">
            <section class="bs-panel bs-panel--enemy">
              <h3>{local ? `${names[foe]}’s waters` : 'Enemy waters'}</h3>
              <div class="bs-chartwrap">
                <Chart id="enemy" shots={game.shots[me]} ships={game.phase === 'over' ? game.fleets[foe].map((p, idx) => ({ idx, place: p!, sunk: game.sunk[foe].includes(idx) })) : enemyShips}
                  interactive={myTurn} onCell={onFire} glow={[...glow, ...tutGlow]} heat={heat} fresh={fresh?.seat === foe ? fresh.cell : undefined}
                  label="Enemy waters: tap a square to fire" tut="enemy" />
              </div>
              <Ledger title="Enemy ships" sunk={game.sunk[foe]} tut="ledger" />
            </section>
            <section class="bs-panel bs-panel--own">
              <h3>{local ? `${names[me]}’s fleet` : 'Your fleet'}</h3>
              <div class="bs-chartwrap bs-chartwrap--own" data-tut="ownchart">
                <Chart id="ownb" shots={game.shots[foe]} ships={ownShips} interactive={false} fresh={fresh?.seat === me ? fresh.cell : undefined} label="Your fleet and the enemy's shots" />
              </div>
              <Ledger title="Your ships" sunk={game.sunk[me]} />
            </section>
          </div>
        </div>
      )}

      {showSetup && (
        <Modal onClose={() => setShowSetup(false)} label="New battle">
          <SetupForm draft={draftSetup} setDraft={setDraftSetup} />
          <div class="modal__actions">
            <button class="btn" onClick={() => setShowSetup(false)}>Cancel</button>
            <button class="btn btn--primary" onClick={() => {
              setShowSetup(false);
              if (!recorded.current && game.phase === 'play' && game.log.length > 6) setConfirmNew(true);
              else startNew(draftSetup);
            }}>To sea</button>
          </div>
        </Modal>
      )}
      {confirmNew && (
        <Modal onClose={() => setConfirmNew(false)} label="Abandon this battle?">
          <h2>Abandon this battle?</h2>
          <p class="center">The battle in progress will count as abandoned. The fish will not mind.</p>
          <div class="modal__actions">
            <button class="btn" onClick={() => setConfirmNew(false)}>Keep fighting</button>
            <button class="btn btn--primary" onClick={() => { setConfirmNew(false); startNew(draftSetup); }}>Abandon</button>
          </div>
        </Modal>
      )}
    </div>
  );
}

function Ledger({ title, sunk, tut }: { title: string; sunk: number[]; tut?: string }) {
  return (
    <div class="bs-ledger" data-tut={tut}>
      <span class="bs-ledger__title">{title}: {FLEET.length - sunk.length} afloat</span>
      <ul>
        {FLEET.map((f, i) => (
          <li class={sunk.includes(i) ? 'is-sunk' : ''}>
            <ShipGlyph len={f.len} sunk={sunk.includes(i)} />
            <span>{f.name}</span>
          </li>
        ))}
      </ul>
    </div>
  );
}

function SetupForm({ draft, setDraft }: { draft: Setup; setDraft: (s: Setup) => void }) {
  const up = (p: Partial<Setup>) => setDraft({ ...draft, ...p });
  const onOff = [{ id: 'off', label: 'Off' }, { id: 'on', label: 'On' }];
  return (
    <div class="bs-setup">
      <h2>New battle</h2>
      <label class="bs-setup__row"><span>Players</span>
        <Segmented options={[{ id: 'bot', label: 'Against the club' }, { id: 'local', label: 'Pass and play' }]} value={draft.mode} onChange={(v) => up({ mode: v as Setup['mode'] })} label="Players" />
      </label>
      {draft.mode === 'bot' ? (
        <>
          <div class="bs-setup__row"><span>Opponent</span></div>
          <BotPicker bots={def.bots!} value={draft.level} onChange={(id) => up({ level: id as BsLevel })} />
        </>
      ) : (
        <p class="bs-setup__note">Two players share this device. The screen hides each fleet between turns: hand it over when asked.</p>
      )}
      <label class="bs-setup__row"><span>No touching</span>
        <Segmented options={onOff} value={draft.noTouch ? 'on' : 'off'} onChange={(v) => up({ noTouch: v === 'on' })} label="No touching" />
      </label>
      <p class="bs-setup__note">On: ships need clear sea all round, corners too. Off: ships may sit side by side (they still may not overlap).</p>
      <label class="bs-setup__row"><span>Fire again on a hit</span>
        <Segmented options={onOff} value={draft.fireAgain ? 'on' : 'off'} onChange={(v) => up({ fireAgain: v === 'on' })} label="Fire again on a hit" />
      </label>
      <p class="bs-setup__note">Off is the classic game: one shot each, turn about.</p>
    </div>
  );
}
