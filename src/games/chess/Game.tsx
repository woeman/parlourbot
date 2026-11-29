import { useEffect, useMemo, useRef, useState } from 'preact/hooks';
import { Suspense, lazy } from 'preact/compat';
import type { GameContext } from '@/core/context';
import type { PodrickPose } from '@/podrick/Podrick';
import type { ResultSummary } from '@/core/profiles';
import { Segmented } from '@/ui/Segmented';
import { Modal } from '@/ui/Modal';
import { playSound } from '@/ui/sound';
import { fmtTime } from '@/ui/format';
import { BotPicker } from '@/cards/BotPicker';
import { tutorialBus, TUTORIAL_HINT_EVENT } from '@/tutorial/bus';
import {
  Chess, newGame, playMove, takeBack, endGame, gamePgn, turnOf, type ChessGame, type Color, type MoveInfo, type PieceType, PIECE_NAMES,
} from './engine';
import { Board, lastMoveOf, type Arrow, type Mark } from './Board';
import { PieceIcon } from './pieces';
import { botMove, botAnalyse, botAcceptsDraw } from './botClient';
import { levelSpec } from './bot';
import { ideaOf, explainPlayed } from './explain';
import { TUTORIAL_STAGES } from './tutorial';
import def from './def';
import { readMode, writeMode, withAcademySlot } from './academy/progress';
import './style.css';

type ClockId = 'none' | '10' | '5+3';
interface Setup { mode: 'bot' | 'local'; level: string; color: Color | 'random'; clock: ClockId; rated: boolean }
interface Saved {
  v: 1;
  setup: Setup;
  game?: ChessGame;
  me?: Color;
  clocks?: { w: number; b: number };
  recorded?: boolean;
  flipped?: boolean;
}
const CLOCKS: Record<ClockId, { base: number; inc: number } | null> = { none: null, '10': { base: 600_000, inc: 0 }, '5+3': { base: 300_000, inc: 3000 } };
const DEFAULT_SETUP: Setup = { mode: 'bot', level: 'curate', color: 'w', clock: 'none', rated: true };
const TERMINATION_TEXT: Record<string, string> = {
  checkmate: 'by checkmate', stalemate: 'by stalemate', fifty: 'by the fifty-move rule', threefold: 'by threefold repetition',
  insufficient: 'as neither side can mate', resign: 'by resignation', timeout: 'on time', agreement: 'by agreement',
};
const botName = (id: string) => def.bots!.find((b) => b.id === id)?.name ?? 'The club';
const botRating = (id: string) => def.bots!.find((b) => b.id === id)?.rating ?? 1100;
const other = (c: Color): Color => (c === 'w' ? 'b' : 'w');

export default function Game({ ctx }: { ctx: GameContext }) {
  const [mode, setMode] = useState<'play' | 'academy'>(() => (ctx.inTutorial ? 'play' : readMode(ctx)));
  const playCtx = useMemo(() => withAcademySlot(ctx), [ctx]);
  if (ctx.inTutorial) return <TutorialChess ctx={ctx} />;
  const go = (m: 'play' | 'academy') => { writeMode(ctx, m); setMode(m); };
  if (mode === 'academy') {
    return (
      <Suspense fallback={<p class="chess__status">Podrick is unlocking the Academy…</p>}>
        <Academy ctx={ctx} onExit={() => go('play')} />
      </Suspense>
    );
  }
  return <PlayChess ctx={playCtx} onAcademy={() => go('academy')} />;
}

const Academy = lazy(() => import('./academy/Academy'));

// ======================================================================= play

function PlayChess({ ctx, onAcademy }: { ctx: GameContext; onAcademy: () => void }) {
  const saved = useMemo(() => ctx.restore<Saved>(), []);
  const resume = saved?.game && !saved.game.result ? saved : undefined;
  const [setup, setSetup] = useState<Setup>(resume?.setup ?? saved?.setup ?? DEFAULT_SETUP);
  const [game, setGame] = useState<ChessGame>(resume?.game ?? newGame());
  const [me, setMe] = useState<Color>(resume?.me ?? 'w');
  const [clocks, setClocks] = useState<{ w: number; b: number } | null>(resume?.clocks ?? null);
  const [flipped, setFlipped] = useState(resume?.flipped ?? false);
  const [showSetup, setShowSetup] = useState(!resume);
  const [thinking, setThinking] = useState(false);
  const [hintArrow, setHintArrow] = useState<Arrow[]>([]);
  const [confirm, setConfirm] = useState<null | 'resign' | 'draw-local' | { pgn: string }>(null);
  const [tick, setTick] = useState(0);
  const recorded = useRef(resume?.recorded ?? false);
  const turnStart = useRef(Date.now());
  const token = useRef(0);
  const gameRef = useRef(game);
  gameRef.current = game;
  const clocksRef = useRef(clocks);
  clocksRef.current = clocks;

  const vsBot = setup.mode === 'bot';
  const turn = turnOf(game);
  const botColor: Color | null = vsBot ? other(me) : null;
  const botTurn = vsBot && turn === botColor && !game.result;
  const rated = vsBot && setup.rated;
  const orientation: Color = flipped ? other(vsBot ? me : 'w') : vsBot ? me : 'w';
  const lastMove = lastMoveOf(game);

  // ---- persistence ----
  useEffect(() => {
    ctx.save({ v: 1, setup, game: game.result ? undefined : game, me, clocks: clocks ?? undefined, recorded: recorded.current, flipped } satisfies Saved);
  }, [game, setup, me, clocks, flipped]);

  // ---- clocks ----
  const live = clocks && !game.result && game.moves.length > 0;
  useEffect(() => {
    if (!live) return;
    const t = setInterval(() => setTick((x) => x + 1), 200);
    return () => clearInterval(t);
  }, [live]);
  const remaining = (c: Color) => {
    if (!clocks) return 0;
    const base = clocks[c];
    return live && turn === c ? Math.max(0, base - (Date.now() - turnStart.current)) : base;
  };
  useEffect(() => {
    if (!live) return;
    if (remaining(turn) <= 0) finish(endGame(gameRef.current, 'timeout', turn));
  }, [tick]);

  // ---- making moves ----
  const commit = (uci: string) => {
    const g = gameRef.current;
    const n = playMove(g, uci);
    if (!n) return false;
    const mover = turnOf(g);
    if (clocksRef.current && CLOCKS[setup.clock]) {
      const spent = g.moves.length === 0 ? 0 : Date.now() - turnStart.current;
      const c = { ...clocksRef.current };
      c[mover] = Math.max(0, c[mover] - spent) + (g.moves.length > 0 ? CLOCKS[setup.clock]!.inc : 0);
      setClocks(c);
    }
    turnStart.current = Date.now();
    setHintArrow([]);
    setGame(n);
    if (n.result) finish(n);
    return true;
  };

  const onBoardMove = (m: MoveInfo) => {
    if (botTurn || thinking) return;
    commit(m.uci);
  };

  // bot replies
  useEffect(() => {
    if (!botTurn || showSetup) return;
    const my = ++token.current;
    setThinking(true);
    const L = levelSpec(setup.level);
    let budget = L.timeMs;
    if (clocks && botColor) budget = Math.min(budget, Math.max(150, remaining(botColor) / 40));
    const started = Date.now();
    botMove(game, setup.level, budget).then((ch) => {
      const wait = Math.max(0, 380 - (Date.now() - started));
      setTimeout(() => {
        if (token.current !== my) return;
        setThinking(false);
        const before = gameRef.current;
        if (!commit(ch.uci)) return;
        if (!before.result) remark(before, ch.uci);
      }, wait);
    }).catch(() => { if (token.current === my) setThinking(false); });
    return () => { token.current++; setThinking(false); };
  }, [game, botTurn, showSetup]);

  const remark = (before: ChessGame, uci: string) => {
    const c = new Chess(before.fen);
    const mi = c.find(uci);
    if (!mi) return;
    if (mi.check && !mi.mate) ctx.say(pick(['Check. Your king is being spoken to.', 'Check. Do something about the king, please.', 'Check. Mind the king. Someone ought to.']), 'oops');
    else if (mi.captured && mi.captured !== 'p') ctx.say(`${botName(setup.level)} takes your ${PIECE_NAMES[mi.captured]}. Pieces go. So do we all.`, 'oops');
  };

  // ---- ending ----
  const finish = (g: ChessGame) => {
    setGame(g);
    if (recorded.current) return;
    recorded.current = true;
    token.current++;
    setThinking(false);
    const myScore = g.result === '1/2-1/2' ? 0.5 : (g.result === '1-0') === (me === 'w') ? 1 : 0;
    const how = TERMINATION_TEXT[g.termination ?? ''] ?? '';
    let summary: ResultSummary | undefined;
    if (vsBot) {
      summary = ctx.record({
        outcome: myScore === 1 ? 'win' : myScore === 0 ? (g.termination === 'resign' ? 'abandon' : 'loss') : 'draw',
        difficulty: setup.level,
        opponent: setup.rated ? { rating: botRating(setup.level), rd: 60 } : undefined,
        counters: { gamesPlayed: 1, movesPlayed: Math.ceil(g.moves.length / 2), checkmates: g.termination === 'checkmate' && myScore === 1 ? 1 : 0 },
      });
    }
    let title: string, body: string, pose: PodrickPose;
    if (!vsBot) {
      title = g.result === '1/2-1/2' ? 'A draw' : g.result === '1-0' ? 'White wins' : 'Black wins';
      body = g.result === '1/2-1/2' ? `Drawn ${how}. Nobody wins. Very English.` : `${title} ${how}. The other player may sulk now.`;
      pose = 'bow';
    } else if (myScore === 1) {
      title = 'You win'; body = `You beat ${botName(setup.level)} ${how}. They are taking it badly. Quietly. In the conservatory.`; pose = 'cheer';
    } else if (myScore === 0) {
      title = `${botName(setup.level)} wins`; body = `Lost ${how}. Chess is cruel. So is the weather. Both improve with practice.`; pose = 'oops';
    } else {
      title = 'A draw'; body = `Drawn ${how}. Half a point each. Like a shared umbrella.`; pose = 'bow';
    }
    if (vsBot && !setup.rated) body += ' (Unrated game.)';
    setTimeout(() => {
      playSound(myScore === 1 || !vsBot ? 'win' : myScore === 0 ? 'oops' : 'chime');
      ctx.showResult({
        title, body, summary, pose,
        actions: [
          { label: 'Copy game', onClick: () => copyPgn(g) },
          { label: 'Look at the board', onClick: () => {} },
          { label: 'New game', primary: true, onClick: () => setShowSetup(true) },
        ],
      });
    }, 700);
  };

  const pgnHeaders = (): Record<string, string> => {
    const myName = 'You';
    if (!vsBot) return { White: 'White', Black: 'Black', Event: 'Pass and play' };
    const bot = `${botName(setup.level)} (~${botRating(setup.level)})`;
    return { White: me === 'w' ? myName : bot, Black: me === 'b' ? myName : bot, Event: setup.rated ? 'Rated club game' : 'Casual club game' };
  };
  const copyPgn = (g: ChessGame = gameRef.current) => {
    const pgn = gamePgn(g, pgnHeaders());
    const done = () => ctx.say('Copied. Paste it anywhere you like. Most people never do.', 'bow', { important: true });
    if (navigator.clipboard?.writeText) navigator.clipboard.writeText(pgn).then(done, () => setConfirm({ pgn }));
    else setConfirm({ pgn });
  };

  // ---- start a new game ----
  const start = (s: Setup) => {
    if (!gameRef.current.result && gameRef.current.moves.length >= 2 && vsBot && !recorded.current && setup.rated) {
      // abandoning a rated game counts as resigning it
      finishSilently(endGame(gameRef.current, 'resign', me));
    }
    const color: Color = s.mode === 'local' ? 'w' : s.color === 'random' ? (Math.random() < 0.5 ? 'w' : 'b') : s.color;
    token.current++;
    recorded.current = false;
    setSetup(s);
    setMe(color);
    setFlipped(false);
    setGame(newGame());
    setHintArrow([]);
    const cl = CLOCKS[s.clock];
    setClocks(cl ? { w: cl.base, b: cl.base } : null);
    turnStart.current = Date.now();
    setShowSetup(false);
    if (s.mode === 'bot') {
      ctx.say(color === 'w'
        ? `${botName(s.level)} sits down opposite. You have White. Move first; they are waiting, eternally.`
        : `You have Black. ${botName(s.level)} moves first. Brace yourself, as for most things.`, 'bow');
    } else ctx.say('Pass and play. White moves first, then hand the device over. Try not to drop it.', 'bow');
  };
  const finishSilently = (g: ChessGame) => {
    recorded.current = true;
    ctx.record({ outcome: 'abandon', difficulty: setup.level, opponent: { rating: botRating(setup.level), rd: 60 }, counters: { gamesPlayed: 1 } });
    void g;
  };

  // ---- buttons ----
  const canTakeBack = !rated && game.moves.length > 0 && !thinking && !game.result;
  const doTakeBack = () => {
    const g = gameRef.current;
    // vs the bot, take back your move and its reply
    let n = 1;
    if (vsBot) n = turnOf(g) === me ? 2 : 1;
    n = Math.min(n, g.moves.length);
    token.current++;
    setThinking(false);
    recorded.current = false;
    setGame(takeBack(g, n));
    setHintArrow([]);
    ctx.say(pick(['Taken back. If only life had that button.', 'Undone. As though it never happened. Lovely.', 'Back it goes. Nobody saw. I saw.']), 'idle');
  };
  const offerDraw = async () => {
    const g = gameRef.current;
    if (g.result) return;
    if (!vsBot) { setConfirm('draw-local'); return; }
    if (g.moves.length < 10) { ctx.say('A draw, already? Play a few moves first. Show willing.', 'idle', { important: true }); return; }
    ctx.say(`${botName(setup.level)} considers your offer…`, 'think', { important: true });
    const yes = await botAcceptsDraw(g, botColor!);
    if (gameRef.current !== g) return;
    if (yes) finish(endGame(g, 'agreement'));
    else ctx.say(pick(['Declined. They think they are winning. They may be right.', 'Declined, with a small cough. Play on.']), 'oops', { important: true });
  };
  const explain = () => {
    const g = gameRef.current;
    if (!g.moves.length) { ctx.say('Nothing has happened yet. A familiar feeling.', 'idle', { important: true }); return; }
    const c = new Chess(g.startFen);
    for (const u of g.moves.slice(0, -1)) c.move(u);
    const viewer: Color = vsBot ? me : turnOf(g);
    const text = explainPlayed(c.fen(), g.moves[g.moves.length - 1], viewer);
    const lm = lastMoveOf(g)!;
    setHintArrow([{ from: lm.from, to: lm.to, color: 'info' }]);
    ctx.say(text, 'point', { important: true, timeoutMs: 12000 });
  };

  // hint (the lightbulb)
  useEffect(() => {
    ctx.setHint(() => {
      const g = gameRef.current;
      if (g.result) return 'The game is over. Hints are wasted on the past. I would know.';
      if (rated) return 'No hints in a rated game. Untick "Rated" next time, or rely on wit.';
      if (botTurn) return 'Wait for your turn. Patience is the only virtue I have left.';
      ctx.say('Let me look. Hmm. Hmm…', 'think', { important: true });
      botAnalyse(g, 800).then((a) => {
        if (gameRef.current !== g || !a.uci) return;
        const c = new Chess(g.fen);
        const mi = c.find(a.uci)!;
        setHintArrow([{ from: mi.from, to: mi.to, color: 'good' }]);
        ctx.say(`Try ${mi.san}. ${ideaOf(g.fen, a.uci, a.pv)}`, 'point', { important: true, timeoutMs: 12000 });
      });
      return null;
    });
    return () => ctx.setHint(null);
  }, [rated, botTurn]);

  // toolbar
  useEffect(() => {
    ctx.setToolbar(
      <>
        <button class="btn btn--small btn--primary" data-tut="newgame" onClick={() => setShowSetup(true)}>New game</button>
        <button class="btn btn--small" onClick={() => setFlipped((f) => !f)} aria-label="Flip the board">Flip board</button>
        <button class="btn btn--small" data-tut="academy" onClick={onAcademy}>Academy</button>
      </>,
    );
  }, []);

  const resign = () => {
    finish(endGame(gameRef.current, 'resign', vsBot ? me : turnOf(gameRef.current)));
    setConfirm(null);
  };

  const topColor = other(orientation);
  const nameOf = (c: Color) => (vsBot ? (c === me ? 'You' : `${botName(setup.level)} ~${botRating(setup.level)}`) : c === 'w' ? 'White' : 'Black');
  const status = game.result ? resultLine(game) : thinking ? `${botName(setup.level)} is thinking…` : vsBot ? (turn === me ? 'Your move' : '') : `${turn === 'w' ? 'White' : 'Black'} to move`;

  return (
    <div class="chess">
      <div class="chess__main">
        <PlayerStrip game={game} color={topColor} name={nameOf(topColor)} clock={clocks ? remaining(topColor) : null} active={turn === topColor && !game.result} thinking={thinking && botColor === topColor} />
        <Board
          fen={game.fen}
          orientation={orientation}
          movable={game.result ? 'none' : vsBot ? me : 'turn'}
          interactive={!botTurn && !game.result}
          onMove={onBoardMove}
          lastMove={lastMove}
          arrows={hintArrow}
          label="Chess board"
        />
        <PlayerStrip game={game} color={orientation} name={nameOf(orientation)} clock={clocks ? remaining(orientation) : null} active={turn === orientation && !game.result} thinking={thinking && botColor === orientation} />
      </div>
      <aside class="chess__side">
        <p class="chess__status" aria-live="polite">{status}{rated && !game.result ? <span class="chess__rated">Rated</span> : null}</p>
        <div class="chess__actions" data-tut="actions">
          <button class="btn btn--small" disabled={!canTakeBack} onClick={doTakeBack} title={rated ? 'No takebacks in rated games' : 'Take back a move'}>Take back</button>
          <button class="btn btn--small" disabled={!!game.result || game.moves.length === 0} onClick={offerDraw}>Offer draw</button>
          <button class="btn btn--small" disabled={!!game.result || game.moves.length === 0} onClick={() => setConfirm('resign')}>Resign</button>
          <button class="btn btn--small" disabled={game.moves.length === 0} onClick={explain}>Explain last move</button>
          <button class="btn btn--small" disabled={game.moves.length === 0} onClick={() => copyPgn()}>Copy game</button>
        </div>
        <MoveList game={game} />
      </aside>

      {showSetup && <SetupModal initial={setup} onStart={start} onClose={() => setShowSetup(false)} inProgress={!game.result && game.moves.length >= 2 && rated} />}
      {confirm === 'resign' && (
        <Modal onClose={() => setConfirm(null)} label="Resign?">
          <h2>Resign?</h2>
          <p class="center">You lose the game at once. Dignified, in its way.</p>
          <div class="modal__actions">
            <button class="btn" onClick={() => setConfirm(null)}>Play on</button>
            <button class="btn btn--primary" onClick={resign}>Resign</button>
          </div>
        </Modal>
      )}
      {confirm === 'draw-local' && (
        <Modal onClose={() => setConfirm(null)} label="Draw offered">
          <h2>A draw is offered</h2>
          <p class="center">{turn === 'w' ? 'Black' : 'White'}, do you accept a draw? Hand the device over and ask.</p>
          <div class="modal__actions">
            <button class="btn" onClick={() => setConfirm(null)}>No, play on</button>
            <button class="btn btn--primary" onClick={() => { setConfirm(null); finish(endGame(gameRef.current, 'agreement')); }}>Accept draw</button>
          </div>
        </Modal>
      )}
      {confirm && typeof confirm === 'object' && (
        <Modal onClose={() => setConfirm(null)} label="Game record">
          <h2>The game, in notation</h2>
          <p class="center small">Select it all and copy. The machine would not do it for me.</p>
          <textarea class="input chess__pgn" readOnly value={confirm.pgn} onFocus={(e) => (e.currentTarget as HTMLTextAreaElement).select()} />
          <div class="modal__actions"><button class="btn btn--primary" onClick={() => setConfirm(null)}>Done</button></div>
        </Modal>
      )}
    </div>
  );
}

function pick<T>(xs: T[]): T { return xs[Math.floor(Math.random() * xs.length)]; }

function resultLine(g: ChessGame): string {
  const how = TERMINATION_TEXT[g.termination ?? ''] ?? '';
  if (g.result === '1/2-1/2') return `Draw ${how}`;
  return `${g.result === '1-0' ? 'White' : 'Black'} wins ${how}`;
}

// ---------------------------------------------------------------- pieces

const START_COUNT: Record<PieceType, number> = { p: 8, n: 2, b: 2, r: 2, q: 1, k: 1 };
const ORDER: PieceType[] = ['q', 'r', 'b', 'n', 'p'];
const V: Record<PieceType, number> = { p: 1, n: 3, b: 3, r: 5, q: 9, k: 0 };

/** pieces of `color`'s opponent that `color` has captured (by counting, so it works for any start position) */
function captured(fen: string, startFen: string) {
  const count = (f: string) => {
    const o = { w: { p: 0, n: 0, b: 0, r: 0, q: 0, k: 0 }, b: { p: 0, n: 0, b: 0, r: 0, q: 0, k: 0 } };
    for (const ch of f.split(' ')[0]) {
      const t = ch.toLowerCase() as PieceType;
      if (!'pnbrqk'.includes(t) || ch === '/') continue;
      o[ch === t ? 'b' : 'w'][t]++;
    }
    return o;
  };
  const now = count(fen), st = count(startFen);
  const lost = (c: Color) => ORDER.flatMap((t) => Array(Math.max(0, Math.min(st[c][t], START_COUNT[t]) - now[c][t])).fill(t) as PieceType[]);
  const mat = (c: Color) => ORDER.reduce((a, t) => a + now[c][t] * V[t], 0);
  return { lostW: lost('w'), lostB: lost('b'), diff: mat('w') - mat('b') };
}

function PlayerStrip({ game, color, name, clock, active, thinking }: { game: ChessGame; color: Color; name: string; clock: number | null; active: boolean; thinking: boolean }) {
  const cap = captured(game.fen, game.startFen);
  const took = color === 'w' ? cap.lostB : cap.lostW; // what this player has taken
  const lead = color === 'w' ? cap.diff : -cap.diff;
  return (
    <div class={`chess__strip ${active ? 'is-active' : ''}`}>
      <span class={`chess__swatch chess__swatch--${color}`} aria-hidden="true" />
      <span class="chess__name">{name}{thinking && <span class="chess__dots" aria-label="thinking"><i /><i /><i /></span>}</span>
      <span class="chess__taken" aria-label={`Captured: ${took.length ? took.map((t) => PIECE_NAMES[t]).join(', ') : 'nothing'}`}>
        {took.map((t) => <PieceIcon type={t} color={other(color)} size={18} />)}
        {lead > 0 && <small>+{lead}</small>}
      </span>
      {clock != null && <span class={`chess__clock ${active ? 'is-running' : ''} ${clock < 30_000 ? 'is-low' : ''}`}>{fmtClock(clock)}</span>}
    </div>
  );
}

function fmtClock(ms: number): string {
  if (ms < 10_000) return (Math.floor(ms / 100) / 10).toFixed(1);
  return fmtTime(Math.ceil(ms / 1000) * 1000);
}

function MoveList({ game }: { game: ChessGame }) {
  const ref = useRef<HTMLOListElement>(null);
  useEffect(() => { const el = ref.current; if (el) el.scrollTop = el.scrollHeight; }, [game.sans.length]);
  const blackFirst = game.startFen.split(' ')[1] === 'b';
  const startNo = parseInt(game.startFen.split(' ')[5] ?? '1', 10) || 1;
  const sans = blackFirst ? ['…', ...game.sans] : game.sans;
  const rows: [string, string | undefined][] = [];
  for (let i = 0; i < sans.length; i += 2) rows.push([sans[i], sans[i + 1]]);
  const last = game.sans.length - 1 + (blackFirst ? 1 : 0);
  return (
    <div class="chess__moves panel" aria-label="Moves">
      {rows.length === 0 ? <p class="muted small chess__nomoves">No moves yet. The pieces wait, as pieces do.</p> : (
        <ol ref={ref} start={startNo}>
          {rows.map(([w, b], i) => (
            <li>
              <span class={i * 2 === last ? 'is-last' : ''}>{w}</span>
              {b && <span class={i * 2 + 1 === last ? 'is-last' : ''}>{b}</span>}
            </li>
          ))}
        </ol>
      )}
      {game.result && <p class="chess__result">{game.result.replace('1/2', '½').replace('1/2', '½')}</p>}
    </div>
  );
}

function SetupModal({ initial, onStart, onClose, inProgress }: { initial: Setup; onStart: (s: Setup) => void; onClose: () => void; inProgress: boolean }) {
  const [s, set] = useState<Setup>(initial);
  const up = (p: Partial<Setup>) => set({ ...s, ...p });
  return (
    <Modal onClose={onClose} label="New game">
      <h2>A new game</h2>
      <div class="chess-setup">
        <Segmented label="Opponent" options={[{ id: 'bot', label: 'Club member' }, { id: 'local', label: 'Pass and play' }]} value={s.mode} onChange={(mode) => up({ mode })} />
        {s.mode === 'bot' && (
          <>
            <BotPicker bots={def.bots!} value={s.level} onChange={(level) => up({ level })} />
            <p class="small muted center">Ratings are rough estimates. The club members refuse to sit exams.</p>
            <div class="chess-setup__row"><span>You play</span>
              <Segmented label="Your colour" options={[{ id: 'w', label: 'White' }, { id: 'b', label: 'Black' }, { id: 'random', label: 'Random' }]} value={s.color} onChange={(color) => up({ color })} />
            </div>
            <label class="chess-setup__check">
              <input type="checkbox" checked={s.rated} onChange={(e) => up({ rated: (e.currentTarget as HTMLInputElement).checked })} />
              <span><strong>Rated</strong>: counts toward your rating. No takebacks or hints.</span>
            </label>
          </>
        )}
        <div class="chess-setup__row"><span>Clock</span>
          <Segmented label="Clock" options={[{ id: 'none', label: 'None' }, { id: '10', label: '10 min' }, { id: '5+3', label: '5 + 3' }]} value={s.clock} onChange={(clock) => up({ clock })} />
        </div>
        {s.clock === '5+3' && <p class="small muted center">Five minutes each, plus three seconds for every move.</p>}
        {inProgress && <p class="small center chess-setup__warn">Starting now resigns the rated game in progress.</p>}
      </div>
      <div class="modal__actions">
        <button class="btn" onClick={onClose}>Cancel</button>
        <button class="btn btn--primary" onClick={() => onStart(s)}>Begin</button>
      </div>
    </Modal>
  );
}

// ======================================================================= tutorial

function TutorialChess({ ctx }: { ctx: GameContext }) {
  const [stage, setStage] = useState(0);
  const [fen, setFen] = useState(TUTORIAL_STAGES[0].fen);
  const [last, setLast] = useState<{ from: string; to: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const st = TUTORIAL_STAGES[Math.min(stage, TUTORIAL_STAGES.length - 1)];
  const done = stage >= TUTORIAL_STAGES.length;

  useEffect(() => {
    ctx.setToolbar(
      <>
        <button class="btn btn--small btn--primary" data-tut="newgame" disabled>New game</button>
        <button class="btn btn--small" disabled>Flip board</button>
      </>,
    );
    ctx.setHint(() => (done ? 'You have done every step. Splendid, and slightly alarming.' : st.nudge));
  }, [stage]);

  const onMove = (m: MoveInfo) => {
    if (busy) return;
    const c = new Chess(fen);
    c.move(m.uci);
    setFen(c.fen());
    setLast({ from: m.from, to: m.to });
    setBusy(true);
    playSound(m.mate ? 'win' : 'chime');
    ctx.emit(st.event);
    setTimeout(() => {
      const next = stage + 1;
      setStage(next);
      if (next < TUTORIAL_STAGES.length) { setFen(TUTORIAL_STAGES[next].fen); setLast(null); }
      setBusy(false);
    }, 900);
  };

  const marks: Mark[] = busy || done ? [] : st.marks ?? [];
  return (
    <div class="chess">
      <div class="chess__main">
        <div class="chess__strip"><span class="chess__swatch chess__swatch--b" /><span class="chess__name">Black</span></div>
        <Board
          fen={fen}
          movable={done || busy ? 'none' : 'w'}
          allowMove={st.allow}
          onRejected={() => tutorialBus.emit(TUTORIAL_HINT_EVENT, st.nudge)}
          onMove={onMove}
          lastMove={last}
          marks={marks}
        />
        <div class="chess__strip is-active"><span class="chess__swatch chess__swatch--w" /><span class="chess__name">You</span></div>
      </div>
      <aside class="chess__side">
        <p class="chess__status">Lesson board</p>
        <div class="chess__actions" data-tut="actions">
          <button class="btn btn--small" disabled>Take back</button>
          <button class="btn btn--small" disabled>Offer draw</button>
          <button class="btn btn--small" disabled>Resign</button>
          <button class="btn btn--small" disabled>Explain last move</button>
          <button class="btn btn--small" disabled>Copy game</button>
        </div>
      </aside>
    </div>
  );
}
