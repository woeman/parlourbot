import { useEffect, useMemo, useRef, useState } from 'preact/hooks';
import type { GameContext } from '@/core/context';
import { randomSeed } from '@/core/rng';
import { prefersReducedMotion } from '@/core/settings';
import { playSound } from '@/ui/sound';
import def from './def';
import { COORDS, MILLS, apply, colourOf, init, legalMoves, phaseOf, piecesOnBoard, type MorMove, type MorState } from './engine';
import { pointName, type MorLevel } from './bot';
import { handle, type MorReq, type MorRes } from './brain';
import { makeAsker, Plate, SetupDialog, type BaseSetup } from './kit';
import './kit.css';
import './style.css';

interface Setup extends BaseSetup { level: MorLevel; flying: boolean }
const DEFAULT_SETUP: Setup = { mode: 'bot', level: 'thimble', side: 'first', flying: true };

interface Saved {
  v: 1;
  setup: Setup;
  human: [boolean, boolean];
  game: MorState;
  history: MorState[];
  recorded: boolean;
}

const ask = makeAsker<MorReq, MorRes>(() => new Worker(new URL('./worker.ts', import.meta.url), { type: 'module' }), handle);
const pick = <T,>(a: T[]) => a[Math.floor(Math.random() * a.length)];
const STEP = 56;
const OFF = 32;
const VB = OFF * 2 + STEP * 6;
const P = (p: number): [number, number] => [OFF + COORDS[p][0] * STEP, OFF + COORDS[p][1] * STEP];
const TUT_REPLIES: Record<number, MorMove> = { 1: { from: -1, to: 12, remove: -1 }, 3: { from: -1, to: 13, remove: -1 } };
const same = (a: MorMove, b: MorMove) => a.from === b.from && a.to === b.to && a.remove === b.remove;

function humansFor(su: Setup): [boolean, boolean] {
  if (su.mode === 'local') return [true, true];
  const first = su.side === 'random' ? Math.random() < 0.5 : su.side === 'first';
  return first ? [true, false] : [false, true];
}

export function Man({ colour, r = 17 }: { colour: number; r?: number }) {
  const light = colour === 1;
  return (
    <g class="morris-man__body">
      <circle r={r} fill={light ? 'url(#morris-box)' : 'url(#morris-ebony)'} stroke={light ? '#6b5636' : '#060403'} stroke-width="1.3" />
      <circle r={r * 0.74} fill="none" stroke={light ? 'rgba(80,55,25,0.32)' : 'rgba(255,235,210,0.12)'} stroke-width="1.1" />
      <circle r={r * 0.46} fill="none" stroke={light ? 'rgba(80,55,25,0.22)' : 'rgba(255,235,210,0.08)'} stroke-width="1" />
      <circle r={r * 0.13} fill={light ? 'rgba(80,55,25,0.35)' : 'rgba(255,235,210,0.14)'} />
    </g>
  );
}
function Defs() {
  return (
    <>
      <radialGradient id="morris-box" cx="36%" cy="30%" r="78%">
        <stop offset="0" stop-color="#f7ecd2" />
        <stop offset="0.6" stop-color="#d9c095" />
        <stop offset="1" stop-color="#a68655" />
      </radialGradient>
      <radialGradient id="morris-ebony" cx="36%" cy="30%" r="78%">
        <stop offset="0" stop-color="#4b3f37" />
        <stop offset="0.55" stop-color="#211a16" />
        <stop offset="1" stop-color="#0c0908" />
      </radialGradient>
    </>
  );
}
function Swatch({ colour }: { colour: number }) {
  return (
    <svg viewBox="-20 -20 40 40"><defs><Defs /></defs><Man colour={colour} /></svg>
  );
}
function Tray({ colour, n, tut }: { colour: number; n: number; tut?: string }) {
  return (
    <div class="morris-tray" data-tut={tut} aria-label={`${n} men to place`}>
      {n > 0 ? (
        <svg viewBox={`0 0 ${9 * 22 + 6} 28`} class="morris-tray__svg">
          <defs><Defs /></defs>
          {Array.from({ length: n }, (_, i) => <g transform={`translate(${14 + i * 22} 14)`}><Man colour={colour} r={10} /></g>)}
        </svg>
      ) : <span class="morris-tray__empty">all men placed</span>}
    </div>
  );
}

export default function Game({ ctx }: { ctx: GameContext }) {
  const tut = ctx.inTutorial;
  const saved = useMemo(() => (tut ? undefined : ctx.restore<Saved>()), []);
  const ok = saved && saved.v === 1 && saved.game?.v === 1;
  const [setup, setSetup] = useState<Setup>(tut ? { ...DEFAULT_SETUP, level: 'pip' } : { ...DEFAULT_SETUP, ...(ok ? saved!.setup : {}) });
  const [human, setHuman] = useState<[boolean, boolean]>(ok ? saved!.human : [true, false]);
  const [game, setGame] = useState<MorState>(ok ? saved!.game : init({ flying: setup.flying }));
  const [history, setHistory] = useState<MorState[]>(ok ? saved!.history : []);
  const [selected, setSelected] = useState(-1);
  const [pending, setPending] = useState<{ from: number; to: number } | null>(null);
  const [thinking, setThinking] = useState(false);
  const [hint, setHintMove] = useState<MorMove | null>(null);
  const [showSetup, setShowSetup] = useState(false);
  const recorded = useRef(ok ? saved!.recorded : false);
  const summary = useRef<ReturnType<GameContext['record']> | undefined>(undefined);
  const gameRef = useRef(game);
  gameRef.current = game;
  const token = useRef(0);
  const still = prefersReducedMotion();

  const botLevel = def.bots!.find((b) => b.id === setup.level)!;
  const local = human[0] && human[1];
  const names: [string, string] = local ? ['Light', 'Dark'] : human[0] ? ['You', botLevel.name] : [botLevel.name, 'You'];
  const over = game.result !== -1;
  const humanTurn = !over && human[game.turn];
  const legal = useMemo(() => legalMoves(game), [game]);
  const me = colourOf(game.turn);
  const phase = over ? 'moving' : phaseOf(game, game.turn);
  /** where a human seat sits: the near tray is the one at the bottom */
  const near = !local && human[1] ? 1 : 0;

  const persist = (g: MorState, h: MorState[], extra: Partial<Saved> = {}) => {
    if (tut) return;
    ctx.save({ v: 1, setup, human, game: g, history: h, recorded: recorded.current, ...extra } satisfies Saved);
  };

  const commit = (m: MorMove) => {
    const g = gameRef.current;
    const next = apply(g, m);
    const h = [...history, g].slice(-160);
    gameRef.current = next;
    setGame(next);
    setHistory(h);
    setSelected(-1);
    setPending(null);
    setHintMove(null);
    persist(next, h);
    playSound(m.remove >= 0 ? 'piece-capture' : 'piece-place');
    if (m.remove >= 0 && !tut && next.result === -1) {
      const you = human[g.turn] && !local;
      ctx.say(you ? pick(['A mill. One of theirs goes in the box. Grim, but fair.', 'Mill! Another man retires from public life.']) : `${names[g.turn]} made a mill and took a man. These things happen. Mostly to us.`, you ? 'cheer' : 'oops');
    }
    return next;
  };

  // ---------- bot turns ----------
  useEffect(() => {
    if (over || human[game.turn]) { setThinking(false); return; }
    const my = ++token.current;
    setThinking(true);
    const started = Date.now();
    (async () => {
      let m: MorMove;
      const scripted = tut ? TUT_REPLIES[game.ply] : undefined;
      if (scripted && legal.some((x) => same(x, scripted))) m = scripted;
      else m = (await ask({ kind: 'move', state: game, level: setup.level, seed: tut ? 5 + game.ply : randomSeed() })).move!;
      const wait = Math.max(0, (still ? 250 : 700) - (Date.now() - started));
      setTimeout(() => {
        if (my !== token.current || gameRef.current !== game) return;
        setThinking(false);
        commit(m);
        if (tut) ctx.emit('reply');
      }, wait);
    })();
  }, [game, human, setup.level]);

  // ---------- finished ----------
  useEffect(() => {
    if (!over || recorded.current) return;
    recorded.current = true;
    const w = game.result as 0 | 1 | 2;
    if (!tut) {
      if (local) summary.current = ctx.record({ outcome: w === 2 ? 'draw' : w === 0 ? 'win' : 'loss', difficulty: 'local', counters: { localGames: 1 } });
      else {
        const mine = human[0] ? 0 : 1;
        const outcome = w === 2 ? 'draw' : w === mine ? 'win' : 'loss';
        summary.current = ctx.record({ outcome, difficulty: setup.level, opponent: { rating: botLevel.rating, rd: 60 }, counters: outcome === 'win' ? { wins: 1 } : {} });
      }
      persist(game, history, { recorded: true });
    }
    if (tut) { ctx.emit('over'); return; }
    const why = game.reason === 'pieces' ? 'down to two men' : game.reason === 'blocked' ? 'with no legal move' : '';
    let title: string, body: string, pose: 'cheer' | 'oops' | 'bow';
    if (w === 2) {
      title = 'A draw';
      body = game.reason === 'repetition' ? 'The same position three times. We are going round in circles. As ever.' : `${game.opts.noMillDraw} moves without a mill. Even the men are bored.`;
      pose = 'bow';
    } else if (local) { title = `${names[w]} wins`; body = `${names[1 - w]} is ${why}. Shake hands, then sulk separately.`; pose = 'cheer'; }
    else if (human[w]) { title = 'You win'; body = `${names[1 - w]} is ${why}. ${pick(['I shall ring for a modest celebration. The bell is broken.', 'Victory. The mill grinds on, but not for them.'])}`; pose = 'cheer'; }
    else { title = `${names[w]} wins`; body = `You are ${why}. ${pick(['Defeat. It builds character, I am told by people who win.', 'The mill has ground you fine. Another game?'])}`; pose = 'oops'; }
    const t = setTimeout(() => ctx.showResult({
      title, body, summary: summary.current, pose,
      actions: [{ label: 'Close', onClick: () => {} }, { label: 'Play again', primary: true, onClick: () => start(setup, false) }],
    }), still ? 200 : 800);
    return () => clearTimeout(t);
  }, [over]);

  // ---------- human input ----------
  const tell = (m: string) => { tut ? ctx.emit('__tutorial-hint', m) : ctx.say(m, 'oops'); playSound('oops'); };
  const tutTargets: Record<number, number> = { 0: 0, 2: 1, 4: 2 };
  const tryMove = (from: number, to: number) => {
    if (tut && tutTargets[game.ply] !== undefined && to !== tutTargets[game.ply]) {
      tell(`Not there. Place your man on the glowing point, ${pointName(tutTargets[game.ply])}.`);
      return;
    }
    const opts = legal.filter((m) => m.from === from && m.to === to);
    if (!opts.length) return false;
    if (opts.some((m) => m.remove >= 0)) {
      setPending({ from, to });
      setSelected(-1);
      playSound('chime');
      ctx.emit('mill');
      if (!tut) ctx.say('A mill! Now tap one of the glowing enemy men to remove it.', 'point', { important: true, timeoutMs: 3500 });
      return true;
    }
    commit(opts[0]);
    ctx.emit(from < 0 ? `placed-${to}` : 'moved');
    ctx.emit('played');
    return true;
  };
  const tap = (p: number) => {
    if (!humanTurn || thinking) return;
    if (pending) {
      const m = legal.find((x) => x.from === pending.from && x.to === pending.to && x.remove === p);
      if (m) { commit(m); ctx.emit('removed'); ctx.emit('played'); return; }
      if (p === pending.to) { setPending(null); return; }
      tell(game.board[p] === 3 - me ? 'That man is in a mill and protected. Choose a glowing one.' : 'Tap one of the glowing enemy men to remove it.');
      return;
    }
    const b = game.board;
    if (phase === 'placing') {
      if (b[p]) { tell('That point is taken. Place your man on an empty point.'); return; }
      tryMove(-1, p);
      return;
    }
    if (b[p] === me) {
      const has = legal.some((m) => m.from === p);
      if (!has) { tell('That man is boxed in. Pick one with an empty neighbour.'); return; }
      setSelected(p === selected ? -1 : p);
      playSound('tap');
      return;
    }
    if (selected >= 0 && !b[p]) {
      if (!tryMove(selected, p)) tell(phase === 'flying' ? 'Pick an empty point.' : 'Men move along a line to a neighbouring empty point.');
      return;
    }
    if (!b[p]) tell(phase === 'flying' ? 'First tap one of your men, then any empty point.' : 'First tap one of your men, then a neighbouring empty point.');
    else tell('That one is not yours. Tap one of your own men.');
  };

  // ---------- hint ----------
  useEffect(() => {
    ctx.setHint(() => {
      const g = gameRef.current;
      if (tut) ctx.emit('hint');
      if (g.result !== -1) return 'The game is over. New game, when you are ready. I am always ready. For disappointment.';
      if (!human[g.turn]) return `It is ${names[g.turn]}'s turn. We wait, as men in mills do.`;
      if (tut) {
        const h = handle({ kind: 'hint', state: g }).hint!;
        setHintMove(h.move);
        return h.text;
      }
      ask({ kind: 'hint', state: g }).then((r) => {
        if (gameRef.current !== g) return;
        setHintMove(r.hint!.move);
        ctx.say(r.hint!.text, 'point', { important: true, timeoutMs: 9000 });
      });
      return null;
    });
    return () => ctx.setHint(null);
  }, [human, names.join(), tut]);

  // ---------- new game / undo ----------
  const inProgress = !over && !local && game.ply >= 4;
  const start = (su: Setup, forfeit: boolean) => {
    const g0 = gameRef.current;
    if (forfeit && !recorded.current && !tut && g0.result === -1 && !(human[0] && human[1]) && g0.ply >= 4) {
      ctx.record({ outcome: 'abandon', difficulty: setup.level, opponent: { rating: botLevel.rating, rd: 60 } });
    }
    token.current++;
    const h = humansFor(su);
    const g = init({ flying: su.flying });
    recorded.current = false;
    summary.current = undefined;
    setSetup(su);
    setHuman(h);
    setGame(g);
    gameRef.current = g;
    setHistory([]);
    setSelected(-1);
    setPending(null);
    setThinking(false);
    setHintMove(null);
    setShowSetup(false);
    if (!tut) ctx.save({ v: 1, setup: su, human: h, game: g, history: [], recorded: false } satisfies Saved);
    const bl = def.bots!.find((b) => b.id === su.level)!;
    ctx.say(su.mode === 'local' ? 'Light places first. Pass the board after each move.' : h[0] ? `You have the light men and place first. ${bl.name} cracks his knuckles.` : `${bl.name} has the light men and places first. You have dark. Fitting.`, 'wave');
  };
  const undo = () => {
    if (!history.length || (thinking && !local)) return;
    token.current++;
    const h = history.slice();
    let g = h.pop()!;
    while (!local && h.length && !human[g.turn]) g = h.pop()!;
    if (!local && !human[g.turn]) return;
    recorded.current = false;
    gameRef.current = g;
    setGame(g);
    setHistory(h);
    setSelected(-1);
    setPending(null);
    setThinking(false);
    setHintMove(null);
    persist(g, h, { recorded: false });
    playSound('tap');
  };
  useEffect(() => {
    ctx.setToolbar(
      <div class="morris-bar">
        <span class="morris-bar__what">{local ? 'Pass and play' : `vs ${botLevel.name} (~${botLevel.rating})`}{game.opts.flying ? '' : ' · no flying'}</span>
        <button class="btn btn--small" data-tut="undo" onClick={undo} disabled={!history.length || over}>Undo</button>
        <button class="btn btn--small" data-tut="newgame" onClick={() => setShowSetup(true)}>New game</button>
      </div>,
    );
  }, [setup, human, history.length, over, thinking]);

  // ---------- render ----------
  const board = useMemo(() => {
    if (!pending) return game.board;
    const b = game.board.slice();
    if (pending.from >= 0) b[pending.from] = 0;
    b[pending.to] = me;
    return b;
  }, [game, pending]);
  const removables = pending ? new Set(legal.filter((m) => m.from === pending.from && m.to === pending.to).map((m) => m.remove)) : new Set<number>();
  const targets = new Set<number>();
  if (humanTurn && !thinking && !pending) {
    if (phase === 'placing') legal.forEach((m) => targets.add(m.to));
    else if (selected >= 0) legal.filter((m) => m.from === selected).forEach((m) => targets.add(m.to));
  }
  if (tut && humanTurn && tutTargets[game.ply] !== undefined && !pending) { targets.clear(); targets.add(tutTargets[game.ply]); }
  const movable = new Set<number>();
  if (humanTurn && !thinking && !pending && phase !== 'placing') legal.forEach((m) => movable.add(m.from));
  const last = game.last;
  const millLines = MILLS.filter((m) => board[m[0]] && board[m[0]] === board[m[1]] && board[m[1]] === board[m[2]]);

  const onBoard = [piecesOnBoard(game.board, 1), piecesOnBoard(game.board, 2)];
  const detail = (seat: number) => {
    const inHand = game.hand[seat];
    return inHand ? `${inHand} to place · ${onBoard[seat]} on board` : `${onBoard[seat]} men${!over && phaseOf(game, seat) === 'flying' ? ' · flying' : ''}`;
  };
  let status: string;
  if (over) { const w = game.result as 0 | 1 | 2; status = w === 2 ? 'Game over: a draw.' : `Game over: ${names[w]} ${human[w] && !local ? 'win' : 'wins'}.`; }
  else if (thinking) status = `${names[game.turn]} is considering…`;
  else {
    const who = local ? `${names[game.turn]}: ` : '';
    if (pending) status = `${who}Mill! Tap a glowing enemy man to remove it.`;
    else if (phase === 'placing') status = `${who}Place a man on any empty point (${game.hand[game.turn]} left).`;
    else if (phase === 'flying') status = `${who}Three men left: you may fly one to any empty point.`;
    else status = selected >= 0 ? `${who}Now tap a neighbouring empty point.` : `${who}Tap one of your men to move it.`;
  }
  const ply = game.ply;

  return (
    <div class="morris">
      <div class="morris-side">
        <Plate name={names[1 - near]} detail={detail(1 - near)} active={!over && game.turn === 1 - near} swatch={<Swatch colour={2 - near} />} />
        <Tray colour={2 - near} n={game.hand[1 - near]} />
      </div>
      <div class="morris-board" data-tut="board">
        <svg viewBox={`0 0 ${VB} ${VB}`} class="morris-svg">
          <defs>
            <Defs />
            <linearGradient id="morris-wood" x1="0" y1="0" x2="1" y2="1">
              <stop offset="0" stop-color="#5b3524" />
              <stop offset="0.5" stop-color="#46281b" />
              <stop offset="1" stop-color="#2e1a11" />
            </linearGradient>
            <radialGradient id="morris-brass" cx="35%" cy="30%" r="75%">
              <stop offset="0" stop-color="#f1dc9e" />
              <stop offset="0.5" stop-color="#bba066" />
              <stop offset="1" stop-color="#6f5d34" />
            </radialGradient>
            <pattern id="morris-grain" width="160" height="10" patternUnits="userSpaceOnUse" patternTransform="rotate(8)">
              <path d="M0 3 Q40 0 80 4 T160 3 M0 8 Q50 10 100 7 T160 8" fill="none" stroke="#1d0f08" stroke-width="0.7" opacity="0.4" />
            </pattern>
          </defs>
          <rect x="2" y="2" width={VB - 4} height={VB - 4} rx="14" fill="url(#morris-wood)" stroke="#170c06" stroke-width="3" />
          <rect x="2" y="2" width={VB - 4} height={VB - 4} rx="14" fill="url(#morris-grain)" />
          <rect x="9" y="9" width={VB - 18} height={VB - 18} rx="9" fill="none" stroke="#9b8248" stroke-width="1.2" opacity="0.55" />
          {/* inlaid lines: a dark groove with a pale boxwood strip set into it */}
          {['morris-groove', 'morris-inlay'].map((cls) => (
            <g class={cls}>
              {[0, 1, 2].map((k) => {
                const a = OFF + k * STEP, sz = STEP * (6 - 2 * k);
                return <rect x={a} y={a} width={sz} height={sz} />;
              })}
              <path d={`M${OFF + 3 * STEP} ${OFF} V${OFF + 2 * STEP} M${OFF + 3 * STEP} ${OFF + 4 * STEP} V${OFF + 6 * STEP} M${OFF} ${OFF + 3 * STEP} H${OFF + 2 * STEP} M${OFF + 4 * STEP} ${OFF + 3 * STEP} H${OFF + 6 * STEP}`} />
            </g>
          ))}
          {millLines.map((m) => {
            const [x1, y1] = P(m[0]), [x2, y2] = P(m[2]);
            return <line x1={x1} y1={y1} x2={x2} y2={y2} class="morris-mill" />;
          })}
          {hint && hint.from >= 0 && (() => { const [x1, y1] = P(hint.from), [x2, y2] = P(hint.to); return <line x1={x1} y1={y1} x2={x2} y2={y2} class="morris-hintline" />; })()}
          {Array.from({ length: 24 }, (_, p) => {
            const [x, y] = P(p);
            return <circle cx={x} cy={y} r="6.5" fill="url(#morris-brass)" stroke="#3d3118" stroke-width="1" />;
          })}
          {last && last.from >= 0 && (() => { const [x, y] = P(last.from); return <circle cx={x} cy={y} r="10" class="morris-trail" />; })()}
          {Array.from({ length: 24 }, (_, p) => {
            const v = board[p];
            const [x, y] = P(p);
            const isNew = !still && !pending && last && last.to === p;
            let anim = '';
            let style: Record<string, string> | undefined;
            if (isNew && last!.from >= 0) {
              const [fx, fy] = P(last!.from);
              anim = 'is-slide';
              style = { '--dx': `${fx - x}px`, '--dy': `${fy - y}px` };
            } else if (isNew) anim = 'is-drop';
            const removed = !still && last && last.remove === p && !v && !pending;
            const isHint = hint && (hint.to === p || hint.remove === p || hint.from === p);
            return (
              <g key={p} class={`morris-pt ${targets.has(p) ? 'is-target' : ''} ${removables.has(p) ? 'is-removable' : ''} ${movable.has(p) ? 'is-movable' : ''}`}
                data-tut={`pt-${p}`} role="button" tabIndex={humanTurn ? 0 : -1}
                aria-label={`${pointName(p)}: ${v === 0 ? 'empty' : v === 1 ? 'light man' : 'dark man'}`}
                onClick={() => tap(p)} onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); tap(p); } }}>
                <circle cx={x} cy={y} r="26" fill="transparent" />
                {targets.has(p) && <circle cx={x} cy={y} r="12" class="morris-target" />}
                {removed && <g key={`x${ply}`} transform={`translate(${x} ${y})`}><g class="morris-ghost"><Man colour={colourOf(game.turn)} /></g></g>}
                {v !== 0 && (
                  <g transform={`translate(${x} ${y})`}>
                    <ellipse cx="1.5" cy="3.5" rx="17" ry="16" fill="rgba(0,0,0,0.4)" class={anim ? 'morris-shadow' : ''} />
                    <g key={anim ? `${anim}${ply}` : 's'} class={`morris-man ${anim} ${p === selected ? 'is-selected' : ''} ${pending && pending.to === p ? 'is-pending' : ''}`} style={style}>
                      <Man colour={v} />
                    </g>
                  </g>
                )}
                {removables.has(p) && <circle cx={x} cy={y} r="21" class="morris-removable" />}
                {isHint && <circle cx={x} cy={y} r="23" class="morris-hint" />}
              </g>
            );
          })}
        </svg>
      </div>
      <div class="morris-side" data-tut="trays">
        <Plate name={names[near]} detail={detail(near)} active={!over && game.turn === near} swatch={<Swatch colour={1 + near} />} />
        <Tray colour={1 + near} n={game.hand[near]} tut="tray-near" />
      </div>
      <p class="morris-status" data-tut="status" aria-live="polite">{status}</p>
      {showSetup && (
        <SetupDialog<Setup>
          title="New game of Nine Men's Morris"
          bots={def.bots!}
          initial={setup}
          sideLabels={['Light (first)', 'Dark']}
          inProgress={inProgress}
          onClose={() => setShowSetup(false)}
          onStart={(s) => start(s, true)}
          extra={(d, set) => (
            <label class="morris-check">
              <input type="checkbox" checked={d.flying} onChange={(e) => set({ flying: (e.target as HTMLInputElement).checked })} />
              Flying: a player down to three men may move to any empty point
            </label>
          )}
        />
      )}
    </div>
  );
}

