import { useEffect, useMemo, useRef, useState } from 'preact/hooks';
import type { GameContext } from '@/core/context';
import { mulberry32, randomSeed } from '@/core/rng';
import { prefersReducedMotion } from '@/core/settings';
import { Segmented } from '@/ui/Segmented';
import { Modal } from '@/ui/Modal';
import { playSound } from '@/ui/sound';
import { PlayingCard } from '@/cards/PlayingCard';
import { sortHand } from '@/cards/deck';
import { cardName, shortName, type Card } from '@/cards/types';
import { useFlip } from '@/cards/motion';
import {
  apply, canPlay, isLegal, legalCards, newGame, nextHand, other, pone, showCards, showOwner, skunkLevel, toMove, viewFor,
  TARGET, type CribMove, type CribState, type ScoreEvent,
} from './engine';
import { chooseClaim, chooseDiscard, chooseMove, choosePlay, explainPlay, type CribLevel } from './bot';
import { countAloud, numWord, pegWords, pip, scoreShow, type ScoreItem } from './score';
import { TUTORIAL_CUT, TUTORIAL_DEAL } from './tutorialDeal';
import { PegBoard } from './Board';
import { Hand } from './Hand';
import def from './def';
import './style.css';

const LEVELS: { id: CribLevel; label: string }[] = [
  { id: 'beginner', label: 'Beginner' },
  { id: 'regular', label: 'Regular' },
  { id: 'expert', label: 'Expert' },
];
const OPP: Record<CribLevel, { name: string; short: string; his: string }> = {
  beginner: { name: 'Little Agnes', short: 'Agnes', his: 'her' },
  regular: { name: 'The Curate', short: 'Curate', his: 'his' },
  expert: { name: 'Colonel Fenwick', short: 'Colonel', his: 'his' },
};
const COUNTING = [{ id: 'auto', label: 'Auto count' }, { id: 'muggins', label: 'Muggins' }] as { id: 'auto' | 'muggins'; label: string }[];

interface Saved {
  v: 1;
  level: CribLevel;
  muggins: boolean;
  game?: CribState;
  gameLevel?: CribLevel;
}

const sortMine = (h: Card[]) => sortHand(h, { suitOrder: ['S', 'H', 'C', 'D', 'X'] }).sort((a, b) => a.rank - b.rank);
const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

/** Split the hand's plays into counts (each ends on a reset). */
function segments(g: CribState) {
  const segs: CribState['plays'][] = [[]];
  for (const p of g.plays) {
    segs[segs.length - 1].push(p);
    if (p.reset) segs.push([]);
  }
  return segs;
}

export default function Game({ ctx }: { ctx: GameContext }) {
  const tut = ctx.inTutorial;
  const saved = useMemo(() => (tut ? undefined : ctx.restore<Saved>()), []);
  const [level, setLevel] = useState<CribLevel>(saved?.level ?? 'regular');
  const [gameLevel, setGameLevel] = useState<CribLevel>(saved?.gameLevel ?? saved?.level ?? 'regular');
  const [muggins, setMuggins] = useState<boolean>(saved?.muggins ?? false);
  const [game, setGame] = useState<CribState>(() => {
    if (tut) return newGame(3, { dealer: TUTORIAL_DEAL.dealer, deal: { hands: TUTORIAL_DEAL.hands.map((h) => h.slice()), pack: TUTORIAL_DEAL.pack.slice() } });
    return saved?.game && saved.game.phase !== 'gameOver' ? saved.game : newGame(randomSeed(), { muggins: saved?.muggins });
  });
  const [sel, setSel] = useState<string[]>([]);
  const [hintIds, setHintIds] = useState<string[]>([]);
  const [hold, setHold] = useState<number | null>(null); // a finished count stays on the table briefly
  const [flash, setFlash] = useState<{ text: string; seat: number; k: number } | null>(null);
  const [claim, setClaim] = useState(0);
  const [showPad, setShowPad] = useState(false);
  const gameRef = useRef(game);
  gameRef.current = game;
  const rootRef = useRef<HTMLDivElement>(null);
  const flip = useFlip(rootRef);
  const rng = useMemo(() => mulberry32(tut ? 4242 : randomSeed()), []);
  const recorded = useRef(false);
  const still = prefersReducedMotion();
  const me = 0, opp = 1;
  const O = OPP[tut ? 'regular' : gameLevel];
  const names = ['You', O.name];
  const turn = toMove(game);
  const myTurn = turn === me && hold == null;

  useEffect(() => {
    if (tut) return;
    ctx.save(game.phase === 'gameOver' ? { v: 1, level, muggins } : ({ v: 1, level, muggins, game, gameLevel } satisfies Saved));
  }, [game, level, muggins]);

  // ---- commit ----
  const flashTimer = useRef<number>(0);
  const commit = (m: CribMove, seat: number) => {
    const g = gameRef.current;
    if (toMove(g) !== seat || !isLegal(g, m)) return;
    const n = apply(g, m);
    const fresh = n.events.slice(g.events.length);
    if (m.t === 'play') playSound('card-deal');
    if (m.t === 'discard') playSound('card-slide');
    if (m.t === 'cut') playSound('card-flip');
    for (const e of fresh) announce(e, n);
    if (m.t === 'play' && n.plays.length && n.plays[n.plays.length - 1].reset && n.phase === 'play') {
      const k = Date.now();
      setHold(k);
      setTimeout(() => setHold((h) => (h === k ? null : h)), still ? 700 : 1300);
    }
    if (m.t === 'play' && n.phase === 'show') {
      const k = Date.now();
      setHold(k);
      setTimeout(() => setHold((h) => (h === k ? null : h)), still ? 700 : 1400);
    }
    if (n.phase === 'show' && (g.phase !== 'show' || g.showStep !== n.showStep)) setClaim(0);
    if (n.phase === 'handOver' && tut) ctx.emit('hand-over');
    if (n.phase === 'gameOver') onGameOver(n);
    setGame(n);
  };

  const announce = (e: ScoreEvent, n: CribState) => {
    if (e.pts <= 0) return;
    const who = e.seat === me ? 'You' : O.name;
    let text: string;
    if (e.muggins) {
      text = `Muggins! ${e.seat === me ? 'You take' : O.name + ' takes'} ${e.pts} missed`;
      ctx.say(e.seat === me ? `${O.name} overlooked ${e.pts}. Muggins: they're yours. Pocket them quietly.` : `You missed ${e.pts}. ${O.name} pegs them. Muggins. Cruel, but traditional.`, e.seat === me ? 'cheer' : 'oops');
    } else if (e.phase === 'cut') {
      text = `${who}: two for his heels`;
      ctx.say(`A Jack turned up. Two for his heels to the dealer. Luck, not skill. As ever.`, 'idle');
    } else if (e.phase === 'play') {
      text = `${who}: ${pegWords(e.items, e.count ?? 0)}`;
    } else return;
    void n;
    playSound(e.seat === me ? 'chime' : 'tap');
    const k = Date.now();
    setFlash({ text: cap(text), seat: e.seat, k });
    clearTimeout(flashTimer.current);
    flashTimer.current = window.setTimeout(() => setFlash((f) => (f && f.k === k ? null : f)), 1800);
  };

  const onGameOver = (n: CribState) => {
    if (tut || recorded.current) return;
    recorded.current = true;
    const won = n.winner === me;
    const sk = skunkLevel(n);
    const bot = def.bots!.find((b) => b.id === gameLevel)!;
    const summary = ctx.record({
      outcome: won ? 'win' : 'loss',
      score: n.scores[me],
      opponent: { rating: bot.rating, rd: 60 },
      counters: {
        gamesPlayed: 1, handsPlayed: n.history.length,
        skunksGiven: won && sk ? 1 : 0, skunksTaken: !won && sk ? 1 : 0,
      },
    });
    const skTxt = sk === 2 ? ' A double skunk.' : sk === 1 ? ' A skunk.' : '';
    setTimeout(() => {
      playSound(won ? 'win' : 'oops');
      ctx.showResult({
        title: won ? 'You win' : `${O.name} wins`,
        body: won
          ? `${n.scores[0]} to ${n.scores[1]}.${skTxt} ${O.name} is shuffling very slowly, as if to delay the next one.`
          : `${n.scores[1]} to ${n.scores[0]}.${skTxt} The pegs have spoken. They rarely say anything kind.`,
        summary,
        pose: won ? 'cheer' : 'oops',
        actions: [{ label: 'See the board', onClick: () => {} }, { label: 'New game', primary: true, onClick: () => start() }],
      });
    }, 1300);
  };

  // ---- the opponent ----
  // its claim for a show step is decided once, so the panel can show what it says before you continue
  const botClaim = useMemo(() => {
    if (game.phase !== 'show' || showOwner(game) !== opp) return null;
    if (!game.muggins) { const sc = showCards(game); return scoreShow(sc.cards, game.starter, sc.crib).total; }
    return chooseClaim(viewFor(game, opp), tut ? 'regular' : gameLevel, rng);
  }, [game.phase, game.showStep, game.handNo]);

  useEffect(() => {
    if (hold != null) return;
    const seat = toMove(game);
    if (seat !== opp || game.phase === 'show') return;
    const delay = game.phase === 'discard' ? 350 : game.phase === 'cut' ? 700 : still ? 450 : 800;
    const id = setTimeout(() => {
      const g = gameRef.current;
      if (toMove(g) !== opp) return;
      commit(chooseMove(viewFor(g, opp), opp, tut ? 'regular' : gameLevel, rng), opp);
    }, delay);
    return () => clearTimeout(id);
  }, [game, hold]);

  const start = (lv = level, mg = muggins) => {
    recorded.current = false;
    setGameLevel(lv);
    setSel([]);
    setHintIds([]);
    setHold(null);
    setFlash(null);
    setGame(newGame(randomSeed(), { muggins: mg }));
    ctx.say(lv === 'expert' ? 'The Colonel counts every card and every slight. Mind the crib.' : 'Fresh cards. Fifteen two, fifteen four, and the rest is misery.', 'idle');
  };
  const freshGame = () => {
    const g = gameRef.current;
    return (g.handNo === 0 && g.phase === 'discard' && !g.discards[0]) || g.phase === 'gameOver';
  };
  const changeLevel = (lv: CribLevel) => {
    setLevel(lv);
    if (freshGame()) start(lv);
    else ctx.say('Your new opponent will sit down next game. This one refuses to leave mid-rubber.', 'idle');
  };
  const changeCounting = (id: 'auto' | 'muggins') => {
    const mg = id === 'muggins';
    setMuggins(mg);
    if (freshGame()) start(level, mg);
    else ctx.say(mg ? 'Muggins from the next game: count your own hands, and miss nothing.' : 'From the next game I shall count for you. I always do.', 'idle');
  };

  // ---- my actions ----
  const myCards = useMemo(() => sortMine(game.hands[me]), [game]);
  const legalIds = useMemo(() => new Set(myTurn && game.phase === 'play' ? legalCards(game, me).map((c) => c.id) : []), [game, myTurn]);

  const playId = (id: string) => {
    if (!myTurn || game.phase !== 'play' || !legalIds.has(id)) return;
    setSel([]);
    setHintIds([]);
    commit({ t: 'play', card: id }, me);
    if (tut) ctx.emit('played');
  };
  const tapCard = (id: string) => {
    if (game.phase === 'discard') {
      if (game.discards[me]) return;
      setSel((p) => (p.includes(id) ? p.filter((x) => x !== id) : p.length < 2 ? [...p, id] : [p[1], id]));
      playSound('card-flick');
      return;
    }
    if (game.phase !== 'play' || !myTurn) return;
    if (!legalIds.has(id)) {
      const c = game.hands[me].find((x) => x.id === id)!;
      ctx.say(`That makes ${game.count + pip(c)}. The count may not pass 31. Rules are rules, even here.`, 'oops');
      playSound('oops');
      return;
    }
    if (sel[0] === id) playId(id);
    else { setSel([id]); playSound('card-flick'); }
  };
  const doDiscard = () => {
    if (sel.length !== 2 || game.phase !== 'discard') return;
    commit({ t: 'discard', cards: sel }, me);
    setSel([]);
    setHintIds([]);
    if (tut) ctx.emit('discarded');
  };
  const doCut = () => {
    const g = gameRef.current;
    if (g.phase !== 'cut' || toMove(g) !== me) return;
    const at = tut ? TUTORIAL_CUT : 4 + Math.floor(Math.random() * (g.pack.length - 8));
    commit({ t: 'cut', at }, me);
    if (tut) ctx.emit('cut');
  };
  const doCount = (n: number) => {
    const g = gameRef.current;
    if (g.phase !== 'show') return;
    commit({ t: 'count', claim: n }, showOwner(g));
    if (tut) ctx.emit('counted');
  };

  // ---- hint ----
  const hintRef = useRef<() => string | null>(() => null);
  hintRef.current = () => {
    const g = gameRef.current;
    if (tut) ctx.emit('hint');
    if (g.phase === 'gameOver') return 'The game is over. Start another. Time passes regardless.';
    if (g.phase === 'handOver') return 'The hand is over. Tap "Next hand" when you feel up to it.';
    if (g.phase === 'show') {
      const sc = showCards(g);
      const s = scoreShow(sc.cards, g.starter, sc.crib);
      const whose = showOwner(g) === me ? (sc.crib ? 'Your crib' : 'Your hand') : sc.crib ? `${O.name}'s crib` : `${O.name}'s hand`;
      return `${whose}: ${countAloud(s).replace(/^./, (x) => x.toLowerCase())}${hintTips(s.items)}`;
    }
    if (g.phase === 'discard') {
      if (g.discards[me]) return 'Waiting for the other hand. They are agonising.';
      const mine = g.dealer === me;
      const d = chooseDiscard(g.hands[me], mine, 'expert', mulberry32(7));
      setSel(d.toss.map((c) => c.id));
      setHintIds(d.toss.map((c) => c.id));
      const keep = sortMine(d.keep).map(shortName).join(' ');
      const toss = d.toss.map(shortName).join(' and ');
      const why = mine
        ? `Your own crib gains about ${d.crib.toFixed(1)} from them.`
        : d.toss.some((c) => c.rank === 5) ? 'Giving a five away hurts, but this keeps the most.' : `They give ${O.name}'s crib as little as possible, about ${d.crib.toFixed(1)}.`;
      return `Throw ${toss}. Keeping ${keep} averages ${d.hand.toFixed(1)} points over every possible cut. ${why}`;
    }
    if (g.phase === 'cut') return toMove(g) === me ? 'Tap the pack to cut it. The top card of the cut is the starter. Fate does the rest.' : `${O.name} is cutting. Try not to watch.`;
    if (toMove(g) !== me || hold != null) return 'Patience. It is not your turn. It rarely is.';
    const v = viewFor(g, me);
    const card = choosePlay(v, me, 'expert', mulberry32(11), 60);
    setSel([card.id]);
    setHintIds([card.id]);
    return playText(explainPlay(v, me, card), card, g);
  };
  useEffect(() => {
    ctx.setHint(() => hintRef.current());
    return () => ctx.setHint(null);
  }, []);

  useEffect(() => {
    ctx.setToolbar(
      <>
        <div data-tut="levels"><Segmented label="Opponent" options={LEVELS} value={level} onChange={changeLevel} /></div>
        <Segmented label="Counting" options={COUNTING} value={muggins ? 'muggins' : 'auto'} onChange={changeCounting} />
        <button class="btn btn--small" onClick={() => start()} disabled={tut}>New game</button>
      </>,
    );
    return () => ctx.setToolbar(null);
  }, [level, muggins, tut]);

  // ---- render ----
  const segs = segments(game);
  const cur = segs[segs.length - 1];
  const pile = hold != null && !cur.length && segs.length >= 2 ? segs[segs.length - 2] : cur;
  const shownCount = pile.reduce((a, p) => a + pip(p.card), 0);
  const holdPile = hold != null && pile !== cur;
  const showing = game.phase === 'show' && hold == null;
  const status = (() => {
    switch (game.phase) {
      case 'discard': return game.discards[me] ? `${O.name} is choosing…` : `Throw two cards to ${game.dealer === me ? 'your' : O.short + "'s"} crib`;
      case 'cut': return toMove(game) === me ? 'Cut the pack for the starter' : `${O.name} cuts the pack…`;
      case 'play': {
        if (hold != null) return holdPile ? 'The count starts again from nought' : 'The play is over';
        if (turn === me) return game.go[opp] ? `${O.short} says “go”. Play on if you can` : game.count === 0 ? 'Your lead' : 'Your turn';
        return game.go[me] ? `You say “go”. ${O.short} plays on…` : `${O.name} is thinking…`;
      }
      case 'show': return hold != null ? 'The play is over' : `The show: ${showCards(game).crib ? 'the crib' : showOwner(game) === me ? 'your hand' : O.short + "'s hand"}`;
      case 'handOver': return 'Hand over';
      case 'gameOver': return 'Game over';
    }
  })();
  const myCrib = game.dealer === me;
  const cribFace = game.phase === 'show' && game.showStep === 2 || game.phase === 'handOver' || game.phase === 'gameOver';
  const discarding = game.phase === 'discard' && !game.discards[me];

  return (
    <div class={`crib ${still ? 'crib--still' : ''}`} ref={rootRef}>
      <div class="crib-layout">
        <div class="crib-main">
          <div class={`crib-plate crib-plate--opp ${turn === opp && hold == null && game.phase !== 'show' ? 'is-active' : ''}`} data-tut="opp">
            <div class="crib-oppcards" aria-label={`${game.hands[opp].length} cards`}>
              {game.hands[opp].map((c, i) => <div class="crib-oppcard" style={{ '--i': String(i) } as Record<string, string>}><PlayingCard card={c.id === '?' ? null : c} faceUp={false} /></div>)}
            </div>
            <div class="crib-plate__txt">
              <strong>{O.name}</strong>
              <span>{game.scores[opp]} <small>/ {TARGET}</small></span>
            </div>
            {game.dealer === opp && <span class="crib-dealer" title="Dealer">D</span>}
            {game.go[opp] && game.phase === 'play' && <span class="crib-go">Go</span>}
          </div>

          <PegBoard scores={game.scores} back={game.backPeg} names={names} still={still} />

          <div class={`crib-table ${showing || game.phase === 'handOver' || game.phase === 'gameOver' ? 'is-wide' : ''}`} data-tut="table">
            <div class="crib-left">
              <button
                class={`crib-pack ${game.phase === 'cut' && toMove(game) === me ? 'is-cuttable' : ''}`}
                onClick={doCut}
                disabled={!(game.phase === 'cut' && toMove(game) === me)}
                data-tut="pack"
                aria-label={game.starter ? `Starter: ${cardName(game.starter)}` : 'The pack. Tap to cut.'}
              >
                <div class="crib-packstack"><PlayingCard faceUp={false} /></div>
                {game.starter && <div class="crib-starter"><PlayingCard card={game.starter} index="large" /></div>}
              </button>
              <span class="crib-lbl">{game.starter ? 'starter' : game.phase === 'cut' ? 'cut me' : 'pack'}</span>
            </div>

            <div class="crib-centre" data-tut="pile">
              {showing ? (
                <ShowPanel game={game} names={names} me={me} botClaim={botClaim} claim={claim} setClaim={setClaim} onCount={doCount} />
              ) : game.phase === 'handOver' || game.phase === 'gameOver' ? (
                <HandOver game={game} names={names} onNext={game.phase === 'handOver' ? () => { setSel([]); setHintIds([]); setGame(nextHand(game)); } : undefined} />
              ) : (
                <>
                  <div class={`crib-count ${shownCount === 31 ? 'is-31' : shownCount === 15 ? 'is-15' : ''}`} aria-live="polite">
                    <small>count</small>
                    <b>{game.phase === 'play' ? shownCount : '–'}</b>
                  </div>
                  <div class="crib-pile" style={{ '--n': String(Math.max(1, pile.length)) } as Record<string, string>}>
                    {pile.map((p, i) => (
                      <div key={p.card.id} class={`crib-pc ${p.seat === opp ? 'is-opp' : 'is-me'}`} style={{ '--i': String(i) } as Record<string, string>}>
                        <PlayingCard card={p.card} index="large" />
                      </div>
                    ))}
                    {!pile.length && game.phase === 'play' && <span class="crib-pile__empty">{turn === me ? 'Lead a card' : '…'}</span>}
                    {game.phase === 'discard' && <span class="crib-pile__empty">Two to the crib, four to keep</span>}
                  </div>
                </>
              )}
              {flash && <div class={`crib-flash ${flash.seat === me ? 'is-me' : 'is-opp'}`} key={flash.k}>{flash.text}</div>}
            </div>

            <div class="crib-right" data-tut="crib">
              <div class="crib-cribpile">
                {Array.from({ length: game.crib.length || (game.discards[0] ? 2 : 0) + (game.discards[1] ? 2 : 0) }, (_, i) => {
                  const c = game.crib[i];
                  const face = cribFace && !!c && c.id !== '?';
                  return <div class="crib-cribcard" style={{ '--i': String(i) } as Record<string, string>}><PlayingCard card={face ? c : null} faceUp={face} index="large" /></div>;
                })}
                {!game.crib.length && !game.discards[0] && !game.discards[1] && <div class="crib-cribslot" />}
              </div>
              <span class="crib-lbl">{myCrib ? 'your crib' : `${O.short}'s crib`}</span>
            </div>
          </div>

          <div class="crib-bar">
            <div class="crib-status" role="status" aria-live="polite">{status}</div>
            <div class="crib-actions">
              {discarding && (
                <button class="btn btn--primary" disabled={sel.length !== 2} onClick={doDiscard} data-tut="discard">Throw to crib {sel.length}/2</button>
              )}
              {game.phase === 'cut' && toMove(game) === me && <button class="btn btn--primary" onClick={doCut}>Cut</button>}
              <button class="btn btn--small crib-padbtn" onClick={() => setShowPad(true)} data-tut="pad">Score sheet</button>
            </div>
          </div>

          <div class={`crib-me ${turn === me && hold == null && game.phase === 'play' ? 'is-active' : ''}`}>
            <strong>You</strong> <span>{game.scores[me]} <small>/ {TARGET}</small></span>
            {game.dealer === me && <span class="crib-dealer" title="Dealer">D</span>}
            {game.go[me] && game.phase === 'play' && <span class="crib-go">Go</span>}
          </div>
        </div>
        <aside class="crib-side">
          <ScoreSheet game={game} names={names} />
          <RulesCard />
        </aside>
      </div>

      <Hand
        cards={game.phase === 'show' || game.phase === 'handOver' || game.phase === 'gameOver' ? sortMine(game.kept[me]) : myCards}
        selected={sel}
        legal={game.phase === 'play' ? legalIds : null}
        dim={game.phase === 'play' && myTurn}
        hints={hintIds}
        received={new Set()}
        onTap={tapCard}
        canDrag={(id) => game.phase === 'play' && myTurn && legalIds.has(id)}
        onDragPlay={(id) => { if (!legalIds.has(id)) return false; playId(id); return true; }}
        still={still}
        rootRef={rootRef}
        flip={flip}
      />

      {showPad && (
        <Modal onClose={() => setShowPad(false)} label="Score sheet">
          <h2>Score sheet</h2>
          <ScoreSheet game={game} names={names} />
          <RulesCard />
          <div class="modal__actions"><button class="btn btn--primary" onClick={() => setShowPad(false)}>Close</button></div>
        </Modal>
      )}
    </div>
  );
}

function hintTips(items: ScoreItem[]): string {
  if (!items.length) return ' Look for cards adding to 15, pairs and runs. None here. Character-building.';
  const k = new Set(items.map((i) => i.kind));
  return k.has('fifteen') ? ' Count the fifteens first, then pairs, runs, flush and nobs.' : '';
}

function playText(r: ReturnType<typeof explainPlay>, c: Card, g: CribState): string {
  const n = shortName(c);
  const after = g.count + pip(c);
  switch (r) {
    case 'only': return `Play ${n}. It is the only card that keeps the count at 31 or under.`;
    case 'thirtyone': return `Play ${n}: it makes exactly 31, for two. The count then starts again.`;
    case 'fifteen': return `Play ${n}: the count becomes fifteen, and fifteen scores two.`;
    case 'pair': return `Play ${n} to pair the last card: a pair pegs two (three alike, six).`;
    case 'run': return `Play ${n}: with the last cards it makes a run. One point per card in the run.`;
    case 'safeLead': return `Lead ${n}. Under five, nothing can make it fifteen straight away.`;
    case 'avoid5': return `Play ${n} (count ${after}). Avoid leaving 5 or 21: any ten-card then scores for them.`;
    case 'close': return `Play ${n}, taking the count to ${after}. Close to 31, they will likely have to say go.`;
    case 'best': return `Play ${n} (count ${after}). It leaves the fewest easy points for the other side.`;
  }
  return `Play ${n}.`;
}

function ShowPanel({ game, names, me, botClaim, claim, setClaim, onCount }: {
  game: CribState; names: string[]; me: number; botClaim: number | null; claim: number; setClaim: (n: number) => void; onCount: (n: number) => void;
}) {
  const sc = showCards(game);
  const owner = showOwner(game);
  const res = scoreShow(sc.cards, game.starter, sc.crib);
  const mine = owner === me;
  const manual = game.muggins && mine;
  const title = `${mine ? 'Your' : names[owner] + "'s"} ${sc.crib ? 'crib' : 'hand'}`;
  const words = countAloud(res);
  return (
    <div class="crib-show" data-tut="show">
      <h3>{title}</h3>
      <div class="crib-showcards">
        {sc.cards.map((c) => <div class="crib-showcard"><PlayingCard card={c} index="large" /></div>)}
        {game.starter && <div class="crib-showcard is-starter"><PlayingCard card={game.starter} index="large" /></div>}
      </div>
      {manual ? (
        <div class="crib-claim">
          <p>Count it yourself. Miss any and {names[1 - me]} takes them: muggins.</p>
          <div class="crib-stepper">
            <button class="btn btn--small" onClick={() => setClaim(Math.max(0, claim - 1))} aria-label="One less">−</button>
            <b aria-live="polite">{claim}</b>
            <button class="btn btn--small" onClick={() => setClaim(Math.min(29, claim + 1))} aria-label="One more">+</button>
            <button class="btn btn--primary" onClick={() => onCount(claim)} data-tut="count">Claim {claim}</button>
          </div>
        </div>
      ) : (
        <>
          <p class="crib-words">{mine || botClaim == null || botClaim >= res.total ? words : `${names[owner]} claims only ${botClaim}. ${words} Muggins: you peg the ${res.total - botClaim} missed.`}</p>
          <ul class="crib-items">
            {groupItems(res.items).map((g) => <li><span>{g.label}</span><b>{g.pts}</b></li>)}
          </ul>
          <div class="crib-showfoot">
            <span class="crib-total">{numWord(res.total).replace(/^./, (x) => x.toUpperCase())} ({res.total})</span>
            <button class="btn btn--primary" onClick={() => onCount(mine ? res.total : botClaim ?? res.total)} data-tut="count">{mine ? `Peg ${res.total}` : 'Continue'}</button>
          </div>
        </>
      )}
    </div>
  );
}

function groupItems(items: ScoreItem[]): { label: string; pts: number }[] {
  const out: { label: string; pts: number }[] = [];
  const add = (label: string, pts: number) => out.push({ label, pts });
  for (const i of items) {
    const cards = i.cards.map(shortName).join(' ');
    if (i.kind === 'fifteen') add(`Fifteen: ${cards}`, 2);
    else if (i.kind === 'pair') add(`Pair: ${cards}`, 2);
    else if (i.kind === 'run') add(`Run of ${i.pts}: ${cards}`, i.pts);
    else if (i.kind === 'flush') add(`Flush of ${i.pts}`, i.pts);
    else if (i.kind === 'nobs') add(`His nobs: ${cards}`, 1);
  }
  return out;
}

function HandOver({ game, names, onNext }: { game: CribState; names: string[]; onNext?: () => void }) {
  const h = game.history[game.history.length - 1];
  if (!h) return null;
  const crib = h.crib;
  return (
    <div class="crib-over" role="dialog" aria-label="Hand over">
      <h3>Hand {game.handNo + 1}</h3>
      <table>
        <thead><tr><th /><th>Play</th><th>Hand</th><th>Crib</th><th>Total</th></tr></thead>
        <tbody>
          {[0, 1].map((s) => (
            <tr><td>{s === 0 ? 'You' : names[1].split(' ').pop()}</td><td>{h.pegged[s]}</td><td>{h.hands[s]}</td><td>{h.dealer === s ? crib : '–'}</td><td><strong>{game.scores[s]}</strong></td></tr>
          ))}
        </tbody>
      </table>
      {onNext ? <button class="btn btn--primary" onClick={onNext} data-tut="next">Next hand</button> : <p><strong>{game.winner === 0 ? 'You reached 121.' : `${names[1]} reached 121.`}</strong></p>}
    </div>
  );
}

function ScoreSheet({ game, names }: { game: CribState; names: string[] }) {
  let run = [0, 0];
  return (
    <div class="crib-sheet">
      <table>
        <thead><tr><th>#</th><th>Deal</th><th>You</th><th>{names[1].split(' ').pop()}</th></tr></thead>
        <tbody>
          {game.history.map((h, i) => {
            const add = [0, 1].map((s) => h.pegged[s] + h.hands[s] + (h.dealer === s ? h.crib : 0));
            run = [run[0] + add[0], run[1] + add[1]];
            return <tr><td>{i + 1}</td><td>{h.dealer === 0 ? 'You' : names[1].split(' ').pop()}</td><td>+{add[0]}</td><td>+{add[1]}</td></tr>;
          })}
          {!game.history.length && <tr><td colSpan={4} class="crib-sheet__empty">No hands yet. The pencil waits.</td></tr>}
        </tbody>
        <tfoot><tr><td colSpan={2}>Score</td><td>{game.scores[0]}</td><td>{game.scores[1]}</td></tr></tfoot>
      </table>
      <p class="crib-sheet__note">First to 121. Under 91 at the end: skunked.</p>
    </div>
  );
}

function RulesCard() {
  return (
    <div class="crib-rules">
      <h4>Counting</h4>
      <ul>
        <li><b>Fifteen</b> any cards adding to 15: 2</li>
        <li><b>Pair</b> 2 · three alike 6 · four 12</li>
        <li><b>Run</b> 3 or more in sequence: 1 a card</li>
        <li><b>Flush</b> 4 in hand: 4, with starter 5 (crib: 5 only)</li>
        <li><b>His nobs</b> Jack of the starter's suit: 1</li>
        <li><b>Play</b> 15 or 31: 2 · go or last card: 1</li>
      </ul>
    </div>
  );
}

export { canPlay, other, pone };
