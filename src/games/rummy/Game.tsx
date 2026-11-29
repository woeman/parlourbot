import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'preact/hooks';
import type { GameContext } from '@/core/context';
import { PlayingCard, CardSlot } from '@/cards/PlayingCard';
import { BotPicker } from '@/cards/BotPicker';
import { sortHand } from '@/cards/deck';
import { useFlip } from '@/cards/motion';
import { useCardDrag } from '@/cards/drag';
import { shortName, type Card } from '@/cards/types';
import { mulberry32, randomSeed } from '@/core/rng';
import { prefersReducedMotion } from '@/core/settings';
import { playSound } from '@/ui/sound';
import { Modal } from '@/ui/Modal';
import { Segmented } from '@/ui/Segmented';
import def from './def';
import { bestArrangement, canLayOff, handValue } from './melds';
import { aceHighFor, apply, check, init, ginDeadwoodAfter, KNOCK_LIMIT, toMove, viewFor, type Move, type Mode, type Opts, type State } from './engine';
import { chooseMove, type Level } from './bot';
import { hintFor, type Hint } from './hints';
import { TUTORIAL_DECK } from './tutorial';
import './style.css';

interface Setup {
  mode: Mode;
  players: number;
  level: Level;
  aceHigh: boolean;
  rummyBonus: boolean;
  scoring: 'penalty' | 'collect';
  length: 'target' | '3' | '5';
  ginTarget: number;
  ginScheme: 'classic' | 'pagat';
  ginBonuses: boolean;
}
const DEFAULT_SETUP: Setup = {
  mode: 'rummy', players: 2, level: 'regular', aceHigh: false, rummyBonus: false, scoring: 'penalty', length: 'target',
  ginTarget: 100, ginScheme: 'classic', ginBonuses: true,
};
type SortMode = 'manual' | 'melds' | 'suit' | 'rank';
interface Saved {
  v: 1;
  setup: Setup;
  game?: State;
  manual: string[];
  sort: SortMode;
  recorded: boolean;
}

const BOT_NAMES: Record<Level, string[]> = {
  beginner: ['Little Edwin', 'Baby Florence', 'Young Percy'],
  regular: ['Aunt Mildred', 'The Vicar', 'Mrs Pruett'],
  sharp: ['The Major', 'Lady Grimsby', 'Dr Vane'],
};

function toOpts(su: Setup): Partial<Opts> {
  return {
    mode: su.mode, players: su.mode === 'gin' ? 2 : su.players, aceHigh: su.aceHigh, rummyBonus: su.rummyBonus, scoring: su.scoring,
    hands: su.mode === 'gin' || su.length === 'target' ? 0 : +su.length, target: su.mode === 'gin' ? su.ginTarget : 100,
    ginScheme: su.ginScheme, ginBonuses: su.ginBonuses,
  };
}
const seatNames = (su: Setup, n: number) => ['You', ...BOT_NAMES[su.level].slice(0, n - 1)];
const pick = <T,>(a: T[]) => a[Math.floor(Math.random() * a.length)];

function describe(su: Setup) {
  if (su.mode === 'gin') return `Gin Rummy to ${su.ginTarget}`;
  const len = su.length === 'target' ? 'to 100' : `${su.length} hands`;
  return `Rummy, ${su.players} players, ${len}`;
}

/** Hand layout: absolute positions for each card, overlapping as needed, two rows on narrow screens. */
function layoutHand(groups: number[], W: number, cardW: number) {
  const n = groups.reduce((a, b) => a + b, 0);
  const cardH = cardW * 1.4;
  const GAP = Math.round(cardW * 0.18);
  const gIdx: number[] = [];
  groups.forEach((g, gi) => { for (let k = 0; k < g; k++) gIdx.push(gi); });
  const rowFit = (idx: number[]) => {
    const k = idx.length;
    let gaps = 0;
    for (let i = 1; i < k; i++) if (gIdx[idx[i]] !== gIdx[idx[i - 1]]) gaps++;
    const step = k <= 1 ? 0 : Math.min(cardW + 6, (W - cardW - gaps * GAP) / (k - 1));
    return { step, gaps };
  };
  const all = Array.from({ length: n }, (_, i) => i);
  let rows = [all];
  if (n > 7 && rowFit(all).step < cardW * 0.48) {
    const half = Math.ceil(n / 2);
    rows = [all.slice(0, half), all.slice(half)];
  }
  const pos: { x: number; y: number }[] = [];
  rows.forEach((row, r) => {
    const { step, gaps } = rowFit(row);
    const width = row.length ? cardW + (row.length - 1) * step + gaps * GAP : 0;
    let x = Math.max(0, (W - width) / 2);
    row.forEach((i, k) => {
      if (k > 0) x += step + (gIdx[i] !== gIdx[row[k - 1]] ? GAP : 0);
      pos[i] = { x, y: r * (cardH * 0.62) };
    });
  });
  const height = cardH + (rows.length - 1) * cardH * 0.62;
  return { pos, height, cardH };
}

export default function Game({ ctx }: { ctx: GameContext }) {
  const tut = ctx.inTutorial;
  const saved = useMemo(() => (tut ? undefined : ctx.restore<Saved>()), []);
  const [setup, setSetup] = useState<Setup>(tut ? { ...DEFAULT_SETUP, level: 'beginner' } : { ...DEFAULT_SETUP, ...saved?.setup });
  const [game, setGame] = useState<State>(() => {
    if (tut) return init(toOpts({ ...DEFAULT_SETUP, level: 'beginner' }), 4242, TUTORIAL_DECK, 1);
    if (saved?.game && saved.game.v === 1) return saved.game;
    return init(toOpts({ ...DEFAULT_SETUP, ...saved?.setup }), randomSeed());
  });
  const [manual, setManual] = useState<string[]>(saved?.manual ?? []);
  const [sortMode, setSortMode] = useState<SortMode>(saved?.sort ?? 'suit');
  const [selected, setSelected] = useState<string[]>([]);
  const [hint, setHintState] = useState<Hint | null>(null);
  const [status, setStatus] = useState<Record<number, string>>({});
  const [fresh, setFresh] = useState<string | null>(null);
  const [showSetup, setShowSetup] = useState(false);
  const [draft, setDraft] = useState<Setup>(setup);
  const [confirmLeave, setConfirmLeave] = useState(false);
  const recorded = useRef(saved?.recorded ?? false);
  const summaryRef = useRef<ReturnType<GameContext['record']> | undefined>(undefined);
  const botRng = useRef(mulberry32(tut ? 99 : randomSeed()));
  const still = prefersReducedMotion();
  const names = seatNames(setup, game.opts.players);
  const n = game.opts.players;
  const ah = aceHighFor(game.opts);
  const me = 0;
  const myTurn = toMove(game) === me;
  const hand = game.hands[me];
  const gameRef = useRef(game);
  gameRef.current = game;

  // ---------- persistence ----------
  const persist = (g: State, extra: Partial<Saved> = {}) => {
    if (tut) return;
    ctx.save({ v: 1, setup, game: g, manual, sort: sortMode, recorded: recorded.current, ...extra } satisfies Saved);
  };
  useEffect(() => persist(game), [manual, sortMode]);

  // ---------- recording the finished game (exactly once) ----------
  useEffect(() => {
    if (!game.final || recorded.current || tut) return;
    recorded.current = true;
    const f = game.final;
    const outcome = f.winners.includes(me) ? (f.winners.length > 1 ? 'draw' : 'win') : 'loss';
    const rating = def.bots!.find((b) => b.id === setup.level)!.rating;
    summaryRef.current = ctx.record({
      outcome, difficulty: `${game.opts.mode}-${setup.level}`, opponent: { rating, rd: 60 },
      score: game.opts.mode === 'gin' ? f.totals[me] : undefined,
      counters: { handsPlayed: game.handsPlayed, handsWon: game.handsWon[me], ...(game.opts.mode === 'gin' ? { gins: game.gins[me] } : {}) },
    });
    persist(game, { recorded: true });
  }, [game.final]);

  // ---------- hand order ----------
  const { order, groups } = useMemo(() => {
    const ids = hand.map((c) => c.id);
    const byId = new Map(hand.map((c) => [c.id, c]));
    if (sortMode === 'melds') {
      const arr = bestArrangement(hand, ah);
      const melds = arr.melds.slice().sort((a, b) => b.length - a.length);
      const dead = sortHand(arr.deadwood, { aceHigh: ah });
      const o = [...melds.flat(), ...dead].map((c) => c.id);
      return { order: o, groups: [...melds.map((m) => m.length), ...(dead.length ? [dead.length] : [])] };
    }
    if (sortMode === 'suit') return { order: sortHand(hand, { aceHigh: ah }).map((c) => c.id), groups: [hand.length] };
    if (sortMode === 'rank') {
      const rv = (c: Card) => (ah && c.rank === 1 ? 14 : c.rank);
      return { order: hand.slice().sort((a, b) => rv(a) - rv(b) || a.suit.localeCompare(b.suit)).map((c) => c.id), groups: [hand.length] };
    }
    const kept = manual.filter((id) => byId.has(id));
    return { order: [...kept, ...ids.filter((id) => !kept.includes(id))], groups: [hand.length] };
  }, [hand, sortMode, manual, ah]);
  const cardById = useMemo(() => new Map(hand.map((c) => [c.id, c])), [hand]);

  // drop selections of cards that left the hand
  useEffect(() => setSelected((s) => s.filter((id) => cardById.has(id))), [cardById]);

  // ---------- commit a move ----------
  const commit = (m: Move, seat: number) => {
    const g = gameRef.current;
    const err = check(g, m);
    if (err) {
      if (seat === me) tut ? ctx.emit('__tutorial-hint', err) : ctx.say(err, 'oops');
      return false;
    }
    const next = apply(g, m);
    setGame(next);
    gameRef.current = next;
    setHintState(null);
    persist(next);
    // sounds and table talk
    const who = names[seat];
    const st: Record<number, string> = {};
    if (m.t === 'draw') {
      playSound('card-flick');
      const c = g.discard[g.discard.length - 1];
      st[seat] = m.from === 'discard' ? `took the ${shortName(c)}` : 'drew from the stock';
      if (seat === me) setFresh(next.hands[me][next.hands[me].length - 1]?.id ?? null);
    } else if (m.t === 'pass') st[seat] = 'passed';
    else if (m.t === 'meld') { playSound('chime'); st[seat] = 'laid down a meld'; }
    else if (m.t === 'layoff') { playSound('card-slide'); st[seat] = 'laid off a card'; }
    else if (m.t === 'discard') { playSound('card-deal'); st[seat] = `threw the ${shortName(next.discard[next.discard.length - 1])}`; }
    else if (m.t === 'knock') { playSound('chime'); st[seat] = 'knocked'; }
    if (m.t !== 'next') setStatus((o) => ({ ...o, ...st }));
    if (m.t === 'next') { setStatus({}); setSelected([]); setFresh(null); playSound('card-shuffle'); }
    if (next.phase === 'handEnd' && g.phase !== 'handEnd') announce(next);
    return true;
  };

  const announce = (s: State) => {
    const r = s.last!;
    const mine = r.winner === me;
    setTimeout(() => playSound(mine ? 'win' : r.winner < 0 ? 'flip' : 'oops'), 200);
    if (tut) { if (mine) ctx.emit('handwon'); return; }
    let line: string;
    if (r.kind === 'void') line = 'The stock is spent and so is the hand. No score. Very modern.';
    else if (r.kind === 'gin') line = mine ? pick(['Gin. Not the drink, sadly. Well played.', 'Gin! Every card in a meld. I almost smiled.']) : `${names[r.winner]} went gin. The house always wins. Eventually.`;
    else if (r.undercut) line = mine ? 'Undercut! You had less deadwood than the knocker. Delicious.' : `Undercut. ${names[r.winner]} had less deadwood than you. Knock lower next time.`;
    else if (r.kind === 'knock') line = mine ? pick(['You knocked and won. Brisk, decisive, faintly smug. Good.', 'A clean knock. The deadwood is theirs to mourn.']) : `${names[r.winner]} knocked. Your deadwood counts against you. As it does for us all.`;
    else if (mine) line = r.rummy ? 'Rummy! Out in one go. Double points. Do not let it go to your head.' : pick(['You went out. A rare triumph in this house.', 'Out! The others count their sorrows.', 'Hand won. I shall note it in the ledger of small mercies.']);
    else line = pick([`${names[r.winner]} went out. Count your cards and weep quietly.`, `${names[r.winner]} wins the hand. These things happen. Mostly to us.`]);
    ctx.say(line, mine ? 'cheer' : 'oops', { important: s.opts.mode === 'gin' && r.kind !== 'knock' });
  };

  // ---------- bots ----------
  useEffect(() => {
    if (game.final || game.phase === 'handEnd') return;
    const seat = toMove(game);
    if (seat <= 0) return;
    const delay = (still ? 300 : 650) + (game.phase === 'play' ? 150 : 0);
    const id = setTimeout(() => {
      const g = gameRef.current;
      if (toMove(g) !== seat) return;
      const m = chooseMove(viewFor(g, seat), seat, setup.level, botRng.current);
      commit(m, seat);
    }, delay);
    return () => clearTimeout(id);
  }, [game]);

  // ---------- hints ----------
  useEffect(() => {
    ctx.setHint(() => {
      if (tut) ctx.emit('hint');
      const g = gameRef.current;
      if (g.phase === 'handEnd') return g.final ? 'The game is over. Tap the button to see how it went. Brace yourself.' : 'Tap Next hand to deal again. Shuffling is the best part. It is all downhill from there.';
      if (toMove(g) !== me) return `It is ${names[g.turn]}'s turn. We wait. Waiting is my speciality.`;
      const h = hintFor(viewFor(g, me), me);
      setHintState(h);
      if (h?.cards.length && g.phase === 'play') setSelected(h.cards);
      return h?.text ?? null;
    });
    return () => ctx.setHint(null);
  }, [names.join(), tut]);

  // ---------- toolbar ----------
  useEffect(() => {
    ctx.setToolbar(
      <div class="rummy-bar">
        <span class="rummy-bar__what">{describe(setup)} · vs {def.bots!.find((b) => b.id === setup.level)!.name}{n > 2 ? ' & co.' : ''}</span>
        <button class="btn btn--small" data-tut="newgame" onClick={() => { setDraft(setup); setShowSetup(true); }}>New game</button>
      </div>,
    );
  }, [setup, n]);

  // ---------- new game ----------
  const inProgress = !game.final && (game.handsPlayed > 0 || game.turns > 2);
  const startNew = (su: Setup, forfeit: boolean) => {
    if (forfeit && !recorded.current && !tut) {
      const rating = def.bots!.find((b) => b.id === setup.level)!.rating;
      ctx.record({ outcome: 'abandon', difficulty: `${game.opts.mode}-${setup.level}`, opponent: { rating, rd: 60 }, counters: { handsPlayed: game.handsPlayed, handsWon: game.handsWon[me] } });
    }
    const g = init(toOpts(su), randomSeed());
    recorded.current = false;
    summaryRef.current = undefined;
    setSetup(su);
    setGame(g);
    gameRef.current = g;
    setSelected([]);
    setStatus({});
    setHintState(null);
    setFresh(null);
    if (!tut) ctx.save({ v: 1, setup: su, game: g, manual, sort: sortMode, recorded: false } satisfies Saved);
    ctx.say(su.mode === 'gin' ? 'Gin Rummy. Knock with 10 or less. Or hold out for gin, like a fool. Or a genius.' : pick(['Fresh cards. Same old table. Draw, meld, discard.', 'A new deal. Hope, briefly, springs.']), 'wave');
  };

  const showFinal = () => {
    const f = game.final!;
    const won = f.winners.includes(me) && f.winners.length === 1;
    const lines = f.totals.map((t, i) => `${names[i]}: ${t}`).join(' · ');
    const penalty = game.opts.mode === 'rummy' && game.opts.scoring === 'penalty';
    ctx.showResult({
      title: won ? 'You win the game' : f.winners.includes(me) ? 'A shared victory' : `${names[f.winners[0]]} wins`,
      body: `${lines}.${penalty ? ' Lowest score wins.' : ''} ${won ? 'I shall have the bunting brought down from the attic. It is damp.' : 'Defeat, like rain, falls on us all.'}`,
      summary: summaryRef.current,
      pose: won ? 'cheer' : 'oops',
      actions: [{ label: 'Close', onClick: () => {} }, { label: 'Play again', primary: true, onClick: () => startNew(setup, false) }],
    });
  };

  // ---------- human actions ----------
  const tell = (text: string) => (tut ? ctx.emit('__tutorial-hint', text) : ctx.say(text, 'point'));
  const tutBlock = (m: Move): string | null => {
    if (!tut || game.handNo > 1) return null;
    if (game.turns === 0) {
      if (m.t === 'draw' && m.from === 'stock') return 'Not the stock this time. Tap the discard pile: the 7 of hearts is waiting.';
      if (m.t === 'discard' && game.melds.length < 2) return 'Make both melds first: the run of hearts and the three nines.';
      if (m.t === 'discard' && m.id !== 'KC') return 'Throw the King of Clubs. It is lonely and worth 10 points against you.';
    }
    return null;
  };
  const act = (m: Move, ev?: string) => {
    if (!myTurn && m.t !== 'next') return;
    const b = tutBlock(m);
    if (b) { tell(b); playSound('oops'); return; }
    if (commit(m, me)) {
      setSelected([]);
      if (ev) ctx.emit(ev);
    } else playSound('oops');
  };
  const onStock = () => {
    if (!myTurn) return;
    if (game.phase === 'offer') { tell('On the first turn you may only take the face-up card, or Pass.'); return; }
    if (game.phase !== 'draw') { tell(game.opts.mode === 'gin' ? 'You have drawn already. Now discard one card.' : 'You have drawn already. Meld if you can, then discard one card.'); return; }
    act({ t: 'draw', from: 'stock' }, 'draw-stock');
  };
  const onPile = () => {
    if (!myTurn) return;
    if (game.phase === 'play') {
      if (selected.length === 1) return onDiscard();
      tell('Select one card from your hand, then tap Discard.');
      return;
    }
    act({ t: 'draw', from: 'discard' }, 'draw-discard');
  };
  const onDiscard = () => {
    if (selected.length !== 1) { tell('Select exactly one card to discard.'); return; }
    act({ t: 'discard', id: selected[0] }, 'discard');
  };
  const onKnock = () => {
    if (selected.length !== 1) { tell('Select the card to discard as you knock.'); return; }
    act({ t: 'knock', id: selected[0] }, 'knock');
  };
  const onMeld = () => {
    if (selected.length < 3) { tell('A meld needs at least three cards. Select them first.'); return; }
    act({ t: 'meld', ids: selected }, 'meld');
  };
  const onMeldTap = (id: number) => {
    if (!myTurn || game.phase !== 'play') return;
    if (selected.length !== 1) { tell('Select one card from your hand, then tap the meld it fits.'); return; }
    act({ t: 'layoff', id: selected[0], meld: id }, 'layoff');
  };
  const toggle = (id: string) => {
    playSound('card-flick');
    setSelected((s) => (s.includes(id) ? s.filter((x) => x !== id) : [...s, id]));
    if (tut) ctx.emit('select');
  };

  // ---------- sizing ----------
  const handRef = useRef<HTMLDivElement>(null);
  const [W, setW] = useState(360);
  useLayoutEffect(() => {
    const measure = () => handRef.current && setW(handRef.current.clientWidth);
    measure();
    window.addEventListener('resize', measure);
    return () => window.removeEventListener('resize', measure);
  }, []);
  const cardW = Math.round(Math.max(54, Math.min(92, W / 6.3)));

  // ---------- drag to rearrange (shared card drag + FLIP glide) ----------
  const flip = useFlip(handRef);
  const layout = layoutHand(sortMode !== 'melds' ? [order.length] : groups, W, cardW);
  const slotFor = (px: number, py: number) => {
    let best = 0;
    let bd = Infinity;
    const base = layoutHand([order.length], W, cardW);
    base.pos.forEach((p, i) => {
      const d = Math.hypot(p.x + cardW / 2 - px, (p.y + base.cardH / 2 - py) * 1.6);
      if (d < bd) { bd = d; best = i; }
    });
    return best;
  };
  const drag = useCardDrag<null>(handRef, flip, {
    pick: (el) => {
      const id = el.getAttribute('data-flip-id');
      return id && cardById.has(id) ? { ids: [id], data: null } : null;
    },
    drop: (ids, _d, rect) => {
      const r = handRef.current!.getBoundingClientRect();
      const to = slotFor(rect.left + rect.width / 2 - r.left, rect.top + rect.height / 2 - r.top);
      const o = order.filter((x) => x !== ids[0]);
      o.splice(to, 0, ids[0]);
      setManual(o);
      setSortMode('manual');
      playSound('card-slide');
      if (tut) ctx.emit('drag');
      return true;
    },
  });
  const onCardClick = (id: string) => {
    if (drag.justDragged()) return;
    toggle(id);
  };

  // ---------- derived UI facts ----------
  const selCards = selected.map((id) => cardById.get(id)).filter(Boolean) as Card[];
  const layoffTargets = game.phase === 'play' && myTurn && selCards.length === 1 ? game.melds.filter((m) => canLayOff(selCards[0], m.cards, ah)).map((m) => m.id) : [];
  const dw = useMemo(() => {
    if (game.opts.mode === 'gin' && hand.length === 11) {
      let best = Infinity;
      for (const c of hand) if (c.id !== game.taken) best = Math.min(best, ginDeadwoodAfter(hand, c.id).value);
      return { value: best, after: true };
    }
    return { value: bestArrangement(hand, ah).value, after: false };
  }, [hand, ah, game.taken]);
  const meldIds = useMemo(() => new Set(bestArrangement(hand, ah).melds.flat().map((c) => c.id)), [hand, ah]);
  const dealing = game.turns === 0 && game.phase !== 'play' && !fresh && game.phase !== 'handEnd';
  const top = game.discard[game.discard.length - 1];
  const under = game.discard[game.discard.length - 2];
  const canKnock = game.opts.mode === 'gin' && myTurn && game.phase === 'play' && selected.length === 1 && !check(game, { t: 'knock', id: selected[0] });

  const prompt = (() => {
    if (game.phase === 'handEnd') return '';
    if (!myTurn) return `${names[game.turn]} is ${game.phase === 'play' ? 'deciding' : 'drawing'}…`;
    if (game.phase === 'offer') return 'First turn: take the face-up card, or Pass.';
    if (game.phase === 'draw') return game.stockOnly ? 'Draw from the stock (tap the face-down pile).' : 'Draw: tap the stock or the discard pile.';
    if (game.opts.mode === 'gin') return dw.value <= KNOCK_LIMIT ? 'Discard a card, or Knock (10 or less deadwood).' : 'Discard: select one card, then tap Discard.';
    return 'Meld or lay off if you can, then discard one card.';
  })();
  const step = game.phase === 'draw' || game.phase === 'offer' ? 0 : 1;

  const scoreLabel = (i: number) => `${game.scores[i]}`;
  const ScoreTag = ({ i }: { i: number }) => <span class="rummy-score" title="Score">{scoreLabel(i)}</span>;

  return (
    <div class={`rummy ${still ? 'rummy--still' : ''}`} style={`--card-w: ${cardW}px`}>
      {/* opponents */}
      <div class="rummy-opps" data-tut="opponents">
        {Array.from({ length: n - 1 }, (_, k) => k + 1).map((seat) => (
          <div class={`rummy-opp ${game.turn === seat && game.phase !== 'handEnd' ? 'is-turn' : ''}`}>
            <div class="rummy-opp__name"><span class="rummy-opp__nm">{names[seat]}</span><ScoreTag i={seat} /></div>
            <div class="rummy-opp__fan" aria-label={`${game.hands[seat].length} cards`}>
              {game.hands[seat].map((_, k) => <span class="rummy-opp__back" style={{ left: `${k * Math.min(9, 70 / Math.max(1, game.hands[seat].length))}px` }} />)}
              <span class="rummy-opp__count">{game.hands[seat].length}</span>
            </div>
            <div class="rummy-opp__status">{status[seat] ?? ' '}</div>
          </div>
        ))}
      </div>

      <div class={`rummy-mid ${game.opts.mode === 'gin' ? 'rummy-mid--gin' : ''}`}>
      {/* centre: stock and discard */}
      <div class="rummy-centre">
        <div class="rummy-pile" data-tut="stock">
          {game.stock.length ? (
            <PlayingCard faceUp={false} onClick={onStock} highlight={hint?.pile === 'stock' || (myTurn && game.phase === 'draw' && !tut)} data-pile="stock" />
          ) : <CardSlot label="" onClick={onStock} />}
          <span class="rummy-pile__label">Stock · {game.stock.length}</span>
        </div>
        <div class="rummy-pile rummy-pile--discard" data-tut="discard">
          {under && <PlayingCard card={under} class="rummy-pile__under" />}
          {top ? (
            <PlayingCard key={top.id} card={top} class="rummy-pile__top" onClick={onPile}
              highlight={hint?.pile === 'discard' || (myTurn && (game.phase === 'draw' || game.phase === 'offer') && !game.stockOnly && !!top && (!tut || game.turns === 0))} />
          ) : <CardSlot label="" onClick={onPile} />}
          <span class="rummy-pile__label">Discards</span>
        </div>
        {game.opts.mode === 'gin' && game.phase === 'offer' && myTurn && (
          <button class="btn btn--small rummy-pass" onClick={() => act({ t: 'pass' }, 'pass')}>Pass</button>
        )}
      </div>

      {/* table melds */}
      {game.opts.mode === 'rummy' && (
        <div class="rummy-table" data-tut="table">
          {game.melds.length === 0 && <span class="rummy-table__empty">Melds go here. The table is bare, like the larder.</span>}
          {game.melds.map((m) => {
            const target = layoffTargets.includes(m.id) || hint?.meld === m.id;
            return (
              <button type="button" class={`rummy-meld ${target ? 'is-target' : ''} rummy-meld--s${m.owner}`} onClick={() => onMeldTap(m.id)}
                aria-label={`${m.kind} ${m.cards.map(shortName).join(' ')}${target ? ', tap to lay off here' : ''}`}>
                {m.cards.map((c) => <PlayingCard card={c} index="large" />)}
                <span class="rummy-meld__owner">{m.owner === me ? 'yours' : names[m.owner]}</span>
              </button>
            );
          })}
        </div>
      )}

      </div>

      {/* prompt and actions */}
      <div class="rummy-prompt" data-tut="prompt" aria-live="polite">
        {game.phase !== 'handEnd' && myTurn && (
          <ol class="rummy-steps" aria-hidden="true">
            <li class={step === 0 ? 'is-on' : 'is-done'}>Draw</li>
            {game.opts.mode === 'rummy' && <li class={step === 1 ? 'is-on' : ''}>Meld</li>}
            <li class={step === 1 ? 'is-on' : ''}>{game.opts.mode === 'gin' ? 'Discard or knock' : 'Discard'}</li>
          </ol>
        )}
        <span class="rummy-prompt__text">{prompt}</span>
      </div>

      <div class="rummy-actions">
        {game.opts.mode === 'rummy' && (
          <button class="btn btn--small" data-tut="meld-btn" disabled={!myTurn || game.phase !== 'play' || selected.length < 3} onClick={onMeld}>Meld</button>
        )}
        <button class="btn btn--small btn--primary" data-tut="discard-btn" disabled={!myTurn || game.phase !== 'play' || selected.length !== 1} onClick={onDiscard}>Discard</button>
        {game.opts.mode === 'gin' && (
          <button class="btn btn--small" data-tut="knock-btn" disabled={!canKnock} onClick={onKnock}>Knock</button>
        )}
        <span class="rummy-actions__spacer" />
        {sortMode === 'melds' ? (
          <button class="btn btn--small btn--ghost" data-tut="sort" onClick={() => setSortMode('suit')}>Sort by suit</button>
        ) : (
          <button class="btn btn--small btn--ghost" data-tut="sort" onClick={() => { setSortMode('melds'); if (tut) ctx.emit('sort'); }}>Group melds</button>
        )}
      </div>

      {/* your hand */}
      <div class="rummy-me">
        <span class="rummy-me__name">You <ScoreTag i={me} /></span>
        <span class="rummy-dw" data-tut="deadwood" title="Points in cards not in a meld">
          {game.opts.mode === 'gin' ? 'Deadwood' : 'Unmatched'}{dw.after ? ' (best discard)' : ''}: <strong>{dw.value}</strong>
        </span>
      </div>
      <div class="rummy-hand" ref={handRef} data-tut="hand" style={{ height: `${Math.round(layout.height + cardW * 0.2)}px` }} onPointerDown={drag.onPointerDown}>
        {order.map((id, i) => {
          const c = cardById.get(id);
          if (!c) return null;
          const p = layout.pos[i];
          return (
            <div key={id} class={`rummy-hand__slot ${fresh === id ? 'is-new' : ''} ${sortMode === 'melds' && meldIds.has(id) ? 'is-meld' : ''} ${dealing ? 'is-deal' : ''} ${id === game.taken && game.phase === 'play' ? 'is-taken' : ''}`}
              style={`left: ${Math.round(p.x)}px; top: ${Math.round(p.y + cardW * 0.18)}px; --d: ${i * 45}ms`}
              data-tut={tut ? `card-${id}` : undefined}>
              <PlayingCard card={c} index={cardW < 76 ? 'large' : 'classic'} style={`z-index: ${i + 1}`} onClick={() => onCardClick(id)} selected={selected.includes(id)}
                highlight={hint?.cards.includes(id) && !selected.includes(id)} label={id === game.taken && game.phase === 'play' ? `${shortName(c)}, just taken: keep it this turn` : undefined} />
            </div>
          );
        })}
      </div>

      {game.phase === 'handEnd' && game.last && (
        <HandEnd s={game} names={names} onNext={() => (game.final ? showFinal() : commit({ t: 'next' }, me))} />
      )}

      {showSetup && (
        <Modal onClose={() => setShowSetup(false)} label="New game">
          <SetupForm draft={draft} setDraft={setDraft} />
          <div class="modal__actions">
            <button class="btn" onClick={() => setShowSetup(false)}>Cancel</button>
            <button class="btn btn--primary" onClick={() => { setShowSetup(false); if (inProgress && !tut) setConfirmLeave(true); else startNew(draft, false); }}>Deal</button>
          </div>
        </Modal>
      )}
      {confirmLeave && (
        <Modal onClose={() => setConfirmLeave(false)} label="Leave this game?">
          <h2>Leave this game?</h2>
          <p class="center">The game in progress will count as a loss. Podrick will pretend not to notice.</p>
          <div class="modal__actions">
            <button class="btn" onClick={() => setConfirmLeave(false)}>Keep playing</button>
            <button class="btn btn--primary" onClick={() => { setConfirmLeave(false); startNew(draft, true); }}>Deal anyway</button>
          </div>
        </Modal>
      )}
    </div>
  );
}

function SetupForm({ draft, setDraft }: { draft: Setup; setDraft: (s: Setup) => void }) {
  const up = (p: Partial<Setup>) => setDraft({ ...draft, ...p });
  const yesNo = [{ id: 'no', label: 'Off' }, { id: 'yes', label: 'On' }] as const;
  return (
    <div class="rummy-setup">
      <h2>New game</h2>
      <label class="rummy-setup__row"><span>Game</span>
        <Segmented options={[{ id: 'rummy', label: 'Rummy' }, { id: 'gin', label: 'Gin Rummy' }]} value={draft.mode} onChange={(v) => up({ mode: v as Mode })} label="Game" />
      </label>
      <p class="rummy-setup__note">{draft.mode === 'gin'
        ? 'Two players, ten cards. Knock with 10 or less deadwood, or go gin with none.'
        : 'Make sets and runs. First to empty their hand wins the hand.'}</p>
      <div class="rummy-setup__row"><span>Opponent</span></div>
      <BotPicker bots={def.bots!} value={draft.level} onChange={(id) => up({ level: id as Level })} />
      {draft.mode === 'rummy' ? (
        <>
          <label class="rummy-setup__row"><span>Players</span>
            <Segmented options={[{ id: '2', label: '2' }, { id: '3', label: '3' }, { id: '4', label: '4' }]} value={String(draft.players)} onChange={(v) => up({ players: +v })} label="Players" />
          </label>
          <label class="rummy-setup__row"><span>Length</span>
            <Segmented options={[{ id: 'target', label: 'To 100' }, { id: '5', label: '5 hands' }, { id: '3', label: '3 hands' }]} value={draft.length} onChange={(v) => up({ length: v as Setup['length'] })} label="Length" />
          </label>
          <label class="rummy-setup__row"><span>Scoring</span>
            <Segmented options={[{ id: 'penalty', label: 'Penalty' }, { id: 'collect', label: 'Winner takes' }]} value={draft.scoring} onChange={(v) => up({ scoring: v as Setup['scoring'] })} label="Scoring" />
          </label>
          <p class="rummy-setup__note">{draft.scoring === 'penalty' ? 'Losers score the cards left in hand. Lowest total wins.' : 'The winner scores everyone else’s cards. Highest total wins.'}</p>
          <label class="rummy-setup__row"><span>Aces</span>
            <Segmented options={[{ id: 'low', label: 'Low only' }, { id: 'both', label: 'High or low' }]} value={draft.aceHigh ? 'both' : 'low'} onChange={(v) => up({ aceHigh: v === 'both' })} label="Aces" />
          </label>
          <label class="rummy-setup__row"><span>Rummy bonus</span>
            <Segmented options={yesNo.slice()} value={draft.rummyBonus ? 'yes' : 'no'} onChange={(v) => up({ rummyBonus: v === 'yes' })} label="Rummy bonus" />
          </label>
          <p class="rummy-setup__note">Rummy bonus: going out all in one turn doubles the hand.</p>
        </>
      ) : (
        <>
          <label class="rummy-setup__row"><span>Play to</span>
            <Segmented options={[{ id: '100', label: '100' }, { id: '50', label: '50 (quick)' }]} value={String(draft.ginTarget)} onChange={(v) => up({ ginTarget: +v })} label="Target" />
          </label>
          <label class="rummy-setup__row"><span>Bonuses</span>
            <Segmented options={[{ id: 'classic', label: '25 / 25' }, { id: 'pagat', label: '20 / 10' }]} value={draft.ginScheme} onChange={(v) => up({ ginScheme: v as Setup['ginScheme'] })} label="Bonuses" />
          </label>
          <p class="rummy-setup__note">Gin bonus / undercut bonus. 25/25 is the usual American count; 20/10 is pagat.com's.</p>
          <label class="rummy-setup__row"><span>Game &amp; box bonus</span>
            <Segmented options={yesNo.slice()} value={draft.ginBonuses ? 'yes' : 'no'} onChange={(v) => up({ ginBonuses: v === 'yes' })} label="Game and box bonuses" />
          </label>
        </>
      )}
    </div>
  );
}

function Group({ label, children }: { label: string; children: preact.ComponentChildren }) {
  return (
    <div class="rummy-end__group">
      <span class="rummy-end__tag">{label}</span>
      <div class="rummy-end__groupcards">{children}</div>
    </div>
  );
}

function Mini({ cards, lay }: { cards: Card[]; lay?: string[] }) {
  return (
    <span class="rummy-mini">
      {cards.map((c) => <PlayingCard card={c} index="large" highlight={lay?.includes(c.id)} />)}
    </span>
  );
}

function HandEnd({ s, names, onNext }: { s: State; names: string[]; onNext: () => void }) {
  const r = s.last!;
  const n = s.opts.players;
  let title: string;
  if (r.kind === 'void') title = 'No score this hand';
  else if (r.kind === 'gin') title = r.winner === 0 ? 'Gin! You win the hand' : `${names[r.winner]} goes gin`;
  else if (r.kind === 'knock') title = r.undercut ? (r.winner === 0 ? 'Undercut! You win the hand' : `Undercut by ${names[r.winner]}`) : r.winner === 0 ? 'You knock and win the hand' : `${names[r.winner]} knocks and wins`;
  else title = r.winner === 0 ? `You went out${r.rummy ? ': Rummy! Doubled' : ''}` : `${names[r.winner]} went out${r.rummy ? ': Rummy! Doubled' : ''}`;
  const ah = aceHighFor(s.opts);
  return (
    <Modal label={title}>
      <div class="rummy-end__panel">
        <h2>{title}</h2>
        {r.reason && <p class="rummy-end__reason">{r.reason}</p>}
        {s.opts.mode === 'gin' && r.knocker != null && r.kind !== 'void' ? (
          <div class="rummy-end__gin">
            {[r.knocker, 1 - r.knocker].map((seat) => {
              const knocker = seat === r.knocker;
              const melds = knocker ? r.knockMelds! : r.defMelds!;
              const dead = knocker ? r.knockDeadwood! : r.defDeadwood!;
              return (
                <div class="rummy-end__seat">
                  <div class="rummy-end__who"><strong>{names[seat]}</strong> {knocker ? (r.kind === 'gin' ? '(gin)' : '(knocked)') : ''}</div>
                  <div class="rummy-end__cards">
                    {melds.length > 0 && <Group label="Melds">{melds.map((m) => <Mini cards={m} />)}</Group>}
                    {!knocker && r.layoffs!.length > 0 && <Group label="Laid off"><Mini cards={r.layoffs!} lay={r.layoffs!.map((c) => c.id)} /></Group>}
                    <Group label={`Deadwood ${handValue(dead)}`}>{dead.length ? <Mini cards={dead} /> : <span class="rummy-end__none">none</span>}</Group>
                  </div>
                  <div class="rummy-end__pts">+{r.points[seat]} · total {s.scores[seat]}</div>
                </div>
              );
            })}
          </div>
        ) : (
          <div class="rummy-end__rows">
            {Array.from({ length: n }, (_, i) => (
              <div class="rummy-end__seat">
                <div class="rummy-end__who"><strong>{names[i]}</strong>{i === r.winner ? ' (out)' : ''}</div>
                <div class="rummy-end__cards">
                  <Group label={`Cards left: ${handValue(r.hands[i])} points`}>
                    {r.hands[i].length ? <Mini cards={sortHand(r.hands[i], { aceHigh: ah })} /> : <span class="rummy-end__none">none, the lucky soul</span>}
                  </Group>
                </div>
                <div class="rummy-end__pts">{r.kind === 'void' ? '' : s.opts.scoring === 'penalty' ? `+${r.points[i]} penalty` : `+${r.points[i]}`} · total {s.scores[i]}</div>
              </div>
            ))}
          </div>
        )}
        {s.final && s.final.bonus && s.opts.ginBonuses && (
          <p class="rummy-end__reason">Bonuses: {s.final.bonus.map((b, i) => `${names[i]} game ${b.game}, boxes ${b.box}`).join('; ')}. Final: {s.final.totals.join(' to ')}.</p>
        )}
        <div class="rummy-end__actions">
          <button class="btn btn--primary" data-tut="next-hand" onClick={onNext}>{s.final ? 'See the result' : 'Next hand'}</button>
        </div>
      </div>
    </Modal>
  );
}
