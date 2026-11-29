import { useEffect, useMemo, useRef, useState } from 'preact/hooks';
import type { GameContext } from '@/core/context';
import { randomSeed } from '@/core/rng';
import { prefersReducedMotion } from '@/core/settings';
import { playSound } from '@/ui/sound';
import { Segmented } from '@/ui/Segmented';
import def from './def';
import { apply, init, ownerOf, STORE, winner, type ManOpts, type ManState } from './engine';
import { houseNumber, type ManLevel } from './bot';
import { handle, type ManReq, type ManRes } from './brain';
import { makeAsker, Plate, SetupDialog, type BaseSetup } from './kit';
import './kit.css';
import './style.css';

interface Setup extends BaseSetup { level: ManLevel; seeds: number; emptyCapture: boolean }
const DEFAULT_SETUP: Setup = { mode: 'bot', level: 'thimble', side: 'first', seeds: 4, emptyCapture: false };

interface Saved {
  v: 1;
  setup: Setup;
  human: [boolean, boolean];
  game: ManState;
  history: ManState[];
  recorded: boolean;
}

const ask = makeAsker<ManReq, ManRes>(() => new Worker(new URL('./worker.ts', import.meta.url), { type: 'module' }), handle);
const pick = <T,>(a: T[]) => a[Math.floor(Math.random() * a.length)];

function humansFor(su: Setup): [boolean, boolean] {
  if (su.mode === 'local') return [true, true];
  const first = su.side === 'random' ? Math.random() < 0.5 : su.side === 'first';
  return first ? [true, false] : [false, true];
}

// ---------- geometry ----------
type Orient = 'h' | 'v';
interface Slot { x: number; y: number; rx: number; ry: number; store: boolean; lx: number; ly: number }
const GEO = {
  h: { w: 880, h: 320 },
  v: { w: 300, h: 700 },
};
/** Geometry for display slot 0..13 (0..5 near player's houses, 6 near store, 7..12 far houses, 13 far store). */
function slotGeo(slot: number, o: Orient): Slot {
  if (o === 'h') {
    const xs = (k: number) => 170 + k * 108;
    if (slot === 6) return { x: 812, y: 160, rx: 46, ry: 112, store: true, lx: 812, ly: 74 };
    if (slot === 13) return { x: 68, y: 160, rx: 46, ry: 112, store: true, lx: 68, ly: 74 };
    if (slot < 6) return { x: xs(slot), y: 214, rx: 44, ry: 44, store: false, lx: xs(slot), ly: 296 };
    return { x: xs(12 - slot), y: 106, rx: 44, ry: 44, store: false, lx: xs(12 - slot), ly: 36 };
  }
  const ys = (k: number) => 152 + k * 79;
  if (slot === 6) return { x: 150, y: 62, rx: 104, ry: 42, store: true, lx: 70, ly: 70 };
  if (slot === 13) return { x: 150, y: 638, rx: 104, ry: 42, store: true, lx: 70, ly: 646 };
  if (slot < 6) return { x: 202, y: ys(5 - slot), rx: 35, ry: 35, store: false, lx: 268, ly: ys(5 - slot) + 6 };
  return { x: 98, y: ys(slot - 7), rx: 35, ry: 35, store: false, lx: 32, ly: ys(slot - 7) + 6 };
}

const STONE_COLOURS = ['sage', 'bone', 'rust', 'slate', 'amber', 'plum'];
function hash(a: number, b: number) {
  let h = (a * 374761393 + b * 668265263) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return (h ^ (h >>> 16)) >>> 0;
}
const storeCache = new Map<string, [number, number][]>();
/** Positions inside a long store: rows across the short axis, filled from the middle outwards. */
function storeSpots(g: Slot): [number, number][] {
  const key = `${g.rx},${g.ry}`;
  const hit = storeCache.get(key);
  if (hit) return hit;
  const vertical = g.ry > g.rx;
  const long = vertical ? g.ry : g.rx, short = vertical ? g.rx : g.ry;
  const out: [number, number][] = [];
  const step = g.ry > g.rx ? 16.4 : 14.4;
  for (let i = 0; out.length < 140 && i < 40; i++) {
    const off = (i % 2 ? -1 : 1) * Math.ceil(i / 2) * step * 0.92;
    if (Math.abs(off) > long - 8) continue;
    const hw = short * Math.sqrt(Math.max(0, 1 - (off / (long - 2)) ** 2)) - 7;
    const k = Math.max(1, Math.floor((2 * hw) / step) + 1);
    for (let j = 0; j < k; j++) {
      const across = (j - (k - 1) / 2) * step + (i % 2 ? step * 0.25 : 0);
      out.push(vertical ? [across, off] : [off, across]);
    }
  }
  // order by distance from the centre so the store fills from the middle
  out.sort((a, b) => Math.hypot(a[0], a[1] * (vertical ? 0.6 : 1)) - Math.hypot(b[0], b[1] * (vertical ? 0.6 : 1)));
  storeCache.set(key, out);
  return out;
}
/** Fixed position of the k-th stone in a slot (independent of how many stones there are). */
function stonePos(g: Slot, k: number, slot: number): [number, number] {
  const j = hash(slot, k);
  const jx = ((j & 7) - 3.5) * 0.4, jy = (((j >> 3) & 7) - 3.5) * 0.4;
  if (g.store) {
    const spots = storeSpots(g);
    const [x, y] = spots[k % spots.length];
    const layer = Math.floor(k / spots.length);
    return [g.x + x + jx + layer * 3, g.y + y + jy - layer * 3];
  }
  const big = g.rx > 40;
  const per = 16;
  const layer = Math.floor(k / per);
  const kk = k % per;
  const a = kk * 2.39996 + slot * 0.7 + layer * 1.3;
  const rr = (big ? 8.7 : 7.3) * Math.sqrt(kk + 0.3);
  return [g.x + Math.cos(a) * rr + jx + layer * 2, g.y + Math.sin(a) * rr + jy - layer * 3];
}
/** stone radius for a slot */
const stoneR = (g: Slot) => (g.store ? (g.rx > 60 || g.ry > 60 ? (g.ry > g.rx ? 7.8 : 7) : 7) : g.rx > 40 ? 8 : 6.8);

interface Frame { pits: number[]; active: number; drop: number; capture: number[] }

function buildFrames(prev: ManState, next: ManState): Frame[] {
  const info = next.last!;
  const p = prev.pits.slice();
  const frames: Frame[] = [];
  p[info.pit] = 0;
  frames.push({ pits: p.slice(), active: info.pit, drop: -1, capture: [] });
  for (const i of info.path) {
    p[i]++;
    frames.push({ pits: p.slice(), active: info.pit, drop: i, capture: [] });
  }
  if (info.capture) {
    frames.push({ pits: p.slice(), active: -1, drop: -1, capture: [info.capture.at, info.capture.from] });
    p[STORE[info.seat]] += p[info.capture.at] + p[info.capture.from];
    p[info.capture.at] = 0;
    p[info.capture.from] = 0;
    frames.push({ pits: p.slice(), active: -1, drop: STORE[info.seat], capture: [] });
  }
  if (info.sweep) frames.push({ pits: next.pits.slice(), active: -1, drop: -1, capture: [] });
  return frames;
}

export default function Game({ ctx }: { ctx: GameContext }) {
  const tut = ctx.inTutorial;
  const saved = useMemo(() => (tut ? undefined : ctx.restore<Saved>()), []);
  const ok = saved && saved.v === 1 && saved.game?.v === 1;
  const [setup, setSetup] = useState<Setup>(tut ? { ...DEFAULT_SETUP, level: 'pip' } : { ...DEFAULT_SETUP, ...(ok ? saved!.setup : {}) });
  const [human, setHuman] = useState<[boolean, boolean]>(ok ? saved!.human : [true, false]);
  const [game, setGame] = useState<ManState>(ok ? saved!.game : init({ seeds: setup.seeds, emptyCapture: setup.emptyCapture }));
  const [history, setHistory] = useState<ManState[]>(ok ? saved!.history : []);
  const [frames, setFrames] = useState<Frame[] | null>(null);
  const [fi, setFi] = useState(0);
  const [thinking, setThinking] = useState(false);
  const [hintPit, setHintPit] = useState(-1);
  const [showSetup, setShowSetup] = useState(false);
  const [orient, setOrient] = useState<Orient>(() => (typeof window !== 'undefined' && window.innerWidth < 640 ? 'v' : 'h'));
  const recorded = useRef(ok ? saved!.recorded : false);
  const summary = useRef<ReturnType<GameContext['record']> | undefined>(undefined);
  const gameRef = useRef(game);
  gameRef.current = game;
  const token = useRef(0);
  const still = prefersReducedMotion();

  useEffect(() => {
    const f = () => setOrient(window.innerWidth < 640 ? 'v' : 'h');
    window.addEventListener('resize', f);
    return () => window.removeEventListener('resize', f);
  }, []);

  const botLevel = def.bots!.find((b) => b.id === setup.level)!;
  const local = human[0] && human[1];
  const names: [string, string] = local ? ['South', 'North'] : human[0] ? ['You', botLevel.name] : [botLevel.name, 'You'];
  /** seat shown nearest the player */
  const near = !local && human[1] ? 1 : 0;
  const slotOf = (pit: number) => (near === 1 ? (pit + 7) % 14 : pit);
  const animating = !!frames;
  const shown = frames ? frames[fi].pits : game.pits;
  const humanTurn = !game.over && human[game.turn] && !animating;

  const persist = (g: ManState, h: ManState[], extra: Partial<Saved> = {}) => {
    if (tut) return;
    ctx.save({ v: 1, setup, human, game: g, history: h, recorded: recorded.current, ...extra } satisfies Saved);
  };

  // ---------- animation ----------
  useEffect(() => {
    if (!frames) return;
    if (fi >= frames.length - 1) {
      const t = setTimeout(() => { setFrames(null); setFi(0); }, 260);
      return () => clearTimeout(t);
    }
    const nSeeds = frames.length;
    const cur = frames[fi];
    const nxt = frames[fi + 1];
    const step = cur.capture.length ? 520 : nxt.capture.length ? 380 : fi === 0 ? 260 : Math.max(85, Math.min(230, 2600 / nSeeds));
    const t = setTimeout(() => {
      setFi(fi + 1);
      if (nxt.drop >= 0) playSound(nxt.drop === 6 || nxt.drop === 13 ? 'place' : 'piece-marble');
      if (nxt.capture.length) playSound('chime');
    }, step);
    return () => clearTimeout(t);
  }, [frames, fi]);

  const commit = (pit: number) => {
    const g = gameRef.current;
    const next = apply(g, { pit });
    const h = [...history, g].slice(-120);
    gameRef.current = next;
    setGame(next);
    setHistory(h);
    setHintPit(-1);
    persist(next, h);
    if (!still) { setFrames(buildFrames(g, next)); setFi(0); } else playSound('piece-marble');
    const info = next.last!;
    const who = names[info.seat];
    const you = human[info.seat] && !local;
    if (info.capture && !info.sweep && !tut) {
      ctx.say(you ? pick([`A capture. ${info.capture.seeds} seeds to your store. How unsporting. Well done.`, `You took ${info.capture.seeds} seeds. Somewhere, a farmer weeps.`]) : `${who} captured ${info.capture.seeds} seeds. Theft, but the legal sort.`, you ? 'cheer' : 'oops');
    }
    return next;
  };

  // ---------- bot turns ----------
  useEffect(() => {
    if (game.over || human[game.turn] || animating) { if (!animating) setThinking(false); return; }
    const my = ++token.current;
    setThinking(true);
    const started = Date.now();
    (async () => {
      const res = await ask({ kind: 'move', state: game, level: setup.level, seed: tut ? 11 + game.moves.length : randomSeed() });
      const wait = Math.max(0, (still ? 250 : 650) - (Date.now() - started));
      setTimeout(() => {
        if (my !== token.current || gameRef.current !== game) return;
        setThinking(false);
        commit(res.pit!);
        if (tut) ctx.emit('reply');
      }, wait);
    })();
  }, [game, human, setup.level, animating]);

  // ---------- finished ----------
  useEffect(() => {
    if (!game.over || animating || recorded.current) return;
    recorded.current = true;
    const w = winner(game);
    if (!tut) {
      if (local) summary.current = ctx.record({ outcome: w === 2 ? 'draw' : w === 0 ? 'win' : 'loss', difficulty: 'local', counters: { localGames: 1 } });
      else {
        const me = human[0] ? 0 : 1;
        const mine = game.pits[STORE[me]];
        const outcome = w === 2 ? 'draw' : w === me ? 'win' : 'loss';
        summary.current = ctx.record({ outcome, difficulty: `${setup.level}-${game.opts.seeds}`, score: mine, opponent: { rating: botLevel.rating, rd: 60 }, counters: { seeds: mine, ...(outcome === 'win' ? { wins: 1 } : {}) } });
      }
      persist(game, history, { recorded: true });
    }
    if (tut) { ctx.emit('over'); return; }
    const a = game.pits[6], b = game.pits[13];
    const score = `${Math.max(a, b)} to ${Math.min(a, b)}`;
    let title: string, body: string, pose: 'cheer' | 'oops' | 'bow';
    if (w === 2) { title = `A draw, ${a} each`; body = 'Even stores. A harvest shared is a harvest halved. Still, nobody starves.'; pose = 'bow'; }
    else if (local) { title = `${names[w]} wins ${score}`; body = 'The stores are counted. One of you may now feel superior.'; pose = 'cheer'; }
    else if (human[w]) { title = `You win ${score}`; body = pick(['A bumper harvest. I shall not mention the drought.', 'Well sown. The granary is yours, mice and all.']); pose = 'cheer'; }
    else { title = `${names[w]} wins ${score}`; body = pick(['A poor harvest. Blame the weather. Everyone does.', 'Beaten. The seeds went where seeds go. Elsewhere.']); pose = 'oops'; }
    const t = setTimeout(() => ctx.showResult({
      title, body, summary: summary.current, pose,
      actions: [{ label: 'Close', onClick: () => {} }, { label: 'Play again', primary: true, onClick: () => start(setup, false) }],
    }), 500);
    return () => clearTimeout(t);
  }, [game.over, animating]);

  // ---------- human moves ----------
  const sow = (pit: number) => {
    if (!humanTurn || thinking) return;
    const tell = (m: string) => (tut ? ctx.emit('__tutorial-hint', m) : ctx.say(m, 'oops'));
    if (ownerOf(pit) !== game.turn || pit === 6 || pit === 13) { tell(local ? `It is ${names[game.turn]}'s turn: sow from their own row.` : 'Sow from your own houses, the row nearest you.'); playSound('oops'); return; }
    if (!game.pits[pit]) { tell('That house is empty. Even I cannot sow nothing, and I have tried.'); playSound('oops'); return; }
    if (tut && game.moves.length === 0 && pit !== 2) { tell('Tap house 3 this time: its 4 seeds end exactly in your store.'); playSound('oops'); return; }
    if (tut && game.moves.length === 1 && pit !== 5) { tell('Now tap house 6, the one next to your store.'); playSound('oops'); return; }
    commit(pit);
    ctx.emit(`sowed-${pit}`);
    ctx.emit('sowed');
  };

  // ---------- hint ----------
  useEffect(() => {
    ctx.setHint(() => {
      const g = gameRef.current;
      if (tut) ctx.emit('hint');
      if (g.over) return 'The harvest is in. Start another from New game.';
      if (!human[g.turn]) return `It is ${names[g.turn]}'s turn. Patience. Seeds take time.`;
      if (tut) {
        const h = handle({ kind: 'hint', state: g }).hint!;
        setHintPit(h.pit);
        return h.text;
      }
      ask({ kind: 'hint', state: g }).then((r) => {
        if (gameRef.current !== g) return;
        setHintPit(r.hint!.pit);
        ctx.say(r.hint!.text, 'point', { important: true, timeoutMs: 9000 });
      });
      return null;
    });
    return () => ctx.setHint(null);
  }, [human, names.join(), tut]);

  // ---------- new game / undo ----------
  const inProgress = !game.over && !local && game.moves.length >= 3;
  const start = (su: Setup, forfeit: boolean) => {
    const g0 = gameRef.current;
    if (forfeit && !recorded.current && !tut && !g0.over && !(human[0] && human[1]) && g0.moves.length >= 3) {
      ctx.record({ outcome: 'abandon', difficulty: `${setup.level}-${g0.opts.seeds}`, opponent: { rating: botLevel.rating, rd: 60 } });
    }
    token.current++;
    const h = humansFor(su);
    const opts: Partial<ManOpts> = { seeds: su.seeds, emptyCapture: su.emptyCapture };
    const g = init(opts);
    recorded.current = false;
    summary.current = undefined;
    setSetup(su);
    setHuman(h);
    setGame(g);
    gameRef.current = g;
    setHistory([]);
    setFrames(null);
    setThinking(false);
    setHintPit(-1);
    setShowSetup(false);
    if (!tut) ctx.save({ v: 1, setup: su, human: h, game: g, history: [], recorded: false } satisfies Saved);
    const bl = def.bots!.find((b) => b.id === su.level)!;
    ctx.say(su.mode === 'local' ? 'South sows first. Pass the board across after each turn.' : h[0] ? `You sow first. ${bl.name} watches the seeds with naked greed.` : `${bl.name} sows first. You may as well watch and learn.`, 'wave');
  };

  const undo = () => {
    if (!history.length || animating || (thinking && !local)) return;
    token.current++;
    const h = history.slice();
    let g = h.pop()!;
    while (!local && h.length && !human[g.turn]) g = h.pop()!;
    if (!local && !human[g.turn]) return;
    recorded.current = false;
    gameRef.current = g;
    setGame(g);
    setHistory(h);
    setThinking(false);
    setHintPit(-1);
    persist(g, h, { recorded: false });
    playSound('tap');
  };

  useEffect(() => {
    ctx.setToolbar(
      <div class="mancala-bar">
        <span class="mancala-bar__what">{local ? 'Pass and play' : `vs ${botLevel.name}`} · {game.opts.seeds} seeds{game.opts.emptyCapture ? ', empty capture' : ''}</span>
        <button class="btn btn--small" data-tut="undo" onClick={undo} disabled={!history.length || game.over}>Undo</button>
        <button class="btn btn--small" data-tut="newgame" onClick={() => setShowSetup(true)}>New game</button>
      </div>,
    );
  }, [setup, human, history.length, game.over, thinking, animating]);

  // ---------- render ----------
  const G = GEO[orient];
  const info = game.last;
  let status: string;
  if (animating) status = frames![fi].capture.length ? 'A capture!' : `${names[info!.seat]} ${human[info!.seat] && !local ? 'sow' : 'sows'} house ${houseNumber(info!.pit)}…`;
  else if (game.over) {
    const w = winner(game);
    status = w === 2 ? `Game over: a draw, ${game.pits[6]} each.` : `Game over: ${names[w]} ${human[w] && !local ? 'win' : 'wins'}, ${Math.max(game.pits[6], game.pits[13])} to ${Math.min(game.pits[6], game.pits[13])}.`;
  } else if (thinking) status = `${names[game.turn]} is counting seeds…`;
  else {
    const again = info && info.extra && info.seat === game.turn;
    const who = local ? `${names[game.turn]}: ` : '';
    status = `${who}${again ? 'Last seed in the store, so go again. ' : ''}${local ? 'tap a house in your row.' : 'Your turn: tap one of your houses.'}`;
  }
  const activeSeat = animating ? info!.seat : game.over ? -1 : game.turn;

  const renderSlot = (pit: number) => {
    const slot = slotOf(pit);
    const g = slotGeo(slot, orient);
    const n = shown[pit];
    const owner = ownerOf(pit);
    const store = pit === 6 || pit === 13;
    const playable = !store && humanTurn && !thinking && owner === game.turn && n > 0;
    const fr = frames?.[fi];
    const isDrop = fr && fr.drop === pit;
    const isSource = fr && fr.active === pit;
    const isCap = fr && fr.capture.includes(pit);
    const label = store ? `${names[owner]}'s store, ${n} seeds` : `${names[owner]} house ${houseNumber(pit)}, ${n} seed${n === 1 ? '' : 's'}`;
    return (
      <g class={`mancala-pit ${playable ? 'is-playable' : ''} ${isSource ? 'is-source' : ''} ${isCap ? 'is-capture' : ''}`}
        data-tut={store ? (owner === near ? 'store-near' : 'store-far') : `pit-${pit}`}
        role={store ? 'img' : 'button'} aria-label={label} tabIndex={playable ? 0 : -1}
        onClick={() => !store && sow(pit)}
        onKeyDown={(e) => { if (!store && (e.key === 'Enter' || e.key === ' ')) { e.preventDefault(); sow(pit); } }}>
        <ellipse cx={g.x} cy={g.y} rx={g.rx + 3} ry={g.ry + 3} class="mancala-pit__lip" />
        <ellipse cx={g.x} cy={g.y} rx={g.rx} ry={g.ry} fill="url(#mancala-hollow)" class="mancala-pit__bowl" />
        {Array.from({ length: n }, (_, k) => {
          const [x, y] = stonePos(g, k, slot);
          const c = STONE_COLOURS[hash(pit * 31 + 7, k) % STONE_COLOURS.length];
          const fresh = isDrop && k === n - 1;
          return <circle key={fresh ? `d${fi}` : `s${k}`} cx={x} cy={y} r={stoneR(g)} fill={`url(#mancala-st-${c})`} class={`mancala-stone ${fresh ? 'is-drop' : ''}`} />;
        })}
        {hintPit === pit && <ellipse cx={g.x} cy={g.y} rx={g.rx + 6} ry={g.ry + 6} class="mancala-hint" />}
        {!animating && info && info.pit === pit && !game.over && <ellipse cx={g.x} cy={g.y} rx={g.rx + 1} ry={g.ry + 1} class="mancala-last" />}
        <text x={g.lx} y={g.ly} class={`mancala-count ${store ? 'is-store' : ''}`} text-anchor="middle">{n}</text>
      </g>
    );
  };

  const nearHouses = near === 0 ? [0, 1, 2, 3, 4, 5] : [7, 8, 9, 10, 11, 12];
  const farHouses = near === 0 ? [7, 8, 9, 10, 11, 12] : [0, 1, 2, 3, 4, 5];
  const nearStore = STORE[near], farStore = STORE[1 - near];

  return (
    <div class={`mancala mancala--${orient}`}>
      <div class="mancala-plates" data-tut="plates">
        <Plate name={names[1 - near]} detail={`store ${shown[farStore]}`} active={activeSeat === 1 - near} swatch={<Swatch c="slate" />} />
        <Plate name={names[near]} detail={`store ${shown[nearStore]}`} active={activeSeat === near} swatch={<Swatch c="bone" />} />
      </div>
      <div class="mancala-board" data-tut="board">
        <svg viewBox={`0 0 ${G.w} ${G.h}`} class="mancala-svg" preserveAspectRatio="xMidYMid meet">
          <defs>
            <linearGradient id="mancala-wood" x1="0" y1="0" x2={orient === 'h' ? '0' : '1'} y2={orient === 'h' ? '1' : '0'}>
              <stop offset="0" stop-color="#8a5c39" />
              <stop offset="0.45" stop-color="#6e4628" />
              <stop offset="1" stop-color="#4a2e1a" />
            </linearGradient>
            <radialGradient id="mancala-hollow" cx="50%" cy="42%" r="62%">
              <stop offset="0" stop-color="#3a2415" />
              <stop offset="0.75" stop-color="#2b190e" />
              <stop offset="1" stop-color="#1c1008" />
            </radialGradient>
            <pattern id="mancala-grain" width="120" height="14" patternUnits="userSpaceOnUse" patternTransform={orient === 'h' ? '' : 'rotate(90)'}>
              <path d="M0 4 Q30 1 60 5 T120 4 M0 10 Q40 13 80 9 T120 11" fill="none" stroke="#2a170b" stroke-width="0.8" opacity="0.35" />
            </pattern>
            {[['sage', '#c3cdbb', '#7f8f79'], ['bone', '#efe3c8', '#a8946a'], ['rust', '#b77a63', '#6f3a2c'], ['slate', '#9aa8b6', '#4f5d6c'], ['amber', '#d9bb7a', '#8a6a2e'], ['plum', '#a593ac', '#5b4763']].map(([id, a, b]) => (
              <radialGradient id={`mancala-st-${id}`} cx="35%" cy="32%" r="70%">
                <stop offset="0" stop-color="#fff" stop-opacity="0.75" />
                <stop offset="0.18" stop-color={a} />
                <stop offset="1" stop-color={b} />
              </radialGradient>
            ))}
          </defs>
          <rect x="6" y="6" width={G.w - 12} height={G.h - 12} rx={orient === 'h' ? 150 : 140} fill="url(#mancala-wood)" stroke="#24150b" stroke-width="3" />
          <rect x="6" y="6" width={G.w - 12} height={G.h - 12} rx={orient === 'h' ? 150 : 140} fill="url(#mancala-grain)" />
          <rect x="16" y="16" width={G.w - 32} height={G.h - 32} rx={orient === 'h' ? 140 : 130} fill="none" stroke="rgba(255,225,180,0.12)" stroke-width="1.5" />
          {orient === 'h' ? (
            <path d={`M140 160 H${G.w - 140}`} stroke="#3a2313" stroke-width="2" stroke-dasharray="2 6" opacity="0.6" />
          ) : (
            <path d={`M150 118 V${G.h - 118}`} stroke="#3a2313" stroke-width="2" stroke-dasharray="2 6" opacity="0.6" />
          )}
          <g data-tut="far-houses">{farHouses.map(renderSlot)}</g>
          <g data-tut="near-houses">{nearHouses.map(renderSlot)}</g>
          {renderSlot(farStore)}
          {renderSlot(nearStore)}
        </svg>
      </div>
      <p class="mancala-status" data-tut="status" aria-live="polite">{status}</p>
      {showSetup && (
        <SetupDialog<Setup>
          title="New game of Mancala"
          bots={def.bots!}
          initial={setup}
          sideLabels={['Sow first', 'Second']}
          inProgress={inProgress}
          onClose={() => setShowSetup(false)}
          onStart={(s) => start(s, true)}
          extra={(d, set) => (
            <>
              <div class="mancala-setup-row">
                <span class="mancala-setup-label">Seeds per house</span>
                <Segmented label="Seeds per house" value={String(d.seeds) as '3' | '4' | '5' | '6'} onChange={(v) => set({ seeds: Number(v) })}
                  options={[{ id: '3', label: '3' }, { id: '4', label: '4' }, { id: '5', label: '5' }, { id: '6', label: '6' }]} />
              </div>
              <label class="mancala-check">
                <input type="checkbox" checked={d.emptyCapture} onChange={(e) => set({ emptyCapture: (e.target as HTMLInputElement).checked })} />
                House rule: capture even when the opposite house is empty
              </label>
            </>
          )}
        />
      )}
    </div>
  );
}

function Swatch({ c }: { c: string }) {
  const [a, b] = c === 'slate' ? ['#9aa8b6', '#4f5d6c'] : ['#efe3c8', '#a8946a'];
  return (
    <svg viewBox="0 0 30 30">
      <circle cx="15" cy="15" r="12" fill={b} stroke="#2a2420" stroke-width="1.2" />
      <circle cx="12" cy="12" r="6" fill={a} opacity="0.8" />
    </svg>
  );
}
