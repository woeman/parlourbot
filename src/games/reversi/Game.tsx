import { useEffect, useMemo, useRef, useState } from 'preact/hooks';
import type { GameContext } from '@/core/context';
import { randomSeed } from '@/core/rng';
import { prefersReducedMotion } from '@/core/settings';
import { playSound } from '@/ui/sound';
import def from './def';
import { apply, colourOf, counts, flipsFor, legalSquares, newGame, sqName, winner, type RevState } from './engine';
import type { RevLevel } from './bot';
import { handle, type RevReq, type RevRes } from './brain';
import { makeAsker, Plate, SetupDialog, type BaseSetup } from './kit';
import './kit.css';
import './style.css';

interface Setup extends BaseSetup { level: RevLevel; showMoves: boolean }
const DEFAULT_SETUP: Setup = { mode: 'bot', level: 'thimble', side: 'first', showMoves: true };

interface Saved {
  v: 1;
  setup: Setup;
  /** which seats are people */
  human: [boolean, boolean];
  game: RevState;
  history: RevState[];
  recorded: boolean;
}

const ask = makeAsker<RevReq, RevRes>(() => new Worker(new URL('./worker.ts', import.meta.url), { type: 'module' }), handle);
const pick = <T,>(a: T[]) => a[Math.floor(Math.random() * a.length)];
const SQ = 50;
const M = 22;
const TUT_REPLY = 18; // c3

function humansFor(su: Setup): [boolean, boolean] {
  if (su.mode === 'local') return [true, true];
  const first = su.side === 'random' ? Math.random() < 0.5 : su.side === 'first';
  return first ? [true, false] : [false, true];
}

function Disc({ colour, r = 20 }: { colour: 1 | 2; r?: number }) {
  return colour === 1 ? (
    <g class="reversi-face">
      <circle r={r} fill="url(#reversi-ebony)" stroke="#0b0807" stroke-width="1.2" />
      <circle r={r * 0.72} fill="none" stroke="rgba(255,240,220,0.09)" stroke-width="1" />
      <circle r={r * 0.36} fill="none" stroke="rgba(255,240,220,0.06)" stroke-width="1" />
    </g>
  ) : (
    <g class="reversi-face">
      <circle r={r} fill="url(#reversi-ivory)" stroke="#6d6048" stroke-width="1.2" />
      <circle r={r * 0.72} fill="none" stroke="rgba(60,45,25,0.16)" stroke-width="1" />
      <circle r={r * 0.36} fill="none" stroke="rgba(60,45,25,0.1)" stroke-width="1" />
    </g>
  );
}

export function SwatchDisc({ colour }: { colour: 1 | 2 }) {
  return (
    <svg viewBox="-24 -24 48 48">
      <defs><Gradients /></defs>
      <Disc colour={colour} />
    </svg>
  );
}

function Gradients() {
  return (
    <>
      <radialGradient id="reversi-ebony" cx="38%" cy="32%" r="75%">
        <stop offset="0" stop-color="#4a413a" />
        <stop offset="0.55" stop-color="#231d19" />
        <stop offset="1" stop-color="#100c0a" />
      </radialGradient>
      <radialGradient id="reversi-ivory" cx="38%" cy="32%" r="75%">
        <stop offset="0" stop-color="#fbf5e7" />
        <stop offset="0.6" stop-color="#e3d6bb" />
        <stop offset="1" stop-color="#b7a682" />
      </radialGradient>
    </>
  );
}

export default function Game({ ctx }: { ctx: GameContext }) {
  const tut = ctx.inTutorial;
  const saved = useMemo(() => (tut ? undefined : ctx.restore<Saved>()), []);
  const ok = saved && saved.v === 1 && saved.game?.v === 1;
  const [setup, setSetup] = useState<Setup>(tut ? { ...DEFAULT_SETUP, level: 'pip' } : { ...DEFAULT_SETUP, ...(ok ? saved!.setup : {}) });
  const [human, setHuman] = useState<[boolean, boolean]>(ok ? saved!.human : [true, false]);
  const [game, setGame] = useState<RevState>(ok ? saved!.game : newGame());
  const [history, setHistory] = useState<RevState[]>(ok ? saved!.history : []);
  const [thinking, setThinking] = useState(false);
  const [hintSq, setHintSq] = useState(-1);
  const [cursor, setCursor] = useState(19);
  const [kbd, setKbd] = useState(false);
  const [showSetup, setShowSetup] = useState(false);
  const recorded = useRef(ok ? saved!.recorded : false);
  const summary = useRef<ReturnType<GameContext['record']> | undefined>(undefined);
  const gameRef = useRef(game);
  gameRef.current = game;
  const token = useRef(0);
  const still = prefersReducedMotion();

  const botLevel = def.bots!.find((b) => b.id === setup.level)!;
  const local = human[0] && human[1];
  const names: [string, string] = local ? ['Dark', 'Light'] : human[0] ? ['You', botLevel.name] : [botLevel.name, 'You'];
  const humanTurn = !game.over && human[game.turn];
  const legal = useMemo(() => (game.over ? [] : legalSquares(game.board, colourOf(game.turn))), [game]);
  const [nDark, nLight] = counts(game.board);

  const persist = (g: RevState, h: RevState[], extra: Partial<Saved> = {}) => {
    if (tut) return;
    ctx.save({ v: 1, setup, human, game: g, history: h, recorded: recorded.current, ...extra } satisfies Saved);
  };

  const commit = (sq: number) => {
    const g = gameRef.current;
    const next = apply(g, { sq });
    const h = [...history, g].slice(-80);
    gameRef.current = next;
    setGame(next);
    setHistory(h);
    setHintSq(-1);
    persist(next, h);
    playSound(next.flipped.length >= 5 ? 'chime' : 'piece-disc');
    if (!still) setTimeout(() => playSound('piece-disc'), 160);
    if (next.passed >= 0 && !next.over) {
      const who = names[next.passed];
      const line = human[next.passed] && !local ? 'You have no legal move, so you must pass. Fate, once again, intervenes.' : `${who} has no legal move and must pass. ${names[1 - next.passed]} goes again.`;
      if (tut) ctx.emit('__tutorial-hint', line);
      else ctx.say(line, 'think', { important: true });
    }
    return next;
  };

  // ---------- bot turns ----------
  useEffect(() => {
    if (game.over || human[game.turn]) { setThinking(false); return; }
    const my = ++token.current;
    setThinking(true);
    const started = Date.now();
    const go = async () => {
      let sq: number;
      if (tut && game.moves.length === 1) sq = TUT_REPLY;
      else {
        const res = await ask({ kind: 'move', state: game, level: setup.level, seed: tut ? 7 + game.moves.length : randomSeed() });
        sq = res.sq!;
      }
      const wait = Math.max(0, (still ? 250 : 600) - (Date.now() - started));
      setTimeout(() => {
        if (my !== token.current || gameRef.current !== game) return;
        setThinking(false);
        commit(sq);
        if (tut) ctx.emit('reply');
      }, wait);
    };
    go();
  }, [game, human, setup.level]);

  // ---------- finished ----------
  useEffect(() => {
    if (!game.over || recorded.current) return;
    recorded.current = true;
    const w = winner(game);
    const mine = human[0] ? nDark : nLight;
    if (!tut) {
      if (local) {
        summary.current = ctx.record({ outcome: w === 2 ? 'draw' : w === 0 ? 'win' : 'loss', difficulty: 'local', counters: { localGames: 1 } });
      } else {
        const me = human[0] ? 0 : 1;
        const outcome = w === 2 ? 'draw' : w === me ? 'win' : 'loss';
        summary.current = ctx.record({ outcome, difficulty: setup.level, score: mine, opponent: { rating: botLevel.rating, rd: 60 }, counters: { discs: mine, ...(outcome === 'win' ? { wins: 1 } : {}) } });
      }
      persist(game, history, { recorded: true });
    }
    const t = setTimeout(() => showEnd(), still ? 200 : 900);
    return () => clearTimeout(t);
  }, [game.over]);

  const showEnd = () => {
    const g = gameRef.current;
    const w = winner(g);
    const [a, b] = counts(g.board);
    const score = `${Math.max(a, b)} to ${Math.min(a, b)}`;
    if (tut) { ctx.emit('over'); return; }
    let title: string, body: string, pose: 'cheer' | 'oops' | 'bow';
    if (w === 2) { title = `A draw, ${a} all`; body = 'Perfectly balanced. Like a hearse on a level road.'; pose = 'bow'; }
    else if (local) { title = `${names[w]} wins ${score}`; body = pick(['The board is full and someone is smug. Shake hands.', 'A fine game. One of you may now gloat, briefly.']); pose = 'cheer'; }
    else if (human[w]) { title = `You win ${score}`; body = pick(['Splendid. I shall inform nobody, as nobody visits.', 'A victory. Savour it. They are rarer than sunshine here.']); pose = 'cheer'; }
    else { title = `${names[w]} wins ${score}`; body = pick(['Beaten. The corners were the trouble. They usually are.', 'A defeat. Character-building, they say. They are wrong.']); pose = 'oops'; }
    ctx.showResult({
      title, body, summary: summary.current, pose,
      actions: [{ label: 'Close', onClick: () => {} }, { label: 'Play again', primary: true, onClick: () => start(setup, false) }],
    });
  };

  // ---------- human moves ----------
  const play = (sq: number) => {
    if (!humanTurn || thinking) return;
    if (tut && game.moves.length === 0 && sq !== 19) {
      ctx.emit('__tutorial-hint', 'Not that one. Tap d3, the glowing square above the middle.');
      playSound('oops');
      return;
    }
    if (!flipsFor(game.board, sq, colourOf(game.turn)).length) {
      const msg = game.board[sq] ? 'That square is taken. Squares, like pews, are first come first served.' : 'A move must trap at least one disc in a straight line. Try a square with a dot.';
      if (tut) ctx.emit('__tutorial-hint', msg);
      else ctx.say(msg, 'oops');
      playSound('oops');
      return;
    }
    commit(sq);
    ctx.emit(`placed-${sqName(sq)}`);
    ctx.emit('placed');
  };

  // ---------- hint ----------
  useEffect(() => {
    ctx.setHint(() => {
      const g = gameRef.current;
      if (tut) ctx.emit('hint');
      if (g.over) return 'The game is over. Start another from New game, if you can bear it.';
      if (!human[g.turn]) return `It is ${names[g.turn]}'s move. We wait. I am very good at waiting.`;
      if (tut) {
        const h = handle({ kind: 'hint', state: g }).hint!;
        setHintSq(h.sq);
        return h.text;
      }
      ask({ kind: 'hint', state: g }).then((r) => {
        if (gameRef.current !== g) return;
        setHintSq(r.hint!.sq);
        ctx.say(r.hint!.text, 'point', { important: true, timeoutMs: 9000 });
      });
      return null;
    });
    return () => ctx.setHint(null);
  }, [human, names.join(), tut]);

  // ---------- new game / undo ----------
  const inProgress = !game.over && !local && game.moves.length >= 4;
  const start = (su: Setup, forfeit: boolean) => {
    if (forfeit && !recorded.current && !tut) {
      const g = gameRef.current;
      if (!g.over && !(human[0] && human[1]) && g.moves.length >= 4) {
        ctx.record({ outcome: 'abandon', difficulty: setup.level, opponent: { rating: botLevel.rating, rd: 60 } });
      }
    }
    token.current++;
    const h = humansFor(su);
    const g = newGame();
    recorded.current = false;
    summary.current = undefined;
    setSetup(su);
    setHuman(h);
    setGame(g);
    gameRef.current = g;
    setHistory([]);
    setThinking(false);
    setHintSq(-1);
    setShowSetup(false);
    if (!tut) ctx.save({ v: 1, setup: su, human: h, game: g, history: [], recorded: false } satisfies Saved);
    const bl = def.bots!.find((b) => b.id === su.level)!;
    ctx.say(su.mode === 'local' ? 'Dark moves first. Pass the device after each move. Try not to sulk.' : h[0] ? `You have dark and move first. ${bl.name} sits opposite, sighing.` : `${bl.name} has dark and moves first. You have light. And patience, I hope.`, 'wave');
  };

  const undo = () => {
    if (!history.length || thinking && !local) return;
    token.current++;
    let h = history.slice();
    let g = h.pop()!;
    // vs a bot, step back to your own turn
    while (!local && h.length && !human[g.turn]) g = h.pop()!;
    if (!local && !human[g.turn]) return;
    recorded.current = false;
    gameRef.current = g;
    setGame(g);
    setHistory(h);
    setThinking(false);
    setHintSq(-1);
    persist(g, h, { recorded: false });
    playSound('tap');
    if (tut) ctx.emit('undo');
  };

  useEffect(() => {
    ctx.setToolbar(
      <div class="reversi-bar">
        <span class="reversi-bar__what">{local ? 'Pass and play' : `vs ${botLevel.name} (~${botLevel.rating})`}</span>
        <button class="btn btn--small" data-tut="undo" onClick={undo} disabled={!history.length || game.over}>Undo</button>
        <button class="btn btn--small" data-tut="newgame" onClick={() => setShowSetup(true)}>New game</button>
      </div>,
    );
  }, [setup, human, history.length, game.over, thinking]);

  // ---------- keyboard ----------
  const onKey = (e: KeyboardEvent) => {
    const r = Math.floor(cursor / 8), c = cursor % 8;
    const moves: Record<string, [number, number]> = { ArrowUp: [-1, 0], ArrowDown: [1, 0], ArrowLeft: [0, -1], ArrowRight: [0, 1] };
    if (moves[e.key]) {
      e.preventDefault();
      const [dr, dc] = moves[e.key];
      setKbd(true);
      setCursor(Math.min(7, Math.max(0, r + dr)) * 8 + Math.min(7, Math.max(0, c + dc)));
    } else if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault();
      setKbd(true);
      play(cursor);
    }
  };

  // ---------- render ----------
  const status = game.over
    ? (() => { const w = winner(game); return w === 2 ? `Game over: a draw, ${nDark} all.` : `Game over: ${names[w]} ${local || !human[w] ? 'wins' : 'win'}, ${Math.max(nDark, nLight)} to ${Math.min(nDark, nLight)}.`; })()
    : thinking ? `${names[game.turn]} is thinking…`
    : local ? `${names[game.turn]} to move. Tap a dotted square.`
    : humanTurn ? `Your move (${game.turn === 0 ? 'dark' : 'light'}). ${legal.length} legal square${legal.length === 1 ? '' : 's'}.` : '';
  const flipSet = new Map<number, number>();
  if (!still) game.flipped.forEach((f) => {
    const dr = Math.floor(f / 8) - Math.floor(game.last / 8), dc = (f % 8) - (game.last % 8);
    flipSet.set(f, Math.max(Math.abs(dr), Math.abs(dc)));
  });
  const moveNo = game.moves.length;
  const showDots = humanTurn && !thinking && setup.showMoves;
  const W = M * 2 + SQ * 8;

  return (
    <div class="reversi">
      <div class="reversi-plates" data-tut="plates">
        <Plate name={names[0]} detail={`${nDark} disc${nDark === 1 ? '' : 's'}`} active={!game.over && game.turn === 0} swatch={<SwatchDisc colour={1} />} />
        <Plate name={names[1]} detail={`${nLight} disc${nLight === 1 ? '' : 's'}`} active={!game.over && game.turn === 1} swatch={<SwatchDisc colour={2} />} />
      </div>
      <div class="reversi-board" data-tut="board" tabIndex={0} role="application" aria-label="Reversi board. Arrow keys move, Enter plays."
        onKeyDown={onKey} onBlur={() => setKbd(false)}>
        <svg viewBox={`0 0 ${W} ${W}`} class="reversi-svg">
          <defs>
            <Gradients />
            <linearGradient id="reversi-frame" x1="0" y1="0" x2="1" y2="1">
              <stop offset="0" stop-color="#5a3d2b" />
              <stop offset="0.5" stop-color="#3e2a1e" />
              <stop offset="1" stop-color="#2a1b12" />
            </linearGradient>
            <radialGradient id="reversi-felt" cx="50%" cy="40%" r="75%">
              <stop offset="0" stop-color="#3f5c4a" />
              <stop offset="1" stop-color="#253a2f" />
            </radialGradient>
            <pattern id="reversi-hatch" width="6" height="6" patternUnits="userSpaceOnUse">
              <path d="M-1 7L7 -1M-1 -1L7 7" stroke="#0d1510" stroke-width="0.5" opacity="0.22" />
            </pattern>
          </defs>
          <rect x="1" y="1" width={W - 2} height={W - 2} rx="12" fill="url(#reversi-frame)" stroke="#1b110b" stroke-width="2" />
          <rect x={M - 6} y={M - 6} width={SQ * 8 + 12} height={SQ * 8 + 12} rx="3" fill="none" stroke="#9b8248" stroke-width="1.5" opacity="0.8" />
          {[[8, 8], [W - 8, 8], [8, W - 8], [W - 8, W - 8]].map(([x, y]) => <circle cx={x} cy={y} r="3.4" fill="#bba066" stroke="#5c4a26" stroke-width="1" />)}
          <rect x={M} y={M} width={SQ * 8} height={SQ * 8} fill="url(#reversi-felt)" />
          <rect x={M} y={M} width={SQ * 8} height={SQ * 8} fill="url(#reversi-hatch)" />
          {Array.from({ length: 9 }, (_, i) => (
            <>
              <line x1={M + i * SQ} y1={M} x2={M + i * SQ} y2={M + SQ * 8} stroke="#14201a" stroke-width={i % 8 === 0 ? 2 : 1.2} />
              <line x1={M} y1={M + i * SQ} x2={M + SQ * 8} y2={M + i * SQ} stroke="#14201a" stroke-width={i % 8 === 0 ? 2 : 1.2} />
            </>
          ))}
          {[[2, 2], [6, 2], [2, 6], [6, 6]].map(([c, r]) => <circle cx={M + c * SQ} cy={M + r * SQ} r="3" fill="#14201a" />)}
          {Array.from({ length: 8 }, (_, i) => (
            <>
              <text x={M + i * SQ + SQ / 2} y={M - 7} class="reversi-label" text-anchor="middle">{'abcdefgh'[i]}</text>
              <text x={M - 11} y={M + i * SQ + SQ / 2 + 4} class="reversi-label" text-anchor="middle">{i + 1}</text>
            </>
          ))}
          {game.board.map((d, sq) => {
            const cx = M + (sq % 8) * SQ + SQ / 2, cy = M + Math.floor(sq / 8) * SQ + SQ / 2;
            const isLegal = showDots && legal.includes(sq);
            return (
              <g key={sq} transform={`translate(${cx} ${cy})`}>
                {d !== 0 && <ellipse cx="1.5" cy="3.5" rx="20" ry="19" fill="rgba(0,0,0,0.35)" />}
                {d !== 0 && (
                  <g key={flipSet.has(sq) ? `f${moveNo}` : sq === game.last ? `n${moveNo}` : 's'}
                    class={`reversi-disc ${flipSet.has(sq) ? 'is-flip' : ''} ${sq === game.last && !still ? 'is-new' : ''}`}
                    style={flipSet.has(sq) ? { animationDelay: `${80 + flipSet.get(sq)! * 70}ms` } : undefined}>
                    <Disc colour={d} />
                    {flipSet.has(sq) && (
                      <g class="reversi-old" style={{ animationDelay: `${80 + flipSet.get(sq)! * 70}ms` }}><Disc colour={(3 - d) as 1 | 2} /></g>
                    )}
                  </g>
                )}
                {sq === game.last && d !== 0 && <circle r="3.2" fill="#a2434d" stroke="rgba(0,0,0,.4)" stroke-width="0.8" />}
                {isLegal && <circle r="6" class="reversi-dot" fill={game.turn === 0 ? 'rgba(20,14,10,0.55)' : 'rgba(240,230,210,0.6)'} />}
                {hintSq === sq && <circle r="21" class="reversi-hint" />}
                {kbd && cursor === sq && <rect x={-SQ / 2 + 2} y={-SQ / 2 + 2} width={SQ - 4} height={SQ - 4} rx="4" class="reversi-cursor" />}
                <rect x={-SQ / 2} y={-SQ / 2} width={SQ} height={SQ} fill="transparent" class="reversi-hit"
                  data-tut={`sq-${sqName(sq)}`} onClick={() => { setCursor(sq); setKbd(false); play(sq); }} />
              </g>
            );
          })}
        </svg>
      </div>
      <p class="reversi-status" data-tut="status" aria-live="polite">{status}</p>
      {showSetup && (
        <SetupDialog<Setup>
          title="New game of Reversi"
          bots={def.bots!}
          initial={setup}
          sideLabels={['Dark (first)', 'Light']}
          inProgress={inProgress}
          onClose={() => setShowSetup(false)}
          onStart={(s) => start(s, true)}
          extra={(d, set) => (
            <label class="reversi-check">
              <input type="checkbox" checked={d.showMoves} onChange={(e) => set({ showMoves: (e.target as HTMLInputElement).checked })} />
              Show dots on legal squares
            </label>
          )}
        />
      )}
    </div>
  );
}
