import { useEffect, useMemo, useRef, useState } from 'preact/hooks';
import type { GameContext } from '@/core/context';
import { mulberry32, randomSeed } from '@/core/rng';
import { prefersReducedMotion } from '@/core/settings';
import { Segmented } from '@/ui/Segmented';
import { Modal } from '@/ui/Modal';
import { playSound } from '@/ui/sound';
import { PlayingCard } from '@/cards/PlayingCard';
import { cardName, shortName, SUIT_NAMES, SUIT_SYMBOL, type Card, type Suit } from '@/cards/types';
import {
  ALL_BIDS, apply, bidLabel, contractBid, effSuit, isLegal, legalBids, legalPlays, newGame, nextHand, parseBid, partnerOf,
  power, sittingOut, teamOf, toMove, trumpOf, viewFor, TRUMP_NAMES, BID_TRUMPS,
  type FHMove, type FHState, type TrickRecord, type Trump,
} from './engine';
import { chooseMove, suggest, type FHLevel, type Estimate } from './bot';
import { TUTORIAL_DEAL } from './tutorialDeal';
import { Hand } from './Hand';
import { useFlip } from '@/cards/motion';
import def from './def';
import './style.css';

const NAMES = ['You', 'Mrs Thistle', 'Cousin Edmund', 'The Major'];
const SHORT = ['You', 'Thistle', 'Edmund', 'Major'];
const POS = ['s', 'w', 'n', 'e'] as const;
const LEVELS: { id: FHLevel; label: string }[] = [
  { id: 'novice', label: 'Novice' },
  { id: 'club', label: 'Club' },
  { id: 'expert', label: 'Expert' },
  { id: 'master', label: 'Master' },
];
const SUITS: Suit[] = ['S', 'C', 'D', 'H'];
const TRUMP_SYM: Record<Trump, string> = { S: '♠', C: '♣', D: '♦', H: '♥', NT: 'NT' };
const isRedT = (t: Trump | Suit) => t === 'H' || t === 'D';

interface Saved {
  v: 1;
  level: FHLevel;
  gameLevel?: FHLevel;
  game?: FHState;
  kittyIds?: string[];
}

/** Sort for display: trumps (with bowers and Joker) on the right, alternating colours. */
function sortForTrump(hand: Card[], trump: Trump | null, jokerSuit: Suit | null): Card[] {
  const t = trump ?? 'NT';
  const order: (Suit | 'X')[] = t === 'NT' ? ['S', 'H', 'C', 'D', 'X'] : t === 'S' ? ['H', 'C', 'D', 'S'] : t === 'H' ? ['S', 'D', 'C', 'H'] : t === 'C' ? ['H', 'S', 'D', 'C'] : ['S', 'H', 'C', 'D'];
  const key = (c: Card) => {
    const e = trump ? effSuit(c, t, jokerSuit) : c.rank === 0 ? 'X' : (c.suit as Suit);
    return order.indexOf(e === 'X' ? 'X' : e) * 100 + power(c, trump ? t : 'NT');
  };
  return hand.slice().sort((a, b) => key(a) - key(b));
}

function playReason(r: string, card: Card, v: FHState, seat: number): string {
  const n = cardName(card);
  const T = trumpOf(v);
  const tn = T && T !== 'NT' ? TRUMP_NAMES[T].toLowerCase() : 'trumps';
  switch (r) {
    case 'only': return `Play ${n}. It is the only card the rules allow. Freedom is overrated.`;
    case 'drawTrumps': return `Lead ${n}. Draw the enemy's ${tn} out before they trump your winners.`;
    case 'cashBoss': return `Lead ${n}. Every higher card has gone, so it should win. Rare certainty.`;
    case 'cashAce': return `Lead ${n}. Aces win tricks; take it while it's there.`;
    case 'leadSignal': return `Lead ${n}. Your partner threw a high card in that suit: a signal they want it.`;
    case 'leadPartnerSuit': return `Lead ${n}, your partner's suit.`;
    case 'leadShort': return `Lead ${n} from your shortest suit. Soon you'll be out of it and can trump.`;
    case 'leadLow': return `Lead ${n}. A low card from your longest suit gives little away.`;
    case 'leadJoker': return 'Lead the Joker and name a suit. It wins, and the others must follow.';
    case 'partnerWinning': return `Your partner is winning this trick. Play ${n} and save your good cards.`;
    case 'cheapWin': return `You play last. ${cap(n)} is the cheapest card that wins.`;
    case 'secondLow': return `Second to play: go low with ${n}. Your partner still has a turn.`;
    case 'thirdHigh': return `Play ${n}. Play high to win it, or force out their best card.`;
    case 'ruff': return `You have none of the suit led. Trump it with ${n}.`;
    case 'overruff': return `You can't follow suit, so trump with ${n}, the cheapest trump that wins.`;
    case 'cantWin': return `You can't win this one. Play ${n}, your lowest, and keep the rest.`;
    case 'discard': return `You can't follow or win. Throw ${n}, your least useful card.`;
    case 'misDuck': return `Play ${n}: the highest card that still loses. Shed danger while it's safe.`;
    case 'misHigh': return `You must win this, sadly. Play ${n}.`;
    case 'misLead': return `Lead ${n}, your lowest. In misère, low cards are your friends. Your only friends.`;
    case 'misDefLow': return v.contract && v.contract.seat !== seat
      ? `Play ${n}. You want the misère player to win a trick, so stay low and let them take it.`
      : `Play ${n}.`;
    case 'jokerWins': return 'Play the Joker. In no trumps it beats every card on the table.';
  }
  return `Play ${n}.`;
}
const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

function bidReason(bid: string, est?: Estimate): string {
  if (bid === 'PASS') {
    if (est && est.tricks >= 5.2) return `Pass. With ${est.notes.join(', ') || 'this hand'}, I count about ${Math.round(est.tricks)} tricks for your side. Not enough to go higher.`;
    return 'Pass. This hand will not take six tricks, even with your partner\'s help. Few hands do.';
  }
  if (bid === 'MIS') return 'Bid misère. Your cards are all low: you could lose every trick. A strange ambition, but a lucrative one.';
  if (bid === 'OPEN') return 'Bid open misère. Your hand is so low you could lose every trick with the cards face up.';
  const b = parseBid(bid);
  const why = est?.notes.length ? `You have ${est.notes.join(', ')}. ` : '';
  return `Bid ${bidLabel(bid, true)}. ${why}With your partner, about ${Math.max(b.tricks, Math.floor(est?.tricks ?? b.tricks))} tricks.`;
}

export default function Game({ ctx }: { ctx: GameContext }) {
  const tut = ctx.inTutorial;
  const saved = useMemo(() => (tut ? undefined : ctx.restore<Saved>()), []);
  const [level, setLevel] = useState<FHLevel>(saved?.level ?? 'club');
  const [gameLevel, setGameLevel] = useState<FHLevel>(saved?.gameLevel ?? saved?.level ?? 'club');
  const [game, setGame] = useState<FHState>(() => {
    if (tut) return newGame(11, { dealer: TUTORIAL_DEAL.dealer, deal: { hands: TUTORIAL_DEAL.hands.map((h) => h.slice()), kitty: TUTORIAL_DEAL.kitty.slice() } });
    return saved?.game && saved.game.phase !== 'gameOver' ? saved.game : newGame(randomSeed());
  });
  const [kittyIds, setKittyIds] = useState<string[]>(saved?.kittyIds ?? []);
  const [selected, setSelected] = useState<string | null>(null);
  const [discSel, setDiscSel] = useState<string[]>([]);
  const [naming, setNaming] = useState<Suit[] | null>(null);
  const [hold, setHold] = useState<{ trick: TrickRecord; gather: boolean } | null>(null);
  const [showLast, setShowLast] = useState(false);
  const [showPad, setShowPad] = useState(false);
  const [hintIds, setHintIds] = useState<string[]>([]);
  const [hintBid, setHintBid] = useState<string | null>(null);
  const gameRef = useRef(game);
  const rootRef = useRef<HTMLDivElement>(null);
  const flip = useFlip(rootRef);
  gameRef.current = game;
  const rng = useMemo(() => mulberry32(tut ? 777 : randomSeed()), []);
  const recorded = useRef(false);
  const still = prefersReducedMotion();
  const me = 0;
  const turn = toMove(game);
  const myTurn = turn === me && !hold;
  const bid = contractBid(game);
  const trump = trumpOf(game);
  const out = sittingOut(game);
  const levelFor = (_seat: number) => (tut ? 'club' : gameLevel) as FHLevel;

  useEffect(() => {
    if (tut) return;
    ctx.save(game.phase === 'gameOver' ? { v: 1, level } : ({ v: 1, level, game, gameLevel, kittyIds } satisfies Saved));
  }, [game, level]);

  const commit = (m: FHMove, seat: number) => {
    const g = gameRef.current;
    if (toMove(g) !== seat || !isLegal(g, m)) return;
    const n = apply(g, m);
    if (m.t === 'play') playSound('card-deal');
    if (m.t === 'bid') playSound('tap');
    if (g.phase === 'bid' && n.phase === 'kitty') {
      setKittyIds(g.kitty.map((c) => c.id));
      if (!tut) {
        const who = n.contract!.seat;
        ctx.say(who === me ? `The contract is yours: ${bidLabel(n.contract!.bid, true)}. No pressure. Well, some.` : `${NAMES[who]} wins the auction with ${bidLabel(n.contract!.bid, true)}.`, 'idle');
      }
    }
    if (g.phase === 'bid' && n.phase === 'bid' && n.handNo !== g.handNo) {
      setKittyIds([]);
      if (!tut) ctx.say('Everyone passed. The cards are thrown in and dealt again. Nobody is surprised.', 'sleep');
    }
    if (n.tricks.length > g.tricks.length) {
      const t = n.tricks[n.tricks.length - 1];
      setHold({ trick: t, gather: false });
      setTimeout(() => setHold((h) => (h && h.trick === t ? { ...h, gather: true } : h)), still ? 700 : 950);
      setTimeout(() => setHold((h) => (h && h.trick === t ? null : h)), still ? 900 : 1250);
    }
    if (n.phase === 'handOver' || n.phase === 'gameOver') onHandEnd(n);
    setGame(n);
  };

  const onHandEnd = (n: FHState) => {
    const h = n.history[n.history.length - 1];
    if (tut) { ctx.emit('hand-over'); return; }
    const us = teamOf(h.contract!.seat) === 0;
    if (h.made && us) playSound('chime');
    if (n.phase === 'gameOver' && !recorded.current) {
      recorded.current = true;
      const won = n.winner === 0;
      const bots = [1, 2, 3].map(() => def.bots!.find((b) => b.id === gameLevel)!);
      const rating = bots.reduce((a, b) => a + b.rating, 0) / bots.length;
      const mine = n.history.filter((x) => x.contract?.seat === me);
      const summary = ctx.record({
        outcome: won ? 'win' : 'loss',
        difficulty: gameLevel, // bot level, for the "Beat <bot>" trophies
        score: n.scores[0],
        opponent: { rating, rd: 60 },
        counters: { gamesPlayed: 1, handsPlayed: n.history.filter((x) => x.contract).length, contractsBid: mine.length, contractsMade: mine.filter((x) => x.made).length },
      });
      setTimeout(() => {
        playSound(won ? 'win' : 'oops');
        ctx.showResult({
          title: won ? 'You and Edmund win' : 'Thistle and the Major win',
          body: won
            ? `${n.scores[0]} to ${n.scores[1]}. Cousin Edmund is almost smiling. It is unsettling.`
            : `${n.scores[0]} to ${n.scores[1]}. The Major will be insufferable at dinner. More than usual.`,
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
    const delay = game.phase === 'bid' ? (still ? 350 : 750) : game.phase === 'play' ? (still ? 300 : 520) : 600;
    const id = setTimeout(() => {
      const g = gameRef.current;
      if (toMove(g) !== seat) return;
      commit(chooseMove(viewFor(g, seat), seat, levelFor(seat), rng), seat);
    }, delay);
    return () => clearTimeout(id);
  }, [game, hold]);

  const start = (lv = level) => {
    recorded.current = false;
    setGameLevel(lv);
    setHold(null);
    setSelected(null);
    setDiscSel([]);
    setNaming(null);
    setHintIds([]);
    setHintBid(null);
    setKittyIds([]);
    setGame(newGame(randomSeed()));
    ctx.say('A fresh deal. Bid boldly, or at least audibly.', 'idle');
  };
  const changeLevel = (lv: FHLevel) => {
    setLevel(lv);
    const g = gameRef.current;
    if ((g.handNo === 0 && g.bids.length === 0 && g.history.length === 0) || g.phase === 'gameOver') start(lv);
    else ctx.say('The new table sits down next game. This lot refuse to leave mid-rubber.', 'idle');
  };

  // ---- my actions ----
  const myHand = useMemo(() => sortForTrump(game.hands[me], trump, game.jokerSuit), [game]);
  const legalMap = useMemo(() => {
    const m = new Map<string, Suit[] | undefined>();
    if (myTurn && game.phase === 'play') for (const p of legalPlays(game)) m.set(p.card.id, p.names);
    return m;
  }, [game, myTurn]);

  const playCard = (id: string, name?: Suit) => {
    if (!myTurn || game.phase !== 'play' || !legalMap.has(id)) return;
    const names = legalMap.get(id);
    if (names && !name) { setNaming(names); setSelected(id); return; }
    setSelected(null);
    setNaming(null);
    setHintIds([]);
    commit(name ? { t: 'play', card: id, name } : { t: 'play', card: id }, me);
    if (tut) ctx.emit('played');
  };

  const tapCard = (id: string) => {
    if (game.phase === 'kitty' && turn === me) {
      setDiscSel((p) => (p.includes(id) ? p.filter((x) => x !== id) : p.length < 3 ? [...p, id] : p));
      playSound('card-flick');
      return;
    }
    if (!myTurn || game.phase !== 'play') return;
    if (!legalMap.has(id)) {
      const led = game.trick.length ? game.tricks.length >= 0 && ledName(game) : null;
      if (led) ctx.say(`You must follow the suit led (${led}) if you can. Remember the bowers count as trumps.`, 'oops');
      else ctx.say('The Joker can only be led naming a suit nobody has led yet, or to the last trick.', 'oops');
      playSound('oops');
      return;
    }
    if (selected === id) playCard(id);
    else { setSelected(id); setNaming(null); playSound('card-flick'); }
  };

  const doBid = (b: string) => {
    if (!myTurn || game.phase !== 'bid') return;
    setHintBid(null);
    commit({ t: 'bid', bid: b }, me);
    if (tut) ctx.emit('bid');
  };
  const doDiscard = () => {
    if (discSel.length !== 3) return;
    commit({ t: 'discard', cards: discSel }, me);
    setDiscSel([]);
    setHintIds([]);
    if (tut) ctx.emit('discarded');
  };
  const doNominate = (s: Suit | null) => commit({ t: 'nominate', suit: s }, me);

  // ---- hint ----
  const hintRef = useRef<() => string | null>(() => null);
  hintRef.current = () => {
    const g = gameRef.current;
    if (tut) ctx.emit('hint');
    if (g.phase === 'handOver') return 'The hand is over. Tap "Next hand" when you feel up to it.';
    if (g.phase === 'gameOver') return 'The game is over. Start another. Time passes regardless.';
    if (sittingOut(g) === me) return 'Your partner is playing misère alone. You sit and watch. Like me, always.';
    if (toMove(g) !== me || hold) return 'Patience. It is not your turn. It rarely is.';
    const v = viewFor(g, me);
    const s = suggest(v, me);
    if (s.move.t === 'bid') { setHintBid(s.move.bid); return bidReason(s.move.bid, s.est); }
    if (s.move.t === 'discard') {
      setDiscSel(s.move.cards);
      setHintIds(s.move.cards);
      const names = s.move.cards.map((id) => shortName(g.hands[me].find((c) => c.id === id)!)).join(', ');
      return bid?.misere ? `Throw ${names}: your highest, most dangerous cards.` : `Throw ${names}. Keep your trumps and aces; short side suits can go, so you can trump them later.`;
    }
    if (s.move.t === 'nominate') return s.move.suit ? `Name ${SUIT_NAMES[s.move.suit]}: the Joker hides among your other ${SUIT_NAMES[s.move.suit].toLowerCase()}.` : 'Keep the Joker free. Un-nominated, it beats every card in no trumps.';
    const m = s.move;
    setHintIds([m.card]);
    setSelected(m.card);
    const c = g.hands[me].find((x) => x.id === m.card)!;
    return playReason(s.reason, c, v, me) + (m.name ? ` Name ${SUIT_NAMES[m.name].toLowerCase()}.` : '');
  };
  useEffect(() => {
    ctx.setHint(() => hintRef.current());
    return () => ctx.setHint(null);
  }, []);

  useEffect(() => {
    ctx.setToolbar(
      <>
        <div data-tut="levels"><Segmented label="Table" options={LEVELS} value={level} onChange={changeLevel} /></div>
        <button class="btn btn--small" onClick={() => start()} disabled={tut}>New game</button>
      </>,
    );
    return () => ctx.setToolbar(null);
  }, [level, tut]);

  // ---- render helpers ----
  const shownTrick = hold ? hold.trick.plays : game.trick;
  const last = game.tricks[game.tricks.length - 1];
  const led = shownTrick.length ? (hold ? hold.trick.ledSuit : ledSuitNow(game)) : null;
  const teamTricks = [game.won[0] + game.won[2], game.won[1] + game.won[3]];
  const contractTeam = game.contract ? teamOf(game.contract.seat) : -1;
  const status = (() => {
    if (game.phase === 'bid') return turn === me ? 'Your bid' : `${NAMES[turn]} is bidding…`;
    if (game.phase === 'kitty') return turn === me ? 'Choose 3 cards to discard' : `${NAMES[turn]} takes the kitty…`;
    if (game.phase === 'nominate') return turn === me ? 'Nominate the Joker?' : `${NAMES[turn]} considers the Joker…`;
    if (game.phase === 'handOver') return 'Hand over';
    if (game.phase === 'gameOver') return 'Game over';
    if (hold) return `${hold.trick.winner === me ? 'You take' : NAMES[hold.trick.winner] + ' takes'} the trick`;
    if (out === me) return 'You sit out: your partner plays misère alone';
    if (turn === me) return game.trick.length ? 'Your turn' : 'Your lead';
    return `${NAMES[turn]} is thinking…`;
  })();

  const lastBidOf = (seat: number) => {
    if (game.passed[seat] && game.phase === 'bid') return 'Pass';
    const b = [...game.bids].reverse().find((x) => x.seat === seat);
    return b ? bidLabel(b.bid) : game.phase === 'bid' ? '' : null;
  };

  return (
    <div class={`fh ${still ? 'fh--still' : ''}`} ref={rootRef}>
      <div class="fh-layout">
        <div class="fh-table" data-tut="table">
          <div class="fh-info" data-tut="info">
            {game.contract && bid ? (
              <>
                <span class={`fh-chip fh-chip--contract ${isRedT(bid.trump) && !bid.misere ? 'is-red' : ''}`}>
                  {bidLabel(game.contract.bid)} · {SHORT[game.contract.seat]}{!bid.misere ? ` need${game.contract.seat === me ? '' : 's'} ${bid.tricks}` : ' to lose all'}
                </span>
                {!bid.misere && <span class="fh-chip">{trump === 'NT' ? 'No trumps' : <>Trumps <b class={isRedT(trump!) ? 'is-red' : ''}>{TRUMP_SYM[trump!]}</b></>}</span>}
                {game.jokerSuit && <span class="fh-chip">Joker = {SUIT_SYMBOL[game.jokerSuit]}</span>}
                <span class="fh-chip" data-tut="tricks">Us {teamTricks[0]} · Them {teamTricks[1]}</span>
              </>
            ) : (
              <span class="fh-chip">Hand {game.handNo + 1} · dealer {SHORT[game.dealer]}</span>
            )}
          </div>
          <div class="fh-score" aria-label="Scores">
            <span>Us <b>{game.scores[0]}</b></span>
            <span>Them <b>{game.scores[1]}</b></span>
          </div>
          {[1, 2, 3].map((p) => (
            <SeatPlate seat={p} game={game} active={turn === p && !hold && (game.phase === 'bid' || game.phase === 'play' || game.phase === 'kitty' || game.phase === 'nominate')} bidLabel={lastBidOf(p)} out={out === p} />
          ))}
          <div class="fh-centre" data-tut="centre" onClick={() => showLast && setShowLast(false)}>
            {led && !showLast && (
              <div class={`fh-led ${isRedT(led) ? 'is-red' : ''}`} aria-label={`Led suit: ${SUIT_NAMES[led]}`}>
                <small>led</small>{SUIT_SYMBOL[led]}
              </div>
            )}
            {(showLast && last ? last.plays : shownTrick).map((p) => (
              <div key={`${game.handNo}-${p.card.id}`} class={`fh-tc fh-tc--${POS[p.seat]} ${showLast ? 'is-review' : ''} ${hold?.gather && !showLast ? `fh-gather--${POS[hold.trick.winner]}` : ''}`}>
                <PlayingCard card={p.card} highlight={showLast ? p.seat === last.winner : hold ? p.seat === hold.trick.winner : false} />
                {p.named && <span class="fh-named">{SUIT_SYMBOL[p.named]}</span>}
              </div>
            ))}
            {showLast && last && <div class="fh-review-label">Last trick: {last.winner === me ? 'you' : SHORT[last.winner]} took it</div>}
          </div>
          {game.phase === 'bid' && turn === me && !hold && (
            <BidPanel legal={legalBids(game)} onBid={doBid} hint={hintBid} noPass={tut} bids={game.bids} passed={game.passed} />
          )}
          {game.phase === 'bid' && turn !== me && <div class="fh-tutanchor" data-tut="bidpanel" />}
          {game.phase === 'nominate' && turn === me && (
            <div class="fh-panel">
              <h3>Nominate the Joker?</h3>
              <p>Name a suit and the Joker becomes its top card. Or keep it free: it wins any trick, but may only be played when you can't follow suit.</p>
              <div class="fh-suitrow">
                {SUITS.map((s) => <button class={`btn fh-suitbtn ${isRedT(s) ? 'is-red' : ''}`} onClick={() => doNominate(s)} aria-label={SUIT_NAMES[s]}>{SUIT_SYMBOL[s]}</button>)}
                <button class="btn btn--primary" onClick={() => doNominate(null)}>Keep it free</button>
              </div>
            </div>
          )}
          {naming && (
            <div class="fh-panel fh-panel--small">
              <h3>Name a suit for the Joker</h3>
              <p>The others must follow it. Only suits not yet led.</p>
              <div class="fh-suitrow">
                {naming.map((s) => <button class={`btn fh-suitbtn ${isRedT(s) ? 'is-red' : ''}`} onClick={() => playCard(selected!, s)} aria-label={SUIT_NAMES[s]}>{SUIT_SYMBOL[s]}</button>)}
                <button class="btn btn--small" onClick={() => { setNaming(null); setSelected(null); }}>Cancel</button>
              </div>
            </div>
          )}
          {(game.phase === 'handOver' || game.phase === 'gameOver') && !hold && <HandOverPanel game={game} onNext={game.phase === 'handOver' ? () => { setKittyIds([]); setGame(nextHand(game)); } : undefined} />}
          <div class={`fh-me ${turn === me && !hold && game.phase !== 'handOver' ? 'is-active' : ''}`}>
            <strong>You</strong>
            {game.phase === 'bid' && lastBidOf(me) && <span class="fh-bidtag">{lastBidOf(me)}</span>}
            {game.contract?.seat === me && <span class="fh-bidtag">{bidLabel(game.contract.bid)}</span>}
            {game.phase === 'play' && <em>{game.won[me]} trick{game.won[me] === 1 ? '' : 's'}</em>}
          </div>
        </div>

        <aside class="fh-side">
          <div class="fh-status" role="status" aria-live="polite">{status}</div>
          <div class="fh-actions">
            {game.phase === 'kitty' && turn === me && (
              <button class="btn btn--primary" disabled={discSel.length !== 3} onClick={doDiscard} data-tut="discard">Discard {discSel.length}/3</button>
            )}
            <button class="btn btn--small" disabled={!last} onClick={() => setShowLast((x) => !x)} data-tut="last" aria-pressed={showLast}>{showLast ? 'Back to table' : 'Last trick'}</button>
            <button class="btn btn--small fh-padbtn" onClick={() => setShowPad(true)} data-tut="pad">Score pad</button>
          </div>
          <ScorePad game={game} class="fh-pad--side" />
        </aside>
      </div>

      <div class={out === me ? 'fh-sitout' : ''}>
        <Hand
          cards={myHand}
          selected={game.phase === 'kitty' ? discSel : selected ? [selected] : []}
          legal={game.phase === 'play' ? new Set(legalMap.keys()) : null}
          dim={game.phase === 'play' && myTurn}
          hints={hintIds}
          received={new Set(game.phase === 'kitty' ? kittyIds : [])}
          onTap={tapCard}
          canDrag={(id) => game.phase === 'play' && myTurn && legalMap.has(id)}
          onDragPlay={(id) => { if (!legalMap.has(id)) return false; playCard(id); return !legalMap.get(id); }}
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
      {contractTeam < 0 && null}
    </div>
  );
}

function ledSuitNow(g: FHState): Suit | null {
  if (!g.trick.length) return null;
  const T = trumpOf(g)!;
  const p = g.trick[0];
  const e = effSuit(p.card, T, g.jokerSuit);
  return e === 'X' ? p.named ?? null : e;
}
function ledName(g: FHState): string | null {
  const s = ledSuitNow(g);
  return s ? SUIT_NAMES[s].toLowerCase() : null;
}

function SeatPlate({ seat, game, active, bidLabel: bl, out }: { seat: number; game: FHState; active: boolean; bidLabel: string | null; out: boolean }) {
  const n = game.hands[seat].length;
  const revealed = game.revealed && game.contract?.seat === seat;
  const partner = seat === 2;
  return (
    <div class={`fh-seat fh-seat--${POS[seat]} ${active ? 'is-active' : ''} ${out ? 'is-out' : ''}`} data-tut={`seat-${POS[seat]}`}>
      {revealed ? (
        <div class="fh-revealed" aria-label="Open misère hand">
          {sortForTrump(game.hands[seat], null, null).map((c) => <span class={c.suit === 'H' || c.suit === 'D' ? 'is-red' : ''}>{shortName(c)}</span>)}
        </div>
      ) : (
        <div class="fh-backs" aria-label={`${n} cards`}>
          {Array.from({ length: n }, (_, i) => (
            <div class="fh-back" style={{ '--i': String(i), '--n': String(n) } as Record<string, string>}><PlayingCard faceUp={false} /></div>
          ))}
        </div>
      )}
      <div class="fh-plate">
        <strong>{NAMES[seat]}</strong>
        <span class="fh-plate__sub">{partner ? 'partner' : 'opponent'}{game.phase === 'play' && !out ? ` · ${game.won[seat]}` : ''}{out ? ' · sits out' : ''}</span>
      </div>
      {bl && <span class={`fh-bubble ${bl === 'Pass' ? 'is-pass' : ''}`}>{bl}</span>}
      {game.contract?.seat === seat && game.phase !== 'bid' && <span class="fh-bubble is-contract">{bidLabel(game.contract.bid)}</span>}
    </div>
  );
}

function BidPanel({ legal, onBid, hint, noPass, bids, passed }: { legal: string[]; onBid: (b: string) => void; hint: string | null; noPass: boolean; bids: { seat: number; bid: string }[]; passed: boolean[] }) {
  const ok = new Set(legal);
  const hi = bids[bids.length - 1];
  return (
    <div class="fh-panel fh-bidpanel" data-tut="bidpanel">
      <div class="fh-bidhead">
        {hi ? <>To beat: <b>{bidLabel(hi.bid)}</b> ({SHORT[hi.seat]})</> : 'Opening bid'}
        {passed.some(Boolean) && <span> · passed: {passed.map((p, i) => (p ? SHORT[i] : null)).filter(Boolean).join(', ')}</span>}
      </div>
      <div class="fh-bidgrid" role="grid" aria-label="Bids">
        <span />
        {BID_TRUMPS.map((t) => <span class={`fh-bidcol ${isRedT(t) ? 'is-red' : ''}`}>{TRUMP_SYM[t]}</span>)}
        {[6, 7, 8, 9, 10].map((n) => (
          <>
            <span class="fh-bidrow">{n}</span>
            {BID_TRUMPS.map((t) => {
              const id = `${n}${t}`;
              const b = ALL_BIDS.find((x) => x.id === id)!;
              return (
                <button
                  class={`fh-bidbtn ${isRedT(t) ? 'is-red' : ''} ${hint === id ? 'is-hint' : ''}`}
                  disabled={!ok.has(id)}
                  onClick={() => onBid(id)}
                  aria-label={`${n} ${TRUMP_NAMES[t]}, ${b.value} points`}
                  data-tut={`bid-${id}`}
                >
                  <b>{n}{t === 'NT' ? <span class="fh-nt">NT</span> : TRUMP_SYM[t]}</b><small>{b.value}</small>
                </button>
              );
            })}
          </>
        ))}
      </div>
      <div class="fh-bidextra">
        <button class={`btn btn--small ${hint === 'MIS' ? 'is-hint' : ''}`} disabled={!ok.has('MIS')} onClick={() => onBid('MIS')} title="Misère: lose every trick, alone. 250. Only after a 7 bid.">Misère <small>250</small></button>
        <button class={`btn btn--small ${hint === 'OPEN' ? 'is-hint' : ''}`} disabled={!ok.has('OPEN')} onClick={() => onBid('OPEN')} title="Open misère: lose every trick with your cards shown. 500.">Open misère <small>500</small></button>
        {!noPass && <button class={`btn btn--small btn--primary ${hint === 'PASS' ? 'is-hint' : ''}`} onClick={() => onBid('PASS')} data-tut="bid-pass">Pass</button>}
      </div>
    </div>
  );
}

function HandOverPanel({ game, onNext }: { game: FHState; onNext?: () => void }) {
  const h = [...game.history].reverse().find((x) => x.contract)!;
  const c = h.contract!;
  const b = parseBid(c.bid);
  const us = teamOf(c.seat) === 0;
  const who = c.seat === 0 ? 'You' : NAMES[c.seat];
  return (
    <div class="fh-over" role="dialog" aria-label="Hand over">
      <h3>{who} bid {bidLabel(c.bid, true)}</h3>
      <p class={h.made === us ? 'fh-good' : 'fh-bad'}>
        {b.misere
          ? h.made ? 'Not a single trick taken. Misère made.' : 'A trick was taken. Misère lost.'
          : h.made ? `Made, with ${h.teamTricks[teamOf(c.seat)]} tricks${h.slam ? ': a slam!' : '.'}` : `Went down: only ${h.teamTricks[teamOf(c.seat)]} tricks.`}
      </p>
      <table>
        <tbody>
          <tr><td>Us</td><td>{h.delta[0] >= 0 ? '+' : ''}{h.delta[0]}</td><td><strong>{game.scores[0]}</strong></td></tr>
          <tr><td>Them</td><td>{h.delta[1] >= 0 ? '+' : ''}{h.delta[1]}</td><td><strong>{game.scores[1]}</strong></td></tr>
        </tbody>
      </table>
      {onNext ? <button class="btn btn--primary" onClick={onNext} data-tut="next">Next hand</button> : <p><strong>{game.winner === 0 ? 'You win the game.' : 'They win the game.'}</strong></p>}
    </div>
  );
}

function ScorePad({ game, class: cls = '' }: { game: FHState; class?: string }) {
  let run: [number, number] = [0, 0];
  const rows = game.history.map((h) => {
    run = [run[0] + h.delta[0], run[1] + h.delta[1]];
    return { h, run };
  });
  return (
    <div class={`fh-pad ${cls}`}>
      <table>
        <thead><tr><th>Bid</th><th>Us</th><th>Them</th></tr></thead>
        <tbody>
          {rows.map(({ h, run: r }) => (
            <tr>
              <td class="fh-pad__bid">{h.contract ? `${bidLabel(h.contract.bid)} ${SHORT[h.contract.seat]}${h.made ? ' ✓' : ' ✗'}` : 'all passed'}</td>
              <td>{h.contract ? r[0] : '–'}</td>
              <td>{h.contract ? r[1] : '–'}</td>
            </tr>
          ))}
          {!rows.length && <tr><td colSpan={3} class="fh-pad__empty">Nothing yet. The pencil waits.</td></tr>}
        </tbody>
        <tfoot><tr><td>Total</td><td>{game.scores[0]}</td><td>{game.scores[1]}</td></tr></tfoot>
      </table>
      <p class="fh-pad__note">Win by reaching 500 on your own bid. −500 loses.</p>
    </div>
  );
}

// re-exported for tests of the UI helpers
export { sortForTrump, partnerOf };
