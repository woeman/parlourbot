import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'preact/hooks';
import type { GameContext } from '@/core/context';
import { mulberry32, randomSeed } from '@/core/rng';
import { prefersReducedMotion } from '@/core/settings';
import { Segmented } from '@/ui/Segmented';
import { Modal } from '@/ui/Modal';
import { playSound } from '@/ui/sound';
import {
  apply, defaultTarget, endsCount, gameWinner, isLegal, legalMoves, newGame, nextHand, openEnds, playsFor,
  sameTile, tileId, viewFor,
  type Arm, type DomMove, type DomState, type Mode, type Tile,
} from './engine';
import { chooseMove, suggest, type DomLevel, type Scored } from './bot';
import { layoutBoard } from './layout';
import { DominoDefs, TileShape, TileSvg } from './Domino';
import def from './def';
import './style.css';

const NAMES = ['You', 'Mr Thorne', 'Great-Aunt Hester', 'Mrs Grimsby'];
const SHORT = ['You', 'Thorne', 'Hester', 'Grimsby'];
const MODES: { id: Mode; label: string; blurb: string }[] = [
  { id: 'block', label: 'Block', blurb: 'No drawing. Stuck? Pass.' },
  { id: 'draw', label: 'Draw', blurb: 'Stuck? Draw from the boneyard until a tile fits.' },
  { id: 'fives', label: 'All Fives', blurb: 'Score when the ends add up to 5, 10, 15 or 20. The first double spins four ways.' },
];
const LEVELS: { id: DomLevel; label: string }[] = [
  { id: 'beginner', label: 'Beginner' }, { id: 'regular', label: 'Regular' }, { id: 'expert', label: 'Expert' },
];
const ARM_NAME: Record<Arm, string> = { L: 'left', R: 'right', U: 'top', D: 'bottom' };

interface Setup { mode: Mode; players: number; level: DomLevel; short: boolean }
interface Saved { v: 1; setup: Setup; game?: DomState; gameLevel?: DomLevel }

const TUTORIAL_HANDS: Tile[][] = [
  [[6, 6], [4, 6], [2, 4], [5, 5], [1, 3], [0, 2], [1, 5]],
  [[3, 6], [1, 2], [0, 0], [3, 5], [1, 1], [2, 2], [0, 4]],
];

const tileWords = (t: Tile) => (t[0] === t[1] ? `double ${t[0]}` : `${t[1]}–${t[0]}`);

function reasonText(s: Scored, v: DomState): string {
  const m = s.move;
  if (m.t === 'draw') return v.mode === 'draw' ? 'Nothing fits. Draw from the boneyard until something does. Dignity optional.' : 'Nothing fits. Draw a tile from the boneyard. Keep going until one fits.';
  if (m.t === 'pass') return v.mode === 'block' ? 'Nothing fits, and the Block game has no drawing. Pass. It happens to everyone.' : 'Nothing fits and the boneyard is closed. Pass. Bravely.';
  const t = tileWords(m.tile);
  const where = v.board.center ? ` on the ${ARM_NAME[m.arm]} end` : '';
  switch (s.reason) {
    case 'set': return `Set the ${t}. ${v.opening ? 'The highest double always starts.' : 'Heavy tiles are best played early.'}`;
    case 'domino': return `Play the ${t}${where}. It is your last tile. Domino!`;
    case 'only': return `Play the ${t}${where}. It is the only tile that fits. Choice is overrated.`;
    case 'score': return `Play the ${t}${where}. The ends then add up to ${s.pts}: that scores ${s.pts}.`;
    case 'block': return `Play the ${t}${where}. ${NAMES[s.victim!]} passed on ${s.lacking!.join(' and ')} before, so this may shut them out.`;
    case 'double': return `Play the ${t}${where}. Doubles only fit one number, so shed them while you can.`;
    case 'heavy': return `Play the ${t}${where}. It gets rid of ${m.tile[0] + m.tile[1]} spots, in case the hand is blocked.`;
    case 'follow': return `Play the ${t}${where}. It leaves you a tile to follow next turn.`;
  }
  return `Play the ${t}${where}.`;
}

const ratingFor = (lv: DomLevel) => def.bots!.find((b) => b.id === lv)!.rating;

export default function Game({ ctx }: { ctx: GameContext }) {
  const tut = ctx.inTutorial;
  const saved = useMemo(() => (tut ? undefined : ctx.restore<Saved>()), []);
  const [setup, setSetup] = useState<Setup>(saved?.setup ?? { mode: 'block', players: 2, level: 'regular', short: true });
  const [gameLevel, setGameLevel] = useState<DomLevel>(tut ? 'beginner' : saved?.gameLevel ?? saved?.setup.level ?? 'regular');
  const [game, setGame] = useState<DomState | null>(() => {
    if (tut) return newGame({ mode: 'block', players: 2, hands: TUTORIAL_HANDS, target: 100 }, 11);
    return saved?.game && saved.game.phase !== 'gameOver' ? saved.game : null;
  });
  const [showSetup, setShowSetup] = useState(!tut && !(saved?.game && saved.game.phase !== 'gameOver'));
  const [sel, setSel] = useState<Tile | null>(null);
  const [hint, setHintState] = useState<{ tile?: Tile; arm?: Arm } | null>(null);
  const [showPad, setShowPad] = useState(false);
  const [toast, setToast] = useState<{ seat: number; text: string; k: number } | null>(null);
  const gameRef = useRef(game);
  gameRef.current = game;
  const recorded = useRef(false);
  const rng = useMemo(() => mulberry32(tut ? 7 : randomSeed()), []);
  const still = prefersReducedMotion();
  const me = 0;

  useEffect(() => {
    if (tut) return;
    ctx.save({ v: 1, setup, game: game && game.phase !== 'gameOver' ? game : undefined, gameLevel } satisfies Saved);
  }, [game, setup]);

  const myTurn = !!game && game.phase === 'play' && game.turn === me;
  const myPlays = useMemo(() => (game && myTurn ? playsFor(game, game.hands[me]) : []), [game, myTurn]);
  const legalTiles = useMemo(() => new Set(myPlays.map((p) => tileId(p.tile))), [myPlays]);
  const selArms = sel ? myPlays.filter((p) => sameTile(p.tile, sel)).map((p) => p.arm) : [];

  const flashToast = (seat: number, text: string) => {
    const k = Date.now();
    setToast({ seat, text, k });
    setTimeout(() => setToast((t) => (t && t.k === k ? null : t)), 1500);
  };

  const commit = (m: DomMove) => {
    const g = gameRef.current;
    if (!g || g.phase !== 'play' || !isLegal(g, m)) return;
    const seat = g.turn;
    const n = apply(g, m);
    setSel(null);
    setHintState(null);
    if (m.t === 'play') {
      const pts = n.log[n.log.length - 1];
      playSound('piece-tile');
      if (pts.t === 'play' && pts.pts) {
        flashToast(seat, `Scores ${pts.pts}`);
        playSound('chime');
        if (seat === me && !tut) ctx.say(`The ends make ${pts.pts}. You score ${pts.pts}. Try not to look pleased.`, 'cheer');
      }
      if (seat === me && tut) ctx.emit('played');
    } else if (m.t === 'draw') {
      playSound('piece-slide');
      flashToast(seat, 'Draws');
    } else {
      playSound('oops');
      flashToast(seat, 'Passes');
    }
    setGame(n);
    if (n.phase !== 'play') onHandEnd(n);
  };

  const onHandEnd = (n: DomState) => {
    const h = n.history[n.history.length - 1];
    if (tut) ctx.emit('hand-over');
    if (h.winner === me) playSound('win');
    if (n.phase === 'gameOver' && !recorded.current && !tut) {
      recorded.current = true;
      const w = gameWinner(n);
      const summary = ctx.record({
        outcome: w === me ? 'win' : 'loss',
        difficulty: `${n.mode}-${n.n}`,
        score: n.scores[me],
        opponent: { rating: ratingFor(gameLevel), rd: 60 },
        counters: { gamesPlayed: 1, handsPlayed: n.history.length, dominoes: n.history.filter((x) => x.winner === me && x.how === 'domino').length },
      });
      setTimeout(() => {
        playSound(w === me ? 'win' : 'oops');
        ctx.showResult({
          title: w === me ? 'You win' : `${NAMES[w]} wins`,
          body: w === me ? `${n.scores[me]} points. The club members are taking it badly. Quietly, which is worse.` : `${NAMES[w]} reached ${n.scores[w]}. You made ${n.scores[me]}. The tiles are not to blame. Probably.`,
          summary,
          pose: w === me ? 'cheer' : 'oops',
          actions: [{ label: 'See the table', onClick: () => {} }, { label: 'New game', primary: true, onClick: () => start(setup) }],
        });
      }, 1600);
    }
  };

  // ---- bots ----
  useEffect(() => {
    if (!game || game.phase !== 'play' || game.turn === me) return;
    const seat = game.turn;
    const lm = legalMoves(game);
    const delay = still ? 300 : tut ? 650 : lm[0].t === 'draw' ? 420 : 800;
    const id = setTimeout(() => {
      const g = gameRef.current!;
      if (g.phase !== 'play' || g.turn !== seat) return;
      commit(chooseMove(viewFor(g, seat), seat, gameLevel, rng));
    }, delay);
    return () => clearTimeout(id);
  }, [game]);

  const start = (s: Setup) => {
    recorded.current = false;
    setSetup(s);
    setGameLevel(s.level);
    setShowSetup(false);
    setSel(null);
    setHintState(null);
    const g = newGame({ mode: s.mode, players: s.players, target: defaultTarget(s.mode, s.players, s.short) }, randomSeed());
    setGame(g);
    ctx.say(g.turn === me ? 'You hold the highest double, so you set first. Tap it, then tap the table.' : `${NAMES[g.turn]} holds the highest double and sets first. Brace yourself.`, 'wave');
  };

  // ---- human actions ----
  const tapTile = (t: Tile) => {
    const g = gameRef.current;
    if (!g || g.phase !== 'play') return;
    if (!myTurn) { ctx.say('Not your turn. Patience. I have had decades of it.', 'idle'); return; }
    if (!legalTiles.has(tileId(t))) {
      playSound('oops');
      if (g.opening) ctx.say(`The highest double sets first: the ${tileWords(g.opening)}.`, 'oops');
      else ctx.say(`That tile fits no open end. The ends show ${[...new Set(openEnds(g.board).map((e) => e.value))].join(' and ')}.`, 'oops');
      return;
    }
    if (tut) ctx.emit(`selected-${tileId(t)}`);
    const arms = myPlays.filter((p) => sameTile(p.tile, t)).map((p) => p.arm);
    if (sel && sameTile(sel, t) && arms.length === 1) { commit({ t: 'play', tile: t, arm: arms[0] }); return; }
    setSel(t);
    playSound('tap');
  };
  const playAt = (arm: Arm) => {
    if (!sel) return;
    commit({ t: 'play', tile: sel, arm });
  };
  const drawOrPass = () => {
    const g = gameRef.current;
    if (!g || !myTurn) return;
    const m = legalMoves(g)[0];
    if (m.t === 'play') { ctx.say('A tile fits. You must play it, I am afraid. Rules.', 'point'); return; }
    commit(m);
    if (tut) ctx.emit(m.t);
  };

  // ---- hint ----
  const hintRef = useRef<() => string | null>(() => null);
  hintRef.current = () => {
    const g = gameRef.current;
    if (tut) ctx.emit('hint');
    if (!g) return 'Choose a game and start. The tiles are already face down and brooding.';
    if (g.phase === 'handOver') return 'The hand is over. Tap "Next hand" when you are ready.';
    if (g.phase === 'gameOver') return 'The game is over. Start a new one. I shall shuffle. Slowly.';
    if (!myTurn) return `It is ${NAMES[g.turn]}'s turn. They are thinking. Allegedly.`;
    const v = viewFor(g, me);
    const s = suggest(v, me);
    if (s.move.t === 'play') { setSel(s.move.tile); setHintState({ tile: s.move.tile, arm: s.move.arm }); }
    return reasonText(s, v);
  };
  useEffect(() => {
    ctx.setHint(() => hintRef.current());
    return () => ctx.setHint(null);
  }, []);

  useEffect(() => {
    ctx.setToolbar(
      <>
        <button class="btn btn--small" data-tut="new" disabled={tut} onClick={() => setShowSetup(true)}>New game</button>
        <button class="btn btn--small" data-tut="pad" disabled={!game} onClick={() => setShowPad(true)}>Score pad</button>
      </>,
    );
    return () => ctx.setToolbar(null);
  }, [tut, !!game]);

  if (showSetup || !game) {
    return (
      <div class="dominoes">
        <SetupPanel setup={setup} onChange={setSetup} onStart={() => start(setup)} onCancel={game ? () => setShowSetup(false) : undefined} />
      </div>
    );
  }

  const lm = game.phase === 'play' ? legalMoves(game) : [];
  const stuck = myTurn && lm[0]?.t !== 'play';
  const status = (() => {
    if (game.phase !== 'play') return 'Hand over';
    if (!myTurn) return `${NAMES[game.turn]} is thinking…`;
    if (stuck) return lm[0].t === 'draw' ? 'Nothing fits: draw from the boneyard' : 'Nothing fits: you must pass';
    if (game.opening) return `Set the ${tileWords(game.opening)} to begin`;
    if (sel) return selArms.length > 1 ? 'Tap a glowing end to place it' : 'Tap the glowing end (or the tile again)';
    return 'Your turn: tap a bright tile';
  })();
  const myHand = game.hands[me];

  return (
    <div class={`dominoes ${still ? 'dominoes--still' : ''}`}>
      <DominoDefs />
      <div class="dominoes-seats" data-tut="seats">
        {game.scores.map((_, s) => s === me ? null : (
          <SeatPlate game={game} seat={s} toast={toast?.seat === s ? toast.text : null} />
        ))}
        <Boneyard game={game} />
      </div>

      <div class="dominoes-tablewrap">
        <BoardView game={game} sel={sel} arms={selArms} hintArm={hint?.arm} onPlay={playAt} />
        {game.mode === 'fives' && game.board.center && (
          <div class="dominoes-count" aria-label={`Ends add up to ${endsCount(game.board)}`}>Ends: <strong>{endsCount(game.board)}</strong></div>
        )}
        {game.phase === 'handOver' && <HandOver game={game} onNext={() => { setGame(nextHand(game)); playSound('piece-tile'); }} />}
      </div>

      <div class="dominoes-bar" data-tut="actions">
        <div class={`dominoes-me ${myTurn ? 'is-active' : ''}`}>
          <strong>You</strong> <span>{game.scores[me]}</span>
          {toast?.seat === me && <em class="dominoes-toast">{toast.text}</em>}
        </div>
        <div class="dominoes-status" role="status" aria-live="polite">{status}</div>
        {stuck && (
          <button class="btn btn--primary" onClick={drawOrPass} data-tut="draw">
            {lm[0].t === 'draw' ? `Draw a tile (${game.bone.length - (game.mode === 'draw' ? 2 : 0)} left)` : 'Pass'}
          </button>
        )}
      </div>

      <div class="dominoes-hand" data-tut="hand" role="group" aria-label="Your tiles">
        {myHand.map((t) => {
          const legal = legalTiles.has(tileId(t));
          const isSel = !!sel && sameTile(sel, t);
          const isHint = !!hint?.tile && sameTile(hint.tile, t);
          return (
            <button
              key={tileId(t)}
              class={`dominoes-htile ${isSel ? 'is-sel' : ''} ${myTurn && !legal ? 'is-dim' : ''} ${isHint ? 'is-hint' : ''}`}
              aria-pressed={isSel}
              aria-label={`Tile ${t[1]} and ${t[0]}${myTurn && !legal ? ', does not fit' : ''}`}
              onClick={() => tapTile(t)}
              data-tut={`tile-${tileId(t)}`}
            >
              <TileSvg p={t[1]} q={t[0]} />
            </button>
          );
        })}
      </div>

      {showPad && (
        <Modal onClose={() => setShowPad(false)} label="Score pad">
          <h2>Score pad</h2>
          <ScorePad game={game} />
          <div class="modal__actions"><button class="btn btn--primary" onClick={() => setShowPad(false)}>Close</button></div>
        </Modal>
      )}
    </div>
  );
}

function SeatPlate({ game, seat, toast }: { game: DomState; seat: number; toast: string | null }) {
  const n = game.hands[seat].length;
  const active = game.phase === 'play' && game.turn === seat;
  const lacks = game.lacks[seat];
  return (
    <div class={`dominoes-seat ${active ? 'is-active' : ''}`}>
      <div class="dominoes-seat__top">
        <strong>{game.n >= 3 ? SHORT[seat] : NAMES[seat]}</strong>
        <span class="dominoes-seat__score">{game.scores[seat]}</span>
      </div>
      <div class="dominoes-backs" aria-label={`${n} tiles`}>
        {Array.from({ length: Math.min(n, 12) }, () => (
          <svg viewBox="-0.55 -1.02 1.12 2.1" class="dominoes-back"><TileShape p={0} q={0} back vertical /></svg>
        ))}
        <span class="dominoes-backs__n">{n}</span>
      </div>
      {toast ? <em class="dominoes-toast">{toast}</em> : lacks.length > 0 && game.phase === 'play' ? <small class="dominoes-lacks">no {lacks.join(', ')}</small> : null}
    </div>
  );
}

function Boneyard({ game }: { game: DomState }) {
  const n = game.bone.length;
  const label = game.mode === 'block' ? 'Not used' : 'Boneyard';
  return (
    <div class="dominoes-bone" data-tut="boneyard" aria-label={`${label}: ${n} tiles`}>
      <div class="dominoes-bone__pile">
        {Array.from({ length: Math.min(n, 6) }, (_, i) => (
          <svg viewBox="-1.02 -0.55 2.1 1.12" class="dominoes-bone__t" style={{ transform: `translate(${(i % 3) * 5 - 5}px, ${-i * 4}px) rotate(${(i * 37) % 17 - 8}deg)` }}><TileShape p={0} q={0} back /></svg>
        ))}
      </div>
      <small>{label} · {n}{game.mode === 'draw' && n ? ` (${Math.max(0, n - 2)} to draw)` : ''}</small>
    </div>
  );
}

function useWidth(ref: { current: HTMLElement | null }) {
  const [w, setW] = useState(360);
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    const upd = () => setW(el.clientWidth || 360);
    upd();
    const ro = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(upd) : null;
    ro?.observe(el);
    return () => ro?.disconnect();
  }, []);
  return w;
}

function BoardView({ game, sel, arms, hintArm, onPlay }: { game: DomState; sel: Tile | null; arms: Arm[]; hintArm?: Arm; onPlay: (a: Arm) => void }) {
  const ref = useRef<HTMLDivElement>(null);
  const width = useWidth(ref);
  const W = Math.max(11, Math.min(24, Math.floor(width / 30)));
  const lay = layoutBoard(game.board, W);
  const ends = openEnds(game.board);
  const ghosts = sel
    ? (game.board.center ? arms : ['L' as Arm]).map((arm) => {
      const value = ends.find((e) => e.arm === arm)?.value ?? sel[0];
      return { arm, t: layoutBoard(game.board, W, { arm, tile: sel, value }).extra! };
    })
    : [];
  let minY = lay.minY, maxY = lay.maxY;
  for (const g of ghosts) {
    const h = g.t.vertical ? 1 : 0.5;
    minY = Math.min(minY, g.t.y - h);
    maxY = Math.max(maxY, g.t.y + h);
  }
  minY = Math.min(minY, -2.2);
  maxY = Math.max(maxY, 2.2);
  const vb = `${-W / 2 - 0.3} ${minY - 0.4} ${W + 0.6} ${maxY - minY + 0.8}`;
  const last = game.playedCount - 1;
  return (
    <div class="dominoes-board" ref={ref} data-tut="board">
      <svg viewBox={vb} class="dominoes-board__svg" role="img" aria-label={`Line of play: ${lay.tiles.length} tiles. Open ends: ${ends.map((e) => `${ARM_NAME[e.arm]} ${e.value}`).join(', ') || 'none yet'}`}>
        {lay.tiles.map((t) => (
          <g key={t.key} class={`dominoes-placed ${t.n === last ? 'is-last' : ''}`} style={{ transform: `translate(${t.x}px, ${t.y}px)` }}>
            <TileShape p={t.p} q={t.q} vertical={t.vertical} />
            {t.n === last && <rect class="dominoes-lastmark" x={t.vertical ? '-0.53' : '-1.03'} y={t.vertical ? '-1.03' : '-0.53'} width={t.vertical ? '1.06' : '2.06'} height={t.vertical ? '2.06' : '1.06'} rx="0.16" />}
          </g>
        ))}
        {ghosts.map(({ arm, t }) => (
          <g
            class={`dominoes-ghost ${hintArm === arm ? 'is-hint' : ''}`}
            style={{ transform: `translate(${t.x}px, ${t.y}px)` }}
            role="button"
            tabIndex={0}
            aria-label={game.board.center ? `Place on the ${ARM_NAME[arm]} end` : 'Place the first tile here'}
            onClick={() => onPlay(arm)}
            onKeyDown={(e) => (e.key === 'Enter' || e.key === ' ') && (e.preventDefault(), onPlay(arm))}
            data-tut={`end-${arm}`}
          >
            <rect class="dominoes-ghost__hit" x={t.vertical ? '-0.9' : '-1.3'} y={t.vertical ? '-1.3' : '-0.9'} width={t.vertical ? '1.8' : '2.6'} height={t.vertical ? '2.6' : '1.8'} />
            <g opacity=".55"><TileShape p={t.p} q={t.q} vertical={t.vertical} /></g>
            <rect class="dominoes-ghost__ring" x={t.vertical ? '-0.52' : '-1.02'} y={t.vertical ? '-1.02' : '-0.52'} width={t.vertical ? '1.04' : '2.04'} height={t.vertical ? '2.04' : '1.04'} rx="0.15" />
          </g>
        ))}
        {!game.board.center && !sel && (
          <text x="0" y="0.15" text-anchor="middle" class="dominoes-empty">{game.opening ? `The ${tileWords(game.opening)} sets first` : 'Lead any tile'}</text>
        )}
      </svg>
    </div>
  );
}

function HandOver({ game, onNext }: { game: DomState; onNext: () => void }) {
  const h = game.history[game.history.length - 1];
  const head = h.winner < 0 ? 'Blocked, and a tie. Nobody scores.' : h.how === 'domino'
    ? `${h.winner === 0 ? 'You' : NAMES[h.winner]} went out. Domino!`
    : `Blocked. ${h.winner === 0 ? 'You have' : NAMES[h.winner] + ' has'} the fewest spots.`;
  return (
    <div class="dominoes-over" role="dialog" aria-label="Hand over">
      <h3>Hand {game.handNo + 1}</h3>
      <p>{head}{h.winner >= 0 ? ` +${h.points}${game.mode === 'fives' ? ' (rounded to 5)' : ''}` : ''}</p>
      <table>
        <thead><tr><th /><th>Tiles left</th><th>Spots</th><th>Total</th></tr></thead>
        <tbody>
          {h.hands.map((hand, s) => (
            <tr class={s === h.winner ? 'is-win' : ''}>
              <th>{SHORT[s]}</th>
              <td class="dominoes-over__tiles">{hand.map((t) => <TileSvg p={t[1]} q={t[0]} class="dominoes-mini" />)}{!hand.length && <em>empty</em>}</td>
              <td>{h.pips[s]}</td>
              <td><strong>{game.scores[s]}</strong></td>
            </tr>
          ))}
        </tbody>
      </table>
      <small>First to {game.target} wins the game.</small>
      <button class="btn btn--primary" onClick={onNext} data-tut="next">Next hand</button>
    </div>
  );
}

function ScorePad({ game }: { game: DomState }) {
  return (
    <div class="dominoes-pad">
      <table>
        <thead><tr><th>#</th>{game.scores.map((_, s) => <th>{SHORT[s]}</th>)}</tr></thead>
        <tbody>
          {game.history.map((h, i) => (
            <tr>
              <td>{i + 1}</td>
              {game.scores.map((_, s) => {
                const add = (s === h.winner ? h.points : 0) + (game.mode === 'fives' ? h.fives[s] : 0);
                return <td class={s === h.winner ? 'is-win' : ''}>{add || '–'}</td>;
              })}
            </tr>
          ))}
          {!game.history.length && <tr><td colSpan={5} class="dominoes-pad__empty">No hands finished yet. The paper waits. So do I.</td></tr>}
        </tbody>
        <tfoot><tr><td>Σ</td>{game.scores.map((x) => <td>{x}</td>)}</tr></tfoot>
      </table>
      <p class="dominoes-pad__note">
        First to {game.target} wins. {game.mode === 'fives' ? 'Points from the ends count as you go; a hand\'s winner adds the others\' spots, rounded to 5.' : 'Each hand\'s winner scores the spots left in the other hands.'}
      </p>
    </div>
  );
}

function SetupPanel({ setup, onChange, onStart, onCancel }: { setup: Setup; onChange: (s: Setup) => void; onStart: () => void; onCancel?: () => void }) {
  const set = (p: Partial<Setup>) => onChange({ ...setup, ...p });
  const bot = def.bots!.find((b) => b.id === setup.level)!;
  const mode = MODES.find((m) => m.id === setup.mode)!;
  return (
    <div class="dominoes-setup panel" data-tut="setup">
      <h2>Set up the table</h2>
      <div class="dominoes-row"><span>Game</span><Segmented label="Game" options={MODES} value={setup.mode} onChange={(m) => set({ mode: m })} /></div>
      <p class="muted">{mode.blurb}</p>
      <div class="dominoes-row"><span>Players</span>
        <Segmented label="Players" options={[{ id: '2', label: '2' }, { id: '3', label: '3' }, { id: '4', label: '4' }]} value={String(setup.players)} onChange={(v) => set({ players: Number(v) })} />
      </div>
      <div class="dominoes-row"><span>Opponents</span><Segmented label="Opponents" options={LEVELS} value={setup.level} onChange={(level) => set({ level })} /></div>
      <p class="muted">{bot.name} (about {bot.rating}): {bot.blurb}</p>
      <div class="dominoes-row"><span>Length</span>
        <Segmented label="Length" options={[{ id: 'short', label: `Short (${defaultTarget(setup.mode, setup.players, true)})` }, { id: 'full', label: `Full (${defaultTarget(setup.mode, setup.players)})` }]} value={setup.short ? 'short' : 'full'} onChange={(v) => set({ short: v === 'short' })} />
      </div>
      <div class="dominoes-row dominoes-row--end">
        {onCancel && <button class="btn" onClick={onCancel}>Back to the game</button>}
        <button class="btn btn--primary" onClick={onStart}>Deal</button>
      </div>
    </div>
  );
}

