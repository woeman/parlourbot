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
  Chess, newGame, playMove, takeBack, endGame, gamePgn, turnOf, variantStartFen, oddsFen, START_FEN,
  type ChessGame, type Color, type MoveInfo, type PieceType, type Odds, PIECE_NAMES,
} from './engine';
import { MODES, ODDS, ModeArt, modeInfo, type ModeId } from './modes';
import { Board, lastMoveOf, type Arrow, type Mark } from './Board';
import { PieceIcon } from './pieces';
import { botMove, botAnalyse, botAcceptsDraw } from './botClient';
import { levelSpec } from './bot';
import { ideaOf, explainPlayed } from './explain';
import { TUTORIAL_STAGES } from './tutorial';
import def from './def';
import { readMode, writeMode, withAcademySlot } from './academy/progress';
import './style.css';

type ClockId = 'none' | '10' | '5+3' | '3+2' | '1+0';
type PlayMode = Exclude<ModeId, 'problem'>;
interface Setup {
  mode: 'bot' | 'local'; level: string; color: Color | 'random'; clock: ClockId; rated: boolean;
  /** what kind of game (default classic) */
  play?: PlayMode;
  /** odds games: what is given, and who gives it */
  odds?: Odds;
  giver?: 'bot' | 'me';
}
interface Saved {
  v: 1;
  setup: Setup;
  game?: ChessGame;
  me?: Color;
  clocks?: { w: number; b: number };
  recorded?: boolean;
  flipped?: boolean;
}
const CLOCKS: Record<ClockId, { base: number; inc: number } | null> = {
  none: null, '10': { base: 600_000, inc: 0 }, '5+3': { base: 300_000, inc: 3000 }, '3+2': { base: 180_000, inc: 2000 }, '1+0': { base: 60_000, inc: 0 },
};
/** the clock turns red, and Podrick mutters, below a tenth of the starting time (10 to 30 seconds) */
const lowTime = (id: ClockId) => { const c = CLOCKS[id]; return c ? Math.min(30_000, Math.max(10_000, c.base / 10)) : 0; };
const CLOCK_NOTE: Partial<Record<ClockId, string>> = {
  '5+3': 'Five minutes each, plus three seconds for every move.',
  '3+2': 'Blitz: three minutes each, plus two seconds for every move.',
  '1+0': 'Bullet: one minute each, no extra time. Not for the faint-hearted.',
};
/** the ways to play from the new-game dialog (the daily problem opens its own screen) */
const PLAY_MODES = MODES.filter((m) => m.id !== 'problem');
/** the key a finished game is recorded under: plain bot id for classic chess, else "<mode>:<bot>" */
function modeKey(s: Setup): string {
  const play = s.play ?? 'classic';
  if (play !== 'odds') return play;
  return `odds-${s.odds ?? 'knight'}-${s.giver === 'me' ? 'given' : 'taken'}`;
}
/** start position and your colour for a setup */
function startOf(s: Setup): { fen: string; me: Color } {
  const play = s.play ?? 'classic';
  let me: Color = s.mode === 'local' ? 'w' : s.color === 'random' ? (Math.random() < 0.5 ? 'w' : 'b') : s.color;
  if (play === 'odds' && s.mode === 'bot') {
    const odds = s.odds ?? 'knight';
    // pawn and move: the side giving odds plays Black
    if (odds === 'pawn') me = s.giver === 'me' ? 'b' : 'w';
    const giver: Color = s.giver === 'me' ? me : other(me);
    return { fen: oddsFen(odds, giver), me };
  }
  if (play === 'odds' || play === 'classic') return { fen: START_FEN, me };
  return { fen: variantStartFen(modeInfo(play).variant), me };
}
const DEFAULT_SETUP: Setup = { mode: 'bot', level: 'curate', color: 'w', clock: 'none', rated: true };
const TERMINATION_TEXT: Record<string, string> = {
  checkmate: 'by checkmate', stalemate: 'by stalemate', fifty: 'by the fifty-move rule', threefold: 'by threefold repetition',
  insufficient: 'as neither side can mate', resign: 'by resignation', timeout: 'on time', agreement: 'by agreement',
  hill: 'by reaching the hill', checks: 'by the third check', explosion: 'by blowing up the king', wipeout: 'by capturing the whole horde',
};
const botName = (id: string) => def.bots!.find((b) => b.id === id)?.name ?? 'The club';
const botRating = (id: string) => def.bots!.find((b) => b.id === id)?.rating ?? 1100;
const other = (c: Color): Color => (c === 'w' ? 'b' : 'w');

export default function Game({ ctx }: { ctx: GameContext }) {
  const [mode, setMode] = useState<'play' | 'academy' | 'problem'>(() => (ctx.inTutorial ? 'play' : ctx.daily ? 'problem' : readMode(ctx)));
  const playCtx = useMemo(() => withAcademySlot(ctx), [ctx]);
  if (ctx.inTutorial) return <TutorialChess ctx={ctx} />;
  const go = (m: 'play' | 'academy' | 'problem') => { if (m !== 'problem') writeMode(ctx, m); setMode(m); };
  if (mode === 'problem') {
    return (
      <Suspense fallback={<p class="chess__status">Podrick is setting out today's problem…</p>}>
        <Problem ctx={playCtx} onExit={() => go('play')} />
      </Suspense>
    );
  }
  if (mode === 'academy') {
    return (
      <Suspense fallback={<p class="chess__status">Podrick is unlocking the Academy…</p>}>
        <Academy ctx={ctx} onExit={() => go('play')} />
      </Suspense>
    );
  }
  return <PlayChess ctx={playCtx} onAcademy={() => go('academy')} onProblem={() => go('problem')} />;
}

const Academy = lazy(() => import('./academy/Academy'));
const Problem = lazy(() => import('./Problem'));

// ======================================================================= play

function PlayChess({ ctx, onAcademy, onProblem }: { ctx: GameContext; onAcademy: () => void; onProblem: () => void }) {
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
  const play: PlayMode = setup.play ?? 'classic';
  const minfo = modeInfo(play);
  // only classic chess against the club is rated: variants and odds games have their own record keys
  const rated = vsBot && setup.rated && play === 'classic';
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
  const warned = useRef<{ w: boolean; b: boolean }>({ w: false, b: false });
  useEffect(() => {
    if (!live) return;
    const left = remaining(turn);
    if (left <= 0) { finish(endGame(gameRef.current, 'timeout', turn)); return; }
    // low-time warning, once per player per game, for a human's clock
    const human = !vsBot || turn === me;
    if (human && left < lowTime(setup.clock) && !warned.current[turn]) {
      warned.current[turn] = true;
      playSound('ui-toggle');
      ctx.say(vsBot ? pick(['Your clock is nearly out. Panic quietly.', 'Seconds left. Move. Any move. Well, a good one.']) : `${turn === 'w' ? 'White' : 'Black'}: seconds left. Hurry, with dignity.`, 'oops', { important: true });
    }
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
    const v = new Chess(before.fen).variant();
    if (v === 'three-check' && mi.check && !mi.mate) {
      const n = +(new Chess(playMove(before, uci)?.fen ?? before.fen).fen().split('+')[mi.color === 'w' ? 1 : 2] ?? 0);
      ctx.say(n >= 2 ? `Check number ${n}. One more and it is over. For you.` : `Check number ${n}. They are counting. So am I.`, 'oops');
      return;
    }
    if (v === 'atomic' && mi.captured) { ctx.say(pick(['Boom. Something of yours has gone. Several things.', 'An explosion. I shall sweep up. Again.']), 'oops'); return; }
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
      const key = modeKey(setup);
      const classic = play === 'classic';
      summary = ctx.record({
        outcome: myScore === 1 ? 'win' : myScore === 0 ? (g.termination === 'resign' ? 'abandon' : 'loss') : 'draw',
        // classic chess keeps the bare bot id (so "Beat <bot>" trophies count it); every other mode is
        // "<mode>:<bot>", which those trophies do not match, and it never carries a rating
        difficulty: classic ? setup.level : `${key}:${setup.level}`,
        opponent: rated ? { rating: botRating(setup.level), rd: 60 } : undefined,
        counters: {
          gamesPlayed: 1, movesPlayed: Math.ceil(g.moves.length / 2), checkmates: g.termination === 'checkmate' && myScore === 1 ? 1 : 0,
          ...(classic ? {} : { [`${key}Games`]: 1, [`${key}Wins`]: myScore === 1 ? 1 : 0 }),
        },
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
    if (vsBot && !rated) body += play === 'classic' ? ' (Unrated game.)' : ` (${minfo.name}: kept apart from your chess rating.)`;
    setTimeout(() => {
      playSound(myScore === 1 || !vsBot ? 'win' : myScore === 0 ? 'oops' : 'chime');
      ctx.showResult({
        title, body, summary, pose, bot: vsBot ? setup.level : undefined,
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
    const ev = play === 'classic' ? '' : ` (${minfo.name}${play === 'odds' ? ': ' + (ODDS.find((o) => o.id === (setup.odds ?? 'knight'))?.label ?? '') : ''})`;
    if (!vsBot) return { White: 'White', Black: 'Black', Event: 'Pass and play' + ev };
    const bot = `${botName(setup.level)} (~${botRating(setup.level)})`;
    return { White: me === 'w' ? myName : bot, Black: me === 'b' ? myName : bot, Event: (rated ? 'Rated club game' : 'Casual club game') + ev };
  };
  const copyPgn = (g: ChessGame = gameRef.current) => {
    const pgn = gamePgn(g, pgnHeaders());
    const done = () => ctx.say('Copied. Paste it anywhere you like. Most people never do.', 'bow', { important: true });
    if (navigator.clipboard?.writeText) navigator.clipboard.writeText(pgn).then(done, () => setConfirm({ pgn }));
    else setConfirm({ pgn });
  };

  // ---- start a new game ----
  const start = (s: Setup) => {
    if (!gameRef.current.result && gameRef.current.moves.length >= 2 && vsBot && !recorded.current && rated) {
      // abandoning a rated game counts as resigning it
      finishSilently(endGame(gameRef.current, 'resign', me));
    }
    if (s.play === 'odds' && s.mode === 'local') s = { ...s, play: 'classic' };
    const { fen, me: color } = startOf(s);
    token.current++;
    warned.current = { w: false, b: false };
    recorded.current = false;
    setSetup(s);
    setMe(color);
    setFlipped(false);
    setGame(newGame(fen));
    setHintArrow([]);
    const cl = CLOCKS[s.clock];
    setClocks(cl ? { w: cl.base, b: cl.base } : null);
    turnStart.current = Date.now();
    setShowSetup(false);
    const mi = modeInfo(s.play);
    if (mi.id !== 'classic') {
      const odds = mi.id === 'odds' ? ODDS.find((o) => o.id === (s.odds ?? 'knight'))! : null;
      const who = odds ? (s.giver === 'me' ? `You give ${odds.long}.` : `${botName(s.level)} gives you ${odds.long}.`) : '';
      ctx.say(`${mi.podrick} ${who} ${s.mode === 'bot' ? `You have ${color === 'w' ? 'White' : 'Black'}.` : ''}`.replace(/\s+/g, ' ').trim(), 'bow', { timeoutMs: 9000 });
    } else if (s.mode === 'bot') {
      ctx.say(color === 'w'
        ? `${botName(s.level)} sits down opposite. You have White. Move first; they are waiting, eternally.`
        : `You have Black. ${botName(s.level)} moves first. Brace yourself, as for most things.`, 'bow');
    } else ctx.say('Pass and play. White moves first, then hand the device over. Try not to drop it.', 'bow');
  };
  const finishSilently = (g: ChessGame) => {
    recorded.current = true;
    // (only rated classic games are counted as resigned when abandoned)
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
  const low = lowTime(setup.clock);
  const variantMarks = useMemo(() => modeMarks(game, minfo.variant), [game, minfo.variant]);
  const status = game.result ? resultLine(game) : thinking ? `${botName(setup.level)} is thinking…` : vsBot ? (turn === me ? 'Your move' : '') : `${turn === 'w' ? 'White' : 'Black'} to move`;

  return (
    <div class="chess">
      <div class="chess__main">
        <PlayerStrip game={game} color={topColor} name={nameOf(topColor)} clock={clocks ? remaining(topColor) : null} low={low} active={turn === topColor && !game.result} thinking={thinking && botColor === topColor} />
        <Board
          fen={game.fen}
          orientation={orientation}
          movable={game.result ? 'none' : vsBot ? me : 'turn'}
          interactive={!botTurn && !game.result}
          onMove={onBoardMove}
          lastMove={lastMove}
          arrows={hintArrow}
          marks={variantMarks}
          label="Chess board"
        />
        <PlayerStrip game={game} color={orientation} name={nameOf(orientation)} clock={clocks ? remaining(orientation) : null} low={low} active={turn === orientation && !game.result} thinking={thinking && botColor === orientation} />
      </div>
      <aside class="chess__side">
        <p class="chess__status" aria-live="polite">{status}{rated && !game.result ? <span class="chess__rated">Rated</span> : null}</p>
        {play !== 'classic' && <ModeBadge setup={setup} me={me} vsBot={vsBot} />}
        <div class="chess__actions" data-tut="actions">
          <button class="btn btn--small" disabled={!canTakeBack} onClick={doTakeBack} title={rated ? 'No takebacks in rated games' : 'Take back a move'}>Take back</button>
          <button class="btn btn--small" disabled={!!game.result || game.moves.length === 0} onClick={offerDraw}>Offer draw</button>
          <button class="btn btn--small" disabled={!!game.result || game.moves.length === 0} onClick={() => setConfirm('resign')}>Resign</button>
          <button class="btn btn--small" disabled={game.moves.length === 0} onClick={explain}>Explain last move</button>
          <button class="btn btn--small" disabled={game.moves.length === 0} onClick={() => copyPgn()}>Copy game</button>
        </div>
        <MoveList game={game} />
      </aside>

      {showSetup && <SetupModal initial={setup} onStart={start} onClose={() => setShowSetup(false)} onProblem={() => { setShowSetup(false); onProblem(); }} inProgress={!game.result && game.moves.length >= 2 && rated} />}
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
  // (a set-up start may have more of a piece than usual, as in Horde; count from what it began with)
  const lost = (c: Color) => ORDER.flatMap((t) => Array(Math.max(0, st[c][t] - now[c][t])).fill(t) as PieceType[]);
  const mat = (c: Color) => ORDER.reduce((a, t) => a + now[c][t] * V[t], 0);
  return { lostW: lost('w'), lostB: lost('b'), diff: mat('w') - mat('b') };
}

function PlayerStrip({ game, color, name, clock, low = 30_000, active, thinking }: { game: ChessGame; color: Color; name: string; clock: number | null; low?: number; active: boolean; thinking: boolean }) {
  const cap = captured(game.fen, game.startFen);
  const took = color === 'w' ? cap.lostB : cap.lostW; // what this player has taken
  const lead = color === 'w' ? cap.diff : -cap.diff;
  const checks = checksGiven(game.fen);
  // many of one kind (Horde pawns): one picture and a count
  const groups = ORDER.map((t) => ({ t, n: took.filter((x) => x === t).length })).filter((g) => g.n);
  return (
    <div class={`chess__strip ${active ? 'is-active' : ''}`}>
      <span class={`chess__swatch chess__swatch--${color}`} aria-hidden="true" />
      <span class="chess__name">{name}{thinking && <span class="chess__dots" aria-label="thinking"><i /><i /><i /></span>}</span>
      <span class="chess__taken" aria-label={`Captured: ${took.length ? took.map((t) => PIECE_NAMES[t]).join(', ') : 'nothing'}`}>
        {groups.map((g) => (g.n > 3
          ? <span class="chess__takengroup"><PieceIcon type={g.t} color={other(color)} size={18} /><small>×{g.n}</small></span>
          : Array.from({ length: g.n }, () => <PieceIcon type={g.t} color={other(color)} size={18} />)))}
        {lead > 0 && <small>+{lead}</small>}
      </span>
      {checks && (
        <span class="chess__checks" aria-label={`Checks given: ${checks[color === 'w' ? 0 : 1]} of 3`} title="Checks given">
          {[0, 1, 2].map((i) => <i class={i < checks[color === 'w' ? 0 : 1] ? 'is-on' : ''} />)}
        </span>
      )}
      {clock != null && <span class={`chess__clock ${active ? 'is-running' : ''} ${clock < low ? 'is-low' : ''}`}>{fmtClock(clock)}</span>}
    </div>
  );
}

/** three-check counters [white, black] from the FEN, or null in other modes */
function checksGiven(fen: string): [number, number] | null {
  const m = / three-check \+(\d)\+(\d)/.exec(fen);
  return m ? [+m[1], +m[2]] : null;
}

/** squares to mark for the mode: the hill in King of the Hill, the blast after an Atomic capture */
function modeMarks(g: ChessGame, variant: string): Mark[] {
  if (variant === 'king-of-the-hill') return ['d4', 'e4', 'd5', 'e5'].map((square) => ({ square, kind: 'fill', color: 'rgba(201, 154, 62, 0.38)' }));
  if (variant === 'atomic' && g.moves.length) {
    const c = new Chess(g.startFen);
    for (const u of g.moves.slice(0, -1)) c.move(u);
    const before = c.pieces();
    const mi = c.move(g.moves[g.moves.length - 1]);
    if (!mi?.captured) return [];
    const after = c.pieces();
    const gone = Object.keys(before).filter((s) => !after[s] && s !== mi.from);
    return [...new Set([mi.to, ...gone])].map((square) => ({ square, kind: 'fill' as const, color: 'rgba(142, 59, 66, 0.42)' }));
  }
  return [];
}

function ModeBadge({ setup, me, vsBot }: { setup: Setup; me: Color; vsBot: boolean }) {
  const m = modeInfo(setup.play);
  let line = m.short;
  if (m.id === 'odds') {
    const o = ODDS.find((x) => x.id === (setup.odds ?? 'knight'))!;
    line = vsBot ? (setup.giver === 'me' ? `You give ${o.long}` : `${botName(setup.level)} gives ${o.long}`) : o.label;
  } else if (m.id === 'horde') line = vsBot ? (me === 'w' ? 'You are the horde' : 'You face the horde') : 'White is the horde';
  return (
    <details class="panel chess-mode-badge">
      <summary>
        <ModeArt mode={m} class="chess-mode-badge__art" />
        <span><strong>{m.name}</strong><small>{line}</small></span>
      </summary>
      <p class="small">{m.rules}</p>
    </details>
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

function SetupModal({ initial, onStart, onClose, onProblem, inProgress }: { initial: Setup; onStart: (s: Setup) => void; onClose: () => void; onProblem: () => void; inProgress: boolean }) {
  const [s, set] = useState<Setup>(initial);
  const up = (p: Partial<Setup>) => set({ ...s, ...p });
  const play: PlayMode = s.play === 'odds' && s.mode === 'local' ? 'classic' : s.play ?? 'classic';
  const m = modeInfo(play);
  const odds = s.odds ?? 'knight';
  const colourFixed = play === 'odds' && odds === 'pawn';
  return (
    <Modal onClose={onClose} label="New game">
      <h2>A new game</h2>
      <div class="chess-setup">
        <div class="chess-modes" role="group" aria-label="Variant">
          {[...PLAY_MODES, modeInfo('problem')].filter((x) => x.id !== 'odds' || s.mode === 'bot').map((x) => (
            <button type="button" class={`chess-modes__opt ${x.id === 'problem' ? 'chess-modes__opt--daily' : ''}`} aria-pressed={x.id === play}
              onClick={() => (x.id === 'problem' ? onProblem() : up({ play: x.id as PlayMode }))}>
              <ModeArt mode={x} />
              <span>{x.name}</span>
            </button>
          ))}
        </div>
        <div class="chess-mode-intro panel">
          <ModeArt mode={m} class="chess-mode-intro__art" />
          <div>
            <h3>{m.name}</h3>
            <p class="small">{m.rules}</p>
            {play !== 'classic' && <p class="small muted chess-mode-intro__note">Unrated: kept apart from your chess rating and the "Beat …" trophies.</p>}
          </div>
        </div>
        <Segmented label="Opponent" options={[{ id: 'bot', label: 'Club member' }, { id: 'local', label: 'Pass and play' }]} value={s.mode} onChange={(mode) => up({ mode })} />
        {s.mode === 'bot' && (
          <>
            {play === 'odds' && (
              <>
                <div class="chess-setup__row"><span>Odds</span>
                  <Segmented label="Odds" options={ODDS.map((o) => ({ id: o.id, label: o.label }))} value={odds} onChange={(o) => up({ odds: o })} />
                </div>
                <div class="chess-setup__row"><span>Who gives them</span>
                  <Segmented label="Who gives the odds" options={[{ id: 'bot', label: 'The club member' }, { id: 'me', label: 'You' }]} value={s.giver ?? 'bot'} onChange={(giver) => up({ giver })} />
                </div>
              </>
            )}
            <BotPicker bots={def.bots!} value={s.level} onChange={(level) => up({ level })} />
            <p class="small muted center">Ratings are rough estimates. The club members refuse to sit exams.</p>
            {colourFixed
              ? <p class="small muted center">Pawn and move: whoever gives the odds plays Black, without the f7 pawn.</p>
              : (
                <div class="chess-setup__row"><span>You play</span>
                  <Segmented label="Your colour" options={[{ id: 'w', label: play === 'horde' ? 'White (horde)' : 'White' }, { id: 'b', label: 'Black' }, { id: 'random', label: 'Random' }]} value={s.color} onChange={(color) => up({ color })} />
                </div>
              )}
            {play === 'classic' && (
              <label class="chess-setup__check">
                <input type="checkbox" checked={s.rated} onChange={(e) => up({ rated: (e.currentTarget as HTMLInputElement).checked })} />
                <span><strong>Rated</strong>: counts toward your rating. No takebacks or hints.</span>
              </label>
            )}
          </>
        )}
        <div class="chess-setup__row"><span>Clock</span>
          <Segmented label="Clock" options={[{ id: 'none', label: 'None' }, { id: '10', label: '10 min' }, { id: '5+3', label: '5+3' }, { id: '3+2', label: '3+2' }, { id: '1+0', label: '1+0' }]} value={s.clock} onChange={(clock) => up({ clock })} />
        </div>
        {CLOCK_NOTE[s.clock] && <p class="small muted center">{CLOCK_NOTE[s.clock]}</p>}
        {inProgress && <p class="small center chess-setup__warn">Starting now resigns the rated game in progress.</p>}
      </div>
      <div class="modal__actions">
        <button class="btn" onClick={onClose}>Cancel</button>
        <button class="btn btn--primary" onClick={() => onStart({ ...s, play })}>Begin</button>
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
