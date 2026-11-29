import { useEffect, useMemo, useRef, useState } from 'preact/hooks';
import type { GameContext } from '@/core/context';
import { mulberry32, randomSeed } from '@/core/rng';
import { prefersReducedMotion } from '@/core/settings';
import { Modal } from '@/ui/Modal';
import { playSound } from '@/ui/sound';
import { type DieStep, type Step, type Side, applySteps, fullSequences, pips, playNotation, isRace } from './core';
import {
  type BgMove, type BgState, type Options, type Seat, apply, canDouble, chanceMove, newMatch, other, posFor, resignKind, isMatch,
} from './engine';
import { type LevelId, type Review, ERROR_T, BLUNDER_T, cubeAnalysis, rankForHint, strongEval } from './bot';
import { brain } from './brain';
import { Board, geometry, type CheckerView } from './Board';
import { freshIds, consistent, moveId, views, toView, type IdMap } from './ids';
import { explainPlay, coachLine, coachCube, raceLine } from './explain';
import { TUT_DICE, TUT_BOT, tutorialAllowed, tutorialStart } from './tutorialScript';
import def from './def';
import './style.css';

type Opp = LevelId | 'friend';
interface Mode { opp: Opp; length: number; jacoby: boolean }
interface Counters { movesChecked: number; errors: number; blunders: number; equityLost: number }
interface Saved {
  v: 1;
  mode: Mode;
  coach: boolean;
  state?: BgState;
  reviews?: Review[];
  counters?: Counters;
}
type PStep = DieStep & { hit: boolean };

const ZERO: Counters = { movesChecked: 0, errors: 0, blunders: 0, equityLost: 0 };
const LEVEL_IDS: LevelId[] = ['novice', 'casual', 'club', 'expert', 'master'];
const botInfo = (id: Opp) => def.bots!.find((b) => b.id === id);
const shortName = (id: Opp) => (id === 'friend' ? 'Black' : botInfo(id)!.name);
const optsOf = (m: Mode): Partial<Options> => ({ matchLength: m.length, jacoby: m.jacoby, cube: true });
const KIND = ['', 'a single game', 'a gammon', 'a backgammon'];
const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

function usePortrait(): boolean {
  const q = '(max-width: 760px), (max-aspect-ratio: 1/1)';
  const [p, setP] = useState(() => typeof matchMedia !== 'undefined' && matchMedia(q).matches);
  useEffect(() => {
    if (typeof matchMedia === 'undefined') return;
    const mq = matchMedia(q);
    const on = () => setP(mq.matches);
    mq.addEventListener?.('change', on);
    return () => mq.removeEventListener?.('change', on);
  }, []);
  return p;
}

export default function Game({ ctx }: { ctx: GameContext }) {
  const tut = ctx.inTutorial;
  const saved = useMemo(() => (tut ? undefined : ctx.restore<Saved>()), []);
  const [mode, setMode] = useState<Mode>(tut ? { opp: 'club', length: 0, jacoby: true } : saved?.mode ?? { opp: 'club', length: 0, jacoby: true });
  const [game, setGame] = useState<BgState>(() => {
    if (tut) return tutorialStart();
    if (saved?.state && saved.state.phase !== 'matchOver') return saved.state;
    return newMatch(optsOf(saved?.mode ?? mode));
  });
  const [coach, setCoach] = useState(saved?.coach ?? false);
  const [reviews, setReviews] = useState<Review[]>(saved?.state && saved.state.phase !== 'matchOver' ? saved.reviews ?? [] : []);
  const counters = useRef<Counters>(saved?.state && saved.state.phase !== 'matchOver' ? { ...ZERO, ...saved.counters } : { ...ZERO });
  const [partial, setPartial] = useState<PStep[]>([]);
  const [selected, setSelected] = useState<number | null>(null);
  const [rolling, setRolling] = useState(false);
  const [faces, setFaces] = useState<number[] | null>(null);
  const [hintSteps, setHintSteps] = useState<Step[] | null>(null);
  const [lastSteps, setLastSteps] = useState<{ seat: Seat; steps: Step[] } | null>(null);
  const [thinking, setThinking] = useState(false);
  const [showSetup, setShowSetup] = useState(false);
  const [showReview, setShowReview] = useState(false);
  const [confirmResign, setConfirmResign] = useState(false);
  const portrait = usePortrait();
  const still = prefersReducedMotion();
  const geo = useMemo(() => geometry(portrait), [portrait]);

  const gameRef = useRef(game);
  gameRef.current = game;
  const partialRef = useRef(partial);
  partialRef.current = partial;
  const epoch = useRef(0);
  const rng = useMemo(() => mulberry32(tut ? 4242 : randomSeed()), []);
  const tutDice = useRef(0);
  const tutBot = useRef(0);
  const pendingAnalyses = useRef<Promise<unknown>[]>([]);
  const recorded = useRef(false);
  const coachN = useRef(0);
  const idRef = useRef<IdMap>(freshIds(game.board));

  const isHuman = (seat: number) => seat === 0 || mode.opp === 'friend';
  const vsBot = mode.opp !== 'friend';
  const level = (mode.opp === 'friend' ? 'club' : mode.opp) as LevelId;
  const oppName = shortName(mode.opp);
  const turn = game.turn;
  const actor = game.phase === 'offered' ? other(turn) : turn;
  const humanToAct = isHuman(actor) && ['decide', 'chance', 'move', 'offered'].includes(game.phase) && !rolling && !thinking;

  // ---------- displayed board (game + in-progress steps) ----------
  const shownBoard: [Side, Side] = useMemo(() => {
    if (!partial.length) return game.board;
    const p = applySteps(posFor(game, turn), partial.map((s) => [s.from, s.to] as Step));
    return turn === 0 ? [p.me, p.opp] : [p.opp, p.me];
  }, [game, partial]);
  if (!consistent(idRef.current, shownBoard)) idRef.current = freshIds(shownBoard);
  const checkerViews: CheckerView[] = views(idRef.current);

  // ---------- persistence ----------
  useEffect(() => {
    if (tut) return;
    if (game.phase === 'matchOver') ctx.save({ v: 1, mode, coach } satisfies Saved);
    else ctx.save({ v: 1, mode, coach, state: game, reviews, counters: counters.current } satisfies Saved);
  }, [game, reviews, coach, mode]);

  // ---------- dice ----------
  const nextDice = (s: BgState): BgMove | null => {
    if (tut && tutDice.current < TUT_DICE.length) {
      const d = TUT_DICE[tutDice.current++];
      return s.phase === 'opening' ? { t: 'opening', dice: d } : { t: 'dice', dice: d };
    }
    return chanceMove(s, rng);
  };
  const doRoll = (s: BgState) => {
    const m = nextDice(s);
    if (!m) return;
    const ep = epoch.current;
    setRolling(true);
    setHintSteps(null);
    playSound('dice-roll');
    const settle = () => {
      if (ep !== epoch.current) return;
      setRolling(false);
      setFaces(null);
      const n = apply(gameRef.current, m);
      setGame(n);
      playSound('place');
      if (m.t === 'opening') onOpening(n, m.dice);
    };
    if (still) { settle(); return; }
    let k = 0;
    const iv = setInterval(() => {
      k++;
      setFaces([1 + Math.floor(Math.random() * 6), 1 + Math.floor(Math.random() * 6)]);
      if (k >= 6) { clearInterval(iv); settle(); }
    }, 85);
  };
  const onOpening = (n: BgState, d: [number, number]) => {
    if (tut) return;
    if (d[0] === d[1]) ctx.say(`Both rolled ${d[0]}. A tie. Fate is undecided. Rolling again.`, 'think');
    else if (n.turn === 0) ctx.say(`You rolled ${d[0]}, ${oppName.split(' ').pop()} rolled ${d[1]}. You start, playing ${d[0]}-${d[1]}.`, 'point');
    else ctx.say(`${oppName} rolled ${d[1]} to your ${d[0]}, and starts. Already behind. Familiar.`, 'idle');
  };

  // ---------- the driver: bots, chance and forced moves ----------
  useEffect(() => {
    const s = game;
    const ep = epoch.current;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const later = (ms: number, fn: () => void) => { timer = setTimeout(() => { if (ep === epoch.current && gameRef.current === s) fn(); }, ms); };
    if (rolling) return;
    if (s.phase === 'opening') later(tut ? 200 : 700, () => doRoll(s));
    else if (s.phase === 'chance' && !isHuman(s.turn)) later(still ? 200 : 450, () => doRoll(s));
    else if ((s.phase === 'decide' || s.phase === 'move') && !isHuman(s.turn)) later(still ? 150 : 350, () => botTurn(s));
    else if (s.phase === 'offered' && !isHuman(other(s.turn))) later(700, () => botTurn(s));
    else if (s.phase === 'move' && isHuman(s.turn) && !partial.length) {
      const seqs = humanSeqs;
      if (!seqs.length) {
        if (!tut) ctx.say('No legal move. You are stuck, like the rest of us. Passing.', 'oops');
        later(1500, () => commitPlay(s, []));
      } else if (forcedSeq) {
        if (!tut) ctx.say('Only one way to play that. I have done it for you. Try not to thank me.', 'idle');
        later(500, () => animateSteps(s, forcedSeq, () => commitPlay(gameRef.current, forcedSeq.map((x) => [x.from, x.to] as Step))));
      }
    } else if (s.phase === 'matchOver') onMatchOver(s);
    else if (s.phase === 'gameOver') onGameOver(s);
    return () => clearTimeout(timer);
  }, [game, rolling]);

  const botTurn = (s: BgState) => {
    const ep = epoch.current;
    if (tut && s.phase === 'move' && tutBot.current < TUT_BOT.length) {
      const steps = TUT_BOT[tutBot.current++];
      animateSteps(s, toDieSteps(s, steps), () => commitPlay(gameRef.current, steps));
      return;
    }
    if (tut && s.phase === 'decide') { setGame(apply(s, { t: 'roll' })); return; }
    setThinking(true);
    brain.bot({ kind: 'bot', state: s, level: tut ? 'club' : level, seed: Math.floor(rng() * 2 ** 31) }).then((m) => {
      if (ep !== epoch.current || gameRef.current !== s) return;
      setThinking(false);
      if (m.t === 'play') {
        animateSteps(s, toDieSteps(s, m.steps), () => commitPlay(gameRef.current, m.steps));
      } else if (m.t === 'double') {
        playSound('chime');
        ctx.say(`${oppName} doubles. The cube would go to ${s.cube.value * 2}. Take, or drop and lose ${s.cube.value}?`, 'think', { important: true });
        setGame(apply(s, m));
      } else if (m.t === 'take') {
        ctx.say(`${oppName} takes. The cube is now ${s.cube.value * 2}. Stakes, like the damp, are rising.`, 'idle');
        setGame(apply(s, m));
      } else if (m.t === 'drop') {
        ctx.say(`${oppName} drops. You win ${s.cube.value} point${s.cube.value > 1 ? 's' : ''}. A rare moment of joy. Savour it.`, 'cheer');
        setGame(apply(s, m));
      } else if (m.t === 'roll') {
        const n = apply(s, m);
        setGame(n);
      } else setGame(apply(s, m));
    }).catch(() => setThinking(false));
  };

  /** turn plain steps into die steps (for animation bookkeeping) */
  function toDieSteps(s: BgState, steps: Step[]): PStep[] {
    const out: PStep[] = [];
    const pos = posFor(s, s.turn);
    const me = pos.me.slice();
    const opp = pos.opp.slice();
    for (const [f, t] of steps) {
      const hit = t >= 1 && opp[25 - t] === 1;
      out.push({ from: f, to: t, die: f - t, hit });
      me[f]--; me[t]++;
      if (hit) { opp[25 - t] = 0; opp[25]++; }
    }
    return out;
  }

  /** animate steps one at a time on the board, then call done */
  const animateSteps = (s: BgState, steps: DieStep[], done: () => void) => {
    const ep = epoch.current;
    const seat = s.turn;
    let i = 0;
    const next = () => {
      if (ep !== epoch.current) return;
      if (i >= steps.length) { setTimeout(() => ep === epoch.current && done(), still ? 0 : 220); return; }
      const st = steps[i++];
      applyStepVisual(seat, st);
      setTimeout(next, still ? 60 : 380);
    };
    next();
  };

  const applyStepVisual = (seat: Seat, st: DieStep) => {
    const g = gameRef.current;
    const cur = partialRef.current;
    const pos = applySteps(posFor(g, seat), cur.map((x) => [x.from, x.to] as Step));
    const hit = st.to >= 1 && pos.opp[25 - st.to] === 1;
    moveId(idRef.current, seat, st.from, st.to);
    const n = [...cur, { ...st, hit }];
    partialRef.current = n;
    setPartial(n);
    playSound(hit ? 'piece-capture' : 'piece-place');
    return hit;
  };

  const commitPlay = (s: BgState, steps: Step[]) => {
    if (s.phase !== 'move') return;
    let n: BgState;
    try { n = apply(s, { t: 'play', steps }); } catch { setPartial([]); return; }
    const seat = s.turn;
    if (isHuman(seat) && vsBot && !tut && steps.length) analysePlay(s, steps);
    setPartial([]);
    partialRef.current = [];
    setSelected(null);
    setHintSteps(null);
    setLastSteps({ seat, steps });
    setGame(n);
    if (tut && isHuman(seat)) ctx.emit('done');
    if (!isHuman(seat) && !tut) {
      if (steps.some(([, t]) => t >= 1 && s.board[other(seat)][25 - t] === 1)) ctx.say(pickLine(HIT_LINES), 'oops');
    }
  };

  // ---------- analysis ----------
  const analysePlay = (s: BgState, steps: Step[]) => {
    const before = structuredClone(posFor(s, s.turn));
    const p = brain.play({ kind: 'play', state: s, steps }).then((v) => {
      const c = counters.current;
      c.movesChecked++;
      if (v.loss > ERROR_T) c.errors++;
      if (v.loss > BLUNDER_T) c.blunders++;
      c.equityLost += Math.round(v.loss * 1000);
      setReviews((r) => [...r, { kind: 'play', loss: v.loss, dice: s.dice.slice(), played: v.played, best: v.best, bestSteps: v.bestSteps, before }]);
      if (coach && v.loss > ERROR_T) ctx.say(coachLine(v.loss, v.best, coachN.current++), v.loss > BLUNDER_T ? 'oops' : 'think', { important: true });
    }).catch(() => {});
    pendingAnalyses.current.push(p);
  };
  const analyseCubeAction = (s: BgState, seat: Seat, action: 'double' | 'no double' | 'take' | 'drop') => {
    if (!vsBot || tut) return;
    const p = brain.cube({ kind: 'cube', state: s, seat, action }).then((r) => {
      if (!r.counted) return;
      const c = counters.current;
      c.movesChecked++;
      if (r.loss > ERROR_T) c.errors++;
      if (r.loss > BLUNDER_T) c.blunders++;
      c.equityLost += Math.round(r.loss * 1000);
      setReviews((x) => [...x, r]);
      if (coach && r.loss > ERROR_T) ctx.say(coachCube(r.loss, action, r.bestAction, coachN.current++), 'think', { important: true });
    }).catch(() => {});
    pendingAnalyses.current.push(p);
  };

  // ---------- end of game / match ----------
  const onGameOver = (s: BgState) => {
    const r = s.result!;
    const you = r.winner === 0;
    playSound(you ? 'chime' : 'oops');
    if (!tut) ctx.say(resultLine(s, you), you ? 'cheer' : 'oops');
  };
  const onMatchOver = (s: BgState) => {
    if (recorded.current || tut) return;
    recorded.current = true;
    const r = s.result!;
    const you = isMatch(s) ? s.score[0] >= s.opts.matchLength : r.winner === 0;
    const ep = epoch.current;
    Promise.all(pendingAnalyses.current).then(() => {
      if (ep !== epoch.current) return;
      pendingAnalyses.current = [];
      let summary;
      if (vsBot) {
        const c = counters.current;
        summary = ctx.record({
          outcome: you ? 'win' : 'loss',
          difficulty: mode.opp,
          score: you ? (isMatch(s) ? s.opts.matchLength : r.points) : undefined,
          opponent: { rating: botInfo(mode.opp)!.rating, rd: 60 },
          counters: { gamesPlayed: s.games.length, ...c },
        });
      }
      playSound(you ? 'win' : 'oops');
      const c = counters.current;
      const rate = c.movesChecked ? ` Error rate this ${isMatch(s) ? 'match' : 'game'}: ${((100 * c.errors) / c.movesChecked).toFixed(0)}% of ${c.movesChecked} decisions.` : '';
      const who = mode.opp === 'friend' ? (you ? 'Ivory' : 'Black') : you ? 'You' : oppName;
      ctx.showResult({
        title: mode.opp === 'friend' ? `${who} wins` : you ? 'You win' : `${oppName} wins`,
        body: (isMatch(s)
          ? `Match to ${s.opts.matchLength}: ${s.score[0]}–${s.score[1]}. ${you ? 'The club will speak of it, briefly.' : 'Defeat, served with tea.'}`
          : `${who} won ${KIND[r.kind]}${r.how === 'dropped' ? ' (the double was dropped)' : r.how === 'resigned' ? ' (by resignation)' : ''}: ${r.points} point${r.points > 1 ? 's' : ''}.`) + (vsBot ? rate : ''),
        summary,
        pose: you ? 'cheer' : 'oops',
        actions: [
          ...(vsBot && reviewsRef.current.length ? [{ label: 'Review', onClick: () => setShowReview(true) }] : []),
          { label: 'See the board', onClick: () => {} },
          { label: 'New game', primary: true, onClick: () => setShowSetup(true) },
        ],
      });
    });
  };
  const reviewsRef = useRef(reviews);
  reviewsRef.current = reviews;

  const start = (m: Mode) => {
    epoch.current++;
    recorded.current = false;
    pendingAnalyses.current = [];
    counters.current = { ...ZERO };
    setMode(m);
    setReviews([]);
    setPartial([]);
    partialRef.current = [];
    setSelected(null);
    setHintSteps(null);
    setLastSteps(null);
    setThinking(false);
    setRolling(false);
    const n = newMatch(optsOf(m));
    idRef.current = freshIds(n.board);
    setGame(n);
    const who = m.opp === 'friend' ? 'a friend' : shortName(m.opp);
    ctx.say(m.length ? `A match to ${m.length} against ${who}. Settle in. It may rain.` : `A single game against ${who}. Rolling to see who starts.`, 'idle');
  };

  // ---------- human move building ----------
  const humanSeqs: DieStep[][] = useMemo(() => {
    if (game.phase !== 'move' || !isHuman(game.turn)) return [];
    const seqs = fullSequences(posFor(game, game.turn), game.dice[0], game.dice[1]);
    return tut ? tutorialAllowed(game, seqs) : seqs;
  }, [game]);
  const forcedSeq: DieStep[] | null = useMemo(() => {
    if (!humanSeqs.length) return null;
    const pos = posFor(game, game.turn);
    const key = (sq: DieStep[]) => applySteps(pos, sq.map((x) => [x.from, x.to] as Step)).me.join(',') + '|' + applySteps(pos, sq.map((x) => [x.from, x.to] as Step)).opp.join(',');
    const k0 = key(humanSeqs[0]);
    if (humanSeqs.length > 60) return null;
    return humanSeqs.every((s) => key(s) === k0) && !tut ? humanSeqs[0] : null;
  }, [humanSeqs]);
  const compatible = useMemo(
    () => humanSeqs.filter((sq) => partial.every((p, i) => sq[i] && sq[i].from === p.from && sq[i].to === p.to && sq[i].die === p.die)),
    [humanSeqs, partial],
  );
  const myMove = game.phase === 'move' && isHuman(game.turn) && !rolling && !forcedSeq;
  const complete = myMove && humanSeqs.length > 0 && compatible.some((sq) => sq.length === partial.length);
  const nextOptions = useMemo(() => (myMove ? compatible.map((sq) => sq[partial.length]).filter(Boolean) : []), [compatible, myMove]);
  const movableOwn = new Set(nextOptions.map((o) => o.from));
  /** own-numbering destinations from a point: to -> steps (single or the same checker moving on) */
  const routesFrom = (from: number): Map<number, DieStep[]> => {
    const res = new Map<number, DieStep[]>();
    const k = partial.length;
    for (const sq of compatible) {
      if (!sq[k] || sq[k].from !== from) continue;
      let at = from;
      const path: DieStep[] = [];
      for (let j = k; j < sq.length && sq[j].from === at; j++) {
        path.push(sq[j]);
        at = sq[j].to;
        const prev = res.get(at);
        if (!prev || prev.length > path.length) res.set(at, path.slice());
        if (at === 0) break;
      }
    }
    return res;
  };
  const view = (p: number) => toView(turn, p);
  const own = view; // the mapping is its own inverse
  const routes = selected != null && myMove ? routesFrom(selected) : new Map<number, DieStep[]>();

  const doSteps = (steps: DieStep[]) => {
    for (const st of steps) {
      const hit = applyStepVisual(turn, st);
      if (tut) {
        ctx.emit(`moved-${st.from}-${st.to}`);
        if (hit) ctx.emit('hit');
        ctx.emit('step');
      }
    }
    setSelected(null);
    setHintSteps(null);
  };

  const tapPoint = (pView: number) => {
    if (!myMove) return;
    const p = own(pView);
    if (selected != null && routes.has(p)) { doSteps(routes.get(p)!); return; }
    if (movableOwn.has(p)) {
      if (selected === p) {
        // second tap: move by the larger available die
        const opts = nextOptions.filter((o) => o.from === p).sort((a, b) => b.die - a.die);
        if (opts.length) doSteps([opts[0]]);
        return;
      }
      const r = routesFrom(p);
      const singles = [...new Set(nextOptions.filter((o) => o.from === p).map((o) => o.to))];
      if (singles.length === 1 && r.size === 1) { doSteps(r.get(singles[0])!); return; }
      setSelected(p);
      playSound('tap');
      return;
    }
    if (selected != null) { setSelected(null); return; }
    const g = gameRef.current;
    const shownPos = applySteps(posFor(g, turn), partial.map((s) => [s.from, s.to] as Step));
    if (shownPos.me[25] > 0 && p !== 25) ctx.say('You have a checker on the bar. It must come back in first. Tap it.', 'oops');
    else if (shownPos.me[p] > 0 && nextOptions.length) ctx.say('That checker cannot move with these dice. The glowing ones can.', 'oops');
  };
  const dropOn = (fromView: number, toView_: number) => {
    if (!myMove) return;
    const r = routesFrom(own(fromView));
    const to = own(toView_);
    if (r.has(to)) doSteps(r.get(to)!);
    else { playSound('oops'); setSelected(own(fromView)); }
  };
  const tapDie = (i: number) => {
    if (!myMove) return;
    const vals = diceList();
    const d = vals[i];
    if (!d || d.used) return;
    if (selected != null) {
      const o = nextOptions.find((x) => x.from === selected && x.die === d.value);
      if (o) doSteps([o]);
      else ctx.say(`That checker cannot move ${d.value}. Try another, or the other die.`, 'oops');
    } else ctx.say(`Tap a checker first, then this die to move it ${d.value}.`, 'point');
  };
  const undo = () => {
    if (!partial.length) return;
    // rebuild ids from scratch along the remaining steps (keeps everything consistent)
    const keep = partial.slice(0, -1);
    const last = partial[partial.length - 1];
    const map = idRef.current;
    const id = map[turn][last.to].pop();
    if (id != null) map[turn][last.from].push(id);
    if (last.hit) {
      const o = other(turn);
      const back = map[o][25].pop();
      if (back != null) map[o][25 - last.to].push(back);
    }
    partialRef.current = keep;
    setPartial(keep);
    setSelected(null);
    playSound('tap');
  };
  const done = () => {
    if (!complete) return;
    commitPlay(game, partial.map((s) => [s.from, s.to] as Step));
  };

  // ---------- cube & rolling ----------
  const humanRoll = () => {
    const s = gameRef.current;
    if (!isHuman(s.turn) || rolling) return;
    if (s.phase === 'decide') {
      if (canDouble(s, s.turn) && !tut) analyseCubeAction(s, s.turn, 'no double');
      const n = apply(s, { t: 'roll' });
      setGame(n);
      gameRef.current = n;
      doRoll(n);
    } else if (s.phase === 'chance') doRoll(s);
    if (tut) ctx.emit('rolled');
  };
  const humanDouble = () => {
    const s = gameRef.current;
    if (s.phase !== 'decide' || !isHuman(s.turn) || !canDouble(s, s.turn)) return;
    analyseCubeAction(s, s.turn, 'double');
    playSound('chime');
    setGame(apply(s, { t: 'double' }));
    if (mode.opp === 'friend') ctx.say(`${s.turn === 0 ? 'Ivory' : 'Black'} doubles to ${s.cube.value * 2}. Pass the device across.`, 'point');
    else ctx.say(`You double to ${s.cube.value * 2}. ${oppName} considers. Darkly.`, 'think');
  };
  const humanRespond = (take: boolean) => {
    const s = gameRef.current;
    if (s.phase !== 'offered' || !isHuman(other(s.turn))) return;
    analyseCubeAction(s, other(s.turn), take ? 'take' : 'drop');
    setGame(apply(s, take ? { t: 'take' } : { t: 'drop' }));
    playSound(take ? 'place' : 'oops');
  };
  const nextGame = () => {
    const s = gameRef.current;
    if (s.phase !== 'gameOver') return;
    setLastSteps(null);
    const n = apply(s, { t: 'next' });
    idRef.current = freshIds(n.board);
    setGame(n);
    if (s.crawford === false && n.crawford) ctx.say('The Crawford game: someone needs one point, so nobody may double. Tradition. Grim tradition.', 'think');
  };
  const resign = () => {
    setConfirmResign(false);
    const s = gameRef.current;
    if (s.phase === 'gameOver' || s.phase === 'matchOver' || s.phase === 'opening') return;
    epoch.current++;
    setPartial([]);
    partialRef.current = [];
    setThinking(false);
    const n = apply(s, { t: 'resign' });
    idRef.current = freshIds(n.board);
    setGame(n);
  };

  // ---------- keyboard: Enter/Space rolls or confirms, U/Backspace undoes ----------
  const keyRef = useRef<(e: KeyboardEvent) => void>(() => {});
  keyRef.current = (e: KeyboardEvent) => {
    if (e.target instanceof HTMLElement && /INPUT|TEXTAREA|BUTTON/.test(e.target.tagName)) return;
    if (document.querySelector('.modal')) return;
    if (e.key === 'Enter' || e.key === ' ') {
      if (complete) { e.preventDefault(); done(); }
      else if (humanToAct && (game.phase === 'decide' || game.phase === 'chance')) { e.preventDefault(); humanRoll(); }
    } else if ((e.key === 'u' || e.key === 'Backspace') && myMove && partial.length) { e.preventDefault(); undo(); }
  };
  useEffect(() => {
    const h = (e: KeyboardEvent) => keyRef.current(e);
    window.addEventListener('keydown', h);
    return () => window.removeEventListener('keydown', h);
  }, []);

  // ---------- hint ----------
  const hintRef = useRef<() => string | null>(() => null);
  hintRef.current = () => {
    const s = gameRef.current;
    if (tut) ctx.emit('hint');
    if (s.phase === 'move' && isHuman(s.turn)) {
      if (!humanSeqs.length) return 'There is no legal move. Not even a bad one. Wait.';
      const ranked = rankForHint(s, 1);
      const best = ranked[0];
      const before = posFor(s, s.turn);
      setHintSteps(best.steps.map(([f, t]) => [view(f), view(t)] as Step));
      const txt = explainPlay(before, best.steps, ranked.slice(1, 2), best.eq);
      const pre = partial.length ? 'From the start of your turn (Undo first if needed): ' : '';
      return pre + txt + (isRace(before) ? ' ' + raceLine(before) : '');
    }
    if ((s.phase === 'decide' || s.phase === 'chance') && isHuman(s.turn)) {
      if (!canDouble(s, s.turn) || s.phase === 'chance') return 'Tap Roll. There is nothing to decide. How restful.';
      const c = cubeAnalysis(s, s.turn, strongEval, 1);
      const w = Math.round(100 * strongEval(posFor(s, s.turn))[0]);
      if (c.shouldDouble) return c.shouldTake ? `Double. You win about ${w}%, and they should still take. Make them pay.` : `Double. You win about ${w}%: they should drop and hand you the point.`;
      if (c.tooGood) return `Don't double: you're too good. Play on and try for a gammon. Greed, but correct greed.`;
      return `No double yet: you win about ${w}%. Doubling works best near 70%. Tap Roll.`;
    }
    if (s.phase === 'offered' && isHuman(other(s.turn))) {
      const c = cubeAnalysis(s, s.turn, strongEval, 1);
      const w = Math.round(100 * (1 - strongEval(posFor(s, s.turn))[0]));
      return c.shouldTake ? `Take. You still win about ${w}%: enough to fight on with the cube in your pocket.` : `Drop. You win only about ${w}%, and taking costs more than conceding ${s.cube.value}.`;
    }
    if (s.phase === 'gameOver') return 'This game is over. Tap Next game. I shall wait. I am good at waiting.';
    if (s.phase === 'matchOver') return 'All over. Start a new game, or review your mistakes, if you can bear it.';
    return 'Patience. It is not your turn.';
  };
  useEffect(() => {
    ctx.setHint(() => hintRef.current());
    return () => ctx.setHint(null);
  }, []);

  // ---------- toolbar ----------
  useEffect(() => {
    ctx.setToolbar(
      <>
        <button class="btn btn--small" onClick={() => setShowSetup(true)} disabled={tut} data-tut="new">New game</button>
        {vsBot && (
          <button class="btn btn--small" aria-pressed={coach} onClick={() => { setCoach(!coach); ctx.say(!coach ? 'Coach on. I shall tell you when you err. Frequently, I expect.' : 'Coach off. I shall suffer in silence.', 'idle'); }} data-tut="coach">
            Coach: {coach ? 'on' : 'off'}
          </button>
        )}
        {vsBot && <button class="btn btn--small" onClick={() => setShowReview(true)} disabled={tut} data-tut="review">Review</button>}
        <button class="btn btn--small" onClick={() => setConfirmResign(true)} disabled={tut || game.phase === 'gameOver' || game.phase === 'matchOver'}>Resign</button>
      </>,
    );
    return () => ctx.setToolbar(null);
  }, [coach, tut, vsBot, game.phase]);

  // ---------- render ----------
  function diceList(): { value: number; used: boolean; seat: Seat }[] {
    if (game.phase === 'opening' && rolling && faces) return [{ value: faces[0], used: false, seat: 0 }, { value: faces[1], used: false, seat: 1 }];
    if (rolling && faces) return [{ value: faces[0], used: false, seat: turn }, { value: faces[1], used: false, seat: turn }];
    if (game.phase !== 'move') {
      const lo = game.log[game.log.length - 1];
      if (lo?.kind === 'opening' && lo.dice && lo.dice[0] === lo.dice[1]) return [{ value: lo.dice[0], used: true, seat: 0 }, { value: lo.dice[1], used: true, seat: 1 }];
      return [];
    }
    const [a, b] = game.dice;
    const vals = a === b ? [a, a, a, a] : [a, b];
    const used = partial.map((p) => p.die);
    const out = vals.map((v) => ({ value: v, used: false, seat: turn }));
    for (const u of used) {
      const i = out.findIndex((d) => !d.used && d.value === u);
      if (i >= 0) out[i].used = true;
      else {
        // bear-off with a higher die: mark the smallest die >= u
        const j = out.filter((d) => !d.used && d.value >= u).sort((x, y) => x.value - y.value)[0];
        if (j) j.used = true;
      }
    }
    // the opening roll shows each player's own die
    if (game.log.length === 1 && game.log[0].kind === 'opening' && !partial.length) return out;
    return out;
  }
  const dice = diceList();
  const pip0 = pips(shownBoard[0]);
  const pip1 = pips(shownBoard[1]);

  const status = (() => {
    if (rolling) return game.phase === 'opening' ? 'Rolling to see who starts…' : `${actorName(turn)} rolling…`;
    if (thinking) return `${oppName} is thinking…`;
    switch (game.phase) {
      case 'opening': return 'Opening roll…';
      case 'decide': return isHuman(turn) ? (mode.opp === 'friend' ? `${actorName(turn)}: roll or double` : 'Your turn: roll, or double the stakes') : `${actorName(turn)} to play`;
      case 'chance': return isHuman(turn) ? `${mode.opp === 'friend' ? actorName(turn) + ': ' : ''}tap Roll` : `${actorName(turn)} to roll`;
      case 'move':
        if (!isHuman(turn)) return `${actorName(turn)} moves ${game.dice.join('-')}`;
        if (!humanSeqs.length) return `${game.dice.join('-')}: no legal move`;
        if (complete) return 'Tap Done to finish, or Undo';
        return selected != null ? 'Tap a glowing point to move there' : `${game.dice.join('-')}: tap a checker to move`;
      case 'offered': return isHuman(other(turn)) ? `${actorName(turn)} doubles to ${game.cube.value * 2}` : `${actorName(other(turn))} is considering the double…`;
      case 'gameOver': return 'Game over';
      case 'matchOver': return isMatch(game) ? 'Match over' : 'Game over';
    }
  })();
  function actorName(seat: number) {
    if (mode.opp === 'friend') return seat === 0 ? 'Ivory' : 'Black';
    return seat === 0 ? 'You' : oppName;
  }

  const movableView = new Set([...movableOwn].map(view));
  const targetsView = new Set([...routes.keys()].map(view));
  const matchLine = isMatch(game)
    ? `Match to ${game.opts.matchLength}${game.crawford ? ' · Crawford game' : ''}`
    : `Single game${game.opts.jacoby ? ' · Jacoby' : ''}`;

  return (
    <div class={`backgammon ${portrait ? 'is-portrait' : 'is-landscape'} ${still ? 'is-still' : ''}`}>
      <div class="backgammon-plates">
        <Plate seat={1} name={actorName(1)} pips={pip1} score={isMatch(game) ? game.score[1] : null} active={actor === 1 && !['gameOver', 'matchOver'].includes(game.phase)} off={shownBoard[1][0]} />
        <div class="backgammon-matchline">{matchLine}{game.cube.value > 1 ? ` · cube ${game.cube.value}` : ''}</div>
      </div>
      <div class="backgammon-boardwrap">
        <Board
          geo={geo}
          checkers={checkerViews}
          dice={dice}
          diceSeat={dice[0]?.seat ?? turn}
          rolling={rolling}
          cube={game.cube}
          cubeOffered={game.phase === 'offered'}
          movable={movableView}
          selected={selected != null ? view(selected) : null}
          targets={targetsView}
          hintSteps={hintSteps ?? undefined}
          lastSteps={lastSteps && lastSteps.seat !== turn && !partial.length && lastSteps.seat === 1 ? { seat: 1, steps: lastSteps.steps.map(([f, t]) => [toView(1, f), toView(1, t)] as Step) } : undefined}
          onTapPoint={tapPoint}
          onDrop={dropOn}
          onTapDie={tapDie}
          interactive={myMove}
          still={still}
        />
        {game.phase === 'gameOver' && game.result && (
          <div class="backgammon-over" role="dialog" aria-label="Game over">
            <h3>{game.result.winner === 0 ? (mode.opp === 'friend' ? 'Ivory wins the game' : 'You win the game') : `${actorName(1)} wins the game`}</h3>
            <p>{game.result.how === 'dropped' ? 'Double dropped' : cap(KIND[game.result.kind])}: {game.result.points} point{game.result.points > 1 ? 's' : ''}</p>
            <p class="backgammon-over__score">{actorName(0)} {game.score[0]} – {game.score[1]} {actorName(1)}</p>
            <p class="backgammon-note">Match to {game.opts.matchLength}{game.crawford ? '. Next: the Crawford game, no doubling.' : ''}</p>
            <button class="btn btn--primary" onClick={nextGame} data-tut="next">Next game</button>
          </div>
        )}
      </div>
      <div class="backgammon-plates backgammon-plates--me">
        <Plate seat={0} name={actorName(0)} pips={pip0} score={isMatch(game) ? game.score[0] : null} active={actor === 0 && !['gameOver', 'matchOver'].includes(game.phase)} off={shownBoard[0][0]} />
        <div class="backgammon-status" role="status" aria-live="polite">{status}</div>
      </div>
      <div class="backgammon-controls" data-tut="controls">
        {humanToAct && game.phase === 'decide' && canDouble(game, turn) && (
          <button class="btn" onClick={humanDouble} data-tut="double">Double to {game.cube.value * 2}</button>
        )}
        {humanToAct && (game.phase === 'decide' || game.phase === 'chance') && (
          <button class="btn btn--primary backgammon-roll" onClick={humanRoll} data-tut="roll">Roll</button>
        )}
        {myMove && (
          <>
            <button class="btn" onClick={undo} disabled={!partial.length} data-tut="undo">Undo</button>
            <button class="btn btn--primary" onClick={done} disabled={!complete} data-tut="done">Done</button>
          </>
        )}
        {humanToAct && game.phase === 'offered' && (
          <>
            <button class="btn" onClick={() => humanRespond(false)} data-tut="drop">Drop (lose {game.cube.value})</button>
            <button class="btn btn--primary" onClick={() => humanRespond(true)} data-tut="take">Take at {game.cube.value * 2}</button>
          </>
        )}
        {game.phase === 'matchOver' && <button class="btn btn--primary" onClick={() => setShowSetup(true)}>New game</button>}
      </div>

      {showSetup && <Setup mode={mode} onClose={() => setShowSetup(false)} onStart={(m) => { setShowSetup(false); start(m); }} />}
      {showReview && <ReviewPanel reviews={reviews} counters={counters.current} geo={geometry(false)} onClose={() => setShowReview(false)} />}
      {confirmResign && (
        <Modal onClose={() => setConfirmResign(false)} label="Resign">
          <h2>Resign this game?</h2>
          <p class="center">You would concede {resignText(game)}. Dignity is extra.</p>
          <div class="modal__actions">
            <button class="btn" onClick={() => setConfirmResign(false)}>Play on</button>
            <button class="btn btn--primary" onClick={resign}>Resign</button>
          </div>
        </Modal>
      )}
    </div>
  );

  function resultLine(s: BgState, you: boolean) {
    const r = s.result!;
    const k = r.how === 'dropped' ? 'The double was dropped.' : r.kind === 3 ? 'A backgammon!' : r.kind === 2 ? 'A gammon.' : '';
    if (mode.opp === 'friend') return `${r.winner === 0 ? 'Ivory' : 'Black'} wins ${r.points}. ${k}`;
    return you ? `You win ${r.points} point${r.points > 1 ? 's' : ''}. ${k} Do not let it go to your head.` : `${oppName} wins ${r.points}. ${k} The dice have no conscience.`;
  }
}

function resignText(s: BgState): string {
  const seat = (s.phase === 'offered' ? other(s.turn) : s.turn) as Seat;
  let k = resignKind(s, seat);
  if (!isMatch(s) && s.opts.jacoby && s.cube.owner === -1) k = 1;
  const pts = s.cube.value * k;
  return `${KIND[k]}: ${pts} point${pts > 1 ? 's' : ''}`;
}

const HIT_LINES = ['They hit you. Your checker sits on the bar until it comes back in.', 'Hit. Rude, but entirely legal. Enter from the bar first.', 'Your checker is on the bar. Bring it back in before anything else.'];
let lineN = 0;
const pickLine = (l: string[]) => l[lineN++ % l.length];

function Plate({ seat, name, pips: p, score, active, off }: { seat: Seat; name: string; pips: number; score: number | null; active: boolean; off: number }) {
  return (
    <div class={`backgammon-plate ${active ? 'is-active' : ''}`} data-tut={seat === 0 ? 'pips' : undefined}>
      <span class={`backgammon-plate__chip backgammon-plate__chip--${seat}`} aria-hidden="true" />
      <strong>{name}</strong>
      <span class="backgammon-plate__pips">{p} pips</span>
      {off > 0 && <span class="backgammon-plate__off">{off} off</span>}
      {score != null && <span class="backgammon-plate__score">{score}</span>}
    </div>
  );
}

function Setup({ mode, onStart, onClose }: { mode: Mode; onStart: (m: Mode) => void; onClose: () => void }) {
  const [opp, setOpp] = useState<Opp>(mode.opp);
  const [length, setLength] = useState(mode.length);
  const [jacoby, setJacoby] = useState(mode.jacoby);
  return (
    <Modal onClose={onClose} label="New game">
      <h2>New game</h2>
      <div class="backgammon-setup">
        <fieldset>
          <legend>Opponent</legend>
          {LEVEL_IDS.map((id) => {
            const b = botInfo(id)!;
            return (
              <label class={`backgammon-opt ${opp === id ? 'is-on' : ''}`}>
                <input type="radio" name="backgammon-opp" checked={opp === id} onChange={() => setOpp(id)} />
                <span><strong>{b.name}</strong> <em>~{b.rating}</em><small>{b.blurb}</small></span>
              </label>
            );
          })}
          <label class={`backgammon-opt ${opp === 'friend' ? 'is-on' : ''}`}>
            <input type="radio" name="backgammon-opp" checked={opp === 'friend'} onChange={() => setOpp('friend')} />
            <span><strong>Pass and play</strong><small>Two people, one device. Take turns. Try to stay friends.</small></span>
          </label>
        </fieldset>
        <fieldset>
          <legend>Length</legend>
          <div class="backgammon-lengths" role="group" aria-label="Length">
            {[0, 3, 5, 7].map((n) => (
              <button type="button" aria-pressed={length === n} onClick={() => setLength(n)}>{n ? `Match to ${n}` : 'Single game'}</button>
            ))}
          </div>
          {length === 0 ? (
            <label class="backgammon-check"><input type="checkbox" checked={jacoby} onChange={(e) => setJacoby((e.target as HTMLInputElement).checked)} /> Jacoby rule: gammons count only after a double</label>
          ) : (
            <p class="backgammon-note">First to {length} points. Crawford rule: no doubling in the game after someone reaches {length - 1}.</p>
          )}
        </fieldset>
      </div>
      <div class="modal__actions">
        <button class="btn" onClick={onClose}>Cancel</button>
        <button class="btn btn--primary" onClick={() => onStart({ opp, length, jacoby })}>Begin</button>
      </div>
    </Modal>
  );
}

function ReviewPanel({ reviews, counters, geo, onClose }: { reviews: Review[]; counters: Counters; geo: ReturnType<typeof geometry>; onClose: () => void }) {
  const bad = reviews.filter((r) => r.loss > ERROR_T).sort((a, b) => b.loss - a.loss).slice(0, 8);
  const [open, setOpen] = useState<number>(0);
  const r = bad[open];
  const ids = r ? freshIds([r.before.me, r.before.opp]) : null;
  return (
    <Modal onClose={onClose} label="Review">
      <h2>Review</h2>
      <p class="center backgammon-review__sum">
        {counters.movesChecked
          ? <>Decisions checked: {counters.movesChecked}. Errors: {counters.errors} ({((100 * counters.errors) / counters.movesChecked).toFixed(0)}%). Blunders: {counters.blunders}. Equity lost: {(counters.equityLost / 1000).toFixed(2)}.</>
          : 'Nothing to review yet. Your record is spotless, for now.'}
      </p>
      {counters.movesChecked > 0 && !bad.length && <p class="center">No errors over {ERROR_T}. I am lost for words. Briefly.</p>}
      {bad.length > 0 && (
        <>
          <ol class="backgammon-review">
            {bad.map((x, i) => (
              <li class={i === open ? 'is-open' : ''}>
                <button onClick={() => setOpen(i)}>
                  {x.kind === 'play'
                    ? <><span>Rolled {x.dice.join('-')}: you played <strong>{x.played}</strong>; best <strong>{x.best}</strong></span><em>−{x.loss.toFixed(3)}</em></>
                    : <><span>Cube: you chose <strong>{x.action}</strong>; best <strong>{x.bestAction}</strong></span><em>−{x.loss.toFixed(3)}</em></>}
                </button>
              </li>
            ))}
          </ol>
          {r && ids && (
            <div class="backgammon-review__board">
              <Board geo={geo} checkers={views(ids)} dice={r.kind === 'play' ? r.dice.map((v) => ({ value: v, used: false, seat: 0 })) : []} diceSeat={0} rolling={false}
                cube={{ value: 1, owner: -1 }} movable={new Set()} selected={null} targets={new Set()} hintSteps={r.kind === 'play' ? r.bestSteps : undefined}
                interactive={false} still mini />
              <p class="backgammon-note">The position before your {r.kind === 'play' ? 'move' : 'cube decision'}. The gold arrows show the better play.</p>
            </div>
          )}
        </>
      )}
      <p class="backgammon-note">An error loses more than {ERROR_T} of a point of equity; a blunder more than {BLUNDER_T}.</p>
      <div class="modal__actions"><button class="btn btn--primary" onClick={onClose}>Close</button></div>
    </Modal>
  );
}

export { playNotation };
