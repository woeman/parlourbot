import { useEffect, useMemo, useRef, useState } from 'preact/hooks';
import type { GameContext } from '@/core/context';
import { mulberry32, randomSeed } from '@/core/rng';
import { useTimer } from '@/ui/useTimer';
import { fmtTime } from '@/ui/format';
import { playSound } from '@/ui/sound';
import { prefersReducedMotion } from '@/core/settings';
import { LAYOUTS, layoutById } from './layouts';
import { geometryOf, deal, isFree, freePairs, matches, faceInfo, reshuffle, solve, repairPlan } from './engine';
import { FaceDefs } from './Faces';
import { TUTORIAL } from './tutorialDeal';
import './style.css';

type Step = { t: 'pair'; a: number; b: number } | { t: 'shuffle'; before: number[] };

interface Play {
  layout: string;
  faces: number[];
  present: number[];
  history: Step[];
  /** a known way to finish from some earlier position (pairs in removal order) */
  plan: [number, number][];
  timeMs: number;
  shuffles: number;
  hints: number;
  undos: number;
  won: boolean;
}
interface Saved {
  v: 1;
  layout: string;
  game?: Play;
  showFree: boolean;
}

const WIN_LINES = [
  'The table is clear. Someone will only lay it again.',
  'Every pair matched. If only people were so easy.',
  'Cleared. I shall put the kettle on. It will not boil.',
  'Done. The tiles go back in their box, as we all must.',
];

const isPhone = () => typeof window !== 'undefined' && window.innerWidth < 700;

function freshPlay(layout: string, seed = randomSeed()): Play {
  const d = deal(layout, seed);
  return { layout, faces: d.faces, present: d.faces.map(() => 1), history: [], plan: d.solution, timeMs: 0, shuffles: 0, hints: 0, undos: 0, won: false };
}
function tutorialPlay(): Play {
  return { layout: TUTORIAL.layout, faces: TUTORIAL.faces.slice(), present: TUTORIAL.faces.map(() => 1), history: [], plan: [], timeMs: 0, shuffles: 0, hints: 0, undos: 0, won: false };
}

export default function Game({ ctx }: { ctx: GameContext }) {
  const tut = ctx.inTutorial;
  const saved = useMemo<Saved>(() => {
    const s = tut ? undefined : ctx.restore<Saved>();
    return s?.v === 1 ? s : { v: 1, layout: isPhone() ? 'pyramid' : 'turtle', showFree: false };
  }, []);
  const [layout, setLayout] = useState(tut ? TUTORIAL.layout : saved.layout);
  const [play, setPlay] = useState<Play>(() => (tut ? tutorialPlay() : saved.game && !saved.game.won ? saved.game : freshPlay(saved.layout)));
  const [sel, setSelState] = useState(-1);
  const selRef = useRef(-1);
  const setSel = (v: number) => {
    selRef.current = v;
    setSelState(v);
  };
  const [hint, setHintPair] = useState<[number, number] | null>(null);
  const [leaving, setLeaving] = useState<number[]>([]);
  const [nudge, setNudge] = useState(-1);
  const [showFree, setShowFree] = useState(saved.showFree);
  const [tileW, setTileW] = useState(44);
  const [fitW, setFitW] = useState(44);
  const wrapRef = useRef<HTMLDivElement>(null);
  const g = geometryOf(play.layout);
  const started = play.history.length > 0 || play.timeMs > 0;
  const timer = useTimer(started && !play.won && !tut, play.timeMs);
  const timeRef = useRef(0);
  timeRef.current = timer.ms;
  const playRef = useRef(play);
  playRef.current = play;

  // ---- persistence ----
  const persist = (p: Play, extra: Partial<Saved> = {}) => {
    if (tut) return;
    ctx.save({ v: 1, layout: p.layout, showFree, ...extra, game: p.won ? undefined : { ...p, timeMs: Math.round(timeRef.current) } } satisfies Saved);
  };
  useEffect(() => {
    const save = () => persist(playRef.current);
    window.addEventListener('pagehide', save);
    const id = setInterval(() => playRef.current.history.length && !playRef.current.won && save(), 5000);
    return () => {
      window.removeEventListener('pagehide', save);
      clearInterval(id);
      save();
    };
  }, [showFree]);

  // ---- sizing ----
  useEffect(() => {
    const measure = () => {
      const el = wrapRef.current;
      if (!el) return;
      const across = g.width / 2 + 0.16 * g.depth + 0.2;
      const down = (g.height / 2) * 1.3 + 0.16 * g.depth + 0.2;
      const availW = el.clientWidth - 4;
      const availH = Math.max(320, window.innerHeight - (isPhone() ? 230 : 290));
      let w = Math.floor(availW / across);
      if (!isPhone()) w = Math.min(w, Math.floor(availH / down));
      w = Math.max(20, Math.min(isPhone() ? 64 : 70, w));
      setFitW(w);
      setTileW(w);
    };
    measure();
    window.addEventListener('resize', measure);
    return () => window.removeEventListener('resize', measure);
  }, [play.layout]);
  const canZoom = fitW < 38;
  const zoomMax = Math.max(fitW, 52);

  // ---- game actions ----
  const newDeal = (lay = layout) => {
    if (tut) return;
    const p = freshPlay(lay);
    playRef.current = p;
    setPlay(p);
    setSel(-1);
    setHintPair(null);
    timer.reset(0);
    persist(p, { layout: lay });
  };

  const commit = (p: Play) => {
    playRef.current = p;
    setPlay(p);
    persist(p);
  };

  const removePair = (a: number, b: number) => {
    const p = playRef.current;
    const present = p.present.slice();
    present[a] = 0;
    present[b] = 0;
    const next: Play = { ...p, present, history: [...p.history, { t: 'pair', a, b }], timeMs: Math.round(timeRef.current) };
    const left = present.reduce((s, v) => s + v, 0);
    if (left === 0) next.won = true;
    setSel(-1);
    setHintPair(null);
    if (!prefersReducedMotion()) {
      setLeaving([a, b]);
      setTimeout(() => setLeaving([]), 320);
    }
    playSound(next.won ? 'win' : 'chime');
    commit(next);
    if (tut) {
      ctx.emit('matched');
      if (a === TUTORIAL.first[0] || a === TUTORIAL.first[1]) ctx.emit('matched-first');
      if (faceInfo(p.faces[a]).group === 'flower') ctx.emit('matched-flowers');
      if (next.won) ctx.emit('won');
      return;
    }
    if (next.won) finish(next);
    else if (!freePairs(g, present, p.faces).length) {
      ctx.say('No free pairs left. Shuffle the tiles, or undo. Fate is negotiable here.', 'oops', { important: true });
    }
  };

  const finish = (p: Play) => {
    const timeMs = Math.round(timeRef.current);
    const summary = ctx.record({
      outcome: 'win',
      difficulty: p.layout,
      timeMs,
      counters: { shuffles: p.shuffles, hints: p.hints, undos: p.undos, ...(p.shuffles + p.hints === 0 ? { cleanWins: 1 } : {}) },
    });
    const best = ctx.getStats().bestTimes[p.layout];
    setTimeout(() => {
      ctx.showResult({
        title: 'Table cleared',
        body: `${layoutById(p.layout).name} in ${fmtTime(timeMs)}. ${WIN_LINES[p.history.length % WIN_LINES.length]}${best != null && !summary.newBestTime ? ` Your best is ${fmtTime(best)}.` : ''}`,
        summary,
        pose: 'cheer',
        actions: [{ label: 'Close', onClick: () => {} }, { label: 'Deal again', primary: true, onClick: () => newDeal(p.layout) }],
      });
    }, 600);
  };

  const tap = (i: number) => {
    const p = playRef.current;
    if (p.won || !p.present[i]) return;
    if (!isFree(g, p.present, i)) {
      setNudge(i);
      setTimeout(() => setNudge(-1), 380);
      playSound('puzzle-error');
      const on = g.above[i].some((j) => p.present[j]);
      ctx.say(on ? 'That tile has another on top of it. Clear the top first.' : 'That tile is hemmed in on both sides. Free one side first.', 'think');
      return;
    }
    const sel = selRef.current;
    if (sel === i) {
      setSel(-1);
      return;
    }
    if (sel >= 0 && p.present[sel] && matches(p.faces[sel], p.faces[i])) {
      if (tut && !p.history.length && !TUTORIAL.first.includes(i)) {
        ctx.emit('tut-wait');
        setSel(-1);
        return;
      }
      removePair(sel, i);
      return;
    }
    playSound('piece-tile');
    setSel(i);
  };

  const undo = () => {
    const p = playRef.current;
    if (!p.history.length || p.won) return;
    const last = p.history[p.history.length - 1];
    const present = p.present.slice();
    let faces = p.faces;
    if (last.t === 'pair') {
      present[last.a] = 1;
      present[last.b] = 1;
    } else faces = last.before;
    setSel(-1);
    setHintPair(null);
    playSound('piece-tile');
    commit({ ...p, present, faces, history: p.history.slice(0, -1), undos: p.undos + 1 });
    if (tut) ctx.emit('undo');
  };

  const doShuffle = () => {
    const p = playRef.current;
    if (p.won) return;
    const r = reshuffle(g, p.present, p.faces, mulberry32(randomSeed()));
    if (!r) return;
    setSel(-1);
    setHintPair(null);
    playSound('piece-tile');
    commit({ ...p, faces: r.faces, plan: r.solution, history: [...p.history, { t: 'shuffle', before: p.faces }], shuffles: p.shuffles + 1 });
    ctx.say('Shuffled. Every tile stayed put; only the faces moved. And it can be won. I checked.', 'idle');
    if (tut) ctx.emit('shuffle');
  };

  // ---- hint ----
  const hintFn = useRef<() => string | null>(() => null);
  hintFn.current = () => {
    const p = playRef.current;
    if (tut) ctx.emit('hint');
    if (p.won) return 'The table is bare. Rather like the larder.';
    const pairs = freePairs(g, p.present, p.faces);
    if (!pairs.length) return 'No free pairs at all. Press Shuffle, or Undo a move or two.';
    let plan = repairPlan(g, p.plan, p.present, p.faces);
    let pair: [number, number] | null = plan ? plan[0] : null;
    let note = 'Taking them keeps the table winnable.';
    if (!pair) {
      const r = solve(g, p.present, p.faces, 8_000);
      if (r.solved) {
        pair = r.path[0];
        plan = r.path;
      } else if (r.solved === false) {
        pair = pairs[0];
        note = 'But I fear this table can no longer be cleared. Undo a few moves, or Shuffle.';
      } else {
        pair = pairs[0];
        note = 'I cannot see all the way to the end. Few can.';
      }
    }
    const [a, b] = pair;
    setHintPair([a, b]);
    setSel(-1);
    commit({ ...p, plan: plan ?? p.plan, hints: p.hints + 1 });
    const na = faceInfo(p.faces[a]).name;
    const nb = faceInfo(p.faces[b]).name;
    const same = na === nb ? `The two ${na}` : `The ${na} and the ${nb}`;
    return `${same} glow: both free, with nothing on top and a side open. ${note}`;
  };
  useEffect(() => {
    ctx.setHint(() => hintFn.current());
    return () => ctx.setHint(null);
  }, []);

  // ---- toolbar ----
  useEffect(() => {
    ctx.setToolbar(
      <div class="tt-bar" data-tut="layouts">
        <label class="tt-select">
          <span class="tt-select__label">Layout</span>
          <select
            value={layout}
            aria-label="Layout"
            onChange={(e) => {
              if (tut) return;
              const v = (e.target as HTMLSelectElement).value;
              setLayout(v);
              newDeal(v);
              ctx.say(layoutById(v).blurb, 'idle');
            }}
          >
            {tut && <option value="lesson">Lesson (12)</option>}
            {LAYOUTS.map((l) => <option value={l.id}>{l.name} ({l.positions.length})</option>)}
          </select>
        </label>
        <button class="btn btn--small" onClick={() => newDeal()}>New deal</button>
      </div>,
    );
  }, [layout]);

  // ---- render ----
  const p = play;
  const W = tileW;
  const H = Math.round(W * 1.3);
  const d = Math.max(3, Math.round(W * 0.16));
  const boardW = (g.width / 2) * W + d * g.depth + d;
  const boardH = (g.height / 2) * H + d * g.depth + d;
  const left = p.present.reduce((s, v) => s + v, 0);
  const pairsNow = p.won ? 0 : freePairs(g, p.present, p.faces).length;
  const best = tut ? undefined : ctx.getStats().bestTimes[p.layout];

  const order = useMemo(() => g.pos.map((_, i) => i).sort((a, b) => {
    const A = g.pos[a];
    const B = g.pos[b];
    return A.z - B.z || A.y - B.y || A.x - B.x;
  }), [p.layout]);

  const tiles = [];
  for (const i of order) {
    const on = p.present[i] === 1;
    const going = leaving.includes(i);
    if (!on && !going) continue;
    const pos = g.pos[i];
    const free = on && isFree(g, p.present, i);
    const f = p.faces[i];
    const cls = ['tt-tile', `tt-z${Math.min(pos.z, 4)}`];
    if (free) cls.push('is-free');
    if (sel === i) cls.push('is-sel');
    if (hint && (hint[0] === i || hint[1] === i)) cls.push('is-hint');
    if (going) cls.push('is-leaving');
    if (nudge === i) cls.push('is-nudge');
    const info = faceInfo(f);
    let tutTag: string | undefined;
    if (tut) {
      if (TUTORIAL.first.includes(i)) tutTag = i === TUTORIAL.first[0] ? 'first' : 'first-b';
      else if (TUTORIAL.flowers.includes(i)) tutTag = i === TUTORIAL.flowers[0] ? 'flower' : 'flower-b';
      else if (i === TUTORIAL.blocked) tutTag = 'blocked';
    }
    tiles.push(
      <button
        type="button"
        key={i}
        class={cls.join(' ')}
        data-tut={tutTag}
        tabIndex={free ? 0 : -1}
        aria-label={`${info.name}${free ? '' : ', blocked'}${sel === i ? ', selected' : ''}`}
        style={{
          left: `${(pos.x / 2) * W + d * (g.depth - pos.z)}px`,
          top: `${(pos.y / 2) * H + d * (g.depth - pos.z)}px`,
          width: `${W}px`,
          height: `${H}px`,
          zIndex: String(pos.z * 10000 + pos.y * 100 + pos.x),
        }}
        onClick={() => !going && tap(i)}
      >
        <svg class="tt-face" viewBox="0 0 60 78" aria-hidden="true"><use href={`#tt-face-${f}`} /></svg>
      </button>,
    );
  }

  return (
    <div class={`tt ${showFree ? 'tt--showfree' : ''}`} style={{ '--tt-d': `${d}px` } as Record<string, string>}>
      <FaceDefs />
      <div class="tt-status" data-tut="status">
        <span class="tt-chip" title="Tiles left">{left} tiles</span>
        <span class={`tt-chip ${pairsNow === 0 && !p.won ? 'is-warn' : ''}`} title="Free pairs you could match now">{pairsNow} {pairsNow === 1 ? 'pair' : 'pairs'} free</span>
        <span class="tt-chip tt-chip--time" aria-label="Time">{tut ? '0:00' : fmtTime(p.won ? p.timeMs : timer.ms)}{best != null ? <small> best {fmtTime(best)}</small> : null}</span>
      </div>
      <div class="tt-scroller" ref={wrapRef} style={{ maxHeight: canZoom && tileW > fitW ? 'calc(100dvh - 260px)' : undefined }}>
        <div class="tt-board" data-tut="board" style={{ width: `${boardW}px`, height: `${boardH}px` }}>
          {tiles}
        </div>
      </div>
      {canZoom && (
        <label class="tt-zoom">
          <span aria-hidden="true">−</span>
          <input type="range" min={fitW} max={zoomMax} value={tileW} aria-label="Zoom" onInput={(e) => setTileW(Number((e.target as HTMLInputElement).value))} />
          <span aria-hidden="true">+</span>
        </label>
      )}
      <div class="tt-actions">
        <button class="btn btn--small" data-tut="undo" onClick={undo} disabled={!p.history.length || p.won}>Undo</button>
        <button class={`btn btn--small ${pairsNow === 0 && !p.won ? 'btn--primary' : ''}`} data-tut="shuffle" onClick={doShuffle} disabled={p.won || left < 2}>Shuffle</button>
        <button
          class="btn btn--small btn--ghost"
          data-tut="showfree"
          aria-pressed={showFree}
          onClick={() => {
            setShowFree(!showFree);
            persist(playRef.current, { showFree: !showFree });
          }}
        >
          {showFree ? 'Dim blocked: on' : 'Dim blocked: off'}
        </button>
      </div>
      <p class="tt-help muted">
        Tap two matching <b>free</b> tiles: nothing on top, and an open left or right side. Any flower matches any flower; any season, any season.
      </p>
    </div>
  );
}
