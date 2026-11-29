import { useEffect, useMemo, useRef, useState } from 'preact/hooks';
import type { GameContext } from '@/core/context';
import { mulberry32, randomSeed } from '@/core/rng';
import { prefersReducedMotion } from '@/core/settings';
import { Segmented } from '@/ui/Segmented';
import { Modal } from '@/ui/Modal';
import { playSound } from '@/ui/sound';
import { PlayingCard } from '@/cards/PlayingCard';
import { cardName, shortName, SUIT_NAMES, SUIT_SYMBOL, type Card, type Suit } from '@/cards/types';
import { sortHand } from '@/cards/deck';
import {
  apply, isLegal, legalCards, newGame, nextHand, passDir, toMove, viewFor, gameWinner,
  type HeartsMove, type HeartsState, type TrickRecord,
} from './engine';
import { chooseMove, moonSuspect, suggest, type HeartsLevel, type Reason } from './bot';
import { TUTORIAL_HANDS } from './tutorialDeal';
import def from './def';
import { Hand } from './Hand';
import { useFlip } from '@/cards/motion';
import './style.css';

const NAMES = ['You', 'Aunt Agatha', 'Mr Crowe', 'The Vicar'];
const POS = ['s', 'w', 'n', 'e'] as const;
const LEVELS: { id: HeartsLevel; label: string }[] = [
  { id: 'beginner', label: 'Beginner' },
  { id: 'club', label: 'Club' },
  { id: 'shark', label: 'Shark' },
];
const SUIT_ORDER: (Suit | 'X')[] = ['C', 'D', 'S', 'H', 'X'];

interface Saved {
  v: 1;
  level: HeartsLevel;
  game?: HeartsState;
  gameLevel?: HeartsLevel;
}

const sortMine = (h: Card[]) => sortHand(h, { aceHigh: true, suitOrder: SUIT_ORDER });

function reasonText(r: Reason | 'pass', move: HeartsMove, v: HeartsState): string {
  if (move.t === 'pass') {
    const names = move.cards.map((id) => shortName(v.hands[0].find((c) => c.id === id)!)).join(', ');
    return `Pass ${names}. High spades and high hearts are trouble; let someone else carry them.`;
  }
  const c = v.hands[0].find((x) => x.id === move.card)!;
  const n = cardName(c).replace(/^the /, 'the ');
  const led = v.trick[0] ? SUIT_NAMES[v.trick[0].card.suit as Suit].toLowerCase() : '';
  switch (r) {
    case 'lead2c': return 'Lead the 2 of clubs. Somebody has to, and the rules have chosen you.';
    case 'only': return `Play ${n}. It is the only card you are allowed. Choice is overrated.`;
    case 'smoke': return `Lead ${n}. Low spades can flush the Queen of Spades out, into someone else's lap.`;
    case 'leadLow': return `Lead ${n}. A low card is unlikely to win the trick, which is the whole idea.`;
    case 'duck': return `Play ${n}. It sits under the winning card, so someone else takes the trick.`;
    case 'dumpQ': return 'Drop the Queen of Spades on that high spade. Thirteen points, someone else\'s problem.';
    case 'avoidQ': return `Play ${n}. You cannot duck, but keep the Queen of Spades out of your own trick.`;
    case 'mustWin': return `You cannot get under the ${led}, so play ${n} and keep the low ones for later.`;
    case 'lastCheap': return `You play last and there are no points here. Win it with ${n} and shed a high card.`;
    case 'discardQ': return 'You have no ' + led + '. Get rid of the Queen of Spades now. Thirteen points, gone.';
    case 'discardHighSpade': return `No ${led}, so throw ${n}. High spades attract the Queen.`;
    case 'discardHeart': return `No ${led}, so you may throw a heart. ${cap(n)} goes to whoever wins this.`;
    case 'discardHigh': return `No ${led}. Throw ${n}: your highest card, and from a short suit.`;
    case 'stopMoon': return `Someone has every point so far. Play ${n} to grab a trick and stop them shooting the moon.`;
  }
  return `Play ${n}.`;
}
const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

export default function Game({ ctx }: { ctx: GameContext }) {
  const tut = ctx.inTutorial;
  const saved = useMemo(() => (tut ? undefined : ctx.restore<Saved>()), []);
  const [level, setLevel] = useState<HeartsLevel>(saved?.level ?? 'club');
  const [gameLevel, setGameLevel] = useState<HeartsLevel>(saved?.gameLevel ?? saved?.level ?? 'club');
  const [game, setGame] = useState<HeartsState>(() => {
    if (tut) return newGame(7, { hands: TUTORIAL_HANDS.map((h) => h.slice()), handNo: 3 });
    return saved?.game && saved.game.phase !== 'gameOver' ? saved.game : newGame(randomSeed());
  });
  const [selected, setSelected] = useState<string | null>(null);
  const [passSel, setPassSel] = useState<string[]>([]);
  const [hold, setHold] = useState<{ trick: TrickRecord; gather: boolean } | null>(null);
  const [showLast, setShowLast] = useState(false);
  const [showPad, setShowPad] = useState(false);
  const [hintId, setHintId] = useState<string[]>([]);
  const gameRef = useRef(game);
  const rootRef = useRef<HTMLDivElement>(null);
  const flip = useFlip(rootRef);
  gameRef.current = game;
  const rng = useMemo(() => mulberry32(tut ? 12345 : randomSeed()), []);
  const recorded = useRef(false);
  const still = prefersReducedMotion();
  const me = 0;
  const turn = toMove(game);
  const myTurn = turn === me && !hold;

  // ---- persistence ----
  useEffect(() => {
    if (tut) return;
    ctx.save(game.phase === 'gameOver' ? { v: 1, level } : ({ v: 1, level, game, gameLevel } satisfies Saved));
  }, [game, level]);

  const commit = (m: HeartsMove, seat: number) => {
    const g = gameRef.current;
    if (toMove(g) !== seat || !isLegal(g, m)) return;
    const n = apply(g, m);
    if (m.t === 'play') playSound('card-deal');
    if (n.tricks.length > g.tricks.length && n.tricks.length > 0) {
      const t = n.tricks[n.tricks.length - 1];
      setHold({ trick: t, gather: false });
      setTimeout(() => setHold((h) => (h && h.trick === t ? { ...h, gather: true } : h)), still ? 700 : 950);
      setTimeout(() => setHold((h) => (h && h.trick === t ? null : h)), still ? 900 : 1250);
      if (t.points >= 13 && t.winner === me && !tut) ctx.say('The Queen of Spades. Thirteen points. She always did like you best.', 'oops');
    }
    if (n.phase === 'handOver' || n.phase === 'gameOver') onHandEnd(n);
    setGame(n);
  };

  const onHandEnd = (n: HeartsState) => {
    const h = n.history[n.history.length - 1];
    if (tut) ctx.emit('hand-over');
    if (h.moon === me) { playSound('win'); ctx.say('You shot the moon. Twenty-six each for the others. I have never been so alarmed.', 'cheer'); }
    else if (h.moon >= 0) ctx.say(`${NAMES[h.moon]} shot the moon. Twenty-six points for everyone else. Typical.`, 'oops');
    if (n.phase === 'gameOver' && !recorded.current && !tut) {
      recorded.current = true;
      const w = gameWinner(n.scores, n.target);
      const bots = def.bots!.filter((b) => b.id === gameLevel);
      const rating = bots.reduce((a, b) => a + b.rating, 0) / Math.max(1, bots.length);
      const summary = ctx.record({
        outcome: w === me ? 'win' : 'loss',
        difficulty: gameLevel, // bot level, for the "Beat <bot>" trophies
        score: n.scores[me],
        opponent: { rating, rd: 60 },
        counters: { gamesPlayed: 1, handsPlayed: n.history.length, moonsShot: n.history.filter((x) => x.moon === me).length },
      });
      setTimeout(() => {
        playSound(w === me ? 'win' : 'oops');
        ctx.showResult({
          title: w === me ? 'You win' : `${NAMES[w]} wins`,
          body: w === me
            ? `Lowest score: ${n.scores[me]}. The others are taking it badly. So am I, on their behalf.`
            : `You finished on ${n.scores[me]}. ${NAMES[w]} kept clean with ${n.scores[w]}. Hearts is like that. So is life.`,
          summary,
          pose: w === me ? 'cheer' : 'oops',
          actions: [{ label: 'See the table', onClick: () => {} }, { label: 'New game', primary: true, onClick: () => start() }],
        });
      }, 1400);
    }
  };

  // ---- bots ----
  useEffect(() => {
    if (hold) return;
    const seat = toMove(game);
    if (seat < 0 || seat === me) return;
    const delay = game.phase === 'pass' ? 250 : still ? 300 : 480;
    const id = setTimeout(() => {
      const g = gameRef.current;
      if (toMove(g) !== seat) return;
      const m = chooseMove(viewFor(g, seat), seat, gameLevel, rng);
      commit(m, seat);
    }, delay);
    return () => clearTimeout(id);
  }, [game, hold]);

  // gentle warnings
  const warned = useRef(-1);
  useEffect(() => {
    if (tut || game.phase !== 'play') return;
    const who = moonSuspect(viewFor(game, me), me);
    if (who >= 0 && warned.current !== game.handNo && game.trickNo >= 4) {
      warned.current = game.handNo;
      ctx.say(`${NAMES[who]} has every point so far. Possibly shooting the moon. Take one heart to stop it.`, 'think');
    }
  }, [game.trickNo]);

  const start = (lv = level) => {
    recorded.current = false;
    setGameLevel(lv);
    setHold(null);
    setSelected(null);
    setPassSel([]);
    setHintId([]);
    setGame(newGame(randomSeed()));
    ctx.say(lv === 'shark' ? 'The sharks are seated. They count cards. They count everything.' : 'A fresh deal. Avoid hearts. Avoid the Queen. Avoid eye contact.', 'idle');
  };

  const changeLevel = (lv: HeartsLevel) => {
    setLevel(lv);
    const g = gameRef.current;
    const fresh = g.handNo === 0 && g.tricks.length === 0 && g.trick.length === 0 && g.passes.every((p) => !p);
    if (fresh || g.phase === 'gameOver') start(lv);
    else ctx.say('New opponents will sit down at the next game. These ones refuse to leave mid-hand.', 'idle');
  };

  // ---- human actions ----
  const myHand = useMemo(() => sortMine(game.hands[me]), [game]);
  const legalIds = useMemo(() => new Set(myTurn && game.phase === 'play' ? legalCards(game, game.hands[me]).map((c) => c.id) : []), [game, myTurn]);

  const playId = (id: string) => {
    if (!myTurn || game.phase !== 'play' || !legalIds.has(id)) return;
    setSelected(null);
    setHintId([]);
    commit({ t: 'play', card: id }, me);
    if (tut) { ctx.emit('played'); ctx.emit(`played-${id}`); }
  };

  const tapCard = (id: string) => {
    if (game.phase === 'pass') {
      if (game.passes[me]) return;
      setPassSel((p) => (p.includes(id) ? p.filter((x) => x !== id) : p.length < 3 ? [...p, id] : p));
      playSound('card-flick');
      return;
    }
    if (!myTurn) return;
    if (!legalIds.has(id)) {
      const led = game.trick[0]?.card.suit as Suit | undefined;
      if (game.trickNo === 0 && game.trick.length === 0) ctx.say('The 2 of clubs must lead. Rules. I did not write them.', 'oops');
      else if (led && game.hands[me].some((c) => c.suit === led)) ctx.say(`You must follow suit: play a ${SUIT_NAMES[led].toLowerCase().slice(0, -1)} if you have one.`, 'oops');
      else if (game.trick.length === 0) ctx.say('Hearts are not broken yet, so you cannot lead one. Patience.', 'oops');
      else ctx.say('No points on the first trick: no hearts and no Queen of Spades. Not yet.', 'oops');
      playSound('oops');
      return;
    }
    if (selected === id) playId(id);
    else { setSelected(id); playSound('card-flick'); }
  };

  const doPass = () => {
    if (passSel.length !== 3) return;
    commit({ t: 'pass', cards: passSel }, me);
    setPassSel([]);
    setHintId([]);
    if (tut) ctx.emit('passed');
  };

  // ---- hint ----
  const hintRef = useRef<() => string | null>(() => null);
  hintRef.current = () => {
    const g = gameRef.current;
    if (tut) ctx.emit('hint');
    if (g.phase === 'handOver') return 'The hand is over. Tap "Next hand" when you can bear it.';
    if (g.phase === 'gameOver') return 'The game is over. Start a new one. It is what I would do, if I had hands.';
    if (g.phase === 'pass' && g.passes[me]) return 'Waiting for the others to pass. They are dithering.';
    if (toMove(g) !== me || hold) return 'Patience. It is not your turn. It rarely is.';
    const v = viewFor(g, me);
    const s = suggest(v, me);
    if (s.move.t === 'pass') { setPassSel(s.move.cards); setHintId(s.move.cards); }
    else { setHintId([s.move.card]); setSelected(s.move.card); }
    return reasonText(s.reason, s.move, v);
  };
  useEffect(() => {
    ctx.setHint(() => hintRef.current());
    return () => ctx.setHint(null);
  }, []);

  // ---- toolbar ----
  useEffect(() => {
    ctx.setToolbar(
      <>
        <div data-tut="levels"><Segmented label="Opponents" options={LEVELS} value={level} onChange={changeLevel} /></div>
        <button class="btn btn--small" onClick={() => start()} disabled={tut}>New game</button>
      </>,
    );
    return () => ctx.setToolbar(null);
  }, [level, tut]);

  // ---- render ----
  const shownTrick = hold ? hold.trick.plays : game.trick;
  const last = game.tricks[game.tricks.length - 1];
  const dir = passDir(game.handNo);
  const ledSuit = (shownTrick[0]?.card.suit ?? null) as Suit | null;
  const receivedIds = new Set(game.trickNo === 0 && game.received[me] ? game.received[me]!.map((c) => c.id) : []);
  const status = (() => {
    if (game.phase === 'pass') return game.passes[me] ? 'Waiting for the others to pass…' : `Choose 3 cards to pass ${dir === 'across' ? 'across' : `to the ${dir}`}`;
    if (game.phase === 'handOver') return 'Hand over';
    if (game.phase === 'gameOver') return 'Game over';
    if (hold) return `${hold.trick.winner === me ? 'You take' : NAMES[hold.trick.winner] + ' takes'} the trick${hold.trick.points ? ` (${hold.trick.points} pt${hold.trick.points > 1 ? 's' : ''})` : ''}`;
    if (turn === me) return game.trick.length === 0 ? (game.trickNo === 0 ? 'Your lead: the 2 of clubs' : 'Your lead') : 'Your turn';
    return `${NAMES[turn]} is thinking…`;
  })();

  return (
    <div class={`hearts ${still ? 'hearts--still' : ''}`} ref={rootRef}>
      <div class="hearts-layout">
        <div class="hearts-table" data-tut="table">
          <div class="hearts-info" data-tut="info">
            <span class="hearts-chip">Hand {game.handNo + 1} · {dir === 'none' ? 'no pass' : `pass ${dir}`}</span>
            <span class="hearts-chip" data-tut="tricks">Trick {Math.min(13, game.trickNo + (game.phase === "play" && !hold ? 1 : 0))}/13</span>
            <span class={`hearts-chip ${game.heartsBroken ? 'hearts-chip--red' : ''}`}>{game.heartsBroken ? '♥ broken' : '♥ not broken'}</span>
          </div>
          {[1, 2, 3].map((p) => (
            <SeatPlate seat={p} game={game} active={turn === p && !hold && game.phase !== 'handOver'} />
          ))}
          <div class="hearts-centre" data-tut="centre" onClick={() => showLast && setShowLast(false)}>
            {ledSuit && !showLast && (
              <div class={`hearts-led ${ledSuit === 'H' || ledSuit === 'D' ? 'is-red' : ''}`} aria-label={`Led suit: ${SUIT_NAMES[ledSuit]}`}>
                <small>led</small>{SUIT_SYMBOL[ledSuit]}
              </div>
            )}
            {(showLast && last ? last.plays : shownTrick).map((p) => (
              <div
                key={`${game.handNo}-${p.card.id}`}
                class={`hearts-tc hearts-tc--${POS[p.seat]} ${showLast ? 'is-review' : ''} ${hold?.gather && !showLast ? `hearts-gather--${POS[hold.trick.winner]}` : ''}`}
              >
                <PlayingCard card={p.card} highlight={showLast ? p.seat === last.winner : hold ? p.seat === hold.trick.winner : false} />
              </div>
            ))}
            {showLast && last && <div class="hearts-review-label">Last trick: {last.winner === me ? 'you' : NAMES[last.winner]} took it{last.points ? `, ${last.points} pt${last.points > 1 ? 's' : ''}` : ''}</div>}
            {game.phase === 'handOver' && !hold && <HandOverPanel game={game} onNext={() => setGame(nextHand(game))} />}
          </div>
          <div class={`hearts-me ${turn === me && !hold && game.phase === 'play' ? 'is-active' : ''}`}>
            <strong>You</strong> <span>{game.scores[me]}</span>
            {game.phase === 'play' && <em>+{game.handPoints[me]}</em>}
          </div>
        </div>

        <aside class="hearts-side">
          <div class="hearts-status" role="status" aria-live="polite">{status}</div>
          <div class="hearts-actions">
            {game.phase === 'pass' && !game.passes[me] && (
              <button class="btn btn--primary" disabled={passSel.length !== 3} onClick={doPass} data-tut="pass">
                Pass {passSel.length}/3 {dir === 'left' ? '←' : dir === 'right' ? '→' : '↑'}
              </button>
            )}
            <button class="btn btn--small" disabled={!last} onClick={() => setShowLast((x) => !x)} data-tut="last" aria-pressed={showLast}>
              {showLast ? 'Back to table' : 'Last trick'}
            </button>
            <button class="btn btn--small hearts-padbtn" onClick={() => setShowPad(true)} data-tut="pad">Score pad</button>
          </div>
          <ScorePad game={game} class="hearts-pad--side" />
        </aside>
      </div>

      <Hand
        cards={myHand}
        selected={game.phase === 'pass' ? passSel : selected ? [selected] : []}
        legal={game.phase === 'pass' ? null : legalIds}
        dim={game.phase === 'play' && myTurn}
        hints={hintId}
        received={receivedIds}
        onTap={tapCard}
        canDrag={(id) => game.phase === 'play' && myTurn && legalIds.has(id)}
        onDragPlay={(id) => { if (!legalIds.has(id)) return false; playId(id); return true; }}
        still={still}
        rootRef={rootRef}
        flip={flip}
      />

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

function SeatPlate({ seat, game, active }: { seat: number; game: HeartsState; active: boolean }) {
  const n = game.hands[seat].length;
  const backs = Math.min(n, 13);
  return (
    <div class={`hearts-seat hearts-seat--${POS[seat]} ${active ? 'is-active' : ''}`} data-tut={`seat-${POS[seat]}`}>
      <div class="hearts-backs" aria-label={`${n} cards`}>
        {Array.from({ length: backs }, (_, i) => (
          <div class="hearts-back" style={{ '--i': String(i), '--n': String(backs) } as Record<string, string>}><PlayingCard faceUp={false} /></div>
        ))}
      </div>
      <div class="hearts-plate">
        <strong>{NAMES[seat]}</strong>
        <span>{game.scores[seat]}{game.phase === 'play' || game.phase === 'pass' ? <em> +{game.handPoints[seat]}</em> : null}</span>
      </div>
    </div>
  );
}

function HandOverPanel({ game, onNext }: { game: HeartsState; onNext: () => void }) {
  const h = game.history[game.history.length - 1];
  return (
    <div class="hearts-over" role="dialog" aria-label="Hand over">
      <h3>Hand {game.handNo + 1}</h3>
      {h.moon >= 0 && <p class="hearts-moon">{h.moon === 0 ? 'You' : NAMES[h.moon]} shot the moon!</p>}
      <table>
        <thead><tr><th /><th>Taken</th><th>Scored</th><th>Total</th></tr></thead>
        <tbody>
          {NAMES.map((nm, i) => (
            <tr><td>{nm}</td><td>{h.points[i]}</td><td>+{h.added[i]}</td><td><strong>{game.scores[i]}</strong></td></tr>
          ))}
        </tbody>
      </table>
      <button class="btn btn--primary" onClick={onNext} data-tut="next">Next hand</button>
    </div>
  );
}

function ScorePad({ game, class: cls = '' }: { game: HeartsState; class?: string }) {
  return (
    <div class={`hearts-pad ${cls}`}>
      <table>
        <thead><tr><th>#</th>{NAMES.map((n) => <th>{n === 'You' ? 'You' : n.split(' ').pop()}</th>)}</tr></thead>
        <tbody>
          {game.history.map((h, i) => (
            <tr><td>{i + 1}</td>{h.added.map((a, s) => <td class={h.moon === s ? 'is-moon' : ''}>{a}</td>)}</tr>
          ))}
          {!game.history.length && <tr><td colSpan={5} class="hearts-pad__empty">No hands yet. The page is blank, like my diary.</td></tr>}
        </tbody>
        <tfoot><tr><td>Σ</td>{game.scores.map((s) => <td>{s}</td>)}</tr></tfoot>
      </table>
      <p class="hearts-pad__note">Game ends at {game.target}. Lowest wins.</p>
    </div>
  );
}
