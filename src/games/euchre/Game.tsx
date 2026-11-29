import { useEffect, useMemo, useRef, useState } from 'preact/hooks';
import type { GameContext } from '@/core/context';
import { mulberry32, randomSeed } from '@/core/rng';
import { prefersReducedMotion } from '@/core/settings';
import { Segmented } from '@/ui/Segmented';
import { Modal } from '@/ui/Modal';
import { playSound } from '@/ui/sound';
import { PlayingCard } from '@/cards/PlayingCard';
import { cardName, shortName, SUIT_NAMES, SUIT_SYMBOL, type Card, type Suit } from '@/cards/types';
import { useFlip } from '@/cards/motion';
import {
  apply, effSuit, isLegal, legalCards, mustName, nameable, newGame, nextHand, partnerOf, power, sameColour, teamOf, toMove, viewFor,
  type EuchreMove, type EuchreState, type TrickRecord,
} from './engine';
import { chooseMove, suggest, type Estimate, type EuchreLevel } from './bot';
import { TUTORIAL_DEAL } from './tutorialDeal';
import { Hand } from './Hand';
import def from './def';
import './style.css';

const NAMES = ['You', 'Widow Blight', 'Uncle Silas', 'Dr Grimsby'];
const SHORT = ['You', 'Blight', 'Silas', 'Grimsby'];
const POS = ['s', 'w', 'n', 'e'] as const;
const LEVELS: { id: EuchreLevel; label: string }[] = [
  { id: 'novice', label: 'Novice' },
  { id: 'club', label: 'Club' },
  { id: 'expert', label: 'Expert' },
  { id: 'master', label: 'Master' },
];
const RULESETS = [{ id: 'throw', label: 'Throw in' }, { id: 'stick', label: 'Stick dealer' }] as { id: 'throw' | 'stick'; label: string }[];
const SUITS: Suit[] = ['S', 'H', 'C', 'D'];
const isRedS = (s: Suit) => s === 'H' || s === 'D';
const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

interface Saved {
  v: 1;
  level: EuchreLevel;
  stick: boolean;
  gameLevel?: EuchreLevel;
  game?: EuchreState;
}

/** Sort for display: trumps (bowers included) on the right, alternating colours. */
export function sortForTrump(hand: Card[], trump: Suit | null): Card[] {
  const order: Suit[] = trump === 'S' ? ['H', 'C', 'D', 'S'] : trump === 'H' ? ['S', 'D', 'C', 'H'] : trump === 'C' ? ['H', 'S', 'D', 'C'] : trump === 'D' ? ['S', 'H', 'C', 'D'] : ['S', 'H', 'C', 'D'];
  const key = (c: Card) => order.indexOf(effSuit(c, trump)) * 100 + power(c, trump);
  return hand.slice().sort((a, b) => key(a) - key(b));
}

function playReason(r: string, card: Card, v: EuchreState): string {
  const n = cardName(card);
  const tn = v.trump ? SUIT_NAMES[v.trump].toLowerCase() : 'trumps';
  switch (r) {
    case 'only': return `Play ${n}. It is the only card the rules allow. Freedom is overrated.`;
    case 'drawTrumps': return `Lead ${n}. You made ${tn} trumps: pull the enemy's trumps out before they spoil your aces.`;
    case 'leadTrumpForPartner': return `Lead ${n}. Your partner chose trumps; leading one helps draw the rest. Partners like that.`;
    case 'cashAce': return `Lead ${n}. An ace wins the first time round a suit. Take it while it lasts.`;
    case 'cashBoss': return `Lead ${n}. Every higher card of that suit is gone, so it should win.`;
    case 'leadShort': return `Lead ${n} from a short suit. Soon you can trump it, or your partner can.`;
    case 'leadLow': return `Lead ${n}. A low card gives little away.`;
    case 'leadTrumpLast': return `Only trumps left. Lead ${n}, the highest.`;
    case 'partnerWinning': return `Your partner is winning this trick. Play ${n}, your least useful card, and save the rest.`;
    case 'cheapWin': return `You play last. ${cap(n)} is the cheapest card that wins.`;
    case 'secondLow': return `Second to play: stay low with ${n}. Your partner still has a turn.`;
    case 'thirdHigh': return `Play ${n}. Play high to win the trick, or force out their best card.`;
    case 'ruff': return `You have none of the suit led. Trump it with ${n}.`;
    case 'overruff': return `They have trumped. Over-trump with ${n}, the cheapest trump that beats theirs.`;
    case 'cantWin': return `You can't win this one. Play ${n} and keep the good cards.`;
    case 'discardShort': return `You can't follow or win. Throw ${n}: low, and from a short suit, to make a void.`;
    case 'saveTrump': return `Throw ${n}. Keep the trumps for later tricks.`;
  }
  return `Play ${n}.`;
}

function bidReason(why: string, move: EuchreMove, est: Estimate | undefined, v: EuchreState): string {
  const got = est?.notes.length ? `You have ${est.notes.join(', ')}.` : '';
  const tricks = est ? Math.max(0, Math.min(5, Math.round(est.tricks))) : 0;
  const t = move.t === 'name' ? move.suit : (v.upcard.suit as Suit);
  const tn = SUIT_NAMES[t].toLowerCase();
  switch (why) {
    case 'pass':
      if (v.phase === 'bid1') return `Pass. ${cap(SUIT_NAMES[v.upcard.suit as Suit].toLowerCase())} as trumps won't win three tricks for your side${partnerOf(0) !== v.dealer && v.dealer !== 0 ? ', and the dealer would get the card' : ''}.`;
      return 'Pass. No suit is strong enough to promise three tricks. Silence is golden, occasionally.';
    case 'order': return `Order it up: ${tn} trumps. ${got} With your partner, about ${tricks} tricks.`;
    case 'pickup': return `Pick it up: ${tn} trumps, and the card joins your hand. ${got}`;
    case 'name': return `Name ${tn}. ${got} With your partner, about ${tricks} tricks.`;
    case 'stuck': return `Stick the dealer: you must name a suit. ${cap(tn)} is your best. ${got}`;
    case 'alone': return `Go alone in ${tn}! ${got} Take all five alone and score 4.`;
  }
  return '';
}

export default function Game({ ctx }: { ctx: GameContext }) {
  const tut = ctx.inTutorial;
  const saved = useMemo(() => (tut ? undefined : ctx.restore<Saved>()), []);
  const [level, setLevel] = useState<EuchreLevel>(saved?.level ?? 'club');
  const [gameLevel, setGameLevel] = useState<EuchreLevel>(saved?.gameLevel ?? saved?.level ?? 'club');
  const [stick, setStick] = useState<boolean>(saved?.stick ?? false);
  const [game, setGame] = useState<EuchreState>(() => {
    if (tut) return newGame(5, { dealer: TUTORIAL_DEAL.dealer, deal: { hands: TUTORIAL_DEAL.hands.map((h) => h.slice()), upcard: TUTORIAL_DEAL.upcard, kitty: TUTORIAL_DEAL.kitty.slice() } });
    return saved?.game && saved.game.phase !== 'gameOver' ? saved.game : newGame(randomSeed(), { stick: saved?.stick });
  });
  const [selected, setSelected] = useState<string | null>(null);
  const [hold, setHold] = useState<{ trick: TrickRecord; gather: boolean } | null>(null);
  const [showLast, setShowLast] = useState(false);
  const [showPad, setShowPad] = useState(false);
  const [hintIds, setHintIds] = useState<string[]>([]);
  const [hintBid, setHintBid] = useState<string | null>(null);
  const [alone, setAlone] = useState(false);
  const gameRef = useRef(game);
  gameRef.current = game;
  const rootRef = useRef<HTMLDivElement>(null);
  const flip = useFlip(rootRef);
  const rng = useMemo(() => mulberry32(tut ? 999 : randomSeed()), []);
  const recorded = useRef(false);
  const still = prefersReducedMotion();
  const me = 0;
  const turn = toMove(game);
  const myTurn = turn === me && !hold;
  const lv = (tut ? 'club' : gameLevel) as EuchreLevel;

  useEffect(() => {
    if (tut) return;
    ctx.save(game.phase === 'gameOver' ? { v: 1, level, stick } : ({ v: 1, level, stick, game, gameLevel } satisfies Saved));
  }, [game, level, stick]);

  const commit = (m: EuchreMove, seat: number) => {
    const g = gameRef.current;
    if (toMove(g) !== seat || !isLegal(g, m)) return;
    const n = apply(g, m);
    if (m.t === 'play') playSound('card-deal');
    else playSound('tap');
    if (!g.trump && n.trump && !tut) {
      const who = n.maker === me ? 'You' : NAMES[n.maker];
      const t = SUIT_NAMES[n.trump].toLowerCase();
      ctx.say(n.alone ? `${who} ${n.maker === me ? 'go' : 'goes'} alone in ${t}. Brave, or merely lonely.` : n.maker === me ? `${cap(t)} are trumps, by your choice. No pressure.` : `${who} makes ${t} trumps.`, 'idle');
    }
    if (g.phase === 'bid2' && n.phase === 'handOver' && !tut) ctx.say('Nobody wanted it. The cards are thrown in. Even they look disappointed.', 'sleep');
    if (n.tricks.length > g.tricks.length) {
      const t = n.tricks[n.tricks.length - 1];
      setHold({ trick: t, gather: false });
      setTimeout(() => setHold((h) => (h && h.trick === t ? { ...h, gather: true } : h)), still ? 650 : 900);
      setTimeout(() => setHold((h) => (h && h.trick === t ? null : h)), still ? 850 : 1200);
    }
    if ((n.phase === 'handOver' || n.phase === 'gameOver') && n.history.length > g.history.length) onHandEnd(n);
    setGame(n);
  };

  const onHandEnd = (n: EuchreState) => {
    const h = n.history[n.history.length - 1];
    if (tut) { ctx.emit('hand-over'); return; }
    if (h.maker >= 0) {
      const ours = teamOf(h.maker) === 0;
      if (h.euchred) ctx.say(ours ? 'Euchred. Two points to them. We shall not speak of it.' : 'They are euchred! Two points to us. Try not to gloat. Audibly.', ours ? 'oops' : 'cheer');
      else if (h.march) ctx.say(ours ? `All five tricks: a march! ${h.alone ? 'Four' : 'Two'} points.` : `They took all five. A march. How tiresome.`, ours ? 'cheer' : 'oops');
      if (ours && !h.euchred) playSound('chime');
    }
    if (n.phase === 'gameOver' && !recorded.current) {
      recorded.current = true;
      const won = n.winner === 0;
      const bot = def.bots!.find((b) => b.id === gameLevel)!;
      const mine = n.history.filter((x) => x.maker === me);
      const summary = ctx.record({
        outcome: won ? 'win' : 'loss',
        score: n.scores[0],
        opponent: { rating: bot.rating, rd: 60 },
        counters: {
          gamesPlayed: 1, handsPlayed: n.history.filter((x) => x.maker >= 0).length,
          trumpsMade: mine.length, euchresTaken: mine.filter((x) => x.euchred).length,
          lonersMade: mine.filter((x) => x.alone && x.march).length,
        },
      });
      setTimeout(() => {
        playSound(won ? 'win' : 'oops');
        ctx.showResult({
          title: won ? 'You and Silas win' : 'Blight and Grimsby win',
          body: won ? `${n.scores[0]} to ${n.scores[1]}. Uncle Silas claims it was all his doing. Let him.` : `${n.scores[0]} to ${n.scores[1]}. Dr Grimsby is already writing it up for the parish newsletter.`,
          summary,
          pose: won ? 'cheer' : 'oops',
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
    const delay = game.phase === 'play' ? (still ? 300 : 520) : still ? 400 : 800;
    const id = setTimeout(() => {
      const g = gameRef.current;
      if (toMove(g) !== seat) return;
      commit(chooseMove(viewFor(g, seat), seat, lv, rng), seat);
    }, delay);
    return () => clearTimeout(id);
  }, [game, hold]);

  const start = (l = level, st = stick) => {
    recorded.current = false;
    setGameLevel(l);
    setHold(null);
    setSelected(null);
    setHintIds([]);
    setHintBid(null);
    setAlone(false);
    setGame(newGame(randomSeed(), { stick: st }));
    ctx.say('A fresh deal. Twenty-four cards, four players, and one partner to blame.', 'idle');
  };
  const fresh = () => { const g = gameRef.current; return (g.handNo === 0 && g.calls.length === 0) || g.phase === 'gameOver'; };
  const changeLevel = (l: EuchreLevel) => {
    setLevel(l);
    if (fresh()) start(l);
    else ctx.say('The new table sits down next game. This lot refuse to leave mid-game.', 'idle');
  };
  const changeRules = (id: 'throw' | 'stick') => {
    const st = id === 'stick';
    setStick(st);
    if (fresh()) start(level, st);
    else ctx.say(st ? 'From next game, the dealer must name trumps if all pass twice. Harsh. Fair.' : 'From next game, an unwanted hand is thrown in.', 'idle');
  };

  // ---- my actions ----
  const myHand = useMemo(() => sortForTrump(game.hands[me], game.trump ?? (game.phase === 'bid1' ? (game.upcard.suit as Suit) : null)), [game]);
  const legalIds = useMemo(() => new Set(myTurn && game.phase === 'play' ? legalCards(game, game.hands[me]).map((c) => c.id) : []), [game, myTurn]);

  const playId = (id: string) => {
    if (!myTurn || game.phase !== 'play' || !legalIds.has(id)) return;
    setSelected(null);
    setHintIds([]);
    commit({ t: 'play', card: id }, me);
    if (tut) ctx.emit('played');
  };
  const tapCard = (id: string) => {
    if (game.phase === 'discard' && turn === me) {
      if (selected === id) doDiscard(id);
      else { setSelected(id); playSound('card-flick'); }
      return;
    }
    if (!myTurn || game.phase !== 'play') return;
    if (!legalIds.has(id)) {
      const led = effSuit(game.trick[0].card, game.trump);
      ctx.say(`You must follow ${SUIT_NAMES[led].toLowerCase()} if you can. Remember: the left bower counts as a trump.`, 'oops');
      playSound('oops');
      return;
    }
    if (selected === id) playId(id);
    else { setSelected(id); playSound('card-flick'); }
  };
  const doCall = (m: EuchreMove) => {
    if (!myTurn) return;
    setHintBid(null);
    setAlone(false);
    commit(m, me);
    if (tut) ctx.emit(m.t === 'pass' ? 'passed' : 'called');
  };
  const doDiscard = (id = selected) => {
    if (!id || game.phase !== 'discard' || turn !== me) return;
    setSelected(null);
    setHintIds([]);
    commit({ t: 'discard', card: id }, me);
    if (tut) ctx.emit('discarded');
  };

  // ---- hint ----
  const hintRef = useRef<() => string | null>(() => null);
  hintRef.current = () => {
    const g = gameRef.current;
    if (tut) ctx.emit('hint');
    if (g.phase === 'handOver') return 'The hand is over. Tap "Next hand" when you can face it.';
    if (g.phase === 'gameOver') return 'The game is over. Start another. Time passes regardless.';
    if (g.out === me) return 'Your partner is going alone. You sit this one out. Like me, always.';
    if (toMove(g) !== me || hold) return 'Patience. It is not your turn. It rarely is.';
    const v = viewFor(g, me);
    const s = suggest(v, me);
    if (s.move.t === 'pass' || s.move.t === 'order' || s.move.t === 'name') {
      const key = s.move.t === 'name' ? `name-${s.move.suit}` : s.move.t;
      setHintBid(key);
      if ((s.move.t === 'order' || s.move.t === 'name') && s.move.alone) setAlone(true);
      return bidReason(s.reason, s.move, s.est, v);
    }
    if (s.move.t === 'discard') {
      const c = g.hands[me].find((x) => x.id === (s.move as { card: string }).card)!;
      setSelected(c.id);
      setHintIds([c.id]);
      return `Throw ${cardName(c)}. Keep your trumps; shedding a lone low card leaves a void you can trump.`;
    }
    const m = s.move as { card: string };
    setHintIds([m.card]);
    setSelected(m.card);
    return playReason(s.reason, g.hands[me].find((x) => x.id === m.card)!, v);
  };
  useEffect(() => {
    ctx.setHint(() => hintRef.current());
    return () => ctx.setHint(null);
  }, []);

  useEffect(() => {
    ctx.setToolbar(
      <>
        <div data-tut="levels"><Segmented label="Table" options={LEVELS} value={level} onChange={changeLevel} /></div>
        <Segmented label="If all pass" options={RULESETS} value={stick ? 'stick' : 'throw'} onChange={changeRules} />
        <button class="btn btn--small" onClick={() => start()} disabled={tut}>New game</button>
      </>,
    );
    return () => ctx.setToolbar(null);
  }, [level, stick, tut]);

  // ---- render ----
  const shownTrick = hold ? hold.trick.plays : game.trick;
  const last = game.tricks[game.tricks.length - 1];
  const led = shownTrick.length ? (hold ? hold.trick.led : effSuit(game.trick[0].card, game.trump)) : null;
  const teamTricks = [game.won[0] + game.won[2], game.won[1] + game.won[3]];
  const bidding = game.phase === 'bid1' || game.phase === 'bid2';
  const status = (() => {
    if (game.phase === 'bid1') return turn === me ? (game.dealer === me ? 'Pick up the card, or pass?' : 'Order it up, or pass?') : `${NAMES[turn]} is thinking…`;
    if (game.phase === 'bid2') return turn === me ? (mustName(game) ? 'You must name trumps' : 'Name trumps, or pass?') : `${NAMES[turn]} is thinking…`;
    if (game.phase === 'discard') return turn === me ? 'Choose a card to discard' : `${NAMES[game.dealer]} picks up and discards…`;
    if (game.phase === 'handOver') return 'Hand over';
    if (game.phase === 'gameOver') return 'Game over';
    if (hold) return `${hold.trick.winner === me ? 'You take' : NAMES[hold.trick.winner] + ' takes'} the trick`;
    if (game.out === me) return 'You sit out: your partner plays alone';
    if (turn === me) return game.trick.length ? 'Your turn' : 'Your lead';
    return `${NAMES[turn]} is thinking…`;
  })();
  const lastCall = (seat: number) => {
    if (!bidding) return null;
    const c = [...game.calls].reverse().find((x) => x.seat === seat && x.round === (game.phase === 'bid1' ? 1 : 2));
    return c ? (c.call === 'pass' ? 'Pass' : '') : null;
  };

  return (
    <div class={`eu ${still ? 'eu--still' : ''}`} ref={rootRef}>
      <div class="eu-layout">
        <div class="eu-table" data-tut="table">
          <div class="eu-info" data-tut="info">
            {game.trump ? (
              <>
                <span class={`eu-chip eu-chip--contract ${isRedS(game.trump) ? 'is-red' : ''}`}>
                  Trumps {SUIT_SYMBOL[game.trump]} · {SHORT[game.maker]}{game.alone ? ' alone' : ''}
                </span>
                <span class="eu-chip" data-tut="tricks">Us {teamTricks[0]} · Them {teamTricks[1]}</span>
              </>
            ) : (
              <span class="eu-chip">Hand {game.handNo + 1} · dealer {SHORT[game.dealer]}</span>
            )}
          </div>
          <div class="eu-score" aria-label="Scores" data-tut="score">
            <span>Us <b>{game.scores[0]}</b></span>
            <span>Them <b>{game.scores[1]}</b></span>
            <small>to {game.target}</small>
          </div>
          {[1, 2, 3].map((p) => (
            <SeatPlate seat={p} game={game} active={turn === p && !hold && game.phase !== 'handOver' && game.phase !== 'gameOver'} call={lastCall(p)} />
          ))}
          <div class="eu-centre" data-tut="centre" onClick={() => showLast && setShowLast(false)}>
            {(bidding || game.phase === 'discard') && (
              <div class="eu-kitty" data-tut="upcard">
                <div class="eu-kitty__stack"><PlayingCard faceUp={false} /></div>
                {game.phase === 'bid1' && <div class="eu-kitty__up"><PlayingCard card={game.upcard} index="large" /></div>}
                <span class="eu-kitty__lbl">{game.phase === 'bid1' ? 'turned up' : game.phase === 'bid2' ? `${SUIT_SYMBOL[game.upcard.suit as Suit]} turned down` : 'taken up'}</span>
              </div>
            )}
            {led && !showLast && (
              <div class={`eu-led ${isRedS(led) ? 'is-red' : ''}`} aria-label={`Led suit: ${SUIT_NAMES[led]}`}><small>led</small>{SUIT_SYMBOL[led]}</div>
            )}
            {(showLast && last ? last.plays : shownTrick).map((p) => (
              <div key={`${game.handNo}-${p.card.id}`} class={`eu-tc eu-tc--${POS[p.seat]} ${showLast ? 'is-review' : ''} ${hold?.gather && !showLast ? `eu-gather--${POS[hold.trick.winner]}` : ''}`}>
                <PlayingCard card={p.card} index="large" highlight={showLast ? p.seat === last.winner : hold ? p.seat === hold.trick.winner : false} />
              </div>
            ))}
            {showLast && last && <div class="eu-review-label">Last trick: {last.winner === me ? 'you' : SHORT[last.winner]} took it</div>}
          </div>
          {bidding && turn === me && !hold && (
            <BidPanel game={game} alone={alone} setAlone={setAlone} hint={hintBid} onCall={doCall} tut={tut} />
          )}
          {bidding && turn !== me && <div class="eu-tutanchor" data-tut="bidpanel" />}
          {(game.phase === 'handOver' || game.phase === 'gameOver') && !hold && <HandOverPanel game={game} onNext={game.phase === 'handOver' ? () => { setSelected(null); setHintIds([]); setGame(nextHand(game)); } : undefined} />}
          <div class={`eu-me ${turn === me && !hold && game.phase !== 'handOver' ? 'is-active' : ''}`}>
            <strong>You</strong>
            {game.dealer === me && <span class="eu-bidtag" title="Dealer">D</span>}
            {lastCall(me) && <span class="eu-bidtag">{lastCall(me)}</span>}
            {game.maker === me && <span class="eu-bidtag is-maker">{SUIT_SYMBOL[game.trump!]}{game.alone ? ' alone' : ''}</span>}
            {game.phase === 'play' && <em>{game.won[me]} trick{game.won[me] === 1 ? '' : 's'}</em>}
          </div>
        </div>

        <aside class="eu-side">
          <div class="eu-status" role="status" aria-live="polite">{status}</div>
          <div class="eu-actions">
            {game.phase === 'discard' && turn === me && (
              <button class="btn btn--primary" disabled={!selected} onClick={() => doDiscard()} data-tut="discard">Discard</button>
            )}
            <button class="btn btn--small" disabled={!last} onClick={() => setShowLast((x) => !x)} data-tut="last" aria-pressed={showLast}>{showLast ? 'Back to table' : 'Last trick'}</button>
            <button class="btn btn--small eu-padbtn" onClick={() => setShowPad(true)} data-tut="pad">Score pad</button>
          </div>
          <ScorePad game={game} class="eu-pad--side" />
        </aside>
      </div>

      <div class={game.out === me ? 'eu-sitout' : ''}>
        <Hand
          cards={myHand}
          selected={selected ? [selected] : []}
          legal={game.phase === 'play' ? legalIds : null}
          dim={game.phase === 'play' && myTurn}
          hints={hintIds}
          received={new Set(game.phase === 'discard' && game.dealer === me ? [game.upcard.id] : [])}
          onTap={tapCard}
          canDrag={(id) => game.phase === 'play' && myTurn && legalIds.has(id)}
          onDragPlay={(id) => { if (!legalIds.has(id)) return false; playId(id); return true; }}
          still={still}
          rootRef={rootRef}
          flip={flip}
        />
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

function SeatPlate({ seat, game, active, call }: { seat: number; game: EuchreState; active: boolean; call: string | null }) {
  const n = game.hands[seat].length;
  const out = game.out === seat;
  return (
    <div class={`eu-seat eu-seat--${POS[seat]} ${active ? 'is-active' : ''} ${out ? 'is-out' : ''}`} data-tut={`seat-${POS[seat]}`}>
      <div class="eu-backs" aria-label={`${n} cards`}>
        {Array.from({ length: n }, (_, i) => (
          <div class="eu-back" style={{ '--i': String(i), '--n': String(n) } as Record<string, string>}><PlayingCard faceUp={false} /></div>
        ))}
      </div>
      <div class="eu-plate">
        <strong>{NAMES[seat]}{game.dealer === seat ? ' ·D' : ''}</strong>
        <span class="eu-plate__sub">{seat === 2 ? 'partner' : 'opponent'}{game.phase === 'play' && !out ? ` · ${game.won[seat]}` : ''}{out ? ' · sits out' : ''}</span>
      </div>
      {call && <span class="eu-bubble is-pass">{call}</span>}
      {game.maker === seat && game.trump && <span class={`eu-bubble is-contract`}>{SUIT_SYMBOL[game.trump]}{game.alone ? ' alone' : ''}</span>}
    </div>
  );
}

function BidPanel({ game, alone, setAlone, hint, onCall, tut }: {
  game: EuchreState; alone: boolean; setAlone: (b: boolean) => void; hint: string | null; onCall: (m: EuchreMove) => void; tut: boolean;
}) {
  const dealer = game.dealer === 0;
  const up = game.upcard;
  const upSuit = up.suit as Suit;
  const partnerDeals = partnerOf(0) === game.dealer;
  const aloneBox = (
    <label class={`eu-alone ${hint && alone ? 'is-hint' : ''}`}>
      <input type="checkbox" checked={alone} onChange={(e) => setAlone((e.target as HTMLInputElement).checked)} disabled={tut} data-tut="alone" /> Go alone
    </label>
  );
  if (game.phase === 'bid1') {
    return (
      <div class="eu-panel eu-bidpanel" data-tut="bidpanel">
        <div class="eu-panel__head"><PlayingCard card={up} index="large" /><h3>{dealer ? 'Pick it up?' : 'Order it up?'}</h3></div>
        <p>
          {dealer ? `Take the ${shortName(up)} into your hand and make ${SUIT_NAMES[upSuit].toLowerCase()} trumps. You then discard one.`
            : `Make ${SUIT_NAMES[upSuit].toLowerCase()} trumps. The dealer, ${partnerDeals ? 'your partner' : 'an opponent'}, takes the ${shortName(up)}.`}
          {' '}Your side must then win 3 of 5 tricks.
        </p>
        <div class="eu-bidrow">
          <button class={`btn btn--primary ${hint === 'order' ? 'is-hint' : ''}`} onClick={() => onCall({ t: 'order', alone })} data-tut="order">
            {dealer ? 'Pick it up' : 'Order it up'} <span class={isRedS(upSuit) ? 'is-red' : ''}>{SUIT_SYMBOL[upSuit]}</span>
          </button>
          {!tut && <button class={`btn ${hint === 'pass' ? 'is-hint' : ''}`} onClick={() => onCall({ t: 'pass' })} data-tut="pass">Pass</button>}
        </div>
        {aloneBox}
      </div>
    );
  }
  const stuck = mustName(game);
  return (
    <div class="eu-panel eu-bidpanel" data-tut="bidpanel">
      <h3>{stuck ? 'Stuck: name trumps' : 'Name trumps?'}</h3>
      <p>{stuck ? 'Everyone passed and the dealer must choose. That is you.' : `Any suit but ${SUIT_NAMES[upSuit].toLowerCase()}, which was turned down. Or pass.`}</p>
      <div class="eu-bidrow">
        {SUITS.map((s) => (
          <button
            class={`btn eu-suitbtn ${isRedS(s) ? 'is-red' : ''} ${hint === `name-${s}` ? 'is-hint' : ''}`}
            disabled={!nameable(game).includes(s)}
            onClick={() => onCall({ t: 'name', suit: s, alone })}
            aria-label={`Name ${SUIT_NAMES[s]}`}
            data-tut={`name-${s}`}
          >{SUIT_SYMBOL[s]}</button>
        ))}
        {!stuck && <button class={`btn ${hint === 'pass' ? 'is-hint' : ''}`} onClick={() => onCall({ t: 'pass' })} data-tut="pass">Pass</button>}
      </div>
      {aloneBox}
      <p class="eu-hintline">Same colour as the turned card ({SUIT_SYMBOL[sameColour(upSuit)]}) is "next": its jacks are both bowers.</p>
    </div>
  );
}

function HandOverPanel({ game, onNext }: { game: EuchreState; onNext?: () => void }) {
  const h = game.history[game.history.length - 1];
  if (!h) return null;
  if (h.maker < 0) {
    return (
      <div class="eu-over" role="dialog" aria-label="Hand over">
        <h3>Thrown in</h3>
        <p>Nobody named trumps. The deal passes on.</p>
        {onNext && <button class="btn btn--primary" onClick={onNext} data-tut="next">Next hand</button>}
      </div>
    );
  }
  const mt = teamOf(h.maker);
  const us = mt === 0;
  const who = h.maker === 0 ? 'You' : NAMES[h.maker];
  return (
    <div class="eu-over" role="dialog" aria-label="Hand over">
      <h3>{who} made {SUIT_SYMBOL[h.trump!]} trumps{h.alone ? ', alone' : ''}</h3>
      <p class={h.euchred !== us ? 'eu-good' : 'eu-bad'}>
        {h.euchred ? `Euchred! Only ${h.tricks[mt]} trick${h.tricks[mt] === 1 ? '' : 's'}. Two points to the defenders.` : h.march ? `All five tricks: a march! ${h.alone ? 4 : 2} points.` : `Made, with ${h.tricks[mt]} tricks: 1 point.`}
      </p>
      <table>
        <tbody>
          <tr><td>Us</td><td>{h.points[0] ? `+${h.points[0]}` : '–'}</td><td><strong>{game.scores[0]}</strong></td></tr>
          <tr><td>Them</td><td>{h.points[1] ? `+${h.points[1]}` : '–'}</td><td><strong>{game.scores[1]}</strong></td></tr>
        </tbody>
      </table>
      {onNext ? <button class="btn btn--primary" onClick={onNext} data-tut="next">Next hand</button> : <p><strong>{game.winner === 0 ? 'You win the game.' : 'They win the game.'}</strong></p>}
    </div>
  );
}

function ScorePad({ game, class: cls = '' }: { game: EuchreState; class?: string }) {
  let run = [0, 0];
  return (
    <div class={`eu-pad ${cls}`}>
      <table>
        <thead><tr><th>Trumps</th><th>Us</th><th>Them</th></tr></thead>
        <tbody>
          {game.history.map((h) => {
            run = [run[0] + h.points[0], run[1] + h.points[1]];
            return (
              <tr>
                <td class="eu-pad__bid">{h.maker >= 0 ? `${SUIT_SYMBOL[h.trump!]} ${SHORT[h.maker]}${h.alone ? ' alone' : ''}${h.euchred ? ' ✗' : ' ✓'}` : 'thrown in'}</td>
                <td>{run[0]}</td>
                <td>{run[1]}</td>
              </tr>
            );
          })}
          {!game.history.length && <tr><td colSpan={3} class="eu-pad__empty">Nothing yet. The pencil waits.</td></tr>}
        </tbody>
        <tfoot><tr><td>Total</td><td>{game.scores[0]}</td><td>{game.scores[1]}</td></tr></tfoot>
      </table>
      <p class="eu-pad__note">Make it: 1 (march 2, alone march 4). Euchred: 2 to them. First to {game.target}.</p>
    </div>
  );
}
