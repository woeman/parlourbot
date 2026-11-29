import { useEffect, useMemo, useRef, useState } from 'preact/hooks';
import type { GameContext } from '@/core/context';
import { randomSeed } from '@/core/rng';
import { prefersReducedMotion } from '@/core/settings';
import { playSound } from '@/ui/sound';
import { Segmented } from '@/ui/Segmented';
import { Modal } from '@/ui/Modal';
import { PlayingCard } from '@/cards/PlayingCard';
import { makeCard } from '@/cards/deck';
import type { Card, Rank, Suit } from '@/cards/types';
import {
  apply, canDouble, canSplit, canSurrender, cardValue, handValue, isBlackjack, legalActions, newState, roundNet, shoeLeft,
  IllegalAction, type BJAction, type BJRules, type BJState,
} from './engine';
import { bestMove, explain, MOVE_NAME, type Move } from './strategy';
import { Chip, ChipStack, fmtChips } from './Chip';
import { podLine } from './voice';
import './style.css';

type Coach = 'learner' | 'normal' | 'silent';
interface Saved {
  v: 1;
  state: BJState;
  coach: Coach;
  bet: number;
}

const START_BANKROLL = 1000;
const DENOMS = [5, 25, 100, 500];
const STEP_MS = 300;

/** The rigged shoe for the lesson: a double on 11, then a pair of eights to split. */
const TUT_ORDER = '5S 6H 6C TD 9S 8D 8S 7H 8C 9D TC 2H 9H TS';
/** what the lesson lets the player press, in order */
const TUT_SEQ = ['chip25', 'deal', 'double', 'deal', 'split', 'stand', 'hit', 'stand'];
const RK: Record<string, Rank> = { A: 1, T: 10, J: 11, Q: 12, K: 13 };
const tutCards = (): Card[] => TUT_ORDER.split(' ').map((s) => makeCard((RK[s[0]] ?? Number(s[0])) as Rank, s[1] as Suit));

const MOVE_OF: Partial<Record<BJAction['type'], Move>> = { hit: 'H', stand: 'S', double: 'D', split: 'P', surrender: 'R' };

export default function Game({ ctx }: { ctx: GameContext }) {
  const tut = ctx.inTutorial;
  const saved = useMemo(() => (tut ? undefined : ctx.restore<Saved>()), []);
  const [st, setSt] = useState<BJState>(() => {
    if (tut) {
      return newState({ seed: 5, rigged: tutCards() });
    }
    return saved?.v === 1 && saved.state?.v === 1 ? saved.state : newState({ seed: randomSeed(), bankroll: START_BANKROLL });
  });
  const [coach, setCoach] = useState<Coach>(saved?.coach ?? (tut ? 'learner' : 'learner'));
  const [bet, setBet] = useState<number>(tut ? 0 : saved?.bet ?? 25);
  const [busy, setBusy] = useState(false);
  const [anim, setAnim] = useState<{ from: number; flipDelay: number; key: number } | null>(null);
  const [holeShown, setHoleShown] = useState(!st.holeHidden);
  const [showRules, setShowRules] = useState(false);
  const [note, setNote] = useState<string | null>(null);
  const tutStep = useRef(0);
  const mistakes = useRef(0);
  const refills = useRef(0);
  const stRef = useRef(st);
  stRef.current = st;
  const reduced = prefersReducedMotion();

  const persist = (s: BJState, c = coach, b = bet) => {
    if (!tut) ctx.save({ v: 1, state: s, coach: c, bet: b } satisfies Saved);
  };

  // card position in the shoe tells the dealing order, which drives the animation delays
  const shoeIndex = useMemo(() => {
    const m = new Map<string, number>();
    st.shoe.forEach((c, i) => m.set(c.id, i));
    return m;
  }, [st.shoeNo, st.shoe.length]);

  const tutAllows = (what: string) => !tut || TUT_SEQ[tutStep.current] === what;
  /** lesson events are numbered (deal-1, deal-2...) so a repeat can never skip a later step */
  const tutDone = useRef<{ ev: string; at: number }[]>([]);
  const tutDid = (what: string) => {
    if (!tut) return;
    tutStep.current++;
    const n = tutDone.current.filter((d) => d.ev.startsWith(`${what}-`)).length + 1;
    const ev = `${what}-${n}`;
    tutDone.current.push({ ev, at: Date.now() });
    ctx.emit(ev);
  };
  // if the player raced ahead of the lesson, repeat what they did so the waiting step catches up
  useEffect(() => {
    if (!tut) return;
    const id = setInterval(() => {
      const now = Date.now();
      for (const d of tutDone.current) if (now - d.at > 1000) ctx.emit(d.ev);
    }, 1200);
    return () => clearInterval(id);
  }, []);

  // ---- applying actions, with animation timing ----
  const act = (a: BJAction) => {
    const prev = stRef.current;
    let next: BJState;
    try {
      next = apply(prev, a);
    } catch (e) {
      if (e instanceof IllegalAction) {
        playSound('oops');
        return;
      }
      throw e;
    }
    // coaching: compare with basic strategy before it is forgotten
    const m = MOVE_OF[a.type];
    let mistake: string | null = null;
    if (m && prev.phase === 'player') {
      const sit = situation(prev);
      const best = bestMove(sit, prev.rules);
      if (best !== m) {
        mistakes.current++;
        mistake = `${podLine('mistake')} The book says ${MOVE_NAME[best]}: ${explain(sit, prev.rules)}`;
      }
    }
    if (a.type === 'insurance' && a.take) {
      mistakes.current++;
      mistake = 'Insurance is a side bet the house wins over time. The book says never take it.';
    }
    const newCards = next.pos - prev.pos + (next.reshuffled ? prev.pos : 0);
    const from = next.reshuffled ? 0 : prev.pos;
    // the hole card turns after the player's cards, before the dealer draws
    const dealerDrew = next.holeHidden ? 0 : Math.max(0, next.dealer.length - 2 - (prev.holeHidden ? 0 : prev.dealer.length - 2));
    const playerCards = Math.max(0, newCards - dealerDrew);
    const flipDelay = reduced ? 0 : playerCards * STEP_MS + 150;
    const total = reduced ? 0 : newCards * STEP_MS + (prev.holeHidden && !next.holeHidden ? 450 : 0) + 150;
    setAnim({ from, flipDelay, key: Date.now() });
    if (a.type === 'deal' || next.holeHidden) setHoleShown(false);
    if (!next.holeHidden) {
      if (flipDelay) setTimeout(() => { setHoleShown(true); playSound('card-flip'); }, flipDelay);
      else setHoleShown(true);
    }
    if (newCards) playSound('card-deal');
    setSt(next);
    persist(next);
    if (next.phase === 'settled' && prev.phase !== 'settled') recordRound(next);
    setBusy(total > 0);
    const after = () => {
      setBusy(false);
      if (mistake && coach === 'normal') ctx.say(mistake, 'think');
      if (next.reshuffled && !tut) ctx.say(podLine('shuffle'), 'idle');
      if (next.phase === 'settled' && prev.phase !== 'settled') onSettled(next);
    };
    if (total > 0) setTimeout(after, total);
    else after();
  };

  /** record the round straight away (so closing the app mid-animation loses nothing) */
  const recordRound = (s: BJState) => {
    if (tut) return;
    const net = roundNet(s);
    const won = s.hands.filter((h) => h.result === 'win' || h.result === 'blackjack').length;
    const pushed = s.hands.filter((h) => h.result === 'push').length;
    ctx.record({
      outcome: net > 0 ? 'win' : net < 0 ? 'loss' : 'draw',
      difficulty: coach,
      counters: { handsPlayed: s.hands.length, handsWon: won, handsPushed: pushed, chipsWon: net, strategyMistakes: mistakes.current, ...(refills.current ? { refills: refills.current } : {}) },
    });
    mistakes.current = 0;
    refills.current = 0;
  };
  /** sounds and words once the cards have landed */
  const onSettled = (s: BJState) => {
    const net = roundNet(s);
    if (net > 0) playSound(s.hands.some((h) => h.result === 'blackjack') ? 'win' : 'chime');
    else if (net < 0) playSound('oops');
    if (tut) return;
    if (s.hands.some((h) => h.result === 'blackjack')) ctx.say(podLine('blackjack'), 'cheer');
    else if (handValue(s.dealer).total > 21 && Math.random() < 0.5) ctx.say(podLine('dealerBust'), 'cheer');
    else if (s.hands.every((h) => h.result === 'bust') && Math.random() < 0.4) ctx.say(podLine('bust'), 'oops');
    else if (net < 0 && Math.random() < 0.2) ctx.say(podLine('lose'), 'idle');
    if (s.bankroll < s.rules.minBet) ctx.say(podLine('broke'), 'oops', { important: true });
    if (bet > s.bankroll) setBet(Math.max(0, Math.floor(s.bankroll / 5) * 5));
  };

  // ---- betting ----
  const betting = st.phase === 'betting' || st.phase === 'settled';
  const addChip = (v: number) => {
    if (!betting || busy) return;
    if (!tutAllows(`chip${v}`)) return;
    const base = st.phase === 'settled' && !stagedFresh.current ? 0 : bet;
    stagedFresh.current = true;
    const nb = Math.min(st.rules.maxBet, st.bankroll, base + v);
    if (nb === base) {
      playSound('oops');
      return;
    }
    setBet(nb);
    playSound('card-chip');
    persist(st, coach, nb);
    tutDid(`chip${v}`);
  };
  /** after a round, the first chip tap starts a fresh bet rather than adding to the old one */
  const stagedFresh = useRef(true);
  const clearBet = () => {
    if (!betting || busy || tut) return;
    setBet(0);
    stagedFresh.current = true;
  };
  const dealNow = () => {
    if (!betting || busy) return;
    if (!tutAllows('deal')) return;
    if (bet < st.rules.minBet) {
      setNote(`Put at least ${st.rules.minBet} in the circle first. Tap a chip.`);
      playSound('oops');
      return;
    }
    if (bet > st.bankroll) {
      setNote('You have not got that many buttons. Lower the bet.');
      return;
    }
    setNote(null);
    stagedFresh.current = false;
    act({ type: 'deal', bet });
    tutDid('deal');
  };
  const refill = () => {
    const next = { ...st, bankroll: st.bankroll + START_BANKROLL };
    setSt(next);
    persist(next);
    refills.current++;
    ctx.say(podLine('refill'), 'bow');
  };

  const playerAct = (t: 'hit' | 'stand' | 'double' | 'split' | 'surrender') => {
    if (busy || st.phase !== 'player' || !legalActions(st).includes(t)) return;
    if (!tutAllows(t)) return;
    act({ type: t } as BJAction);
    tutDid(t);
  };
  const insurance = (take: boolean) => {
    if (busy || st.phase !== 'insurance' || tut) return;
    if (take && st.bankroll < st.hands[0].bet / 2) return;
    act({ type: 'insurance', take });
  };

  // ---- keyboard ----
  useEffect(() => {
    const k = (e: KeyboardEvent) => {
      if (e.target instanceof HTMLInputElement || e.metaKey || e.ctrlKey || e.altKey) return;
      const s = stRef.current;
      const key = e.key.toLowerCase();
      if (s.phase === 'player') {
        const map: Record<string, 'hit' | 'stand' | 'double' | 'split' | 'surrender'> = { h: 'hit', s: 'stand', d: 'double', p: 'split', r: 'surrender' };
        if (map[key]) { e.preventDefault(); playerAct(map[key]); }
      } else if (s.phase === 'insurance') {
        if (key === 'y') insurance(true);
        if (key === 'n') insurance(false);
      } else if (key === 'enter' && !(e.target instanceof HTMLButtonElement)) dealNow();
    };
    window.addEventListener('keydown', k);
    return () => window.removeEventListener('keydown', k);
  });

  // ---- hint ----
  const hintRef = useRef<() => string | null>(() => null);
  hintRef.current = () => {
    const s = stRef.current;
    if (s.phase === 'insurance') return 'Insurance is a side bet that the dealer has blackjack. It loses in the long run. Say no. Always.';
    if (s.phase === 'player') return `${explain(situation(s), s.rules)}`;
    if (s.bankroll < s.rules.minBet) return 'You are out of buttons. Tap "Borrow from the jar" and I shall look the other way.';
    return 'Tap chips to build a bet, then Deal. Bet what you can lose cheerfully. These are buttons, but still.';
  };
  useEffect(() => {
    ctx.setHint(() => hintRef.current());
    return () => ctx.setHint(null);
  }, []);

  // ---- toolbar ----
  useEffect(() => {
    ctx.setToolbar(
      <div class="bj-bar">
        <span data-tut="coach">
          <Segmented<Coach>
            label="Coach"
            options={[{ id: 'learner', label: 'Learner' }, { id: 'normal', label: 'Normal' }, { id: 'silent', label: 'Silent' }]}
            value={coach}
            onChange={(c) => {
              if (tut) return;
              setCoach(c);
              persist(stRef.current, c);
              ctx.say(c === 'learner' ? 'I shall suggest the textbook move before you act.' : c === 'normal' ? 'I shall only speak up after a mistake. With relish.' : 'Silence. I shall suffer quietly, as ever.', 'idle');
            }}
          />
        </span>
        <button class="btn btn--small" data-tut="rules" onClick={() => !tut && setShowRules(true)}>Table rules</button>
      </div>,
    );
  }, [coach]);

  // tidy up timers on unmount: save the latest
  useEffect(() => () => persist(stRef.current), []);

  // ---- render helpers ----
  const delayFor = (c: Card) => {
    if (!anim || reduced) return 0;
    const i = shoeIndex.get(c.id);
    if (i == null || i < anim.from) return -1;
    return (i - anim.from) * STEP_MS + (i >= anim.from && !st.holeHidden && st.dealer.indexOf(c) >= 2 ? 450 : 0);
  };
  const cardEl = (c: Card, faceUp = true, extra = '', flip = false) => {
    const d = delayFor(c);
    const isNew = d >= 0 && anim != null && !reduced;
    return (
      <div class={`bj-cardwrap ${isNew ? 'is-new' : ''} ${extra}`} key={`${c.id}-${anim && d >= 0 ? anim.key : 0}`} style={isNew ? { animationDelay: `${d}ms` } : undefined}>
        <PlayingCard card={c} faceUp={faceUp} flipAnim={flip} />
      </div>
    );
  };

  const dealerVal = handValue(st.dealer);
  const showDealerTotal = st.dealer.length > 0;
  const settledShown = st.phase === 'settled' && !busy;
  const suggestion = st.phase === 'player' && coach === 'learner' && !busy ? bestMove(situation(st), st.rules) : null;
  const legal = legalActions(st);
  const pending = betting ? bet : 0;
  const rulesLine = `${st.rules.dealerHitsSoft17 ? 'Dealer hits soft 17' : 'Dealer stands on all 17s'} · Insurance pays 2 to 1`;
  const many = st.hands.length > 2;

  return (
    <div class="bj" data-phase={st.phase}>
      <div class="bj-status" data-tut="bankroll">
        <div class="bj-bank" aria-label={`Bankroll ${fmtChips(st.bankroll)} buttons`}>
          <Chip value={100} size={26} label="" />
          <span><strong>{fmtChips(st.bankroll)}</strong> <small>buttons</small></span>
        </div>
        <div class="bj-shoe" title="Cards left in the shoe" aria-label={`Shoe ${Math.round((100 * shoeLeft(st)) / st.shoe.length)} percent left`}>
          <ShoeIcon />
          <span class="bj-shoe__bar"><span style={{ width: `${(100 * shoeLeft(st)) / st.shoe.length}%` }} /><i style={{ left: `${(100 * (st.shoe.length - st.cutAt)) / st.shoe.length}%` }} /></span>
        </div>
      </div>

      <div class="bj-table" data-tut="table">

        <div class="bj-dealer" data-tut="dealer">
          <div class="bj-label">
            Dealer{showDealerTotal && <span class="bj-total">{st.holeHidden || !holeShown ? `shows ${cardValue(st.dealer[0]) === 11 ? 'A' : cardValue(st.dealer[0])}` : dealerVal.total > 21 ? `${dealerVal.total} bust` : isBlackjack({ cards: st.dealer }) ? 'Blackjack' : dealerVal.total}</span>}
          </div>
          <div class="bj-cards">
            {st.dealer.length === 0 && <div class="bj-cards__empty" />}
            {st.dealer.map((c, i) => (i === 1 ? cardEl(c, !st.holeHidden && holeShown, 'is-hole', true) : cardEl(c)))}
          </div>
        </div>

        <div class="bj-arcwrap" aria-hidden="true">
          <svg class="bj-arc" viewBox="0 0 400 74">
            <defs><path id="bj-arcpath" d="M40 26 Q200 82 360 26" /></defs>
            <path d="M30 16 Q200 86 370 16" fill="none" stroke="rgba(216,191,124,.4)" stroke-width="1" />
            <text font-size="17" letter-spacing="2" fill="rgba(236,228,207,.66)" font-family="var(--font-display)" font-weight="700">
              <textPath href="#bj-arcpath" startOffset="50%" text-anchor="middle">BLACKJACK PAYS 3 TO 2</textPath>
            </text>
          </svg>
          <div class="bj-arcsub">{rulesLine}</div>
        </div>
        <div class={`bj-hands ${many ? 'is-many' : ''}`} data-tut="hands">
          {st.hands.length === 0 && <div class="bj-cards__empty" />}
          {st.hands.map((h, i) => {
            const v = handValue(h.cards);
            const active = st.phase === 'player' && i === st.active;
            const res = settledShown ? h.result : undefined;
            return (
              <div class={`bj-hand ${active ? 'is-active' : ''} ${res ? `is-${res}` : ''}`} key={i}>
                <div class="bj-cards">{h.cards.map((c) => cardEl(c))}</div>
                <div class="bj-hand__info">
                  <span class="bj-total">{v.total > 21 ? `${v.total} bust` : isBlackjack(h) ? 'Blackjack' : `${v.soft && v.total < 21 ? 'soft ' : ''}${v.total}`}</span>
                  <span class="bj-hand__bet"><ChipStack amount={h.bet} size={22} max={4} /> {fmtChips(h.bet)}{h.doubled ? ' (doubled)' : ''}</span>
                </div>
                {res && <span class={`bj-badge bj-badge--${res}`}>{RESULT_LABEL[res]}</span>}
              </div>
            );
          })}
        </div>
        {settledShown && st.insuranceBet > 0 && <p class="bj-insline">Insurance {st.insuranceReturned ? `paid ${fmtChips(st.insuranceReturned - st.insuranceBet)}` : `lost ${fmtChips(st.insuranceBet)}`}</p>}
        {settledShown && <p class="bj-net" aria-live="polite">{netLine(roundNet(st))}</p>}
      </div>

      {suggestion && (
        <p class="bj-coach" data-tut="suggest" aria-live="polite">
          <span>Podrick suggests</span> <strong>{MOVE_NAME[suggestion]}</strong>
        </p>
      )}
      {note && <p class="bj-note">{note}</p>}

      {/* controls */}
      {st.phase === 'player' && (
        <div class="bj-actions" data-tut="actions">
          <ActBtn k="hit" label="Hit" sub="H" on={playerAct} ok={legal.includes('hit') && !busy} hl={suggestion === 'H'} />
          <ActBtn k="stand" label="Stand" sub="S" on={playerAct} ok={legal.includes('stand') && !busy} hl={suggestion === 'S'} />
          <ActBtn k="double" label="Double" sub="D" on={playerAct} ok={canDouble(st) && !busy} hl={suggestion === 'D'} />
          <ActBtn k="split" label="Split" sub="P" on={playerAct} ok={canSplit(st) && !busy} hl={suggestion === 'P'} />
          {st.rules.surrender && <ActBtn k="surrender" label="Surrender" sub="R" on={playerAct} ok={canSurrender(st) && !busy} hl={suggestion === 'R'} />}
        </div>
      )}
      {st.phase === 'insurance' && (
        <div class="bj-insurance" data-tut="insurance">
          <p>The dealer shows an ace. Insurance? It costs {fmtChips(st.hands[0].bet / 2)} and pays 2 to 1 if the dealer has blackjack.{coach === 'learner' ? ' Podrick suggests: no.' : ''}</p>
          <div class="row">
            <button class="btn" disabled={busy || st.bankroll < st.hands[0].bet / 2} onClick={() => insurance(true)}>Yes, insure</button>
            <button class="btn btn--primary" disabled={busy} onClick={() => insurance(false)}>No thanks</button>
          </div>
        </div>
      )}
      {betting && (
        <div class="bj-betting">
          {st.bankroll < st.rules.minBet && !busy ? (
            <div class="bj-broke">
              <p>No buttons left. Podrick keeps a jar for emergencies.</p>
              <button class="btn btn--primary" onClick={refill}>Borrow from the jar (+{START_BANKROLL})</button>
            </div>
          ) : (
            <>
              <div class="bj-circle" data-tut="circle" aria-label={`Bet ${fmtChips(pending)}`}>
                {pending > 0 ? <ChipStack amount={pending} size={40} /> : <span class="bj-circle__hint">Bet</span>}
                <span class="bj-circle__amt">{pending > 0 ? fmtChips(pending) : `${st.rules.minBet} to ${st.rules.maxBet}`}</span>
              </div>
              <div class="bj-tray" data-tut="chips">
                {DENOMS.map((d) => (
                  <button class="bj-chipbtn" data-tut={`chip-${d}`} aria-label={`Add ${d}`} disabled={busy || d > st.bankroll} onClick={() => addChip(d)}>
                    <Chip value={d} size={48} />
                  </button>
                ))}
              </div>
              <div class="row bj-betbtns">
                <button class="btn btn--small" onClick={clearBet} disabled={busy || tut}>Clear</button>
                <button class="btn btn--primary bj-deal" data-tut="deal" onClick={dealNow} disabled={busy}>
                  {st.phase === 'settled' && stagedFresh.current === false ? `Deal again (${fmtChips(bet)})` : 'Deal'}
                </button>
              </div>
            </>
          )}
        </div>
      )}
      {!tut && <p class="bj-help muted-on-bg">Keys: H hit · S stand · D double · P split · R surrender · Enter deal</p>}

      {showRules && (
        <RulesDialog
          rules={st.rules}
          canChange={betting}
          onClose={() => setShowRules(false)}
          onChange={(r) => {
            const next = { ...stRef.current, rules: { ...stRef.current.rules, ...r } };
            setSt(next);
            persist(next);
          }}
        />
      )}
    </div>
  );
}

const RESULT_LABEL: Record<string, string> = { win: 'Win', lose: 'Lose', push: 'Push', blackjack: 'Blackjack!', surrender: 'Surrendered', bust: 'Bust' };

function netLine(n: number) {
  if (n > 0) return `You win ${fmtChips(n)}.`;
  if (n < 0) return `You lose ${fmtChips(-n)}.`;
  return 'Even. Nothing gained, nothing lost.';
}

function situation(s: BJState) {
  const h = s.hands[s.active];
  return { cards: h.cards, dealerUp: s.dealer[0], canDouble: canDouble(s), canSplit: canSplit(s), canSurrender: canSurrender(s) };
}

function ActBtn({ k, label, sub, on, ok, hl }: { k: 'hit' | 'stand' | 'double' | 'split' | 'surrender'; label: string; sub: string; on: (k: 'hit' | 'stand' | 'double' | 'split' | 'surrender') => void; ok: boolean; hl: boolean }) {
  return (
    <button class={`btn bj-act ${hl ? 'is-suggested' : ''}`} data-tut={`act-${k}`} disabled={!ok} onClick={() => on(k)} aria-keyshortcuts={sub.toLowerCase()}>
      {label}
    </button>
  );
}

function RulesDialog({ rules, canChange, onClose, onChange }: { rules: BJRules; canChange: boolean; onClose: () => void; onChange: (r: Partial<BJRules>) => void }) {
  return (
    <Modal onClose={onClose} label="Table rules">
      <h2>Table rules</h2>
      <ul class="bj-ruleslist">
        <li>Six decks in a shoe. Reshuffled when the cut card appears.</li>
        <li>Blackjack pays 3 to 2. Insurance pays 2 to 1.</li>
        <li>Double on any two cards, also after splitting.</li>
        <li>Split up to three times (four hands). Split aces get one card each.</li>
      </ul>
      <div class="stack">
        <label class="bj-ruleopt">
          <span>Dealer on soft 17</span>
          <Segmented<'s17' | 'h17'> label="Dealer on soft 17" options={[{ id: 's17', label: 'Stands' }, { id: 'h17', label: 'Hits' }]} value={rules.dealerHitsSoft17 ? 'h17' : 's17'} onChange={(v) => canChange && onChange({ dealerHitsSoft17: v === 'h17' })} />
        </label>
        <label class="bj-ruleopt">
          <span>Late surrender</span>
          <Segmented<'on' | 'off'> label="Late surrender" options={[{ id: 'on', label: 'Allowed' }, { id: 'off', label: 'Not allowed' }]} value={rules.surrender ? 'on' : 'off'} onChange={(v) => canChange && onChange({ surrender: v === 'on' })} />
        </label>
        {!canChange && <p class="muted small">Finish this hand first. Rules change between hands.</p>}
      </div>
      <div class="modal__actions"><button class="btn btn--primary" onClick={onClose}>Done</button></div>
    </Modal>
  );
}

function ShoeIcon() {
  return (
    <svg viewBox="0 0 40 28" width="34" height="24" aria-hidden="true">
      <path d="M3 25 L9 5 H37 V25 Z" fill="#3a2a20" stroke="#120d0a" stroke-width="1.5" />
      <path d="M9 5 L3 25" stroke="#8a6a2e" stroke-width="2" />
      <rect x="12" y="8" width="22" height="3" fill="#4a1f26" />
      <rect x="14" y="12" width="20" height="2" fill="#e9dfca" opacity=".6" />
    </svg>
  );
}
