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
  apply, check, errorText, fromPosition, groupAt, init, koPoint, neighbours, parsePoint, pointName, scoreArea, toMove, tryPlay,
  type GoMove, type GoState,
} from './engine';
import { analyse, chooseMove, type Analysis, type GoLevel } from './bot';
import { GoBoard } from './Board';
import { TUT } from './tutorial';
import type { GoWorkerJob, GoWorkerReq } from './worker';
import './style.css';

interface Setup {
  mode: 'bot' | 'local';
  level: GoLevel;
  colour: 'black' | 'white' | 'random';
  size: 9 | 13;
}
const DEFAULT_SETUP: Setup = { mode: 'bot', level: 'pip', colour: 'black', size: 9 };

interface Saved {
  v: 1;
  setup: Setup;
  humanSeat: number;
  game: GoState;
  undo: GoState[];
  recorded: boolean;
}

type TutStage = 'capture' | 'ko0' | 'ko1' | 'ko2' | 'eyes' | 'eyesDone' | 'score' | 'done';

const pick = <T,>(a: T[]) => a[Math.floor(Math.random() * a.length)];

// ---------- worker plumbing (falls back to the main thread where workers are missing) ----------
type Pending = (v: { move?: GoMove; analysis?: Analysis }) => void;
let worker: Worker | null | undefined;
let reqId = 0;
const pending = new Map<number, Pending>();
function getWorker(): Worker | null {
  if (worker !== undefined) return worker;
  try {
    worker = new Worker(new URL('./worker.ts', import.meta.url), { type: 'module' });
    worker.onmessage = (e: MessageEvent<{ id: number; move?: GoMove; analysis?: Analysis }>) => {
      const f = pending.get(e.data.id);
      pending.delete(e.data.id);
      f?.(e.data);
    };
  } catch {
    worker = null;
  }
  return worker;
}
function ask(req: GoWorkerJob): Promise<{ move?: GoMove; analysis?: Analysis }> {
  const w = getWorker();
  const id = ++reqId;
  if (!w) {
    return new Promise((res) => setTimeout(() => {
      const rng = mulberry32(req.seed);
      if (req.kind === 'move') res({ move: chooseMove(req.state, req.seat, req.level, rng) });
      else res({ analysis: analyse(req.state, req.playouts, rng, 2000) });
    }, 30));
  }
  return new Promise((res) => {
    pending.set(id, res);
    w.postMessage({ ...req, id } as GoWorkerReq);
  });
}

function colourName(c: number) {
  return c === 1 ? 'Black' : 'White';
}

export default function Game({ ctx }: { ctx: GameContext }) {
  const tut = ctx.inTutorial;
  const saved = useMemo(() => (tut ? undefined : ctx.restore<Saved>()), []);
  const [setup, setSetup] = useState<Setup>(saved?.setup ?? DEFAULT_SETUP);
  const [humanSeat, setHumanSeat] = useState(saved?.humanSeat ?? 0);
  const [game, setGame] = useState<GoState>(() => {
    if (tut) return fromPosition(9, TUT.capture, 1);
    if (saved?.game?.v === 1) return saved.game;
    return init({ size: DEFAULT_SETUP.size }, randomSeed());
  });
  const [undo, setUndo] = useState<GoState[]>(saved?.undo ?? []);
  const [thinking, setThinking] = useState(false);
  const [glow, setGlow] = useState<number[]>([]);
  const [fading, setFading] = useState<{ p: number; c: number }[]>([]);
  const [showSetup, setShowSetup] = useState(false);
  const [draft, setDraft] = useState<Setup>(setup);
  const [confirm, setConfirm] = useState<null | 'resign' | 'new'>(null);
  const [tutStage, setTutStage] = useState<TutStage>('capture');
  const [message, setMessage] = useState<string>('');
  const recorded = useRef(saved?.recorded ?? false);
  const undoCount = useRef(0);
  const summary = useRef<ReturnType<GameContext['record']> | undefined>(undefined);
  const gameRef = useRef(game);
  gameRef.current = game;
  const still = prefersReducedMotion();
  const N = game.size;
  const bot = def.bots!.find((b) => b.id === setup.level)!;
  const vsBot = setup.mode === 'bot' && !tut;
  const botSeat = vsBot ? 1 - humanSeat : -1;
  const seatToMove = toMove(game);
  const myTurn = !thinking && (tut || seatToMove !== botSeat) && seatToMove >= 0;
  const names = vsBot
    ? (humanSeat === 0 ? ['You', bot.name] : [bot.name, 'You'])
    : tut ? ['You', 'White'] : ['Black', 'White'];

  // ---------- persistence ----------
  const persist = (g: GoState, u = undo, extra: Partial<Saved> = {}) => {
    if (tut) return;
    ctx.save({ v: 1, setup, humanSeat, game: g, undo: u.slice(-60), recorded: recorded.current, ...extra } satisfies Saved);
  };

  // ---------- recording the result exactly once ----------
  useEffect(() => {
    if (game.phase !== 'over' || !game.result || tut || recorded.current) return;
    recorded.current = true;
    const r = game.result;
    const me = vsBot ? humanSeat : 0;
    const outcome = r.winner < 0 ? 'draw' : r.winner === me ? 'win' : 'loss';
    summary.current = ctx.record({
      outcome,
      difficulty: vsBot ? `${N}-${setup.level}` : `${N}-local`,
      opponent: vsBot ? { rating: bot.rating, rd: 60 } : undefined,
      score: r.by === 'score' ? (r.winner === me ? r.margin : -r.margin) : undefined,
      counters: { moves: game.moves.length, captures: game.caps[me], undos: undoCount.current, ...(r.by === 'resign' ? { resigned: 1 } : {}) },
    });
    persist(game, undo, { recorded: true });
    showFinal(game);
  }, [game.phase]);

  const showFinal = (g: GoState) => {
    const r = g.result!;
    const me = vsBot ? humanSeat : -1;
    const winnerName = r.winner < 0 ? '' : names[r.winner];
    let title: string;
    let body: string;
    if (r.winner < 0) { title = 'Jigo: a draw'; body = `Black ${r.black}, White ${r.white}. Perfectly balanced. Like a tombstone.`; }
    else if (r.by === 'resign') {
      title = me === r.winner ? 'Your opponent resigns' : me >= 0 ? 'You resigned' : `${winnerName} wins by resignation`;
      body = me === r.winner ? 'Sexton Moss inclines his head. A rare courtesy.' : 'Resignation is honourable in Go. Also quicker.';
    } else {
      title = me === r.winner ? `You win by ${r.margin}` : me >= 0 ? `${winnerName} wins by ${r.margin}` : `${colourName(r.winner + 1)} wins by ${r.margin}`;
      body = `Black ${r.black}, White ${r.white} (including ${g.komi} komi). ${me === r.winner ? 'I shall inform the newspapers. They will not care.' : me >= 0 ? 'The stones are indifferent. So, alas, am I.' : 'Shake hands. Then tidy the stones away.'}`;
    }
    playSound(me === r.winner || me < 0 ? 'win' : 'oops');
    ctx.showResult({
      title, body, summary: summary.current, pose: me === r.winner || me < 0 ? 'cheer' : 'oops',
      actions: [{ label: 'Look at the board', onClick: () => {} }, { label: 'New game', primary: true, onClick: () => { setDraft(setup); setShowSetup(true); } }],
    });
  };

  // ---------- committing moves ----------
  const commit = (m: GoMove, by: 'human' | 'bot' | 'script' = 'human'): boolean => {
    const g = gameRef.current;
    const err = check(g, m);
    if (err) {
      if (by === 'human') { tell(err); playSound('oops'); }
      return false;
    }
    const next = apply(g, m);
    if (m.t === 'play') {
      const caps: { p: number; c: number }[] = [];
      for (let i = 0; i < g.board.length; i++) if (g.board[i] && !next.board[i]) caps.push({ p: i, c: g.board[i] });
      playSound(caps.length ? 'piece-capture' : 'piece-tile');
      if (caps.length && !still) {
        setFading(caps);
        setTimeout(() => setFading([]), 450);
      }
      if (caps.length && !tut && by === 'human') ctx.say(caps.length > 2 ? pick([`${caps.length} stones captured. A massacre. Discreetly done.`, 'A whole group off the board. Someone will miss them.']) : pick(['Captured. Pop it in the lid.', 'A capture. Small, but they all add up. Like damp.']), 'cheer');
      if (caps.length && by === 'bot' && !tut) ctx.say(pick(['Captured. Count your liberties, next time.', 'They took stones. Watch for atari: one liberty left.']), 'oops');
    } else if (m.t === 'pass') {
      playSound('flip');
      if (!tut && next.phase !== 'scoring') ctx.say(by === 'bot' ? `${names[g.toPlay - 1]} passes. If you think the game is over, pass too.` : 'You pass. Very restful.', 'idle');
      if (!tut && next.phase === 'scoring') ctx.say('Both passed. I have marked the stones I think are dead. Tap any stone to change it, then accept.', 'point', { important: true });
    } else if (m.t === 'resume') {
      ctx.say(`${names[botSeat]} disagrees about the dead stones. Play on and settle it on the board.`, 'think', { important: true });
    }
    setGame(next);
    gameRef.current = next;
    setGlow([]);
    setMessage('');
    persist(next);
    return true;
  };

  const tell = (t: string) => (tut ? ctx.emit('__tutorial-hint', t) : setMessage(t));

  // ---------- the bot ----------
  useEffect(() => {
    if (!vsBot || game.phase === 'over') return;
    if (toMove(game) !== botSeat) return;
    const snapshot = game;
    if (game.phase === 'scoring') {
      const id = setTimeout(() => {
        if (gameRef.current !== snapshot) return;
        commit(chooseMove(snapshot, botSeat, setup.level, mulberry32(randomSeed())), 'bot');
      }, 500);
      return () => clearTimeout(id);
    }
    setThinking(true);
    const t0 = Date.now();
    let live = true;
    ask({ kind: 'move', state: snapshot, seat: botSeat, level: setup.level, seed: randomSeed() }).then(({ move }) => {
      const wait = Math.max(0, (still ? 150 : 450) - (Date.now() - t0));
      setTimeout(() => {
        if (!live || gameRef.current !== snapshot) return;
        setThinking(false);
        if (move) commit(move, 'bot');
      }, wait);
    });
    return () => { live = false; setThinking(false); };
  }, [game, botSeat]);

  // ---------- tutorial stages ----------
  const loadStage = (st: TutStage) => {
    let g: GoState;
    if (st === 'ko0') {
      g = fromPosition(9, TUT.ko, 2);
      g = apply(g, { t: 'play', p: parsePoint(9, 'F5') });
    } else if (st === 'eyes') g = fromPosition(9, TUT.eyes, 1);
    else if (st === 'score') g = fromPosition(9, TUT.score, 1);
    else g = fromPosition(9, TUT.capture, 1);
    setGame(g);
    gameRef.current = g;
    setTutStage(st);
  };
  const tutGlow: number[] = !tut ? [] : tutStage === 'capture' ? [parsePoint(9, 'E6')] : tutStage === 'ko0' || tutStage === 'ko2' ? [parsePoint(9, 'E5')]
    : tutStage === 'eyes' ? [parsePoint(9, 'D1')] : tutStage === 'score' && game.phase === 'scoring' && !game.dead.length ? [parsePoint(9, 'B7')] : [];
  const tutMarks = tut && tutStage === 'capture' ? groupAt(game.board, 9, parsePoint(9, 'E5')).libs : [];

  const onTutPoint = (i: number) => {
    const name = pointName(9, i);
    const g = gameRef.current;
    if (tutStage === 'capture') {
      if (name !== 'E6') return tell('Play on the white stone’s last liberty: the glowing point above it.');
      commit({ t: 'play', p: i }, 'script');
      ctx.emit('tut-capture');
      setTimeout(() => loadStage('ko0'), 1100);
    } else if (tutStage === 'ko0') {
      if (name !== 'E5') return tell('Tap the glowing point, where your stone was just taken.');
      const r = tryPlay(g, i);
      if ('error' in r) { playSound('oops'); setMessage(errorText(r.error)); }
      setTutStage('ko1');
      ctx.emit('tut-ko');
    } else if (tutStage === 'ko1') {
      if (name === 'E5') return tell('Not yet: play somewhere else first.');
      if (!commit({ t: 'play', p: i })) return;
      ctx.emit('tut-tenuki');
      setTimeout(() => {
        const reply = ['C3', 'G7', 'B8', 'H2', 'C5'].map((n) => parsePoint(9, n)).find((p) => !gameRef.current.board[p] && !('error' in tryPlay(gameRef.current, p)));
        if (reply != null) commit({ t: 'play', p: reply }, 'script');
        setTutStage('ko2');
      }, 600);
    } else if (tutStage === 'ko2') {
      if (name !== 'E5') return tell('Retake the ko at the glowing point.');
      commit({ t: 'play', p: i });
      ctx.emit('tut-retake');
      setTimeout(() => loadStage('eyes'), 1100);
    } else if (tutStage === 'eyes') {
      if (name !== 'D1') return tell('Play in the middle of the three empty points. That splits the space into two eyes.');
      commit({ t: 'play', p: i });
      setTutStage('eyesDone');
      ctx.emit('tut-eyes');
    } else if (tutStage === 'score' && g.phase === 'scoring') {
      if (!g.board[i]) return tell('Tap the white stone on the left: it is dead.');
      commit({ t: 'toggle', p: i });
      if (gameRef.current.dead.includes(parsePoint(9, 'B7'))) ctx.emit('tut-dead');
    } else if (tutStage === 'score') tell('Tap Pass first.');
  };

  // ---------- human input ----------
  const onPoint = (i: number) => {
    if (tut) return onTutPoint(i);
    const g = gameRef.current;
    if (!myTurn) return;
    if (g.phase === 'scoring') {
      if (!g.board[i]) return;
      playSound('tap');
      commit({ t: 'toggle', p: i });
      return;
    }
    if (g.phase !== 'play') return;
    const before = g;
    if (commit({ t: 'play', p: i })) {
      if (vsBot) { const u = [...undo, before]; setUndo(u); persist(gameRef.current, u); }
    }
  };
  const onPass = () => {
    if (tut) {
      if (tutStage !== 'score' || game.phase !== 'play') return tell('Not now: follow the lesson.');
      commit({ t: 'pass' }, 'script');
      setTimeout(() => {
        commit({ t: 'pass' }, 'script');
        const g = { ...gameRef.current, dead: [] };
        setGame(g);
        gameRef.current = g;
        ctx.emit('tut-pass');
      }, 500);
      return;
    }
    if (!myTurn || game.phase !== 'play') return;
    const before = game;
    if (commit({ t: 'pass' }) && vsBot) { const u = [...undo, before]; setUndo(u); persist(gameRef.current, u); }
  };
  const onAccept = () => {
    if (game.phase !== 'scoring') return;
    if (tut) {
      if (!game.dead.length) return tell('Mark the dead white stone first.');
      let g = apply(game, { t: 'accept' });
      g = apply(g, { t: 'accept' });
      setGame(g);
      gameRef.current = g;
      ctx.emit('tut-accept');
      playSound('win');
      return;
    }
    if (vsBot) { if (toMove(game) === humanSeat) commit({ t: 'accept' }); }
    else { commit({ t: 'accept' }); commit({ t: 'accept' }); }
  };
  const onResume = () => {
    if (game.phase !== 'scoring' || tut) return;
    commit({ t: 'resume' });
  };
  const onUndo = () => {
    if (!vsBot || !undo.length || thinking || game.phase === 'over') return;
    const u = undo.slice(0, -1);
    const g = undo[undo.length - 1];
    setUndo(u);
    setGame(g);
    gameRef.current = g;
    undoCount.current++;
    persist(g, u);
    playSound('flip');
    ctx.say(pick(['Undone. If only life had that button.', 'Taken back. I saw nothing.']), 'idle');
  };
  const onResign = () => {
    if (game.phase === 'over') return;
    const seat = vsBot ? humanSeat : game.phase === 'play' ? game.toPlay - 1 : 0;
    commit({ t: 'resign', seat });
  };

  // ---------- hints ----------
  useEffect(() => {
    ctx.setHint(() => {
      const g = gameRef.current;
      if (tut) {
        if (tutStage === 'capture') return 'Fill the white stone’s last liberty.';
        return null;
      }
      if (g.phase === 'over') return 'The game is over. New game starts another. Hope springs, briefly.';
      if (g.phase === 'scoring') return 'Tap any stone that cannot escape capture to mark its whole group dead, then Accept. Marked stones count for the side surrounding them.';
      if (!myTurn) return 'It is not your move. Waiting is half of Go. The other half is regret.';
      ctx.say('Let me look. Hmm. Random games. Hundreds of them.', 'think');
      ask({ kind: 'hint', state: g, playouts: g.size <= 9 ? 3000 : 2000, seed: randomSeed() }).then(({ analysis }) => {
        if (!analysis || gameRef.current !== g) return;
        ctx.say(explain(g, analysis), 'think', { important: true });
        if (analysis.best >= 0) setGlow([analysis.best]);
      });
      return null;
    });
    return () => ctx.setHint(null);
  }, [tut, tutStage, myTurn]);

  // ---------- toolbar ----------
  useEffect(() => {
    const what = tut ? 'Lesson' : vsBot ? `${N}×${N} · vs ${bot.name} · you are ${colourName(humanSeat + 1)}` : `${N}×${N} · two players, one board`;
    ctx.setToolbar(
      <div class="go-bar">
        <span class="go-bar__what">{what}</span>
        <button class="btn btn--small" data-tut="newgame" onClick={() => { if (tut) return; setDraft(setup); setShowSetup(true); }}>New game</button>
      </div>,
    );
  }, [setup, humanSeat, N, tut]);

  const startNew = (su: Setup) => {
    if (!tut && !recorded.current && game.moves.length > 4 && game.phase !== 'over') {
      ctx.record({ outcome: 'abandon', difficulty: su.mode === 'bot' ? `${game.size}-${setup.level}` : `${game.size}-local`, opponent: setup.mode === 'bot' ? { rating: bot.rating, rd: 60 } : undefined });
    }
    const seat = su.mode === 'local' ? 0 : su.colour === 'random' ? (Math.random() < 0.5 ? 0 : 1) : su.colour === 'white' ? 1 : 0;
    const g = init({ size: su.size }, randomSeed());
    recorded.current = false;
    summary.current = undefined;
    setSetup(su);
    setHumanSeat(seat);
    setGame(g);
    gameRef.current = g;
    setUndo([]);
    undoCount.current = 0;
    setGlow([]);
    setMessage('');
    ctx.save({ v: 1, setup: su, humanSeat: seat, game: g, undo: [], recorded: false } satisfies Saved);
    playSound('flip');
    const b = def.bots!.find((x) => x.id === su.level)!;
    ctx.say(su.mode === 'local' ? 'Two players. Black first. Try not to argue about the dead stones.' : seat === 0 ? `You have Black, so you move first. ${b.name} has White and 7 komi.` : `You have White and 7 komi. ${b.name} opens.`, 'wave');
  };

  // ---------- derived ----------
  const ko = game.phase === 'play' ? koPoint(game) : -1;
  const deadSet = useMemo(() => new Set(game.dead), [game.dead]);
  const score = useMemo(() => (game.phase !== 'play' ? scoreArea(game.board, N, game.dead, game.komi) : null), [game.board, game.dead, game.phase, N]);
  const lastMove = game.moves[game.moves.length - 1];
  const last = lastMove && lastMove.p >= 0 ? lastMove.p : -1;
  const status = (() => {
    if (game.phase === 'over' && game.result) {
      const r = game.result;
      if (r.by === 'resign') return `${names[1 - r.winner]} resigned. ${names[r.winner]} win${names[r.winner] === 'You' ? '' : 's'}.`;
      return r.winner < 0 ? `A draw: ${r.black} each.` : `${colourName(r.winner + 1)} wins by ${r.margin}.`;
    }
    if (game.phase === 'scoring') return vsBot ? 'Tap stones to mark them dead or alive, then accept.' : 'Agree which stones are dead (tap to mark), then accept.';
    if (thinking) return `${names[seatToMove]} is thinking…`;
    const who = names[game.toPlay - 1];
    const lp = lastMove && lastMove.p < 0 ? `${names[lastMove.c - 1]} passed. ` : '';
    return `${lp}${who === 'You' ? 'Your move' : `${who} to play`} (${colourName(game.toPlay)}).`;
  })();
  const interactive = tut ? tutStage !== 'eyesDone' && tutStage !== 'done' : myTurn && game.phase !== 'over';
  const ghost = game.phase === 'play' && interactive ? game.toPlay : 0;
  const humanTurnScoring = game.phase === 'scoring' && (!vsBot || toMove(game) === humanSeat || tut);

  return (
    <div class={`go ${still ? 'go--still' : ''} go--n${N}`}>
      <div class="go-main">
        <div class="go-boardwrap">
          <GoBoard
            N={N} board={game.board} last={last} ko={ko} dead={deadSet} owner={score?.owner ?? null}
            ghost={ghost} interactive={interactive} onPoint={onPoint}
            marks={tutMarks} glow={[...glow, ...tutGlow]} fading={fading}
            label={`Go board, ${N} by ${N}. ${status}`}
          />
        </div>
        <aside class="go-side">
          <div class="go-players">
            {[0, 1].map((seat) => (
              <div class={`go-player ${game.phase === 'play' && game.toPlay - 1 === seat ? 'is-turn' : ''}`}>
                <span class={`go-player__stone go-player__stone--${seat ? 'w' : 'b'}`} aria-hidden="true" />
                <span class="go-player__name">{names[seat]}{vsBot && seat === botSeat ? <small> ~{bot.rating}</small> : null}</span>
                <span class="go-player__caps" title="Stones captured">{game.caps[seat]} taken{seat === 1 ? ` · +${game.komi} komi` : ''}</span>
              </div>
            ))}
          </div>
          <p class="go-status" aria-live="polite">{status}</p>
          {message && <p class="go-msg">{message}</p>}

          {score && (
            <div class="go-score" data-tut="score">
              <div><span class="go-player__stone go-player__stone--b" /> Black: {score.blackStones} stones + {score.blackTerritory} points = <strong>{score.black}</strong></div>
              <div><span class="go-player__stone go-player__stone--w" /> White: {score.whiteStones} + {score.whiteTerritory} + {game.komi} komi = <strong>{score.white}</strong></div>
              <div class="go-score__lead">{score.black === score.white ? 'Level.' : `${score.black > score.white ? 'Black' : 'White'} ahead by ${Math.abs(score.black - score.white)}`}</div>
            </div>
          )}

          <div class="go-actions">
            {game.phase === 'play' && (
              <>
                <button class="btn btn--small" data-tut="pass" disabled={!tut && !myTurn} onClick={onPass}>Pass</button>
                {vsBot && <button class="btn btn--small" data-tut="undo" disabled={!undo.length || thinking} onClick={onUndo}>Undo</button>}
                {!tut && <button class="btn btn--small btn--ghost" data-tut="resign" onClick={() => setConfirm('resign')}>Resign</button>}
              </>
            )}
            {game.phase === 'scoring' && (
              <>
                <button class="btn btn--small btn--primary" data-tut="accept" disabled={!humanTurnScoring} onClick={onAccept}>{vsBot || tut ? 'Accept score' : 'Both agree: accept'}</button>
                {!tut && <button class="btn btn--small" onClick={onResume}>Resume play</button>}
              </>
            )}
            {game.phase === 'over' && !tut && (
              <button class="btn btn--small btn--primary" onClick={() => { setDraft(setup); setShowSetup(true); }}>New game</button>
            )}
            {tut && tutStage === 'eyesDone' && (
              <button class="btn btn--small btn--primary" data-tut="continue" onClick={() => { loadStage('score'); ctx.emit('tut-next'); }}>Continue</button>
            )}
          </div>
          <p class="go-rules">Chinese area scoring · komi {game.komi} · no repeating positions (superko) · two passes end play.</p>
        </aside>
      </div>

      {showSetup && (
        <Modal onClose={() => setShowSetup(false)} label="New game">
          <SetupForm draft={draft} setDraft={setDraft} />
          <div class="modal__actions">
            <button class="btn" onClick={() => setShowSetup(false)}>Cancel</button>
            <button class="btn btn--primary" onClick={() => {
              setShowSetup(false);
              if (!recorded.current && game.moves.length > 4 && game.phase !== 'over') setConfirm('new');
              else startNew(draft);
            }}>Start</button>
          </div>
        </Modal>
      )}
      {confirm && (
        <Modal onClose={() => setConfirm(null)} label={confirm === 'resign' ? 'Resign?' : 'Abandon this game?'}>
          <h2>{confirm === 'resign' ? 'Resign this game?' : 'Abandon this game?'}</h2>
          <p class="center">{confirm === 'resign' ? 'Resigning is perfectly polite in Go. It still counts as a loss.' : 'The game in progress will count as abandoned. The stones will not mind.'}</p>
          <div class="modal__actions">
            <button class="btn" onClick={() => setConfirm(null)}>Keep playing</button>
            <button class="btn btn--primary" onClick={() => { const c = confirm; setConfirm(null); if (c === 'resign') onResign(); else startNew(draft); }}>{confirm === 'resign' ? 'Resign' : 'Start anyway'}</button>
          </div>
        </Modal>
      )}
    </div>
  );
}

/** Teach with the suggested move: name the tactic, else report the playouts honestly. */
function explain(s: GoState, a: Analysis): string {
  const N = s.size;
  if (a.best < 0) return 'Nothing useful is left: every point is settled. Pass, and the game ends when your opponent passes too.';
  const name = pointName(N, a.best);
  const r = tryPlay(s, a.best);
  const pct = Math.round(a.winrate * 100);
  const tail = ` In ${a.playouts} random games played out from there you win about ${pct}%.`;
  if (!('error' in r)) {
    if (r.captured.length) return `Capture at ${name}: it takes ${r.captured.length} stone${r.captured.length > 1 ? 's' : ''} whose last liberty that was.${tail}`;
    const c = s.toPlay;
    const nb = neighbours(N)[a.best];
    for (const q of nb) {
      if (s.board[q] === c && groupAt(s.board, N, q).libs.length === 1) return `Your stones next to ${name} are in atari (one liberty left). Extending to ${name} gives them more room to breathe.${tail}`;
    }
    for (const q of nb) {
      if (s.board[q] === 3 - c && groupAt(r.board, N, q).libs.length === 1) return `Atari at ${name}: the stones next to it are left with one liberty. They must run, or be taken.${tail}`;
    }
  }
  if (s.moves.length < 6) return `Try ${name}. Early on, claim open areas near the corners and centre; stones there make territory easily.${tail}`;
  return `Try ${name}.${tail}`;
}

function SetupForm({ draft, setDraft }: { draft: Setup; setDraft: (s: Setup) => void }) {
  const up = (p: Partial<Setup>) => setDraft({ ...draft, ...p });
  return (
    <div class="go-setup">
      <h2>New game of Go</h2>
      <label class="go-setup__row"><span>Players</span>
        <Segmented options={[{ id: 'bot', label: 'Against the club' }, { id: 'local', label: 'Two players' }]} value={draft.mode} onChange={(v) => up({ mode: v as Setup['mode'] })} label="Players" />
      </label>
      <label class="go-setup__row"><span>Board</span>
        <Segmented options={[{ id: '9', label: '9 × 9' }, { id: '13', label: '13 × 13' }]} value={String(draft.size)} onChange={(v) => up({ size: +v as 9 | 13 })} label="Board size" />
      </label>
      <p class="go-setup__note">{draft.size === 9 ? '9 × 9 is quick: about 20 minutes, and fits any phone.' : '13 × 13 is roomier and longer. Best on a tablet or computer. Bots are weaker here.'}</p>
      {draft.mode === 'bot' && (
        <>
          <label class="go-setup__row"><span>You play</span>
            <Segmented options={[{ id: 'black', label: 'Black (first)' }, { id: 'white', label: 'White' }, { id: 'random', label: 'Random' }]} value={draft.colour} onChange={(v) => up({ colour: v as Setup['colour'] })} label="Your colour" />
          </label>
          <div class="go-setup__row"><span>Opponent</span></div>
          <BotPicker bots={def.bots!} value={draft.level} onChange={(id) => up({ level: id as GoLevel })} />
        </>
      )}
      <p class="go-setup__note">White receives 7 points of komi for moving second. Area scoring: stones on the board plus surrounded empty points.</p>
    </div>
  );
}
